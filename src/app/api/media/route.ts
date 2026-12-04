import { demand, mediaEntity, mediaError, mediaMimes, MEDIA_BUCKET, pieceData, result } from '@/lib/media-server';
import { isStaff } from '@/lib/api-security';
import { logActivity } from '@/lib/activity-events';

export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams;
    const { db, user } = await mediaEntity(request, q.get('type') || '', q.get('id') || '');
    const pieces = result(await db.from('media_pieces').select('*').eq('entity_type', q.get('type')).eq('entity_id', q.get('id')).order('created_at')) as any[];
    const data = [];
    for (const piece of pieces) {
      const links = isStaff(user) ? result(await db.from('media_review_links').select('token, scope, revoked_at, expires_at').eq('piece_id', piece.id).is('revoked_at', null)) : [];
      let pendingQuery = db.from('media_versions').select('id,filename').eq('piece_id', piece.id).eq('status', 'uploading');
      if (user.role !== 'admin') pendingQuery = pendingQuery.eq('created_by', user.id);
      const pending = isStaff(user) ? result(await pendingQuery) : [];
      const versions = await pieceData(db, piece.id);
      if (versions.length || (pending as any[]).length) data.push({ ...piece, versions, pending, links });
    }
    return Response.json({ data, canUpload: isStaff(user) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return mediaError(e); }
}

export async function POST(request: Request) {
  try {
    const b = await request.json();
    const { db, user, entity } = await mediaEntity(request, b.type, b.id, true);
    if (b.action === 'upload') {
      demand(mediaMimes.includes(b.mime), 'Formato no admitido');
      demand(Number.isSafeInteger(b.bytes) && b.bytes > 0 && b.bytes <= (b.mime.startsWith('video/') ? 300 : 20) * 1024 * 1024, 'Imagen hasta 20 MB / video hasta 300 MB');
      demand(typeof b.filename === 'string' && b.filename.length > 0 && b.filename.length <= 240, 'Nombre no valido');
      let pieceId = b.piece_id;
      if (pieceId) {
        const piece = result(await db.from('media_pieces').select('*').eq('id', pieceId).single()) as any;
        demand(piece.entity_type === b.type && piece.entity_id === b.id && piece.client_id === entity.client_id, 'Pieza ajena', 403);
      } else {
        const piece = result(await db.from('media_pieces').insert({ client_id: entity.client_id, entity_type: b.type, entity_id: b.id, title: b.filename, created_by: user.id }).select().single()) as any;
        pieceId = piece.id;
      }
      const versionId = crypto.randomUUID();
      const path = `${entity.client_id}/${pieceId}/${versionId}`;
      result(await db.from('media_versions').insert({ id: versionId, piece_id: pieceId, storage_path: path, filename: b.filename, bytes: b.bytes, mime: b.mime, created_by: user.id }));
      const signed = await db.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
      if (signed.error) throw signed.error;
      return Response.json({ version_id: versionId, path, token: signed.data.token, bucket: MEDIA_BUCKET, endpoint: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable` });
    }
    const version = b.version_id ? result(await db.from('media_versions').select('*, media_pieces!inner(*)').eq('id', b.version_id).single()) as any : null;
    if (b.action === 'delete_version') {
      demand(version && version.media_pieces.entity_id === b.id && version.media_pieces.entity_type === b.type && version.media_pieces.client_id === entity.client_id, 'Version ajena', 403);
      demand(['ready', 'deleted'].includes(version.status), 'Solo se pueden eliminar originales finalizados', 409);
      const marked = await db.rpc('mark_media_version_deleted', { version_id: version.id, actor_id: user.id });
      demand(!marked.error, marked.error?.message || 'No se pudo eliminar la version', 409);
      // Tombstone first so no fresh signed URL or late finalize can revive it.
      const removed = await db.storage.from(MEDIA_BUCKET).remove([version.storage_path]);
      demand(!removed.error, 'Se oculto el original, pero fallo el borrado del archivo. Reintenta eliminarlo.', 502);
      result(await db.from('media_versions').update({ storage_deleted_at: new Date().toISOString() }).eq('id', version.id).eq('status', 'deleted'));
      const deleted = await db.rpc('permanently_delete_media_version', { version_id: version.id });
      demand(!deleted.error, deleted.error?.message || 'No se pudo completar el borrado definitivo. Reintenta.', 409);
      return Response.json({ ok: true });
    }
    if (b.action === 'cancel') {
      demand(version && version.media_pieces.entity_id === b.id && version.media_pieces.entity_type === b.type && (version.created_by === user.id || user.role === 'admin'), 'Version ajena', 403);
      demand(version.status === 'uploading', 'Solo se pueden cancelar subidas pendientes', 409);
      // Remove the reservation first: any late TUS completion can no longer finalize it.
      result(await db.from('media_versions').delete().eq('id', version.id).eq('status', 'uploading'));
      result(await db.storage.from(MEDIA_BUCKET).remove([version.storage_path]));
      return Response.json({ ok: true });
    }
    if (b.action === 'finalize' || b.action === 'renew') {
      demand(version && version.media_pieces.entity_id === b.id && version.media_pieces.entity_type === b.type && version.created_by === user.id, 'Version ajena', 403);
      if (version.status === 'ready') return Response.json({ ok: true, finalized: true });
      demand(version.status === 'uploading', 'La version ya es inmutable', 409);
      if (b.action === 'renew') {
        const signed = await db.storage.from(MEDIA_BUCKET).createSignedUploadUrl(version.storage_path);
        if (signed.error) throw signed.error;
        return Response.json({ token: signed.data.token });
      }
      const info = await db.storage.from(MEDIA_BUCKET).info(version.storage_path);
      demand(!info.error && info.data, 'La subida no esta completa', 409);
      demand(Number(info.data.size) === Number(version.bytes) && info.data.contentType === version.mime, 'El archivo no coincide con la reserva', 409);
      const finalized = result(await db.from('media_versions').update({ status: 'ready', finalized_at: new Date().toISOString() }).eq('id', version.id).eq('status', 'uploading').select('id')) as any[];
      if (finalized.length) await logActivity(db, { clientId: entity.client_id, area: b.type === 'task' ? 'task' : b.type === 'ads_idea' ? 'ads' : 'social', entityType: b.type, entityId: b.id, entityTitle: entity.title || version.filename, actorId: user.id, action: 'material_added', mediaPieceId: version.piece_id, mediaVersionId: version.id, detail: `Archivo: ${version.filename} (version ${version.id})` });
      return Response.json({ ok: true });
    }
    demand(b.action === 'share' || b.action === 'revoke', 'Accion no valida');
    const piece = result(await db.from('media_pieces').select('*').eq('id', b.piece_id).single()) as any;
    demand(piece.entity_id === b.id && piece.entity_type === b.type, 'Pieza ajena', 403);
    if (b.action === 'revoke') {
      const ids = b.scope === 'entity' ? (result(await db.from('media_pieces').select('id').eq('entity_type', b.type).eq('entity_id', b.id).eq('client_id', entity.client_id)) as { id: string }[]).map(p => p.id) : [piece.id];
      result(await db.from('media_review_links').update({ revoked_at: new Date().toISOString() }).in('piece_id', ids).eq('scope', b.scope === 'entity' ? 'entity' : 'piece').is('revoked_at', null));
      return Response.json({ ok: true });
    }
    const available = await db.from('media_versions').select('id', { count: 'exact', head: true }).eq('piece_id', piece.id).neq('status', 'uploading');
    if (available.error) throw available.error;
    demand(available.count, 'Finaliza al menos una subida antes de crear el enlace de revision', 409);
    const link = result(await db.from('media_review_links').insert({ piece_id: piece.id, scope: b.scope === 'entity' ? 'entity' : 'piece', created_by: user.id }).select('token').single());
    return Response.json(link);
  } catch (e) { return mediaError(e); }
}
