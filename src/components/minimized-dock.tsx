'use client';

import { useMinimizedStore, type MinimizedItem } from '@/store/minimized-store';
import { useTasks } from '@/lib/hooks/use-tasks';
import { useSocialIdeas } from '@/lib/hooks/use-social-ideas';
import { useAdsIdeas } from '@/lib/hooks/use-ads-ideas';
import { TaskDetailModal } from '@/components/task-detail-modal';
import { SocialIdeaModal } from '@/components/social-idea-modal';
import { DocumentModal } from '@/components/document-modal';
import { useState } from 'react';
import { X, CheckSquare, Lightbulb, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ideaName } from '@/lib/social-config';
import type { Task, SocialIdea } from '@/lib/types';

interface MinimizedDockProps {
  items?: MinimizedItem[];
  onRestore?: (item: MinimizedItem) => void;
}

export function MinimizedDock(props: MinimizedDockProps) {
  if (props.onRestore) return <DockBar items={props.items || []} onRestore={props.onRestore} />;
  return <DashboardMinimizedDock />;
}

function DockBar({ items, onRestore }: { items: MinimizedItem[]; onRestore: (item: MinimizedItem) => void }) {
  const remove = useMinimizedStore(state => state.remove);
  if (!items.length) return null;
  return (
    <div role="region" aria-label="Ventanas minimizadas" className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-2xl border bg-background/95 px-2 py-1 shadow-lg backdrop-blur">
      {items.map(item => (
        <div key={`${item.type}-${item.id}`} className="flex max-w-[220px] shrink-0 items-center gap-2 rounded-xl px-2 py-1 hover:bg-muted/60">
          <button type="button" onClick={() => onRestore(item)} title={item.title} className="flex min-w-0 items-center gap-2 text-left">
            <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', item.type === 'task' ? 'bg-blue-500/15 text-blue-600' : item.type === 'doc' ? 'bg-violet-500/15 text-violet-600' : 'bg-pink-500/15 text-pink-600')}>
              {item.type === 'task' ? <CheckSquare className="h-3.5 w-3.5" /> : item.type === 'doc' ? <FileText className="h-3.5 w-3.5" /> : <Lightbulb className="h-3.5 w-3.5" />}
            </span>
            <span className="min-w-0"><span className="block truncate text-xs font-medium">{item.title}</span>{item.subtitle && <span className="block truncate text-[10px] text-muted-foreground">{item.subtitle}</span>}</span>
          </button>
          <button type="button" onClick={() => remove(item.id)} aria-label={`Cerrar ${item.title}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-background"><X className="h-3 w-3" /></button>
        </div>
      ))}
    </div>
  );
}

function DashboardMinimizedDock() {
  const { items: savedItems, remove, minimize } = useMinimizedStore();
  const items = savedItems.filter(item => !item.publicContext);
  const { tasks, updateTask, deleteTask } = useTasks(null);
  const { ideas: socialIdeas, updateIdea: updateSocialIdea, deleteIdea: deleteSocialIdea } = useSocialIdeas(null, null);
  const { ideas: adsIdeas, updateIdea: updateAdsIdea, deleteIdea: deleteAdsIdea } = useAdsIdeas(null, null);

  const [openTask, setOpenTask] = useState<Task | null>(null);
  const [openIdea, setOpenIdea] = useState<{ idea: SocialIdea; type: 'social' | 'ads' } | null>(null);

  const [openDocId, setOpenDocId] = useState<string | null>(null);

  if (items.length === 0 && !openTask && !openIdea && !openDocId) return null;

  const handleRestore = (item: (typeof items)[number]) => {
    if (item.type === 'task') {
      const t = (item as any).task || tasks.find((x) => x.id === item.id);
      if (t) {
        remove(item.id);
        setOpenTask(null);
        setTimeout(() => setOpenTask(JSON.parse(JSON.stringify(t)) as Task), 10);
        return;
      } else {
        remove(item.id);
        return;
      }
    }
    if (item.type === 'doc') {
      remove(item.id);
      setOpenDocId(null);
      setTimeout(() => setOpenDocId(item.id), 10);
      return;
    }
    if (item.type === 'idea') {
      const i = (item as any).idea || (item.ideaCalendarType === 'ads' ? adsIdeas : socialIdeas).find((x) => x.id === item.id);
      if (i) {
        remove(item.id);
        setOpenIdea(null);
        setTimeout(() => setOpenIdea({ idea: JSON.parse(JSON.stringify(i)) as SocialIdea, type: item.ideaCalendarType || 'social' }), 10);
        return;
      } else {
        remove(item.id);
        return;
      }
    }
    remove(item.id);
  };

  return (
    <>
      <DockBar items={items} onRestore={handleRestore} />

      {openTask && (
        <TaskDetailModal
          key={`task-${openTask.id}`}
          task={openTask}
          open
          onOpenChange={(o) => { if (!o) { const t = openTask; setOpenTask(null); minimize({ id: t.id, type: 'task', title: t.title, subtitle: (t as any).client?.name || undefined, clientId: (t as any).client_id, task: JSON.parse(JSON.stringify(t)) } as any); } }}
          onTaskUpdated={(t: any) => { void updateTask(t.id, t); setOpenTask(JSON.parse(JSON.stringify(t))); }}
          onTaskDeleted={() => { const id = openTask.id; setOpenTask(null); void deleteTask(id); remove(id); }}
          users={[]}
        />
      )}
      {openIdea && (
        <SocialIdeaModal
          key={`idea-${openIdea.idea.id}`}
          idea={openIdea.idea}
          open
          onOpenChange={(o) => { if (!o) { const cur = openIdea; setOpenIdea(null); minimize({ id: cur.idea.id, type: 'idea', title: ideaName(cur.idea), subtitle: (cur.idea as any).client?.name || undefined, clientId: (cur.idea as any).client_id || null, routeContext: cur.type === 'ads' ? 'ads' : 'social', ideaCalendarType: cur.type, idea: JSON.parse(JSON.stringify(cur.idea)) } as any); } }}
          onIdeaUpdated={(i: any) => {
            if (openIdea.type === 'ads') void updateAdsIdea(i.id, i);
            else void updateSocialIdea(i.id, i);
            setOpenIdea({ idea: JSON.parse(JSON.stringify(i)), type: openIdea.type });
          }}
          onIdeaDeleted={() => {
            const id = openIdea.idea.id;
            if (openIdea.type === 'ads') void deleteAdsIdea(id);
            else void deleteSocialIdea(id);
            setOpenIdea(null);
            remove(id);
          }}
          users={[]}
          calendarType={openIdea.type}
        />
      )}
      {openDocId && (
        <DocumentModal
          key={`doc-${openDocId}`}
          documentId={openDocId}
          onOpenChange={(o) => { if (!o) setOpenDocId(null); }}
          onDeleted={(id) => { setOpenDocId(null); remove(id); }}
        />
      )}
    </>
  );
}
