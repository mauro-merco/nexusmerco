export type ActivityArea = 'task' | 'social' | 'ads' | 'general';

export interface ActivityActor {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  email: string | null;
}

export interface ActivityEvent {
  id: string;
  client_id: string | null;
  area: ActivityArea;
  entity_type: string;
  entity_id: string | null;
  entity_title: string | null;
  action: string;
  detail: string | null;
  from_value: string | null;
  to_value: string | null;
  actor_id: string | null;
  actor_label?: string | null;
  actor_avatar_seed?: string | null;
  media_piece_id?: string | null;
  media_version_id?: string | null;
  media_annotation_id?: string | null;
  created_at: string;
  actor?: ActivityActor | null;
  client?: { id: string; name: string } | null;
}

export const ACTIVITY_AREAS: ActivityArea[] = ['task', 'social', 'ads', 'general'];

export const ACTIVITY_AREA_CONFIG: Record<ActivityArea, { label: string; colorClass: string }> = {
  task: { label: 'Tareas', colorClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30' },
  social: { label: 'Redes', colorClass: 'bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 border-fuchsia-500/30' },
  ads: { label: 'ADS', colorClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30' },
  general: { label: 'General', colorClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' },
};

/**
 * Human description of an action. Some actions (assignments, status changes)
 * carry the relevant value in detail / from_value / to_value, so the component
 * composes the final sentence with those when present.
 */
export const ACTIVITY_ACTION_LABEL: Record<string, string> = {
  created: 'Creó',
  updated: 'Editó',
  deleted: 'Eliminó',
  status_changed: 'Cambió el estado',
  completed: 'Completó',
  commented: 'Comentó',
  media_commented: 'Comentó en',
  assignee_added: 'Asignó',
  assignee_removed: 'Quitó',
  material_requested: 'Pidió material del cliente',
  material_provided: 'Marcó el material como brindado',
  material_added: 'Agregó material',
  material_removed: 'Quitó material',
  problem_reported: 'Reportó un problema',
  approved: 'Aprobó',
  rejected: 'Rechazó',
  date_moved: 'Movió la fecha',
  moved_to_ads: 'Movió la idea a ADS',
  legacy_status_change: 'Cambió el estado',
  legacy_date_move: 'Movió la fecha',
};

export function activityActionLabel(action: string): string {
  return ACTIVITY_ACTION_LABEL[action] || action;
}

export function legacyCommentActivity(comment: { id: string; created_at: string; user_id: string; content: string; action_type?: string; user?: { id: string; full_name?: string | null; avatar_url?: string | null } | null }, events: ActivityEvent[]): ActivityEvent | null {
  if (comment.action_type !== 'status_change' && comment.action_type !== 'date_move') return null;
  const status = comment.action_type === 'status_change';
  const duplicate = events.some(e => e.actor_id === comment.user_id &&
    (status ? e.action === 'status_changed' : e.action === 'date_moved' || (e.action === 'updated' && /^\d{4}-\d{2}-\d{2}$/.test(e.to_value || ''))) &&
    Math.abs(new Date(e.created_at).getTime() - new Date(comment.created_at).getTime()) < 10000);
  if (duplicate) return null;
  return { id: `legacy-${comment.id}`, client_id: null, area: 'social', entity_type: 'social_idea', entity_id: null, entity_title: null,
    action: status ? 'legacy_status_change' : 'legacy_date_move', detail: comment.content || null, from_value: null, to_value: null,
    actor_id: comment.user_id, created_at: comment.created_at,
    actor: comment.user ? { id: comment.user.id, full_name: comment.user.full_name || null, avatar_url: comment.user.avatar_url || null, email: null } : null };
}
