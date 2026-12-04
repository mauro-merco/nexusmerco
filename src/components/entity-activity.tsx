'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ActivityEvent } from '@/lib/activity-config';
import { activityActionLabel, legacyCommentActivity } from '@/lib/activity-config';
import { TASK_STATUS_CONFIG, taskStatusConfig } from '@/lib/task-config';
import { STATUS_CONFIG } from '@/lib/social-config';
import { ArrowRightLeft } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { PublicMediaReview } from '@/components/public-media-review';
import { ReviewGuestAvatar } from '@/components/review-guest-avatar';

export function activityTimestamp(value: string) {
  return new Date(value).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

export function activitySentence(event: ActivityEvent) {
  if (event.action === 'media_commented') return `comentó en ${event.detail || 'un archivo'}`;
  const config = event.entity_type === 'task' || event.area === 'task' ? TASK_STATUS_CONFIG : STATUS_CONFIG;
  const status = event.to_value ? (config as Record<string, { label: string }>)[event.to_value]?.label || event.to_value : '';
  if (event.action === 'status_changed') return `cambió el estado a ${status}`;
  if (event.action === 'date_moved' || (event.action === 'updated' && /^\d{4}-\d{2}-\d{2}$/.test(event.to_value || ''))) return `movió la fecha a ${event.to_value}`;
  const entity = event.entity_type === 'task' ? 'la tarea' : 'la idea';
  if (event.action === 'created') return `creó ${entity}`;
  if (event.action === 'deleted') return `eliminó ${entity}`;
  if (event.action === 'updated' && !event.detail) return `editó ${entity}`;
  if (event.action === 'completed' && !event.detail) return `completó ${entity}`;
  if ((event.action === 'updated' || event.action === 'completed') && event.detail && /^(Editó|Actualizó|Publicó|Cerró) /.test(event.detail)) return event.detail.charAt(0).toLowerCase() + event.detail.slice(1);
  const label = activityActionLabel(event.action);
  return `${label.charAt(0).toLowerCase()}${label.slice(1)}${event.detail && event.detail !== label ? `: ${event.detail}` : ''}`;
}

export function activityDestinationStatus(event: ActivityEvent) {
  if (!['status_changed', 'completed', 'legacy_status_change'].includes(event.action) || !event.to_value) return null;
  if (event.entity_type === 'task' || event.area === 'task') {
    if (!Object.hasOwn(TASK_STATUS_CONFIG, event.to_value)) return null;
    const status = taskStatusConfig(event.to_value as keyof typeof TASK_STATUS_CONFIG);
    return { label: status.label, icon: status.icon, classes: `${status.bgColorClass} ${status.colorClass} border-current/20` };
  }
  if (!['social_idea', 'ads_idea'].includes(event.entity_type) && !['social', 'ads'].includes(event.area)) return null;
  if (!Object.hasOwn(STATUS_CONFIG, event.to_value)) return null;
  const status = STATUS_CONFIG[event.to_value as keyof typeof STATUS_CONFIG];
  return { label: status.label, icon: ArrowRightLeft, classes: status.colorClass };
}

export function ActivityEventRow({ event }: { event: ActivityEvent }) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const name = event.actor?.full_name || event.actor_label || 'Usuario';
  const status = activityDestinationStatus(event);
  const StatusIcon = status?.icon;
  return <div className={`flex min-w-0 gap-3 rounded-xl border p-3 [overflow-wrap:anywhere] ${status?.classes || 'border-border bg-muted/35'}`}>
    {event.actor_avatar_seed && !event.actor_id ? <ReviewGuestAvatar seed={event.actor_avatar_seed} /> : <Avatar className="h-7 w-7 shrink-0"><AvatarImage src={event.actor?.avatar_url || undefined} /><AvatarFallback className="text-xs">{name.charAt(0)}</AvatarFallback></Avatar>}
    <div className="min-w-0 flex-1"><p className="text-sm text-foreground"><strong>{name}</strong> {status && event.action === 'status_changed' ? <>cambió el estado a{' '}</> : activitySentence(event)}{status && StatusIcon && <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${status.classes} ${event.action === 'status_changed' ? '' : 'ml-2'}`}><StatusIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{status.label}</span>}</p>
      <time dateTime={event.created_at} className="text-[11px] text-muted-foreground">{activityTimestamp(event.created_at)}</time>
      {event.actor_label && !event.actor_id && <span className="ml-2 text-[11px] text-muted-foreground">Invitado no verificado</span>}
      {event.media_piece_id && event.entity_id && ['task', 'social_idea', 'ads_idea'].includes(event.entity_type) && <><button type="button" className="ml-3 text-xs font-semibold text-primary underline" onClick={() => setReviewOpen(true)}>Ver</button><Dialog open={reviewOpen} onOpenChange={open => { setReviewOpen(open); if (!open) window.dispatchEvent(new Event('calendar-comments-changed')); }}><DialogContent className="h-dvh max-h-dvh w-screen max-w-none overflow-y-auto rounded-none p-0 pt-10 sm:max-w-none"><DialogTitle className="sr-only">Revision de la pieza</DialogTitle><DialogDescription className="sr-only">Version y punto del comentario seleccionado</DialogDescription>{reviewOpen && <PublicMediaReview internal={{ type: event.entity_type as 'task' | 'social_idea' | 'ads_idea', id: event.entity_id, piece: event.media_piece_id }} initialVersion={event.media_version_id || undefined} initialAnnotation={event.media_annotation_id || undefined} />}</DialogContent></Dialog></>}
    </div>
  </div>;
}

export function mergeActivity<T extends { id: string; created_at: string }>(comments: T[], events: ActivityEvent[]) {
  const rows = comments.flatMap(comment => {
    const legacy = comment as T & { action_type?: string; user_id: string; content: string };
    if (legacy.action_type === 'status_change' || legacy.action_type === 'date_move') {
      const event = legacyCommentActivity(legacy, events);
      return event ? [{ id: event.id, created_at: event.created_at, comment: null as T | null, event: event as ActivityEvent | null }] : [];
    }
    return [{ id: `comment-${comment.id}`, created_at: comment.created_at, comment: comment as T | null, event: null as ActivityEvent | null }];
  });
  return [...rows,
    ...events.filter(e => e.action !== 'commented').map(event => ({ id: `event-${event.id}`, created_at: event.created_at, comment: null as T | null, event }))]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || a.id.localeCompare(b.id));
}

export function EntityActivity<T extends { id: string; created_at: string }>({ type, entityId, refreshKey, comments, children }: {
  type: 'task' | 'social_idea' | 'ads_idea'; entityId: string; refreshKey?: string; comments: T[]; children: (comment: T) => ReactNode;
}) {
  const [state, setState] = useState<{ key: string; events: ActivityEvent[]; error: string | null }>({ key: '', events: [], error: null });
  const key = `${type}:${entityId}`;
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/entity-activity?${new URLSearchParams({ type, id: entityId })}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'No se pudo cargar la actividad');
        if (active) setState({ key, events: json.data, error: null });
      } catch (error) { if (active) setState(previous => ({ key, events: previous.key === key ? previous.events : [], error: error instanceof Error ? error.message : 'No se pudo cargar la actividad' })); }
    }
    void load();
    const timer = setInterval(load, 15000);
    window.addEventListener('calendar-comments-changed', load);
    return () => { active = false; clearInterval(timer); window.removeEventListener('calendar-comments-changed', load); };
  }, [type, entityId, key, refreshKey]);
  return <>{state.key === key && state.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
    {state.key !== key && <p className="text-xs text-muted-foreground">Cargando actividad...</p>}
    {state.key === key && !state.error && comments.length === 0 && state.events.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Todavía no hay actividad.</p>}
    {mergeActivity(comments, state.key === key ? state.events : []).map(item => <div key={item.id}>{item.event ? <ActivityEventRow event={item.event} /> : item.comment && children(item.comment)}</div>)}
  </>;
}
