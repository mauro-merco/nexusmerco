import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActivityArea, ActivityEvent } from './activity-config';

type Db = SupabaseClient<any, any, any, any, any>;

// Callers must authorize these entity IDs before reading their history.
export async function readEntityActivity(db: Db, clientId: string, entityType: string, ids: string[], publicView = false): Promise<ActivityEvent[]> {
  if (!ids.length) return [];
  let query = db.from('activity_events').select('*').eq('client_id', clientId)
    .eq('entity_type', entityType).in('entity_id', ids).neq('action', 'commented').order('created_at', { ascending: false }).order('id', { ascending: false });
    if (publicView) query = query.in('action', ['created', 'updated', 'status_changed', 'completed', 'approved', 'rejected', 'date_moved', 'material_provided']);
  const events: ActivityEvent[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await query.range(offset, offset + 499);
    if (error) throw new Error('No se pudo cargar la actividad. El administrador debe revisar la tabla activity_events y la migracion 00073.');
    events.push(...(data || []) as ActivityEvent[]);
    if ((data || []).length < 500) break;
  }
  const actorIds = [...new Set(events.map(e => e.actor_id).filter(Boolean))] as string[];
  const { data: actors, error: actorError } = actorIds.length
    ? await db.from('users').select('id, full_name, avatar_url').in('id', actorIds)
    : { data: [], error: null };
  if (actorError) throw new Error('No se pudieron cargar los autores de la actividad.');
  const map = new Map((actors || []).map(a => [a.id, { id: a.id, full_name: a.full_name, avatar_url: a.avatar_url, email: null }]));
  return events.map(e => ({ ...e, ...(publicView ? { detail: null } : {}), actor: e.actor_id ? map.get(e.actor_id) || null : null }));
}

export interface ActivityLogInput {
  clientId?: string | null;
  area: ActivityArea;
  entityType: string;
  entityId?: string | null;
  entityTitle?: string | null;
  action: string;
  detail?: string | null;
  fromValue?: string | null;
  toValue?: string | null;
  actorId?: string | null;
  createdAt?: string;
  mediaPieceId?: string;
  mediaVersionId?: string;
}

/**
 * Best-effort append to the activity log. Never throws: history must not break
 * the mutation that triggered it.
 */
export async function logActivity(db: Db, input: ActivityLogInput | ActivityLogInput[]): Promise<void> {
  const list = (Array.isArray(input) ? input : [input]).filter((e) => e && e.action);
  if (list.length === 0) return;
  const rows = list.map((e) => ({
    client_id: e.clientId || null,
    area: e.area,
    entity_type: e.entityType,
    entity_id: e.entityId || null,
    entity_title: e.entityTitle || null,
    action: e.action,
    detail: e.detail || null,
    from_value: e.fromValue || null,
    to_value: e.toValue || null,
    actor_id: e.actorId || null,
    ...(e.mediaPieceId ? { media_piece_id: e.mediaPieceId } : {}),
    ...(e.mediaVersionId ? { media_version_id: e.mediaVersionId } : {}),
    ...(e.createdAt ? { created_at: e.createdAt } : {}),
  }));
  try {
    const { error } = await db.from('activity_events').insert(rows);
    if (error) console.error('logActivity error:', error.message);
  } catch (e) {
    console.error('logActivity failed:', e);
  }
}
