'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ClientPortalSkeleton } from '@/components/client-portal-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { POST_TYPE_CONFIG, STATUS_CONFIG } from '@/lib/social-config';
import { portalCategory, type PortalIdea } from '@/lib/calendar-portal';
import { AlertCircle, ArrowUpRight, Bell, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, CheckCheck, Clock, FolderOpen, LayoutDashboard, Layers3 } from 'lucide-react';

type Notification = { id: string; calendar_type: 'social' | 'ads'; month: string; idea_id: string | null; kind: string; content: string; actor_name: string; read_at: string | null; created_at: string };
type PortalFilter = 'all' | 'attention' | 'resolved' | 'active' | 'material';
type PortalData = { client: { name: string; social_calendar_enabled: boolean }; restricted_month: string | null; ideas: PortalIdea[]; next_offset: number | null; months: { month: string; social: number; ads: number; statuses: Record<string, number> }[]; notifications: Notification[] };

export function CalendarClientPortal({ token, authToken, overview, selectedMonth, refreshKey, showPortalNavigation = false, onOpen, onSelectMonth }: { token: string; authToken: string; overview: boolean; selectedMonth?: string; refreshKey?: number; showPortalNavigation?: boolean; onOpen: (month: string, type: 'social' | 'ads', idea?: string) => void; onSelectMonth: (month: string) => void }) {
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [showFeed, setShowFeed] = useState(false);
  const [category, setCategory] = useState<PortalFilter>('all');
  const [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(24);
  const [loading, setLoading] = useState(true);
  useEffect(() => { setData(null); }, [token]);
  useEffect(() => {
    let active = true;
    let running = false;
    let hasLoaded = false;
    setError('');
    async function load() {
      if (running) return;
      running = true;
      setLoading(true);
      try {
        const res = await fetch(`/api/calendar-links/${token}/portal`, { headers: { Authorization: `Bearer ${authToken}` } });
        let json: PortalData & { error?: string } = await res.json();
        if (!res.ok) throw new Error(json.error || 'No se pudo cargar el portal');
        if (!active) return;
        // Publish first-load pages without replacing a complete snapshot during refresh.
        const firstPage = json;
        if (!hasLoaded) setData(current => {
          if (current) return current;
          return firstPage;
        });
        const progressive = !hasLoaded;
        while (json.next_offset !== null) {
          const page = await fetch(`/api/calendar-links/${token}/portal?offset=${json.next_offset}`, { headers: { Authorization: `Bearer ${authToken}` } });
          const next = await page.json();
          if (!page.ok) throw new Error(next.error || 'No se pudieron cargar todas las ideas');
          if (!active) return;
          json = { ...json, ideas: [...json.ideas, ...next.ideas], next_offset: next.next_offset };
          const snapshot = json;
          if (progressive) setData(current => current && current.next_offset !== null ? snapshot : current);
        }
        if (active) { setData(json); setError(''); hasLoaded = true; }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'No se pudo cargar el portal'); }
      finally { running = false; if (active) setLoading(false); }
    }
    void load();
    const timer = setInterval(load, 20000);
    return () => { active = false; clearInterval(timer); };
  }, [token, authToken, retry, refreshKey]);
  async function markRead(item: Notification) {
    setPending(item.id);
    try {
      const res = await fetch(`/api/calendar-links/${token}/portal`, { method: 'PUT', headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setData(current => current ? { ...current, notifications: current.notifications.map(n => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n) } : current);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo marcar como leida'); }
    finally { setPending(null); }
  }
  const availableMonths = data?.months.map(row => row.month).sort() || [];
  const activeMonth = data?.restricted_month || selectedMonth || '';
  const monthLabel = activeMonth ? new Date(`${activeMonth}-01T12:00:00`).toLocaleDateString('es', { month: 'long', year: 'numeric' }) : '';
  const scoped = (data?.ideas || []).filter(idea => idea.publish_date.startsWith(`${activeMonth}-`));
  const callouts = [
    { key: 'material', title: `Para ${monthLabel} se necesita material en estos contenidos`, items: scoped.filter(idea => idea.needs_client_material), icon: FolderOpen, color: 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100' },
    { key: 'waiting', title: 'Aún hay contenidos en espera del cliente', items: scoped.filter(idea => idea.status === 'espera_cliente'), icon: Clock, color: 'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-100' },
    { key: 'changes', title: 'Estos contenidos necesitan modificaciones', items: scoped.filter(idea => idea.status === 'necesita_modificaciones'), icon: AlertCircle, color: 'border-orange-200 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-100' },
  ];
  const counts = { all: scoped.length, attention: scoped.filter(i => portalCategory(i) === 'attention').length, resolved: scoped.filter(i => portalCategory(i) === 'resolved').length, active: scoped.filter(i => portalCategory(i) === 'active').length, material: scoped.filter(i => i.needs_client_material).length };
  const categories = [{ key: 'all', label: 'Todas las ideas', icon: Layers3 }, { key: 'attention', label: 'Atención', icon: AlertCircle }, { key: 'resolved', label: 'Resuelto', icon: CheckCheck }, { key: 'active', label: 'En producción / activas', icon: CalendarDays }, { key: 'material', label: 'Falta material', icon: FolderOpen }] as const;
  function selectCategory(value: PortalFilter) { setCategory(value); setLimit(24); document.getElementById('portal-ideas')?.scrollIntoView({ behavior: 'auto', block: 'start' }); }
  const sections = category === 'all' ? categories.filter(c => c.key !== 'all' && c.key !== 'material') : categories.filter(c => c.key === category);
  const partial = overview && data?.next_offset != null;
  const monthIndex = availableMonths.indexOf(activeMonth);
  return <section className="client-portal-ui min-w-0 space-y-6" aria-busy={loading}>
    {error && <div role="alert" className="rounded-xl border p-3 text-sm text-destructive">{error}<Button variant="ghost" onClick={() => setRetry(v => v + 1)}>Reintentar</Button></div>}
    {!data && !error && (overview && !selectedMonth ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-52 rounded-3xl" />)}</div> : <ClientPortalSkeleton overview={overview} />)}
    {data && <div role="status" className="text-xs text-muted-foreground">{loading ? <span className="flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-blue-400 motion-reduce:animate-none" />{partial ? 'Cargando más ideas. Los conteos son parciales.' : 'Actualizando los módulos. Podés seguir consultando el contenido.'}</span> : partial ? 'Carga incompleta: los conteos corresponden a las ideas recibidas.' : <span className="sr-only">Contenido actualizado</span>}</div>}
    {(overview || activeMonth) && <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
      {overview && <div><h2 className="text-3xl font-medium tracking-tight capitalize">{activeMonth ? monthLabel : 'Seleccioná el mes'}</h2>{!activeMonth && <p className="mt-2 text-sm text-muted-foreground">Seleccioná el mes para ver el resumen, tareas activas, pendientes y más.</p>}</div>}
      {activeMonth && <nav aria-label="Navegación del mes" className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
        {!data?.restricted_month && (overview || showPortalNavigation) && <Button variant="outline" className="rounded-full bg-card px-4" title="Volver a la selección de mes" onClick={() => onSelectMonth('')}><CalendarRange aria-hidden="true" />Seleccionar mes</Button>}
        <div className="flex max-w-full flex-wrap justify-end gap-1 rounded-3xl border bg-card p-1">
          <Button variant="ghost" className="rounded-full px-3 text-xs sm:text-sm" title={monthIndex <= 0 ? 'No hay un mes anterior disponible' : 'Ver mes anterior'} disabled={monthIndex <= 0} onClick={() => overview ? onSelectMonth(availableMonths[monthIndex - 1]) : onOpen(availableMonths[monthIndex - 1], data?.months.find(row => row.month === availableMonths[monthIndex - 1])?.social ? 'social' : 'ads')}><ChevronLeft aria-hidden="true" />Mes anterior</Button>
          <Button variant="ghost" className="rounded-full px-3 text-xs sm:text-sm" title={monthIndex < 0 || monthIndex >= availableMonths.length - 1 ? 'No hay un mes siguiente disponible' : 'Ver mes siguiente'} disabled={monthIndex < 0 || monthIndex >= availableMonths.length - 1} onClick={() => overview ? onSelectMonth(availableMonths[monthIndex + 1]) : onOpen(availableMonths[monthIndex + 1], data?.months.find(row => row.month === availableMonths[monthIndex + 1])?.social ? 'social' : 'ads')}>Mes siguiente<ChevronRight aria-hidden="true" /></Button>
        </div>
        {(overview || showPortalNavigation) && <Button className="rounded-full bg-blue-600 px-5 text-white shadow-sm hover:bg-blue-700" title={overview ? 'Abrir calendario del mes' : 'Ver resumen del mes en el portal'} onClick={() => overview ? onOpen(activeMonth, data?.months.find(row => row.month === activeMonth)?.social ? 'social' : 'ads') : onSelectMonth(activeMonth)}>{overview ? <CalendarDays aria-hidden="true" /> : <LayoutDashboard aria-hidden="true" />}{overview ? 'Calendario' : 'Portal'}</Button>}
      </nav>}
    </div>}
    {overview && data && !activeMonth && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{data.months.map(row => {
      const colors = ['border-sky-200 bg-sky-100 text-sky-950', 'border-violet-200 bg-violet-100 text-violet-950', 'border-amber-200 bg-amber-100 text-amber-950', 'border-emerald-200 bg-emerald-100 text-emerald-950'];
      return <button key={row.month} onClick={() => onSelectMonth(row.month)} className={`relative isolate overflow-hidden rounded-[1.6rem] border p-6 text-left ${colors[(Number(row.month.slice(5)) - 1) % colors.length]}`}><span aria-hidden="true" className="absolute -right-8 -top-8 -z-10 h-40 w-40 rounded-full border-[24px] border-current opacity-[0.07]" /><CalendarDays className="mb-8 h-7 w-7" /><span className="block text-xl font-semibold capitalize">{new Date(`${row.month}-01T12:00:00`).toLocaleDateString('es', { month: 'long', year: 'numeric' })}</span><span className="mt-3 block text-sm">{row.social + row.ads} publicaciones · {row.social} Redes · {row.ads} ADS</span><span className="mt-5 flex items-center gap-2 text-sm font-medium">Ver resumen <ArrowUpRight className="h-4 w-4" /></span></button>;
    })}{!data.months.length && <p className="text-sm text-muted-foreground">Todavía no hay meses con publicaciones planificadas.</p>}</div>}
    {overview && data && activeMonth && <>
      <div className="relative isolate overflow-hidden rounded-[2rem] border border-slate-200 bg-white p-6 text-slate-900 md:p-10 dark:border-border dark:bg-card dark:text-foreground">
        {loading && <Skeleton aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 rounded-none bg-blue-400/30" />}
        <div aria-hidden="true" className="absolute -right-8 top-8 -z-10 h-48 w-48 rounded-full md:right-12 md:h-64 md:w-64" style={{ background: 'radial-gradient(circle at 30% 25%, #d6f4ff 0%, #60bfff 22%, #1479ee 48%, #173e9a 75%, #091d4c 100%)', boxShadow: 'inset -16px -20px 35px #10245866, 0 25px 55px #3698ec25' }} />
        <div className="max-w-xl rounded-2xl bg-white/85 p-2 dark:bg-card/90"><p className="text-xs font-semibold uppercase tracking-[.2em] text-blue-600">Tu espacio de trabajo compartido</p><h2 className="mt-4 text-4xl font-medium tracking-tight md:text-5xl">Todo en un mismo lugar.</h2><p className="mt-4 max-w-md text-sm leading-6 text-muted-foreground">{data.client.name}: calendarios, ideas y conversaciones con tu equipo. Empezá por lo que necesita tu atención.</p></div>
      </div>
      {callouts.filter(group => group.items.length > 0).map(group => <section key={group.key} className={`relative isolate overflow-hidden rounded-[1.6rem] border p-6 md:p-8 ${group.color}`}>
        <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-10 -z-10 h-40 w-40 rounded-full border-[24px] border-current opacity-[0.06]" />
        <div className="flex items-start gap-4"><group.icon aria-hidden="true" className="h-9 w-9 shrink-0" /><div className="min-w-0"><h3 className="text-xl font-semibold tracking-tight md:text-2xl">{group.title}</h3><p className="mt-2 text-sm">{monthLabel} · Abrí cada contenido para conversar con el equipo.</p></div></div>
        <div className="mt-5 flex flex-wrap gap-2">{group.items.map(idea => <button key={`${idea.calendar_type}:${idea.id}`} type="button" onClick={() => onOpen(activeMonth, idea.calendar_type, idea.id)} className="group flex w-full min-w-0 max-w-full items-start gap-3 rounded-2xl border border-current/20 bg-white/80 px-4 py-3 text-left text-sm transition-[transform,background-color,border-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-current/40 hover:bg-white hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transform-none motion-reduce:transition-none sm:w-auto dark:bg-black/20 dark:hover:bg-black/35"><span className="min-w-0 flex-1"><span className="block whitespace-normal break-words font-semibold [overflow-wrap:anywhere]">{idea.title || 'Idea sin título'} · {idea.calendar_type === 'ads' ? 'ADS' : 'Redes'}</span>{group.key === 'material' && idea.client_material_note && <span className="mt-1 block whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{idea.client_material_note}</span>}</span><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current/20 bg-white/60 group-hover:border-current/40 dark:bg-white/10"><ArrowUpRight aria-hidden="true" className="h-4 w-4" /><span className="sr-only">Abrir idea y conversación</span></span></button>)}</div>
      </section>)}
      {data.months.length === 0 && <p className="rounded-[1.6rem] border border-dashed p-6 text-sm text-muted-foreground">Todavia no hay publicaciones planificadas. Podés abrir un mes desde el selector.</p>}
      <div id="portal-ideas" className="scroll-mt-6 space-y-6">
        {loading && <Skeleton aria-hidden="true" className="h-0.5 w-full bg-blue-400/30" />}
        <div className="flex flex-wrap gap-2" aria-label="Categorías de ideas">{categories.map(c => <button key={c.key} type="button" aria-pressed={category === c.key} onClick={() => selectCategory(c.key)} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${category === c.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-border bg-card'}`}><c.icon aria-hidden="true" className="h-4 w-4" />{c.label} · {counts[c.key]}</button>)}</div>
        <p className="text-xs leading-5 text-muted-foreground">Resuelto incluye Idea aprobada, Aprobado, Diseño listo y Publicado, incluso si queda material pendiente. Las alertas de material siguen visibles. Atención agrupa los demás contenidos con modificaciones o material pendiente; el resto sigue activo.</p>
        {sections.map(section => {
          const items = scoped.filter(i => section.key === 'material' ? i.needs_client_material : portalCategory(i) === section.key).sort((a, b) => a.publish_date.localeCompare(b.publish_date) || a.calendar_type.localeCompare(b.calendar_type) || a.id.localeCompare(b.id));
          return <section key={section.key} className="space-y-4"><div className="flex items-center gap-3"><section.icon className={`h-5 w-5 ${section.key === 'attention' ? 'text-orange-600' : 'text-blue-600'}`} /><h3 className="text-xl font-medium">{section.label}</h3><span className="rounded-full border bg-card px-3 py-1 text-xs">{items.length}</span></div>
            {!items.length && !partial && <p className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">No hay ideas en esta sección para el período elegido.</p>}
            {partial && <div aria-hidden="true" className="flex items-center gap-2 text-xs text-muted-foreground"><Skeleton className="h-2 w-2 rounded-full" />{items.length} recibidas hasta ahora</div>}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.slice(0, limit).map(idea => {
              const postType = POST_TYPE_CONFIG[idea.post_type];
              const PostIcon = postType?.icon || Layers3;
              const status = STATUS_CONFIG[idea.status];
              return <article key={`${idea.calendar_type}:${idea.id}`} className={`relative flex min-w-0 flex-col gap-3 overflow-hidden rounded-[1.6rem] border bg-white p-5 text-left transition-colors hover:bg-slate-50 dark:bg-card dark:hover:bg-accent ${postType?.borderColorClass || 'border-border'}`}>
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${postType?.dotColor || 'bg-blue-400'}`} />
                <span className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-slate-900 px-3 py-1 text-white">{idea.calendar_type === 'ads' ? 'ADS' : 'Redes'}</span><span className={`flex items-center gap-2 rounded-full border px-3 py-1 text-slate-900 dark:text-slate-100 ${postType?.bgColorClass || ''} ${postType?.borderColorClass || ''}`}><PostIcon aria-hidden="true" className={`h-4 w-4 ${postType?.colorClass || ''}`} />{postType?.label || idea.post_type}</span></span>
                <strong className="break-words text-lg font-medium">{idea.title || 'Idea sin título'}</strong><span className="text-xs text-muted-foreground">{new Date(`${idea.publish_date}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}</span><span className={`inline-flex max-w-full items-center gap-2 self-start rounded-full border px-3 py-1.5 text-xs font-semibold ${status?.colorClass || 'border-border bg-muted text-foreground'}`}><span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${status?.dotColor || 'bg-current'}`} />{status?.label || idea.status}</span>
                {idea.needs_client_material && <span className="rounded-xl bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950 dark:text-orange-100"><strong className="block text-xs">Material del cliente pendiente</strong><span className="mt-1 block whitespace-pre-wrap break-words">{idea.client_material_note || 'El equipo necesita material. Abrí la idea para coordinar el envío.'}</span></span>}
                <button type="button" onClick={() => onOpen(activeMonth, idea.calendar_type, idea.id)} className="mt-auto flex items-center justify-between border-t pt-3 text-left text-xs font-medium text-blue-600">Abrir idea y conversación<ArrowUpRight className="h-4 w-4" /></button>
              </article>;
            })}</div>
            {items.length > limit && <Button variant="outline" className="rounded-full" onClick={() => setLimit(v => v + 24)}>Mostrar más ideas ({items.length - limit})</Button>}
          </section>;
        })}
      </div>
    </>}
    {data && <div className="absolute right-4 top-16 z-40 max-w-[calc(100vw-2rem)] md:right-8">
      <Button variant="outline" aria-label="Notificaciones para vos" aria-expanded={showFeed} className="absolute right-0 -top-12 h-10 rounded-full bg-card" onClick={() => setShowFeed(v => !v)}><Bell className="h-4 w-4" />{data.notifications.filter(n => !n.read_at).length}</Button>
      {showFeed && <div className="w-96 max-w-full rounded-[1.6rem] border border-border bg-card p-5 shadow-xl">
      {loading && <Skeleton aria-hidden="true" className="mb-3 h-0.5 w-full bg-blue-400/30" />}
      <button type="button" onClick={() => setShowFeed(false)} className="flex w-full flex-wrap items-center justify-between gap-2 text-left font-semibold">Para vos · Cerrar<span className="rounded-full bg-tint-blue px-3 py-1 text-xs">{data.notifications.filter(n => !n.read_at).length} sin leer</span></button>
      <><p className="mt-2 text-xs text-muted-foreground">Tus ultimas 100 menciones y respuestas en este cliente. Los comentarios completos están en cada mes o publicación.</p>
        {data.notifications.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No tenés menciones ni respuestas todavía.</p>}
        <ul className="mt-4 max-h-96 space-y-3 overflow-y-auto">{data.notifications.map(item => <li key={item.id} className={`space-y-2 rounded-2xl border p-4 ${item.read_at ? '' : 'bg-tint-blue'}`}>
          <p className="text-sm font-medium">{item.actor_name} {item.kind === 'mention' ? 'te mencionó' : 'respondió a tu comentario'}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.content}</p>
          <p className="text-xs text-muted-foreground">{item.month} · {item.calendar_type === 'ads' ? 'ADS' : 'Redes'} · {new Date(item.created_at).toLocaleString('es')}</p>
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => onOpen(item.month, item.calendar_type, item.idea_id || undefined)}>Ver comentario</Button>{!item.read_at && <Button size="sm" variant="ghost" disabled={pending !== null} onClick={() => markRead(item)}>{pending === item.id ? 'Guardando...' : 'Marcar como leida'}</Button>}</div>
        </li>)}</ul></></div>}
    </div>}
  </section>;
}
