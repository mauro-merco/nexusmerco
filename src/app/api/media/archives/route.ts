import { demand, mediaEntity, mediaError, result } from '@/lib/media-server';
import { canAccessClient, getAdminClient, getRequestUser, isStaff } from '@/lib/api-security';
import { taskMediaBackup } from '@/lib/task-media-backup';

async function scope(request: Request, b: { type: string; id: string }) {
  if (b.type === 'task') return mediaEntity(request, b.type, b.id, true);
  demand(b.type === 'month', 'Alcance de backup no valido');
  const db = getAdminClient();
  const user = await getRequestUser(request, db);
  demand(user && isStaff(user) && canAccessClient(user, b.id), 'Solo el equipo puede preparar backups', 403);
  result(await db.from('clients').select('id').eq('id', b.id).single());
  return { db, user, entity: { client_id: b.id } };
}
export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams;
    const { db, user, entity } = await scope(request, { type: q.get('type') || '', id: q.get('id') || '' });
    let query = db.from('media_monthly_archives').select('id,month,status,error,outputs,drive_url,confirmed_at,confirmed_by,deleted_at,deleted_by,created_at').eq('client_id', entity.client_id);
    query = q.get('type') === 'task' ? query.eq('task_id', q.get('id')!) : query.is('task_id', null);
    const archives = result(await query.order('created_at', { ascending: false }).limit(24)) as any[];
    const data = [];
    for (const archive of archives) {
      const downloads = [];
      if (['ready', 'deleted'].includes(archive.status)) {
        for (const output of archive.outputs) {
          const signed = await db.storage.from('media-archives').createSignedUrl(output.path, 900, { download: output.name });
          if (signed.error) throw signed.error;
          downloads.push({ name: output.name, url: signed.data.signedUrl });
        }
      }
      data.push({ ...archive, outputs: undefined, downloads });
    }
    return Response.json({ data, admin: user.role === 'admin', backup: q.get('type') === 'task' ? await taskMediaBackup(db, q.get('id')!) : null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return mediaError(e); }
}
export async function POST(request: Request) {
  try {
    const b = await request.json();
    const { db, user, entity } = await scope(request, b);
    const task = b.type === 'task';
    if (b.action === 'prepare') {
      if (task) b.month = new Date().toISOString().slice(0, 7);
      demand(typeof b.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.month), 'Mes no valido');
      const now = new Date();
      const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      demand(task || b.month < currentMonth, 'Solo se archivan meses cerrados (UTC)');
      if (task) demand(!(await taskMediaBackup(db, b.id)).pending, 'Termina o cancela las subidas pendientes', 409);
      const start = `${b.month}-01T00:00:00.000Z`;
      const end = new Date(start); end.setUTCMonth(end.getUTCMonth() + 1);
      const { data: client, error: clientError } = await db.from('clients').select('name').eq('id', entity.client_id).single();
      if (clientError) throw clientError;
      // Paginate; PostgREST defaults must never silently truncate an archive.
      const manifest: any[] = [];
      for (let offset = 0; ; offset += 500) {
        let query = db.from('media_versions').select('id,piece_id,storage_path,filename,mime,bytes,created_at,finalized_at,media_pieces!inner(client_id,entity_type,entity_id,title)').eq('status', 'ready').eq('media_pieces.client_id', entity.client_id);
        query = task ? query.eq('media_pieces.entity_type', 'task').eq('media_pieces.entity_id', b.id) : query.gte('finalized_at', start).lt('finalized_at', end.toISOString());
        const rows = result(await query.order('id').range(offset, offset + 499)) as any[];
        manifest.push(...rows.map(v => ({ ...v, client_name: client.name })));
        if (rows.length < 500) break;
      }
      demand(manifest.length, 'No hay originales finalizados en ese mes');
      const archive = result(await db.from('media_monthly_archives').insert({ client_id: entity.client_id, task_id: task ? b.id : null, month: b.month, manifest, created_by: user.id }).select('id').single());
      return Response.json(archive);
    }
    const { data: archive, error } = await db.from('media_monthly_archives').select('*').eq('id', b.archive_id).eq('client_id', entity.client_id).single();
    if (error) throw error;
    demand(archive, 'Archivo no encontrado', 404);
    demand(task ? archive.task_id === b.id : archive.task_id === null, 'El archivo pertenece a otro alcance', 403);
    if (b.action === 'confirm') {
      demand(archive.status === 'ready', 'El ZIP todavia no esta listo', 409);
      demand(archive.outputs.length > 0 && !archive.confirmed_at, 'El respaldo ya fue confirmado o no tiene ZIP', 409);
      let url: URL;
      try { url = new URL(b.drive_url); } catch { demand(false, 'URL de Drive no valida'); }
      demand(url!.protocol === 'https:' && url!.hostname === 'drive.google.com' && url!.pathname !== '/', 'Indica un enlace HTTPS de Google Drive');
      demand(b.backup_complete === true, 'Confirma que subiste TODOS los ZIP y verificaste el respaldo');
      const confirmed = result(await db.from('media_monthly_archives').update({ drive_url: url!.toString(), confirmed_by: user.id, confirmed_at: new Date().toISOString() }).eq('id', archive.id).eq('status', 'ready').is('confirmed_at', null).select('id')) as any[];
      demand(confirmed.length === 1, 'El estado cambio; actualiza la pagina', 409);
      if (task && (await taskMediaBackup(db, b.id)).ready) result(await db.from('tasks').update({ closure_backup_pending: false }).eq('id', b.id));
      return Response.json({ ok: true });
    }
    demand(b.action === 'delete', 'Accion no valida');
    demand(user.role === 'admin', 'Solo administradores pueden eliminar originales', 403);
    demand(archive.status === 'ready' && archive.drive_url && archive.confirmed_at && archive.outputs.length > 0, 'Confirma primero el respaldo completo en Drive', 409);
    demand(b.confirmation === `ELIMINAR ${archive.month}`, `Escribe ELIMINAR ${archive.month}`);
    const claimed = result(await db.from('media_monthly_archives').update({ status: 'delete_queued', deleted_by: user.id }).eq('id', archive.id).eq('status', 'ready').select('id')) as any[];
    demand(claimed.length === 1, 'Otra operacion esta en curso', 409);
    return Response.json({ ok: true });
  } catch (e) { return mediaError(e); }
}
