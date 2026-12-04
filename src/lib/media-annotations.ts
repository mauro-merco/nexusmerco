import { canAccessClient, isStaff, type getAdminClient, type getRequestUser } from '@/lib/api-security';
import { demand, result } from '@/lib/media-server';

// Access is established by either the private entity gate or the public link gate.
export async function mutateMediaAnnotation(db: ReturnType<typeof getAdminClient>, piece: { id: string; client_id: string }, user: Awaited<ReturnType<typeof getRequestUser>>, b: Record<string, any>) {
  const version = result(await db.from('media_versions').select('*').eq('id', b.version_id).eq('piece_id', piece.id).in('status', ['ready', 'archived']).maybeSingle()) as any;
  demand(version, 'Version no disponible', 404);
  if (b.action === 'comment') {
    demand(typeof b.body === 'string' && b.body.trim().length > 0 && b.body.length <= 4000, 'Comentario de 1 a 4000 caracteres');
    let authorName = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '';
    if (user) {
      const profile = result(await db.from('users').select('full_name').eq('id', user.id).single()) as any;
      authorName = profile?.full_name || 'Usuario';
    }
    demand(authorName, 'Indica tu nombre (invitado sin verificar)');
    if (b.parent_id) {
      const parent = result(await db.from('media_annotations').select('id').eq('id', b.parent_id).eq('version_id', version.id).is('parent_id', null).maybeSingle());
      demand(parent, 'Hilo no disponible');
    }
    const x = b.x ?? null, y = b.y ?? null, seconds = b.seconds ?? null;
    demand((x === null && y === null) || (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1), 'Punto no valido');
    demand(seconds === null || (version.mime.startsWith('video/') && Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400), 'Tiempo no valido');
    const guestSeed = !user && typeof b.avatar_seed === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(b.avatar_seed) ? b.avatar_seed : null;
    result(await db.from('media_annotations').insert({ version_id: version.id, parent_id: b.parent_id || null, body: b.body.trim(), author_id: user?.id || null, author_name: authorName, guest: !user, guest_avatar_seed: guestSeed, x: b.parent_id ? null : x, y: b.parent_id ? null : y, seconds: b.parent_id ? null : seconds }));
  } else {
    demand(user, 'Inicia sesion para modificar comentarios', 401);
    const annotation = result(await db.from('media_annotations').select('*').eq('id', b.annotation_id).eq('version_id', version.id).single()) as any;
    demand(isStaff(user) && canAccessClient(user, piece.client_id) || annotation.author_id === user.id, 'Sin permiso', 403);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (b.action === 'resolve') { demand(!annotation.parent_id && typeof b.resolved === 'boolean', 'Estado no valido'); patch.resolved = b.resolved; }
    else if (b.action === 'move') {
      demand(version.status === 'ready' && !annotation.parent_id && Number.isFinite(b.x) && Number.isFinite(b.y) && b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1, 'Punto no valido');
      patch.x = b.x; patch.y = b.y;
    } else demand(false, 'Accion no valida');
    result(await db.from('media_annotations').update(patch).eq('id', annotation.id));
  }
}
