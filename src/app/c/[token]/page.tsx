'use client';
import { ContentSkeleton } from '@/components/content-skeleton';
import { PublicClientShell } from '@/components/client-portal-skeleton';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Send, MessageCircle, Loader2, RefreshCw, ShoppingBag, LogIn, User, Eye, EyeOff, LogOut, Plus, Copy, Sun, Moon, LayoutGrid, List as ListIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { SocialIdeaModal } from '@/components/social-idea-modal';
import { SocialNewIdeaDialog } from '@/components/social-new-idea-dialog';
import { PublicIdeaComments } from '@/components/public-idea-comments';
import { getSupabase } from '@/lib/supabase';
import { CalendarComments } from '@/components/calendar-comments';
import { CalendarIdeaComments } from '@/components/calendar-idea-comments';
import { CalendarRecentComments } from '@/components/calendar-recent-comments';
import { CalendarFolders, DayOverflow, CalendarTabs, CalendarTypeFilter, CalendarMonthSummary, CALENDAR_PANEL, CALENDAR_COLUMNS, CALENDAR_TOOLBAR, CALENDAR_DAY } from '@/components/calendar-parts';
import { CalendarAgenda, useIsMobile } from '@/components/calendar-agenda';
import { CalendarIdeaActions, CalendarIdeaActionsContext } from '@/components/calendar-idea-actions';
import { CalendarSearch } from '@/components/calendar-search';
import { CalendarMonthFolder } from '@/components/calendar-month-folder';
import { CalendarGeneralFolders } from '@/components/calendar-general-folders';
import { useTheme } from '@/components/theme-provider';
import { cn } from '@/lib/utils';
import { MarkdownBody } from '@/lib/markdown';
import type { SocialIdea, IdeaStatus, PostType, EcommerceDate, SocialComment, User as NexusUser } from '@/lib/types';
import { CalendarPillBody, calendarPillTitle } from '@/components/calendar-pill-body';
import { POST_TYPE_CONFIG, STATUS_CONFIG, ideaName } from '@/lib/social-config';
import { TASK_ROLE_CONFIG, TASK_ROLES } from '@/lib/task-config';
import { format } from 'date-fns';
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { MinimizedDock } from '@/components/minimized-dock';
import { useMinimizedStore } from '@/store/minimized-store';
import { CalendarClientPortal } from '@/components/calendar-client-portal';
import { CalendarViewerProfile } from '@/components/calendar-viewer-profile';
import type { MentionUser } from '@/components/mention';

interface CalendarData {
  client: { id: string; name: string; logo_url: string | null };
  ideas: SocialIdea[];
  attachments_by_idea: Record<string, { url: string; name: string; type: string }[]>;
  material_links_by_idea: Record<string, { id: string; title: string; url: string }[]>;
  comments_by_idea: Record<string, SocialComment[]>;
  ecommerce_dates: EcommerceDate[];
  calendar_type: 'social' | 'ads';
  month?: string | null;
  users: NexusUser[];
  mention_users?: MentionUser[];
}

type AuthMode = 'loading' | 'authenticated' | 'gate';

interface Viewer {
  type: 'user' | 'guest';
  name: string;
  color: string;
  email?: string;
  authToken?: string;
  avatar_url?: string | null;
}

const GUEST_COLORS = ['#6366f1', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#3b82f6', '#14b8a3'];

/** Tipo real de cada idea: el link de redes también trae piezas de ADS (igual que el calendario interno). */
function ideaCalendarType(idea: SocialIdea | null | undefined, fallback: 'social' | 'ads'): 'social' | 'ads' {
  const t = (idea as { calendar_type?: string } | null | undefined)?.calendar_type;
  return t === 'ads' || t === 'social' ? t : fallback;
}

function getStorageKey(token: string, type: string) {
  return `calendar_viewer_${token}_${type}`;
}

// ─── Auth Gate ────────────────────────────────────────────────────────────────

function AuthGate({ token, client, calendarType, onEnter }: {
  token: string;
  client: { name: string; logo_url: string | null };
  calendarType: 'social' | 'ads';
  onEnter: (viewer: Viewer) => void;
}) {
  const [tab, setTab] = useState<'login' | 'guest'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPassword, setGuestPassword] = useState('');
  const [showGuestPassword, setShowGuestPassword] = useState(false);
  const [guestError, setGuestError] = useState('');
  const [guestLoading, setGuestLoading] = useState(false);
  const { theme, setTheme } = useTheme();

  const calLabel = calendarType === 'ads' ? 'Piezas para ADS' : 'Calendario de Redes';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) { setLoginError('Completá email y contraseña'); return; }
    setLoginLoading(true);
    setLoginError('');
    try {
      const { getSupabase } = await import('@/lib/supabase');
      const supabase = getSupabase();
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error || !data.session) { setLoginError(error?.message || 'Credenciales incorrectas'); return; }
      const session = data.session;
      const userId = session.user.id;
      const { data: userData } = await supabase.from('users').select('full_name, avatar_url').eq('id', userId).single();
      const name = userData?.full_name || data.session.user.email || 'Usuario';
      onEnter({ type: 'user', name, avatar_url: userData?.avatar_url, color: GUEST_COLORS[0], authToken: session.access_token });
    } catch {
      setLoginError('Error al iniciar sesión');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestEmail.trim() || !guestPassword.trim()) { setGuestError('Completá email y contraseña'); return; }
    setGuestError('');
    setGuestLoading(true);
    try {
      const { getSupabase } = await import('@/lib/supabase');
      const supabase = getSupabase();
      const { data, error } = await supabase.auth.signInWithPassword({ email: guestEmail.trim(), password: guestPassword });
      if (error || !data.session) { setGuestError(error?.message || 'Credenciales incorrectas'); return; }

      const res = await fetch(`/api/calendar-links/${token}/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ email: guestEmail.trim() }),
      });
      const json = await res.json();
      if (!res.ok) { setGuestError(json.error || 'Email no autorizado'); return; }
      onEnter({ type: 'guest', name: json.name || data.session.user.email || guestEmail.trim(), email: json.email || guestEmail.trim(), color: GUEST_COLORS[0], authToken: data.session.access_token });
    } catch {
      setGuestError('Error al validar el acceso');
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col bg-background px-4 py-6 md:px-8">
      <header className="flex items-center gap-3 pr-12">
        <img src="/merco-light-mode.svg" alt="Merco" className="h-6 w-auto dark:hidden" />
        <img src="/merco-dark-mode.svg" alt="Merco" className="hidden h-6 w-auto dark:block" />
        <span className="border-l border-border pl-3 text-xs text-muted-foreground">Nexus / Calendarios</span>
      </header>
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-4 right-4 h-9 w-9 rounded-xl hover:bg-accent"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </Button>
      <main className="my-auto grid w-full max-w-5xl self-center gap-8 py-12 lg:grid-cols-2 lg:items-center lg:gap-16">
        <section className="min-w-0 space-y-5">
          <span className="inline-flex rounded-full bg-tint-blue px-3 py-1.5 text-xs font-medium text-tint-blue-foreground">{calLabel}</span>
          <h1 className="text-4xl font-light leading-tight tracking-tight md:text-5xl">Un mismo calendario.<br />Todo el contenido a la vista.</h1>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">Revisá las publicaciones, consultá el material y compartí tus comentarios con el equipo desde este espacio.</p>
        </section>
        <section className="min-w-0 space-y-6 rounded-[1.6rem] border border-border bg-card p-6 md:p-8" aria-label="Acceso al calendario">
        {client.logo_url ? (
          <img src={client.logo_url} alt={client.name} className="h-14 max-w-full object-contain object-left" />
        ) : (
          <div className="h-12 w-12 rounded-full bg-tint-blue flex items-center justify-center">
            <span className="text-xl font-bold text-primary">{client.name.charAt(0)}</span>
          </div>
        )}
        <div>
          <h2 className="break-words text-2xl font-medium tracking-tight">{client.name}</h2>
          <p className="text-sm text-muted-foreground mt-2">Ingresá con tu cuenta para ver y comentar el calendario.</p>
        </div>

        <div className="flex rounded-full bg-background p-1" role="group" aria-label="Tipo de acceso">
          <button type="button" onClick={() => { setTab('login'); setLoginError(''); setGuestError(''); }}
            aria-pressed={tab === 'login'} className={cn('flex-1 flex items-center justify-center gap-2 rounded-full py-2.5 text-sm font-medium transition-colors',
              tab === 'login' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
            <LogIn className="h-4 w-4" /> Como Merco
          </button>
          <button type="button" onClick={() => { setTab('guest'); setLoginError(''); setGuestError(''); }}
            aria-pressed={tab === 'guest'} className={cn('flex-1 flex items-center justify-center gap-2 rounded-full py-2.5 text-sm font-medium transition-colors',
              tab === 'guest' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
            <User className="h-4 w-4" /> Como invitado
          </button>
        </div>

        {tab === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="calendar-email" className="text-sm font-medium">Email</label>
              <Input id="calendar-email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@email.com" type="email" className="h-12 rounded-xl bg-background text-base" autoFocus />
            </div>
            <div className="space-y-2">
              <label htmlFor="calendar-password" className="text-sm font-medium">Contraseña</label>
              <div className="relative">
                <Input id="calendar-password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••"
                  type={showPassword ? 'text' : 'password'} className="h-12 rounded-xl bg-background pr-12 text-base" />
                <button type="button" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {loginError && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{loginError}</p>}
            <Button type="submit" variant="default" className="w-full gap-2 h-12 rounded-full bg-foreground text-background hover:bg-foreground/90" disabled={loginLoading}>
              {loginLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              Ingresar
            </Button>
          </form>
        ) : (
          <form onSubmit={handleGuest} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="calendar-guest-email" className="text-sm font-medium">Email de invitado</label>
              <Input id="calendar-guest-email" autoComplete="username" value={guestEmail} onChange={e => setGuestEmail(e.target.value)} placeholder="tu@email.com" type="email" className="h-12 rounded-xl bg-background text-base" autoFocus />
            </div>
            <div className="space-y-2">
              <label htmlFor="calendar-guest-password" className="text-sm font-medium">Contraseña</label>
              <div className="relative">
                <Input id="calendar-guest-password" autoComplete="current-password" value={guestPassword} onChange={e => setGuestPassword(e.target.value)} placeholder="••••••••"
                  type={showGuestPassword ? 'text' : 'password'} className="h-12 rounded-xl bg-background pr-12 text-base" />
                <button type="button" aria-label={showGuestPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={showGuestPassword} onClick={() => setShowGuestPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  {showGuestPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {guestError && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{guestError}</p>}
            </div>
            <Button type="submit" variant="default" className="w-full gap-2 h-12 rounded-full bg-foreground text-background hover:bg-foreground/90" disabled={guestLoading}>
              {guestLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <User className="h-4 w-4" />} Entrar al calendario
            </Button>
          </form>
        )}
        <p className="border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">{tab === 'guest' ? 'Usá el email y la contraseña de tu cuenta invitada.' : 'Usá tu cuenta de Merco.'} Si no podés ingresar, contactá al equipo que te compartió el enlace para revisar tu acceso.</p>
        </section>
      </main>
    </div>
  );
}

// ─── Calendar day cell (flat, dot pills) ──────────────────────────────────────

function PublicIdeaDot({ idea, onClick, isExtended }: { idea: SocialIdea; onClick: () => void; isExtended?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: idea.id, data: { idea } });
  const ptConfig = POST_TYPE_CONFIG[idea.post_type];
  const isPublished = idea.status === 'posteado';
  const style = transform ? { transform: CSS.Translate.toString(transform), zIndex: 50 } : undefined;
  return (
    <button
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={calendarPillTitle(idea, ideaName(idea))}
      className={cn(
        'tm-lift tm-press flex w-full flex-col items-stretch rounded-lg px-2 py-1.5 text-[11px] font-medium transition-opacity text-left',
        idea.status === 'espera_cliente' ? 'border border-red-500/60 bg-red-500/20 text-red-700 dark:text-red-200 shadow-sm shadow-red-500/20' : isPublished ? 'bg-green-500/15 text-green-600' : [ptConfig.bgColorClass, ptConfig.colorClass],
        isDragging && 'opacity-50 shadow-lg',
      )}
    >
      <CalendarPillBody idea={idea} label={ideaName(idea)} />
    </button>
  );
}

function CalendarDay({ dateStr, day, ideas, isToday, isCurrentMonth, ecommerceDates, onIdeaClick, onAddClick }: {
  dateStr: string; day: number; ideas: SocialIdea[]; isToday: boolean; isCurrentMonth: boolean;
  ecommerceDates: EcommerceDate[]; onIdeaClick: (idea: SocialIdea) => void; onAddClick: (date: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: dateStr });
  const [y, m] = dateStr.split('-').map(Number);
  const active = ecommerceDates.filter(ed => dateStr >= ed.start_date && dateStr <= ed.end_date);
  const monthLabel = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'long' });

  return (
    <div
      ref={setNodeRef}
      onClick={() => onAddClick(dateStr)}
      style={{ minHeight: Math.max(132, 90 + ideas.length * 22), ...(active.length > 0 ? { backgroundColor: `${active[0].color}14` } : isCurrentMonth ? {} : { backgroundColor: 'rgba(148,163,184,0.10)' }) }}
      className={cn(
        CALENDAR_DAY,
        !isCurrentMonth && 'grayscale opacity-70',
        isOver ? 'bg-primary/15' : isToday ? 'bg-primary/8' : isCurrentMonth ? 'bg-muted/25 hover:bg-muted/45' : 'bg-muted/12 hover:bg-muted/25',
      )}
    >
      {active.length > 0 && (
        <div className="flex flex-col gap-1 mb-1.5">
          {active.map(ed => (
            <div
              key={ed.id}
              style={{ backgroundColor: `${ed.color}38`, color: ed.color, boxShadow: `inset 0 0 0 1.5px ${ed.color}` }}
              className="truncate rounded-lg px-1.5 py-1 text-center text-[11px] font-black uppercase leading-tight tracking-wide"
            >
              {ed.name}
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-1.5">
          <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold', isToday ? 'bg-primary text-primary-foreground' : isCurrentMonth ? 'text-muted-foreground/70' : 'text-muted-foreground/60')}>
            {day}
          </span>
          <span className={cn('rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide', isCurrentMonth ? 'bg-muted/60 text-muted-foreground' : 'bg-muted/40 text-muted-foreground/70')}>de {monthLabel}</span>
        </div>
        <span role="button" onClick={(e) => { e.stopPropagation(); onAddClick(dateStr); }} className="h-5 w-5 rounded-md flex items-center justify-center text-primary opacity-0 group-hover:opacity-100 hover:bg-primary/15 transition-opacity">
          <Plus className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="space-y-1 flex-1">
        {ideas.map(idea => <CalendarIdeaActions key={idea.id} idea={idea} onOpen={() => onIdeaClick(idea)}><PublicIdeaDot idea={idea} onClick={() => onIdeaClick(idea)} isExtended={!isCurrentMonth} /></CalendarIdeaActions>)}
      </div>
    </div>
  );
}

function CalendarGrid({ monthStr, ideas, ecommerceDates, onIdeaClick, onAddClick }: {
  monthStr: string; ideas: SocialIdea[]; ecommerceDates: EcommerceDate[];
  onIdeaClick: (idea: SocialIdea) => void; onAddClick: (date: string) => void;
}) {
  const [y, m] = monthStr.split('-').map(Number);
  const today = new Date();
  const viewDate = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const firstDay = (viewDate.getDay() + 6) % 7; // lunes=0
  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

  const cells: { dateStr: string; inMonth: boolean }[] = [];
  let leading = firstDay;
  while (leading < 10) leading += 7;
  for (let i = 0; i < leading; i++) {
    const d = new Date(y, m - 1, -leading + i + 1);
    cells.push({ dateStr: format(d, 'yyyy-MM-dd'), inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ dateStr: `${monthStr}-${String(day).padStart(2, '0')}`, inMonth: true });
  }
  let trailing = 0;
  while (true) {
    const remainder = cells.length % 7;
    if (remainder === 0 && trailing >= 10) break;
    const last = new Date(cells[cells.length - 1].dateStr + 'T12:00:00');
    last.setDate(last.getDate() + 1);
    cells.push({ dateStr: format(last, 'yyyy-MM-dd'), inMonth: false });
    trailing += 1;
    if (trailing > 42) break;
  }

  const ideasByDate = new Map<string, SocialIdea[]>();
  for (const idea of ideas) {
    const key = idea.publish_date;
    if (!ideasByDate.has(key)) ideasByDate.set(key, []);
    ideasByDate.get(key)!.push(idea);
  }

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-7 gap-1.5">
        {dayNames.map(n => <div key={n} className="text-center text-[11px] font-semibold text-muted-foreground/70 uppercase tracking-wide py-1">{n}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map(cell => {
          const isToday = today.getFullYear() === Number(cell.dateStr.split('-')[0]) && today.getMonth() === Number(cell.dateStr.split('-')[1]) - 1 && today.getDate() === Number(cell.dateStr.split('-')[2]);
          return (
            <CalendarDay key={cell.dateStr} dateStr={cell.dateStr} day={Number(cell.dateStr.split('-')[2])}
              ideas={ideasByDate.get(cell.dateStr) || []} isToday={isToday} isCurrentMonth={cell.inMonth}
              ecommerceDates={ecommerceDates} onIdeaClick={onIdeaClick} onAddClick={onAddClick} />
          );
        })}
      </div>
    </div>
  );
}

// ─── Idea modal ───────────────────────────────────────────────────────────────

// ─── Agenda / list view ───────────────────────────────────────────────────────

function AgendaList({ ideas, onIdeaClick }: { ideas: SocialIdea[]; onIdeaClick: (idea: SocialIdea) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, SocialIdea[]>();
    const sorted = [...ideas].sort((a, b) => a.publish_date.localeCompare(b.publish_date));
    for (const idea of sorted) {
      const list = map.get(idea.publish_date) || [];
      list.push(idea);
      map.set(idea.publish_date, list);
    }
    return [...map.entries()];
  }, [ideas]);

  if (groups.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-16 text-muted-foreground">
        <ListIcon className="h-8 w-8 opacity-40" />
        <p className="text-sm">No hay contenido planificado este mes</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map(([date, items]) => (
        <section key={date}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {format(new Date(`${date}T00:00:00`), 'EEEE d MMMM')}
          </h3>
          <ul className="mt-1.5 space-y-1.5">
            {items.map(idea => {
              const cfg = POST_TYPE_CONFIG[idea.post_type];
              const Icon = cfg?.icon;
              const statusCfg = STATUS_CONFIG[idea.status as keyof typeof STATUS_CONFIG];
              return (
                <li key={idea.id}>
                  <button
                    type="button"
                    onClick={() => onIdeaClick(idea)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/40',
                      idea.status === 'posteado' && 'opacity-70',
                    )}
                  >
                    <span className={cn('flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold shrink-0', cfg?.bgColorClass, cfg?.colorClass)}>
                      {Icon && <Icon className="h-3 w-3" />}
                      {cfg?.label || idea.post_type}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{idea.title}</span>
                      {idea.description && (
                        <MarkdownBody text={idea.description} className="block line-clamp-2 text-xs text-muted-foreground" />
                      )}
                    </span>
                    {statusCfg && (
                      <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                        <span className={cn('h-1.5 w-1.5 rounded-full', statusCfg.dotColor)} />
                        {statusCfg.label}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CalendarLanding({ params }: { params: Promise<{ token: string }> }) {
  const [token, setToken] = useState<string | null>(null);
  const [calendarType, setCalendarType] = useState<'social' | 'ads'>('social');
  const [authMode, setAuthMode] = useState<AuthMode>('loading');
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [calendarData, setData] = useState<CalendarData | null>(null);
  const [metadata, setMetadata] = useState<CalendarData | null>(null);
  const data = calendarData || metadata;
  const [fetchLoading, setFetchLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState('');
  const [isPortal, setIsPortal] = useState(false);
  const [portalOverview, setPortalOverview] = useState(false);
  const [portalMonth, setPortalMonth] = useState('');
  const [viewMode, setViewMode] = useState<'month' | 'list'>('month');
  const isMobile = useIsMobile();
  const effectiveView: 'month' | 'list' = isMobile ? 'list' : viewMode;
  const [search, setSearch] = useState('');
  const [activeTypes, setActiveTypes] = useState<Set<PostType>>(new Set(Object.keys(POST_TYPE_CONFIG) as PostType[]));
  const [selectedIdea, setSelectedIdea] = useState<SocialIdea | null>(null);
  const { items: minimizedItems, minimize, remove: removeMinimized } = useMinimizedStore();
  const calendarRevision = useRef(0);
  const calendarRequest = useRef(0);
  const overviewReturnUrl = useRef<string | null>(null);
  const [newIdeaDate, setNewIdeaDate] = useState<string | null>(null);
  const [initialIdeaId, setInitialIdeaId] = useState<string | null>(null);
  const [activeIdea, setActiveIdea] = useState<SocialIdea | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const { theme, setTheme } = useTheme();

  useEffect(() => { params.then(p => setToken(p.token)); }, [params]);

  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      const query = new URLSearchParams(window.location.search);
      const month = query.get('month') || '';
      const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
      calendarRevision.current += 1;
      const returnUrl = query.has('idea') && typeof event.state?.portalIdeaReturnUrl === 'string' ? event.state.portalIdeaReturnUrl : null;
      overviewReturnUrl.current = returnUrl;
      setPortalMonth(returnUrl ? new URL(returnUrl, window.location.origin).searchParams.get('month') || '' : valid ? month : '');
      setPortalOverview(isPortal && (!valid || query.get('view') === 'portal'));
      if (valid) setViewMonth(month);
      setCalendarType(query.get('type') === 'ads' ? 'ads' : 'social');
      setViewMode(query.get('vista') === 'agenda' ? 'list' : 'month');
      setSelectedIdea(null);
      setInitialIdeaId(query.get('idea'));
      setSearch('');
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [isPortal]);

  useEffect(() => {
    const { data: { subscription } } = getSupabase().auth.onAuthStateChange((event, session) => {
      if (session) {
        setViewer(current => current ? { ...current, authToken: session.access_token } : current);
      } else if (event === 'SIGNED_OUT') {
        setViewer(null);
        setData(null);
        setSelectedIdea(null);
        setNewIdeaDate(null);
        setAuthMode('gate');
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!token) return;
    const type = new URLSearchParams(window.location.search).get('type') === 'ads' ? 'ads' : 'social';
    setViewMode(new URLSearchParams(window.location.search).get('vista') === 'agenda' ? 'list' : 'month');
    setInitialIdeaId(new URLSearchParams(window.location.search).get('idea'));
    setCalendarType(type);

    async function checkSession() {
      try {
        const { getSupabase } = await import('@/lib/supabase');
        const supabase = getSupabase();
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          const { data: userData } = await supabase.from('users').select('full_name, avatar_url').eq('id', session.user.id).single();
          const name = userData?.full_name || session.user.email || 'Usuario';
          setViewer({ type: 'user', name, avatar_url: userData?.avatar_url, color: GUEST_COLORS[0], authToken: session.access_token });
          setAuthMode('authenticated');
          return;
        }
      } catch { /* ignore */ }

      setAuthMode('gate');
    }

    checkSession();
  }, [token]);

  const fetchCalendar = useCallback((opts?: { silent?: boolean }) => {
    if (!token) return;
    if (!viewer?.authToken && viewer?.type === 'guest' && !viewer.email) return;
    const silent = !!opts?.silent;
    const request = ++calendarRequest.current;
    const revision = calendarRevision.current;
    setFetchLoading(true);
    setError(null);
    if (!viewMonth) {
      fetch(`/api/calendar-links/${token}?type=${calendarType}&meta=1`)
        .then(r => r.json())
        .then(json => {
          if (!json.client) throw new Error(json.error || 'Calendario no encontrado');
          if (revision !== calendarRevision.current || request !== calendarRequest.current) return;
          setMetadata({ client: json.client, calendar_type: json.calendar_type, ideas: [], attachments_by_idea: {}, material_links_by_idea: {}, comments_by_idea: {}, ecommerce_dates: [], users: [] });
          if (!initialIdeaId) setCalendarType(json.calendar_type);
          const requested = new URLSearchParams(window.location.search).get('month') || '';
          setIsPortal(!!json.portal);
          setPortalMonth(/^\d{4}-(0[1-9]|1[0-2])$/.test(requested) ? requested : '');
          setPortalOverview(!!json.portal && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(requested) || new URLSearchParams(window.location.search).get('view') === 'portal'));
          setViewMonth(json.month || (/^\d{4}-(0[1-9]|1[0-2])$/.test(requested) ? requested : format(new Date(), 'yyyy-MM')));
        })
        .catch(e => { if (request === calendarRequest.current) setError(e.message); })
        .finally(() => { if (request === calendarRequest.current) setFetchLoading(false); });
      return;
    }
    const query = new URLSearchParams({ type: calendarType, month: viewMonth });
    if (initialIdeaId) query.set('idea', initialIdeaId);
    fetch(`/api/calendar-links/${token}?${query}`, {
      headers: viewer?.authToken ? { Authorization: `Bearer ${viewer.authToken}` } : {},
    }).then(async response => {
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'No se pudo cargar el calendario');
      return json;
    })
      .then(result => {
        if (revision !== calendarRevision.current || request !== calendarRequest.current) return;
        if (!result.client) throw new Error('Calendario no encontrado');
        setData(result);
        if (initialIdeaId && result.month && result.month !== viewMonth) setViewMonth(result.month);
      })
      .catch(e => { if (!silent && request === calendarRequest.current) setError(e.message); })
       .finally(() => { if (request === calendarRequest.current) setFetchLoading(false); });
  }, [token, viewMonth, calendarType, viewer, initialIdeaId]);

  // Se mantiene al día solo: cada cambio en el calendario interno (nombres, estados,
  // fechas, piezas nuevas) aparece acá sin que el cliente tenga que recargar.
  useEffect(() => {
    if (authMode !== 'authenticated' || !viewer || !viewMonth) return;
    const refresh = () => { if (document.visibilityState === 'visible') fetchCalendar({ silent: true }); };
    const id = window.setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(id); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [authMode, viewer, viewMonth, fetchCalendar]);

  useEffect(() => { if (authMode === 'authenticated' && viewer) fetchCalendar(); }, [authMode, viewer, fetchCalendar]);

  useEffect(() => {
    if (!initialIdeaId || !data?.ideas.length || selectedIdea) return;
    const idea = data.ideas.find(item => item.id === initialIdeaId && ideaCalendarType(item, calendarType) === calendarType);
    if (idea) setSelectedIdea(idea);
  }, [initialIdeaId, data?.ideas, selectedIdea?.id, calendarType]);

  useEffect(() => {
    if (!selectedIdea) return;
    const fresh = data?.ideas.find(i => i.id === selectedIdea.id && ideaCalendarType(i, calendarType) === ideaCalendarType(selectedIdea, calendarType));
    if (fresh && fresh !== selectedIdea) setSelectedIdea(fresh);
    if (!fresh && initialIdeaId !== selectedIdea.id) setSelectedIdea(null);
  }, [data?.ideas, initialIdeaId, selectedIdea, calendarType]);

  const handleViewerEnter = (v: Viewer) => {
    setViewer(v);
    if (v.type === 'guest') {
      localStorage.setItem(getStorageKey(token!, calendarType), JSON.stringify({ type: 'guest', name: v.name, email: v.email, color: v.color }));
    }
    setAuthMode('authenticated');
  };

  const handleLogout = async () => {
    calendarRevision.current += 1;
    try { const { getSupabase } = await import('@/lib/supabase'); await getSupabase().auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
    localStorage.removeItem(getStorageKey(token!, calendarType));
    setViewer(null);
    setData(null);
    setMetadata(null);
    setError(null);
    setViewMonth('');
    setIsPortal(false); setPortalOverview(false);
    setSelectedIdea(null);
    setNewIdeaDate(null);
    setInitialIdeaId(null);
    setAuthMode('gate');
  };

  const closeSelectedIdea = () => {
    setSelectedIdea(null);
    setInitialIdeaId(null);
    if (overviewReturnUrl.current) {
      const url = new URL(overviewReturnUrl.current, window.location.origin);
      setPortalOverview(true);
      setPortalMonth(url.searchParams.get('month') || '');
      const { portalIdeaReturnUrl: _, ...state } = window.history.state || {};
      window.history.replaceState(state, '', overviewReturnUrl.current);
      overviewReturnUrl.current = null;
      return;
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('idea')) { url.searchParams.delete('idea'); window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`); }
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const idea = (event.active.data.current as { idea?: SocialIdea })?.idea;
    if (idea) setActiveIdea(idea);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveIdea(null);
    const idea = (event.active.data.current as { idea?: SocialIdea })?.idea;
    const newDate = event.over?.id as string | undefined;
    if (!idea || !newDate || idea.publish_date === newDate || !viewer || !token) return;
    await fetch(`/api/calendar-links/${token}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(viewer.authToken ? { Authorization: `Bearer ${viewer.authToken}` } : {}) },
      body: JSON.stringify({ idea_id: idea.id, action_type: 'date_move', publish_date: newDate, calendar_type: ideaCalendarType(idea, calendarType), guest_name: viewer.name, content: `${viewer.name} movió el contenido al ${newDate}` }),
    });
    fetchCalendar();
  };

  const handleAddNewIdea = (date: string) => setNewIdeaDate(date);

  const openPortalMonth = (month: string, type: 'social' | 'ads', idea?: string) => {
    const fromOverview = !!idea && portalOverview;
    const returnUrl = fromOverview ? `${window.location.pathname}${window.location.search}${window.location.hash}` : null;
    overviewReturnUrl.current = returnUrl;
    setSelectedIdea(null); setInitialIdeaId(idea || null);
    setViewMonth(month); setCalendarType(type);
    if (!fromOverview) { setPortalMonth(month); setPortalOverview(false); setSearch(''); }
    const url = new URL(window.location.href);
    url.searchParams.set('month', month); url.searchParams.set('type', type);
    if (fromOverview) url.searchParams.set('view', 'portal'); else url.searchParams.delete('view');
    if (idea) url.searchParams.set('idea', idea); else url.searchParams.delete('idea');
    window.history.pushState(returnUrl ? { portalIdeaReturnUrl: returnUrl } : null, '', `${url.pathname}${url.search}${url.hash}`);
  };

  const selectPortalMonth = (month: string) => {
    overviewReturnUrl.current = null;
    calendarRevision.current += 1;
    setPortalOverview(true); setPortalMonth(month); setSelectedIdea(null); setInitialIdeaId(null);
    if (month) setViewMonth(month);
    const url = new URL(window.location.href);
    if (month) url.searchParams.set('month', month); else url.searchParams.delete('month');
    url.searchParams.set('view', 'portal');
    url.searchParams.delete('idea');
    window.history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
  };

  const monthNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  if (authMode === 'loading' || !token) {
    return <PublicClientShell />;
  }

  if (authMode === 'gate') {
    return <GateWithClientFetch token={token} calendarType={calendarType} onEnter={handleViewerEnter} />;
  }

  if (!data && !error) {
    return <PublicClientShell />;
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6 text-center">
        <div className="w-full max-w-md space-y-4">
          <h1 className="text-xl font-semibold">No pudimos abrir el calendario</h1>
          <p className="text-sm text-muted-foreground" role="alert">{error || 'Calendario no encontrado'}</p>
          <p className="text-sm text-muted-foreground">Podés volver a ingresar con una cuenta autorizada para este calendario.</p>
          <Button onClick={handleLogout} className="gap-2 rounded-xl">
            <LogIn className="h-4 w-4" /> Volver al login
          </Button>
        </div>
      </div>
    );
  }

  const monthLabel = viewMonth ? `${monthNames[parseInt(viewMonth.split('-')[1]) - 1]} ${viewMonth.split('-')[0]}` : '';
  const isAds = calendarType === 'ads';

  return (
    <div className="client-portal-ui min-h-screen bg-[#f1f5f9] dark:bg-background">
      <CalendarIdeaActionsContext.Provider value={async (idea, action) => {
        if (!viewer?.authToken || !data) throw new Error('Iniciá sesión para modificar el calendario');
        const type = ideaCalendarType(idea, data.calendar_type);
        const res = await fetch(`/api/calendar-links/${token}/actions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.authToken}` },
          body: JSON.stringify({ idea_id: idea.id, calendar_type: type, action_type: action === 'duplicate' ? 'duplicate_idea' : action === 'delete' ? 'delete_idea' : 'status_change', ...(action !== 'duplicate' && action !== 'delete' ? { status: action } : {}) }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'No se pudo guardar el cambio');
        calendarRevision.current += 1;
        if (action === 'duplicate') {
          const created = { ...json.data, calendar_type: type };
          setData(current => current ? { ...current, ideas: [...current.ideas, created] } : current);
          setSelectedIdea(created);
        } else if (action === 'delete') {
          setData(current => current ? { ...current, ideas: current.ideas.filter(item => item.id !== idea.id || ideaCalendarType(item, calendarType) !== type) } : current);
          if (selectedIdea?.id === idea.id) closeSelectedIdea();
        } else {
          setData(current => current ? { ...current, ideas: current.ideas.map(item => item.id === idea.id && ideaCalendarType(item, calendarType) === type ? { ...item, status: action } : item) } : current);
          setSelectedIdea(current => current?.id === idea.id ? { ...current, status: action } : current);
        }
        fetchCalendar({ silent: true });
      }}>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-8">
        <div className="flex shrink-0 items-center gap-3">
          <img src="/merco-light-mode.svg" alt="Merco" className="h-6 w-auto dark:hidden" />
          <img src="/merco-dark-mode.svg" alt="Merco" className="hidden h-6 w-auto dark:block" />
          <span className="border-l border-border pl-3 text-xs text-muted-foreground">Nexus</span>
        </div>
        <nav aria-label="Acciones del calendario" className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 pr-12 sm:pr-16">
          {viewer?.authToken && <CalendarViewerProfile token={token} authToken={viewer.authToken} onUpdate={profile => setViewer(current => current ? { ...current, name: profile.full_name, avatar_url: profile.avatar_url } : current)} />}
          <button type="button" title="Actualizar" onClick={() => { calendarRevision.current += 1; fetchCalendar(); }} disabled={fetchLoading} aria-label={fetchLoading ? 'Actualizando calendario' : 'Actualizar calendario'} aria-busy={fetchLoading}
            className="tm-press flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground disabled:opacity-60">
             <RefreshCw aria-hidden="true" className={cn('h-4 w-4', fetchLoading && 'animate-pulse motion-reduce:animate-none')} />
          </button>
          <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full border border-border bg-card" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button variant="outline" size="sm" className="h-10 gap-1.5 rounded-full px-4 text-xs" onClick={handleLogout}>
            <LogOut className="h-3.5 w-3.5" /> Salir
          </Button>
        </nav>
      </header>
      <div className="w-full min-w-0 space-y-6 px-4 py-6 md:px-8 md:py-10">
        {error && <p role="alert" className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
        <div className="flex min-w-0 items-center justify-between flex-wrap gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {data.client.logo_url ? (
              <img src={data.client.logo_url} alt={data.client.name} className="h-10 max-w-24 shrink-0 object-contain" />
            ) : (
              <div className="h-10 w-10 rounded-2xl bg-accent flex items-center justify-center">
                <span className="text-xl font-bold text-primary">{data.client.name.charAt(0)}</span>
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {isAds && <ShoppingBag className="h-4 w-4 text-violet-500" />}
                  <h1 className="break-words text-3xl md:text-4xl font-medium tracking-tight text-foreground">
                  {portalOverview ? 'Centro de control' : isAds ? 'Piezas para ADS' : 'Calendario de Redes'} · {data.client.name}
                </h1>
              </div>
              {viewer && (
                <div className="flex items-center gap-2 mt-0.5">
                  <Avatar className="h-5 w-5">
                    {viewer.avatar_url && <img src={viewer.avatar_url} alt="" className="h-full w-full object-cover" />}
                    <AvatarFallback className="text-[9px] font-bold" style={{ backgroundColor: viewer.color + '30', color: viewer.color }}>
                      {viewer.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <p className="text-sm text-muted-foreground">
                    {viewer.type === 'user' ? `Conectado como ${viewer.name}` : `Hola, ${viewer.name} 👋`}
                  </p>
                </div>
              )}
            </div>
          </div>

        </div>

        {viewer?.authToken && <>
          <CalendarClientPortal token={token} authToken={viewer.authToken} overview={portalOverview} selectedMonth={portalOverview ? portalMonth : viewMonth} refreshKey={calendarRevision.current} showPortalNavigation={isPortal} onOpen={openPortalMonth} onSelectMonth={selectPortalMonth} />
        </>}
        {!portalOverview && !calendarData && <ContentSkeleton variant="calendar" label="Cargando el calendario del mes" />}
        {!portalOverview && calendarData && <div aria-busy={fetchLoading} className="space-y-6">
        <div className={CALENDAR_COLUMNS}>
        <div className="min-w-0 space-y-4">
          <div className={CALENDAR_TOOLBAR}>
            <div className="hidden md:flex items-center rounded-full border border-border bg-card p-1">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={cn('flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors', viewMode === 'month' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Mes
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn('flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors', viewMode === 'list' ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
              >
                  <ListIcon className="h-3.5 w-3.5" /> Agenda
              </button>
            </div>
            <span className="flex h-10 items-center rounded-full border border-border px-4 text-sm font-medium">{monthLabel}</span>
          </div>
        {data.ecommerce_dates.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {data.ecommerce_dates.map(ed => (
              <div key={ed.id} style={{ backgroundColor: ed.color + '18', color: ed.color }} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold">
                <ShoppingBag className="h-3 w-3" />
                <span>{ed.name}</span>
                <span className="text-[10px] opacity-70">{ed.start_date} → {ed.end_date}</span>
              </div>
            ))}
          </div>
        )}

        <CalendarSearch
          className="mb-4"
          value={search}
          onChange={setSearch}
          ideas={data.ideas}
          onSelect={setSelectedIdea}
        />

        {viewMonth && <CalendarFolders><CalendarMonthFolder clientId={data.client.id} calendarType={data.calendar_type} month={viewMonth} shareToken={token} viewerAuthToken={viewer?.authToken} /><CalendarGeneralFolders clientId={data.client.id} calendarType={data.calendar_type} shareToken={token} viewerAuthToken={viewer?.authToken} /></CalendarFolders>}
        <CalendarTypeFilter ideas={data.ideas.filter(idea => idea.publish_date.startsWith(`${viewMonth}-`))} active={activeTypes} onToggle={type => setActiveTypes(current => { const next = new Set(current); if (next.has(type)) next.delete(type); else next.add(type); return next; })} />

        {search.trim().length >= 2 ? null : (
            <Card className={cn(CALENDAR_PANEL, 'gap-0 py-0 ring-0')}>
              <CardContent className="p-3 md:p-4">
                {viewMonth && effectiveView === 'month' && (
                  <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
                    <CalendarGrid monthStr={viewMonth} ideas={data.ideas.filter(idea => activeTypes.has(idea.post_type))} ecommerceDates={data.ecommerce_dates} onIdeaClick={setSelectedIdea} onAddClick={handleAddNewIdea} />
                    <DragOverlay>{activeIdea ? <PublicIdeaDot idea={activeIdea} onClick={() => {}} /> : null}</DragOverlay>
                  </DndContext>
                )}
                {viewMonth && effectiveView === 'list' && (
                  <CalendarAgenda ideas={data.ideas.filter(i => i.publish_date.startsWith(viewMonth) && activeTypes.has(i.post_type))} onIdeaClick={setSelectedIdea} emptyLabel="No hay contenido planificado con estos filtros." />
                )}
              </CardContent>
            </Card>
        )}
        </div>
        <aside className="min-w-0 space-y-4">
          <CalendarMonthSummary ideas={data.ideas} month={viewMonth} />
          <CalendarRecentComments
              clientId={data.client.id}
              calendarType={calendarType}
              month={viewMonth}
              shareToken={token}
              guestEmail={viewer?.type === 'guest' ? viewer.email : undefined}
              viewerAuthToken={viewer?.authToken}
              ideas={data.ideas}
              onOpenIdea={id => {
                const idea = data.ideas.find(item => item.id === id);
                if (idea) setSelectedIdea(idea);
              }}
            />
        </aside>
        </div>

        <div className="flex flex-wrap gap-3 mt-4 text-[11px]">
          {Object.entries(STATUS_CONFIG).map(([, cfg]) => (
            <span key={cfg.label} className="flex items-center gap-1 text-muted-foreground">
              <span className={cn('w-2 h-2 rounded-full', cfg.dotColor)} />{cfg.label}
            </span>
          ))}
        </div>

        <CalendarTabs first={<CalendarComments
          className="mt-0"
          clientId={data.client.id}
          calendarType={calendarType}
          month={viewMonth}
          shareToken={token}
          guestEmail={viewer?.type === 'guest' ? viewer.email : undefined}
          viewerAuthToken={viewer?.authToken}
          mentionUsers={data.mention_users || []}
          currentUserEmail={viewer?.email}
          title="Comentarios del mes"
        />} second={<CalendarIdeaComments
          className="mt-0"
          clientId={data.client.id}
          calendarType={calendarType}
          month={viewMonth}
          shareToken={token}
          guestEmail={viewer?.type === 'guest' ? viewer.email : undefined}
          viewerAuthToken={viewer?.authToken}
          ideas={data.ideas}
          currentUserEmail={viewer?.email}
          onOpenIdea={id => {
            const idea = data.ideas.find(item => item.id === id);
            if (idea) setSelectedIdea(idea);
          }}
          title="Comentarios de las ideas"
        />} />
        </div>}
      </div>

      {viewer && <SocialNewIdeaDialog
        shared
        open={newIdeaDate !== null}
        onOpenChange={open => { if (!open) setNewIdeaDate(null); }}
        initialDate={newIdeaDate}
        users={[]}
        calendarType={data.calendar_type}
        onCreateIdea={async fields => {
          const res = await fetch(`/api/calendar-links/${token}/actions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.authToken}` },
            body: JSON.stringify({ ...fields, action_type: 'create_idea', calendar_type: data.calendar_type }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'No se pudo crear la idea');
          const created = { ...json.data, calendar_type: data.calendar_type, assignees: [] };
          setData(current => current ? { ...current, ideas: [...current.ideas, created] } : current);
          setSelectedIdea(created);
          fetchCalendar({ silent: true });
        }}
      />}
      {selectedIdea && data && (
        <SocialIdeaModal
          idea={selectedIdea}
          onMinimize={() => {
            minimize({
              id: selectedIdea.id, type: 'idea', title: ideaName(selectedIdea), clientId: data.client.id,
              ideaCalendarType: ideaCalendarType(selectedIdea, calendarType),
              publicContext: { token, page: 'calendar', month: viewMonth, portal: portalOverview, url: `${window.location.pathname}${window.location.search}${window.location.hash}`, returnUrl: overviewReturnUrl.current },
            });
            closeSelectedIdea();
          }}
          open={!!selectedIdea}
          onOpenChange={(open) => { if (!open) closeSelectedIdea(); }}
          onIdeaUpdated={(updatedIdea) => {
            calendarRevision.current += 1;
            setSelectedIdea(current => current?.id === updatedIdea.id ? { ...current, ...updatedIdea } : current);
            setData(current => current ? {
              ...current,
              ideas: current.ideas.map(i => i.id === updatedIdea.id && ideaCalendarType(i, calendarType) === ideaCalendarType(selectedIdea, calendarType) ? { ...i, ...updatedIdea } : i),
            } : current);
            fetchCalendar({ silent: true });
          }}
          publicStatusChange={async (status) => {
            if (!viewer?.authToken) throw new Error('Iniciá sesión para cambiar el estado');
            const res = await fetch(`/api/calendar-links/${token}/actions`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.authToken}` },
              body: JSON.stringify({ action_type: 'status_change', idea_id: selectedIdea.id, status, calendar_type: ideaCalendarType(selectedIdea, data.calendar_type) }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'No se pudo cambiar el estado');
            return { ...selectedIdea, status: json.data.status };
          }}
          publicMaterialProvided={async () => {
            if (!viewer?.authToken) throw new Error('Iniciá sesión para registrar el material');
            const res = await fetch(`/api/calendar-links/${token}/actions`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.authToken}` },
              body: JSON.stringify({ action_type: 'material_provided', idea_id: selectedIdea.id, calendar_type: ideaCalendarType(selectedIdea, data.calendar_type) }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'No se pudo registrar el material brindado');
            return { ...selectedIdea, ...json.data };
          }}
          onIdeaDeleted={() => {
            setData(current => current ? { ...current, ideas: current.ideas.filter(i => i.id !== selectedIdea.id || ideaCalendarType(i, calendarType) !== ideaCalendarType(selectedIdea, calendarType)) } : current);
            closeSelectedIdea();
            fetchCalendar({ silent: true });
          }}
          publicDelete={async () => {
            const res = await fetch(`/api/calendar-links/${token}/actions`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer?.authToken}` },
              body: JSON.stringify({ action_type: 'delete_idea', idea_id: selectedIdea.id, calendar_type: ideaCalendarType(selectedIdea, data.calendar_type) }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || 'No se pudo eliminar la idea');
          }}
          users={data.users || []}
          calendarType={ideaCalendarType(selectedIdea, calendarType)}
          publicMaterialLinks={data.material_links_by_idea?.[selectedIdea.id] || []}
          publicAttachments={data.attachments_by_idea?.[selectedIdea.id] || []}
           publicComments={<PublicIdeaComments key={`${ideaCalendarType(selectedIdea, calendarType)}:${selectedIdea.id}`} idea={selectedIdea} shareToken={token} viewerAuthToken={viewer?.authToken} calendarType={ideaCalendarType(selectedIdea, calendarType)} onChanged={() => fetchCalendar()} />}
        />
      )}
      {viewer?.authToken && calendarData && !error && <MinimizedDock
        items={minimizedItems.flatMap(item => {
          if (item.type !== 'idea' || item.publicContext?.page !== 'calendar' || item.publicContext.token !== token || item.clientId !== calendarData.client.id) return [];
          const idea = calendarData.ideas.find(idea => idea.id === item.id && ideaCalendarType(idea, calendarType) === item.ideaCalendarType);
          if (!idea || (metadata?.month && !idea.publish_date.startsWith(`${metadata.month}-`))) return [];
          return [{ ...item, title: ideaName(idea), subtitle: calendarData.client.name }];
        })}
        onRestore={item => {
          const idea = calendarData.ideas.find(idea => idea.id === item.id && ideaCalendarType(idea, calendarType) === item.ideaCalendarType);
          if (!idea) return;
          const context = item.publicContext;
          // Only restore same-link relative URLs; never navigate to dashboard routes.
          const url = new URL(context?.url || window.location.href, window.location.origin);
          if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
          overviewReturnUrl.current = context?.returnUrl?.startsWith(`${window.location.pathname}?`) ? context.returnUrl : null;
          setPortalOverview(!!context?.portal);
          if (context?.month) setViewMonth(context.month);
          setCalendarType(item.ideaCalendarType || 'social');
          setInitialIdeaId(null);
          window.history.replaceState(overviewReturnUrl.current ? { portalIdeaReturnUrl: overviewReturnUrl.current } : null, '', `${url.pathname}${url.search}${url.hash}`);
          setSelectedIdea(idea);
          removeMinimized(item.id);
        }}
      />}
      </CalendarIdeaActionsContext.Provider>
    </div>
  );
}

function GateWithClientFetch({ token, calendarType, onEnter }: {
  token: string;
  calendarType: 'social' | 'ads';
  onEnter: (v: Viewer) => void;
}) {
  const [client, setClient] = useState<{ name: string; logo_url: string | null } | null>(null);
  const [fetchError, setFetchError] = useState('');

  useEffect(() => {
    fetch(`/api/calendar-links/${token}?type=${calendarType}&meta=1`)
      .then(r => r.json())
      .then(json => { if (json.client) setClient(json.client); else setFetchError(json.error || 'Calendario no encontrado'); })
      .catch(() => setFetchError('Error al cargar'));
  }, [token, calendarType]);

  if (fetchError) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6 text-center">
        <div className="w-full max-w-md space-y-4">
          <h1 className="text-xl font-semibold">No pudimos cargar el acceso al calendario</h1>
          <p className="text-sm text-muted-foreground" role="alert">{fetchError}</p>
          <Button onClick={() => window.location.reload()} className="gap-2 rounded-xl">
            <RefreshCw className="h-4 w-4" /> Reintentar
          </Button>
        </div>
      </div>
    );
  }
  if (!client) {
    return <PublicClientShell />;
  }
  return <AuthGate token={token} client={client} calendarType={calendarType} onEnter={onEnter} />;
}
