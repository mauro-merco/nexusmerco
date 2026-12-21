import { canAccessClient, isStaff } from '@/lib/api-security';
import { demand, mediaError, pieceData, result, reviewScope } from '@/lib/media-server';
import { mutateMediaAnnotation } from '@/lib/media-annotations';

type Context = { params: Promise<{ token: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { token } = await context.params;
    const { db, piece, link, user } = await reviewScope(request, token);
    const allowed = link.scope === 'entity' ? result(await db.from('media_pieces').select('id,title').eq('entity_type', piece.entity_type).eq('entity_id', piece.entity_id).eq('client_id', piece.client_id).order('created_at')) as { id: string; title: string }[] : [piece];
    const staff = !!user && isStaff(user) && canAccessClient(user, piece.client_id);
    const pieces = [];
    for (const item of allowed) {
      const versions = (await pieceData(db, item.id)).map(v => ({ id: v.id, filename: v.filename, mime: v.mime, status: v.status, url: v.url, media_error: v.media_error, annotations: v.annotations.map((a: any) => ({ id: a.id, parent_id: a.parent_id, body: a.body, author_name: a.author_name, avatar_url: a.avatar_url, guest_avatar_seed: a.guest_avatar_seed, guest: a.guest, created_at: a.created_at, resolved: a.resolved, x: a.x, y: a.y, seconds: a.seconds, can_edit: !!user && (staff || a.author_id === user.id) })) }));
      if (versions.length) pieces.push({ id: item.id, title: item.title, versions });
    }
    const me = user ? result(await db.from('users').select('id,full_name,avatar_url').eq('id', user.id).single()) : null;
    return Response.json({ title: 'Revision de piezas', me, pieces, versions: pieces[0]?.versions || [], pending_count: 0 }, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch (e) { return mediaError(e); }
}
export async function POST(request: Request, context: Context) {
  try {
    const { token } = await context.params;
    const { db, piece, link, user } = await reviewScope(request, token);
    const body = await request.json();
    let target = piece;
    if (link.scope === 'entity') {
      const version = result(await db.from('media_versions').select('piece_id').eq('id', body.version_id).maybeSingle()) as { piece_id: string } | null;
      demand(version, 'Version no disponible', 404);
      target = result(await db.from('media_pieces').select('*').eq('id', version.piece_id).eq('entity_type', piece.entity_type).eq('entity_id', piece.entity_id).eq('client_id', piece.client_id).maybeSingle());
      demand(target, 'Pieza fuera de este enlace', 403);
    }
    await mutateMediaAnnotation(db, target, user, body);
    return Response.json({ ok: true });
  } catch (e) { return mediaError(e); }
}
