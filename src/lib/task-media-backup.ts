import { getAdminClient } from '@/lib/api-security';
import { result } from '@/lib/media-server';

export async function taskMediaBackup(db: ReturnType<typeof getAdminClient>, taskId: string) {
  const versions: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const rows = result(await db.from('media_versions').select('id,status,media_pieces!inner(entity_type,entity_id)').eq('media_pieces.entity_type', 'task').eq('media_pieces.entity_id', taskId).order('id').range(offset, offset + 499)) as any[];
    versions.push(...rows);
    if (rows.length < 500) break;
  }
  const pending = versions.some(v => v.status === 'uploading');
  const originals = versions.filter(v => v.status === 'ready');
  let covered = originals.length === 0;
  if (!covered) {
    for (let offset = 0; ; offset += 100) {
      const archives = result(await db.from('media_monthly_archives').select('manifest,outputs').eq('task_id', taskId).in('status', ['ready', 'delete_queued', 'deleting', 'deleted']).not('confirmed_at', 'is', null).not('confirmed_by', 'is', null).not('drive_url', 'is', null).order('id').range(offset, offset + 99)) as any[];
      covered = archives.some(a => a.outputs.length > 0 && originals.every(v => a.manifest.some((entry: any) => entry.id === v.id && entry.media_pieces.entity_type === 'task' && entry.media_pieces.entity_id === taskId)));
      if (covered || archives.length < 100) break;
    }
  }
  return { pending, covered, ready: !pending && covered, count: originals.length };
}
