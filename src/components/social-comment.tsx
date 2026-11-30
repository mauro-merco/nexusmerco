'use client';
import { ContentSkeleton } from '@/components/content-skeleton';
import { ActivityEventRow, EntityActivity, activityTimestamp, mergeActivity } from '@/components/entity-activity';
import type { ActivityEvent } from '@/lib/activity-config';

import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { SocialComment as SocialCommentType } from '@/lib/types';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { MentionedText, MentionTextarea, type MentionUser } from '@/components/mention';
import { useInternalUsers } from '@/lib/hooks/use-internal-users';
import { useCalendarMentions } from '@/lib/hooks/use-calendar-mentions';
import { CommentReadEye } from '@/components/comment-read';
import { useCommentReads, collectCommentIds, type CommentReader } from '@/lib/hooks/use-comment-reads';
import { Send, Trash2, Loader2, Pencil, Check, X, Reply } from 'lucide-react';

interface SocialCommentProps {
  ideaId: string;
  comments: SocialCommentType[];
  loading?: boolean;
  onAddComment: (userId: string, content: string, parentId?: string) => Promise<SocialCommentType | undefined>;
  onDeleteComment: (id: string) => Promise<void>;
  onUpdateComment: (id: string, content: string) => Promise<SocialCommentType | undefined>;
  currentUserId?: string;
  publicReads?: { readers: Record<string, CommentReader[]>; toggle: (id: string) => void; pending: string | null };
  mentionUsers?: MentionUser[];
  activityEvents?: ActivityEvent[];
  activityError?: string | null;
  calendarType?: 'social' | 'ads';
  activityRefreshKey?: string;
}

function CommentItem({
  comment,
  currentUserId,
  isReply,
  onReply,
  onDelete,
  onEdit,
  editingId,
  editContent,
  setEditContent,
  saveEdit,
  cancelEdit,
  savingEdit,
  users,
  readers,
  onToggleRead,
  readPendingId,
}: {
  comment: SocialCommentType;
  currentUserId?: string;
  isReply?: boolean;
  onReply: (parentId: string) => void;
  onDelete: (id: string) => void;
  onEdit: (comment: SocialCommentType) => void;
  editingId: string | null;
  editContent: string;
  setEditContent: (v: string) => void;
  saveEdit: (id: string) => void;
  cancelEdit: () => void;
  savingEdit: boolean;
  users: MentionUser[];
  readers: Record<string, CommentReader[]>;
  onToggleRead: (id: string) => void;
  readPendingId: string | null;
}) {
  const isOwn = currentUserId === comment.user_id;
  const isEditing = editingId === comment.id;
  const timeAgo = activityTimestamp(comment.created_at);

  return (
    <div className="group">
      <div className="flex items-start gap-3">
        <Avatar className={cn('shrink-0 mt-0.5', isReply ? 'h-7 w-7' : 'h-9 w-9')}>
          <AvatarImage src={comment.user?.avatar_url} />
          <AvatarFallback className={cn('font-semibold', isReply ? 'text-[10px]' : 'text-xs')}>
            {comment.user?.full_name?.charAt(0) || '?'}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
            <span className={cn('font-semibold', isReply ? 'text-xs' : 'text-sm')}>{comment.user?.full_name || 'Usuario'}</span>
            <span className="text-[11px] text-muted-foreground">{timeAgo}</span>
          </div>
          {isEditing ? (
            <div className="mt-1.5 space-y-1.5">
              <MentionTextarea
                value={editContent}
                onChange={setEditContent}
                users={users}
                placeholder="Editá tu comentario..."
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(comment.id); } if (e.key === 'Escape') cancelEdit(); }}
                rows={2}
              />
              <div className="flex gap-1.5">
                <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={() => saveEdit(comment.id)} disabled={savingEdit || !editContent.trim()}>
                  {savingEdit ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                </Button>
                <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={cancelEdit}>
                  <X className="h-3 w-3" />
                </Button>
              </div>
            </div>
          ) : (
            <MentionedText text={comment.content} className={cn('text-foreground/80 mt-1 leading-relaxed [overflow-wrap:anywhere]', isReply ? 'text-sm' : 'text-sm')} />
          )}

          {!isEditing && (
            <div className="flex flex-wrap items-center gap-1 mt-1.5">
              <CommentReadEye
                readers={readers[comment.id]}
                currentUserId={currentUserId}
                onToggle={() => onToggleRead(comment.id)}
                pending={readPendingId === comment.id}
              />
              <div className="tm-work-comment-actions flex items-center gap-1 md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                {!isReply && (
                  <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                    onClick={() => onReply(comment.id)}>
                    <Reply className="h-3 w-3" /> Responder
                  </Button>
                )}
                {isOwn && (
                  <>
                    <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                      onClick={() => onEdit(comment)}>
                      <Pencil className="h-3 w-3" /> Editar
                    </Button>
                    <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-red-400 hover:text-red-600 gap-1"
                      onClick={() => onDelete(comment.id)}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Replies */}
      {comment.replies && comment.replies.length > 0 && (
        <div className="ml-12 mt-2 space-y-3 border-l-2 border-border/30 pl-4">
          {[...comment.replies].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map(reply => (
            <CommentItem
              key={reply.id}
              comment={reply}
              currentUserId={currentUserId}
              isReply
              onReply={onReply}
              onDelete={onDelete}
              onEdit={onEdit}
              editingId={editingId}
              editContent={editContent}
              setEditContent={setEditContent}
              saveEdit={saveEdit}
              cancelEdit={cancelEdit}
              savingEdit={savingEdit}
              users={users}
              readers={readers}
              onToggleRead={onToggleRead}
              readPendingId={readPendingId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function SocialComment({ ideaId, comments, loading = false, onAddComment, onDeleteComment, onUpdateComment, currentUserId, publicReads, mentionUsers: providedUsers, activityEvents, activityError, calendarType = 'social', activityRefreshKey }: SocialCommentProps) {
  const [error, setError] = useState<string | null>(null);
  const [newComment, setNewComment] = useState('');
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const internalUsers = useInternalUsers(!publicReads);
  const clientMentions = useCalendarMentions(!publicReads ? new URLSearchParams({ idea_id: ideaId }).toString() : null);
  const mentionUsers = providedUsers || [...new Map([...internalUsers, ...clientMentions.users].map(u => [u.id, u])).values()];

  const commentIds = useMemo(() => collectCommentIds(comments), [comments]);
  const internalReads = useCommentReads(calendarType === 'ads' ? 'ads_comment' : 'social_comment', commentIds, currentUserId ? { id: currentUserId, name: '' } : null, !publicReads);
  const reads = publicReads || internalReads;

  const handleSend = async () => {
    if (!newComment.trim() || !currentUserId || sending) return;
    setError(null);
    setSending(true);
    try {
      await onAddComment(currentUserId, newComment.trim(), replyTo || undefined);
      setNewComment('');
      setReplyTo(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo enviar'); } finally {
      setSending(false);
    }
  };

  const startEdit = (comment: SocialCommentType) => {
    setEditingId(comment.id);
    setEditContent(comment.content);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditContent('');
  };

  const saveEdit = async (id: string) => {
    if (!editContent.trim() || savingEdit) return;
    setError(null);
    setSavingEdit(true);
    try {
      await onUpdateComment(id, editContent.trim());
      setEditingId(null);
      setEditContent('');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); } finally {
      setSavingEdit(false);
    }
  };

  const replyComment = replyTo ? comments.find(c => c.id === replyTo) : null;
  const renderComment = (comment: SocialCommentType) => (
    <CommentItem comment={comment} currentUserId={currentUserId} onReply={setReplyTo}
      onDelete={async id => { try { setError(null); await onDeleteComment(id); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo eliminar'); } }}
      onEdit={startEdit} editingId={editingId} editContent={editContent} setEditContent={setEditContent}
      saveEdit={saveEdit} cancelEdit={cancelEdit} savingEdit={savingEdit} users={mentionUsers}
      readers={reads.readers} onToggleRead={reads.toggle} readPendingId={reads.pending} />
  );

  return (
    <div className="tm-work-comments flex h-full min-h-0 min-w-0 flex-col gap-4">
      <div className="tm-work-comment-list no-scrollbar min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [overflow-wrap:anywhere]">
        {loading && comments.length === 0 && <ContentSkeleton variant="comments" label="Cargando actividad" />}
        {activityError && <p role="alert" className="text-xs text-destructive">{activityError}</p>}
        <div className="space-y-4">
          {publicReads ? mergeActivity(comments, activityEvents || []).map(item => <div key={item.id}>{item.event ? <ActivityEventRow event={item.event} /> : item.comment && renderComment(item.comment)}</div>)
            : <EntityActivity type={calendarType === 'ads' ? 'ads_idea' : 'social_idea'} entityId={ideaId} refreshKey={activityRefreshKey} comments={comments}>{renderComment}</EntityActivity>}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {clientMentions.error && <p role="alert" className="text-xs text-destructive">{clientMentions.error}</p>}
      {currentUserId && (
        <div className="shrink-0 space-y-2 border-t border-border/30 pt-3">
          {replyComment && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-1.5">
              <Reply className="h-3 w-3" />
              <span>Respondiendo a <strong>{replyComment.user?.full_name || 'Usuario'}</strong></span>
              <button onClick={() => setReplyTo(null)} className="ml-auto hover:text-foreground">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <MentionTextarea
              value={newComment}
              onChange={setNewComment}
              users={mentionUsers}
              placeholder={replyTo ? 'Escribí tu respuesta...' : 'Escribí un comentario...'}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
              rows={1}
              disabled={sending}
            />
            <Button
              size="sm"
              onClick={handleSend}
              disabled={!newComment.trim() || sending}
              className="h-9 w-9 p-0"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

