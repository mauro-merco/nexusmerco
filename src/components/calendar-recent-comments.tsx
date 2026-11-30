'use client';
import { ContentSkeleton } from '@/components/content-skeleton';
import { ActivityEventRow } from '@/components/entity-activity';

import { useState } from 'react';
import { MessageSquare, ArrowUpRight, ChevronDown } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { MarkdownBody } from '@/lib/markdown';
import { MentionedText } from '@/components/mention';
import { timeAgo } from '@/components/calendar-comments';
import { useCalendarComments, type CalendarComment } from '@/lib/hooks/use-calendar-comments';
import { STATUS_CONFIG } from '@/lib/social-config';
import type { SocialIdea } from '@/lib/types';
import { cn } from '@/lib/utils';

interface CalendarRecentCommentsProps {
  clientId: string | null;
  calendarType: 'social' | 'ads';
  month: string | null;
  ideas?: SocialIdea[];
  shareToken?: string;
  guestEmail?: string;
  viewerAuthToken?: string;
  onOpenIdea?: (ideaId: string) => void;
  className?: string;
}

type FlatComment = CalendarComment & { ideaMeta: CalendarComment['idea']; ideaStatus?: SocialIdea['status'] };

export function CalendarRecentComments({
  clientId,
  calendarType,
  month,
  ideas = [],
  shareToken,
  guestEmail,
  viewerAuthToken,
  onOpenIdea,
  className,
}: CalendarRecentCommentsProps) {
  const { comments, loading, error } = useCalendarComments({ clientId, calendarType, month, shareToken, guestEmail, viewerAuthToken });
  const [expanded, setExpanded] = useState(false);
  const ideaById = new Map(ideas.map(i => [i.id, i]));
  const all = comments
    .flatMap(c => [c, ...c.replies.map(r => ({ ...r, scope: c.scope, idea: c.idea, replies: [] }))] as FlatComment[])
    .map(c => ({ ...c, ideaMeta: c.idea, ideaStatus: c.idea?.id ? ideaById.get(c.idea.id)?.status : undefined }))
    .filter(c => c.scope === 'idea' && c.ideaMeta)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const latest = expanded ? all : all.slice(0, 6);
  const hasMore = all.length > 6;

  return (
    <section className={cn('rounded-2xl border border-border bg-card p-4', className)}>
      <header className="mb-3 flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Actividad reciente</h3>
        {all.length > 0 && (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {all.length}
          </span>
        )}
      </header>

      {error && <p role="alert" className="mb-2 text-xs text-destructive">{error}</p>}
      {loading ? (
        <ContentSkeleton variant="comments" label="Cargando comentarios" />
      ) : latest.length === 0 ? (
        <p className="py-4 text-xs text-muted-foreground">Todavía no hay actividad en ideas este mes.</p>
      ) : (
        <div className={cn('space-y-2.5', expanded && 'max-h-[60vh] overflow-y-auto pr-1 sidebar-scroll')}>
          {latest.map(comment => {
            if (comment.activity) return <div key={comment.id}><ActivityEventRow event={comment.activity} /><button type="button" className="mt-1 text-xs text-primary" onClick={() => comment.ideaMeta?.id && onOpenIdea?.(comment.ideaMeta.id)}>Ver {comment.ideaMeta?.title || 'idea'}</button></div>;
            const statusCfg = comment.ideaStatus ? STATUS_CONFIG[comment.ideaStatus] : null;
            const author = comment.user?.full_name || comment.user?.email || 'Cliente';
            return (
              <button
                key={comment.id}
                type="button"
                onClick={() => comment.ideaMeta?.id && onOpenIdea?.(comment.ideaMeta.id)}
                className={cn(
                  'group w-full rounded-xl border bg-background/55 p-2.5 text-left transition-colors hover:bg-muted/45',
                  statusCfg?.colorClass || 'border-border',
                )}
              >
                <div className="mb-1.5 flex items-start gap-2">
                  <Avatar className="mt-0.5 h-6 w-6 shrink-0">
                    <AvatarImage src={comment.user?.avatar_url || undefined} />
                    <AvatarFallback className="text-[9px]">{author.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold">{author}</p>
                      <span className="text-[10px] text-muted-foreground">{timeAgo(comment.created_at)}</span>
                    </div>
                    <p className="truncate text-[10px] text-muted-foreground">en {comment.ideaMeta?.title || 'idea'}</p>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <div className="line-clamp-2 text-xs leading-snug text-foreground/85">
                  <MarkdownBody text={comment.content} renderMention={name => <MentionedText text={`@${name}`} className="font-medium" />} />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {!loading && hasMore && (
        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl border border-border bg-background/55 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/45 hover:text-foreground"
        >
          {expanded ? 'Ver menos' : `Ver todos (${all.length})`}
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')} />
        </button>
      )}
    </section>
  );
}
