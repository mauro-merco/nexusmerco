import { canAccessClient, getAdminClient, getRequestUser, isStaff } from '@/lib/api-security';

export const MEDIA_BUCKET = 'media-originals';
export const mediaTables: Record<string, string> = { task: 'tasks', social_idea: 'social_ideas', ads_idea: 'ads_ideas' };
export const mediaMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];
export function demand(value: unknown, message: string, status = 400): asserts value {
  if (!value) throw Object.assign(new Error(message), { status });
}
export function result<T extends { error: unknown; data: unknown }>(value: T): T['data'] {
  if (value.error) throw value.error;
  return value.data;
}
export function mediaError(e: unknown) {
  const error = e as { status?: number; message?: string };
  return Response.json({ error: error.status ? error.message : 'No se pudo completar la operacion de archivos' }, { status: error.status || 500 });
}
export async function mediaEntity(request: Request, type: string, id: string, write = false) {
  const db = getAdminClient();
  const user = await getRequestUser(request, db);
  demand(user, 'Inicia sesion', 401);
  demand(mediaTables[type], 'Tipo no valido');
  const entity = result(await db.from(mediaTables[type]).select('*').eq('id', id).single()) as any;
  demand(entity && canAccessClient(user, entity.client_id), 'Sin acceso', 403);
  if (write) demand(isStaff(user), 'Solo el equipo puede subir archivos', 403);
  return { db, user, entity };
}
export async function reviewScope(request: Request, token: string) {
  const db = getAdminClient();
  const { data: link } = await db.from('media_review_links').select('*').eq('token', token).is('revoked_at', null).maybeSingle();
  demand(link && (!link.expires_at || Date.parse(link.expires_at) > Date.now()), 'Enlace vencido o revocado', 404);
  const piece = result(await db.from('media_pieces').select('*').eq('id', link.piece_id).single()) as any;
  const { data: entity } = await db.from(mediaTables[piece.entity_type]).select('id').eq('id', piece.entity_id).maybeSingle();
  demand(entity, 'Contenido no disponible', 404);
  const user = await getRequestUser(request, db);
  demand(!request.headers.has('authorization') || user, 'Sesion no valida. Actualiza la pagina.', 401);
  return { db, piece, link, user };
}
export async function pieceData(db: ReturnType<typeof getAdminClient>, pieceId: string) {
  const versions = result(await db.from('media_versions').select('id, filename, mime, bytes, status, created_at, archived_at, storage_deleted_at').eq('piece_id', pieceId).neq('status', 'uploading').order('created_at')) as any[];
  const output = [];
  for (const version of versions) {
    let url: string | null = null;
    let media_error: string | undefined;
    if (version.status === 'ready') {
      const row = result(await db.from('media_versions').select('storage_path').eq('id', version.id).single()) as any;
      const signed = await db.storage.from(MEDIA_BUCKET).createSignedUrl(row.storage_path, 900);
      if (signed.error) media_error = 'No se pudo generar el enlace del original. Actualiza los enlaces o contacta al equipo.';
      else url = signed.data.signedUrl;
    }
    const annotations = result(await db.from('media_annotations').select('*').eq('version_id', version.id).order('created_at'));
    const authorIds = [...new Set((annotations || []).map((a: any) => a.author_id).filter(Boolean))];
    const profiles = authorIds.length ? result(await db.from('users').select('id,full_name,avatar_url').in('id', authorIds)) : [];
    const authors = new Map((profiles || []).map((p: any) => [p.id, p]));
    output.push({ ...version, url, media_error, annotations: (annotations || []).map((a: any) => {
      const author = authors.get(a.author_id) as any;
      return { ...a, author_name: author?.full_name || a.author_name, avatar_url: author?.avatar_url || null };
    }) });
  }
  return output;
}
