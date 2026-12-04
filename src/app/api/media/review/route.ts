import { isStaff } from '@/lib/api-security';
import { demand, mediaEntity, mediaError, pieceData, result } from '@/lib/media-server';
import { mutateMediaAnnotation } from '@/lib/media-annotations';

async function scope(request: Request) {
  const q = new URL(request.url).searchParams;
  const context = await mediaEntity(request, q.get('type') || '', q.get('id') || '');
  const piece = result(await context.db.from('media_pieces').select('*').eq('id', q.get('piece')).eq('entity_type', q.get('type')).eq('entity_id', q.get('id')).eq('client_id', context.entity.client_id).maybeSingle()) as any;
  demand(piece, 'Pieza no disponible', 404);
  return { ...context, piece };
}
export async function GET(request: Request) {
  try {
    const { db, user, entity, piece } = await scope(request);
    const versions = await pieceData(db, piece.id);
    const pending = await db.from('media_versions').select('id', { count: 'exact', head: true }).eq('piece_id', piece.id).eq('status', 'uploading');
    if (pending.error) throw pending.error;
    return Response.json({ title: piece.title, entity_title: entity.title, pending_count: pending.count || 0, versions: versions.map(v => ({ ...v, annotations: v.annotations.map((a: any) => ({ ...a, can_edit: isStaff(user) || a.author_id === user.id })) })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return mediaError(e); }
}
export async function POST(request: Request) {
  try {
    const { db, user, piece } = await scope(request);
    await mutateMediaAnnotation(db, piece, user, await request.json());
    return Response.json({ ok: true });
  } catch (e) { return mediaError(e); }
}
