'use client';
import { refreshedRows } from '@/lib/refreshed-rows';

import { useState, useEffect, useCallback } from 'react';
import type { SocialIdea, SocialAttachment, SocialComment, SocialAnnotation, PostType, IdeaStatus, Responsable, WorkRole } from '@/lib/types';

export function useSocialIdeas(clientId: string | null, month?: string | null) {
  const [ideas, setIdeas] = useState<SocialIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchIdeas = useCallback(async () => {
    if (!clientId) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ client_id: clientId });
      if (month) params.set('month', month);
      const res = await fetch(`/api/social-ideas?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setIdeas(prev => refreshedRows(prev, json.data || []));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setLoading(false);
    }
  }, [clientId, month]);

  useEffect(() => { fetchIdeas(); }, [fetchIdeas]);

  useEffect(() => {
    const sync = (event: Event) => {
      const { type, id, idea } = (event as CustomEvent<{ type: string; id: string; idea?: SocialIdea }>).detail;
      if (type !== 'social') return;
      setIdeas(prev => idea ? prev.map(item => item.id === id ? idea : item) : prev.filter(item => item.id !== id));
    };
    window.addEventListener('calendar-idea-changed', sync);
    return () => window.removeEventListener('calendar-idea-changed', sync);
  }, []);

  const createIdea = useCallback(async (data: {
    title: string;
    description?: string;
    brief?: string;
    eje_contenido?: string;
    copy_text?: string;
    responsable?: Responsable;
    post_type: PostType;
    status?: IdeaStatus;
    publish_date: string;
    author_id?: string;
    assignees?: { id: string; role: WorkRole }[];
  }) => {
    const res = await fetch('/api/social-ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, ...data }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setIdeas(prev => [...prev, json.data].sort((a, b) => a.publish_date.localeCompare(b.publish_date)));
    return json.data as SocialIdea;
  }, [clientId]);

  const updateIdea = useCallback(async (id: string, data: Partial<{
    title: string;
    description: string;
    brief: string;
    eje_contenido: string;
    copy_text: string;
    responsable: Responsable;
    post_type: PostType;
    status: IdeaStatus;
    publish_date: string;
    assignees: { id: string; role: WorkRole }[];
  }>) => {
    const res = await fetch(`/api/social-ideas/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setIdeas(prev => prev.map(i => i.id === id ? json.data : i));
    window.dispatchEvent(new CustomEvent('calendar-idea-changed', { detail: { type: 'social', id, idea: json.data } }));
    return json.data as SocialIdea;
  }, []);

  const patchIdea = useCallback((updated: SocialIdea) => {
    setIdeas(prev => prev.map(i => i.id === updated.id ? updated : i));
    window.dispatchEvent(new CustomEvent('calendar-idea-changed', { detail: { type: 'social', id: updated.id, idea: updated } }));
  }, []);

  const deleteIdea = useCallback(async (id: string) => {
    const res = await fetch(`/api/social-ideas/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setIdeas(prev => prev.filter(i => i.id !== id));
    window.dispatchEvent(new CustomEvent('calendar-idea-changed', { detail: { type: 'social', id } }));
  }, []);

  return { ideas, loading, error, refetch: fetchIdeas, createIdea, updateIdea, deleteIdea, patchIdea };
}

export function useSocialAttachments(ideaId: string | null) {
  const [attachments, setAttachments] = useState<SocialAttachment[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAttachments = useCallback(async () => {
    if (!ideaId) { setAttachments([]); return; }
    setLoading(true);
    try {
      const res = await fetch(`/api/social-attachments?idea_id=${ideaId}`);
      const json = await res.json();
      setAttachments(json.data || []);
    } catch { /* */ } finally {
      setLoading(false);
    }
  }, [ideaId]);

  useEffect(() => { fetchAttachments(); }, [fetchAttachments]);

  const addAttachment = useCallback(async (data: { type: 'image' | 'video' | 'link'; url: string; name?: string; preview_url?: string }) => {
    if (!ideaId) return;
    const res = await fetch('/api/social-attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea_id: ideaId, ...data }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setAttachments(prev => [...prev, json.data]);
    return json.data as SocialAttachment;
  }, [ideaId]);

  const removeAttachment = useCallback(async (id: string) => {
    const res = await fetch(`/api/social-attachments/${id}`, { method: 'DELETE' });
    if (!res.ok) return;
    setAttachments(prev => prev.filter(a => a.id !== id));
  }, []);

  return { attachments, loading, refetch: fetchAttachments, addAttachment, removeAttachment };
}

export function useSocialComments(ideaId: string | null, calendarType: 'social' | 'ads' = 'social') {
  const [comments, setComments] = useState<SocialComment[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchComments = useCallback(async () => {
    if (!ideaId) { setComments([]); return; }
    setLoading(true);
    try {
      const res = await fetch(`/api/social-comments?idea_id=${ideaId}&calendar_type=${calendarType}`);
      const json = await res.json();
      setComments(json.data || []);
    } catch { /* */ } finally {
      setLoading(false);
    }
  }, [ideaId, calendarType]);

  useEffect(() => { fetchComments(); }, [fetchComments]);

  const addComment = useCallback(async (userId: string, content: string, parentId?: string) => {
    if (!ideaId) return;
    const res = await fetch(`/api/social-comments?calendar_type=${calendarType}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea_id: ideaId, user_id: userId, content, parent_id: parentId || null }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setComments(prev => {
      if (parentId) {
        return prev.map(c => c.id === parentId ? { ...c, replies: [...(c.replies || []), json.data] } : c);
      }
      return [...prev, json.data];
    });
    return json.data as SocialComment;
  }, [ideaId, calendarType]);

  const deleteComment = useCallback(async (id: string) => {
    const res = await fetch(`/api/social-comments/${id}?calendar_type=${calendarType}`, { method: 'DELETE' });
    if (!res.ok) throw new Error((await res.json()).error || 'No se pudo eliminar el comentario');
    setComments(prev => prev.filter(c => c.id !== id).map(c => ({
      ...c,
      replies: (c.replies || []).filter(r => r.id !== id),
    })));
  }, [calendarType]);

  const updateComment = useCallback(async (id: string, content: string) => {
    const res = await fetch(`/api/social-comments/${id}?calendar_type=${calendarType}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    const updated = json.data as SocialComment;
    setComments(prev => prev.map(c => {
      if (c.id === id) return { ...c, ...updated };
      if (c.replies) return { ...c, replies: c.replies.map(r => r.id === id ? { ...r, ...updated } : r) };
      return c;
    }));
    return updated;
  }, [calendarType]);

  return { comments, loading, refetch: fetchComments, addComment, deleteComment, updateComment };
}

export function useSocialAnnotations(attachmentId: string | null) {
  const [annotations, setAnnotations] = useState<SocialAnnotation[]>([]);

  const fetchAnnotations = useCallback(async () => {
    if (!attachmentId) { setAnnotations([]); return; }
    try {
      const res = await fetch(`/api/social-annotations?attachment_id=${attachmentId}`);
      const json = await res.json();
      setAnnotations(json.data || []);
    } catch { /* */ }
  }, [attachmentId]);

  useEffect(() => { fetchAnnotations(); }, [fetchAnnotations]);

  const addAnnotation = useCallback(async (commentId: string, x: number, y: number, label?: string) => {
    if (!attachmentId) return;
    const res = await fetch('/api/social-annotations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment_id: commentId, attachment_id: attachmentId, x, y, label: label || '' }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setAnnotations(prev => [...prev, json.data]);
    return json.data as SocialAnnotation;
  }, [attachmentId]);

  return { annotations, refetch: fetchAnnotations, addAnnotation };
}
