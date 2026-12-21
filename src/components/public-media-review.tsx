'use client';

import { useEffect, useRef, useState } from 'react';
import { ReviewGuestAvatar } from '@/components/review-guest-avatar';
import { getSupabase } from '@/lib/supabase';

type Annotation = { id: string; parent_id: string | null; body: string; author_name: string; avatar_url?: string | null; guest: boolean; guest_avatar_seed?: string | null; created_at: string; resolved: boolean; x: number | null; y: number | null; seconds: number | null; can_edit: boolean };
type Version = { id: string; filename: string; mime: string; status: string; url: string | null; media_error?: string; annotations: Annotation[] };
type Review = { title: string; entity_title?: string; me?: { id: string; full_name: string; avatar_url: string | null } | null; versions: Version[]; pending_count: number; pieces?: { id: string; title: string; versions: Version[] }[] };
type Point = { x: number; y: number };

export function PublicMediaReview({ token, internal, initialVersion, initialAnnotation }: { token?: string; internal?: { type: 'task' | 'social_idea' | 'ads_idea'; id: string; piece: string }; initialVersion?: string; initialAnnotation?: string }) {
  const [data, setData] = useState<Review | null>(null);
  const [selected, setSelected] = useState('');
  const [selectedPiece, setSelectedPiece] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mediaFailed, setMediaFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [placing, setPlacing] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [avatarSeed, setAvatarSeed] = useState('');
  const focusedInitial = useRef(false);
  useEffect(() => {
    let identity: { name?: string; seed?: string } = {};
    try { identity = JSON.parse(localStorage.getItem('nexus-review-guest') || '{}') || {}; } catch { /* Browser storage may be unavailable. */ }
    const animals = ['Pato', 'Gato', 'Zorro', 'Panda', 'Koala', 'Loro', 'Tigre', 'Conejo', 'Buhito', 'Delfin', 'Mapache', 'Carpincho'];
    const traits = ['Volador', 'Cosmico', 'Saltarin', 'Brillante', 'Bailarin', 'Curioso', 'Galactico', 'Risuenio', 'Veloz', 'Creativo', 'Saltarrocas', 'Sonador'];
    const generated = { name: typeof identity.name === 'string' && identity.name.trim() ? identity.name.slice(0, 80) : `${animals[crypto.getRandomValues(new Uint32Array(1))[0] % animals.length]} ${traits[crypto.getRandomValues(new Uint32Array(1))[0] % traits.length]}`, seed: typeof identity.seed === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(identity.seed) ? identity.seed : crypto.randomUUID() };
    setName(generated.name); setAvatarSeed(generated.seed);
    try { localStorage.setItem('nexus-review-guest', JSON.stringify(generated)); } catch { /* Keep the temporary identity in memory. */ }
  }, []);
  function editGuestName(value: string) {
    setName(value);
    try { localStorage.setItem('nexus-review-guest', JSON.stringify({ name: value, seed: avatarSeed })); } catch { /* Keep the temporary identity in memory. */ }
  }
  const [body, setBody] = useState('');
  const [time, setTime] = useState(0);
  const [drag, setDrag] = useState<{ id: string | null; point: Point | null } | null>(null);
  const media = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const video = useRef<HTMLVideoElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const generation = useRef(0);
  const dropped = useRef(false);
  const endpoint = internal ? `/api/media/review?${new URLSearchParams(internal)}` : `/api/public/reviews/${encodeURIComponent(token || '')}`;
  const piece = data?.pieces?.find(p => p.id === selectedPiece) || data?.pieces?.[0];
  const versions = piece?.versions || data?.versions || [];
  const version = versions.find(v => v.id === selected) || versions.filter(v => v.status === 'ready').at(-1) || versions.at(-1);
  const threads = version?.annotations.filter(a => !a.parent_id) || [];
  const pins = threads.filter(a => a.x !== null && a.y !== null);
  const isVideo = version?.mime.startsWith('video/');
  const pill = 'rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-blue-400 disabled:opacity-40';

  async function request(payload?: Record<string, unknown>) {
    const { data: { session }, error: sessionError } = await getSupabase().auth.getSession();
    if (sessionError) throw sessionError;
    const headers: Record<string, string> = {};
    if (session) headers.Authorization = `Bearer ${session.access_token}`;
    if (payload) headers['Content-Type'] = 'application/json';
    const response = await fetch(endpoint, payload ? { method: 'POST', headers, body: JSON.stringify(payload) } : { cache: 'no-store', headers });
    const result = await response.json().catch(() => { throw new Error('Respuesta no valida del servidor. Intenta nuevamente.'); });
    if (!response.ok) throw new Error(result.error || 'No se pudo abrir la revision');
    return result;
  }
  async function load() {
    const current = generation.current;
    try {
      const result = await request();
      if (!Array.isArray(result.versions)) throw new Error('La revision no contiene una lista de archivos valida.');
      if (current === generation.current) { setData(result); setError(''); setMediaFailed(false); }
    } catch (e) { if (current === generation.current) setError((e as Error).message); }
    finally { if (current === generation.current) setLoading(false); }
  }
  function clearDraft() { setPoint(null); setSeconds(null); setReply(null); setPlacing(false); setDrag(null); }
  useEffect(() => {
    generation.current += 1; setData(null); setSelected(initialVersion || ''); setSelectedPiece(''); setLoading(true); clearDraft(); focusedInitial.current = false;
    void load();
    let active = true;
    let lastToken: string | null | undefined;
    const { data: { subscription } } = getSupabase().auth.onAuthStateChange((_event, session) => {
      const nextToken = session?.access_token || null;
      if (nextToken === lastToken) return;
      lastToken = nextToken;
      generation.current += 1; setData(null); setLoading(true); clearDraft();
      // Leave the SDK auth lock before requesting the refreshed session.
      setTimeout(() => {
        if (!active) return;
        void load();
      }, 0);
    });
    const timer = setInterval(() => void load(), 60_000);
    return () => { active = false; subscription.unsubscribe(); generation.current += 1; clearInterval(timer); };
  }, [endpoint]); // eslint-disable-line react-hooks/exhaustive-deps
  function changeZoom(value: number, clientX?: number, clientY?: number) {
    const box = viewport.current;
    if (!box || isVideo) return;
    const next = Math.min(4, Math.max(.25, value));
    const rect = box.getBoundingClientRect();
    const x = clientX === undefined ? box.clientWidth / 2 : clientX - rect.left;
    const y = clientY === undefined ? box.clientHeight / 2 : clientY - rect.top;
    const ratio = next / zoomRef.current;
    const left = (box.scrollLeft + x - 16) * ratio + 16 - x;
    const top = (box.scrollTop + y - 16) * ratio + 16 - y;
    zoomRef.current = next; setZoom(next);
    requestAnimationFrame(() => { box.scrollLeft = left; box.scrollTop = top; });
  }
  useEffect(() => {
    zoomRef.current = 1; setZoom(1); setImageSize({ width: 0, height: 0 });
    if (viewport.current) { viewport.current.scrollLeft = 0; viewport.current.scrollTop = 0; }
  }, [version?.id]);
  useEffect(() => {
    const box = viewport.current;
    if (!box || isVideo || !version?.url || mediaFailed) return;
    const wheel = (event: WheelEvent) => {
      if (drag) return;
      event.preventDefault();
      changeZoom(zoomRef.current * Math.exp(-event.deltaY * .0015), event.clientX, event.clientY);
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, [version?.id, version?.url, isVideo, mediaFailed, loading, drag]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!initialAnnotation || !version || focusedInitial.current) return;
    const annotation = version.annotations.find(a => a.id === initialAnnotation);
    if (!annotation) return;
    focusedInitial.current = true;
    const root = annotation.parent_id ? version.annotations.find(a => a.id === annotation.parent_id) || annotation : annotation;
    focusAnnotation(root);
  }, [version, initialAnnotation]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') clearDraft(); };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, []);
  async function mutate(payload: Record<string, unknown>) {
    if (!version || busy) return;
    setBusy(true); setError('');
    const current = generation.current;
    try {
      await request({ ...payload, avatar_seed: avatarSeed, version_id: version.id });
      window.dispatchEvent(new Event('calendar-comments-changed'));
      if (current !== generation.current) return;
      if (payload.action === 'comment') { setBody(''); clearDraft(); }
      await load();
    } catch (e) { if (current === generation.current) setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function coordinates(x: number, y: number): Point | null {
    const rect = media.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height };
  }
  function draft(p: Point) {
    setPoint(p); setReply(null); setPlacing(false);
    if (video.current) { video.current.pause(); setSeconds(video.current.currentTime); }
    composer.current?.focus();
  }
  function focusAnnotation(a: Annotation) {
    setHighlight(a.id);
    if (a.seconds !== null && video.current) { video.current.pause(); video.current.currentTime = a.seconds; setTime(a.seconds); }
    document.getElementById(`activity-${a.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function startDrag(e: React.PointerEvent<HTMLButtonElement>, id: string | null) {
    e.preventDefault(); e.stopPropagation();
    dropped.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (video.current) video.current.pause();
    setDrag({ id, point: coordinates(e.clientX, e.clientY) });
  }
  function finishDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!drag) return;
    const p = coordinates(e.clientX, e.clientY);
    if (p) { dropped.current = true; if (drag.id) void mutate({ action: 'move', annotation_id: drag.id, ...p }); else draft(p); }
    setDrag(null);
  }
  const dragProps = {
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => { if (drag) setDrag({ ...drag, point: coordinates(e.clientX, e.clientY) }); },
    onPointerUp: finishDrag,
    onPointerCancel: () => setDrag(null),
  };

  return <main className={`flex flex-col bg-[#eef2f7] text-slate-900 ${internal ? 'min-h-[calc(100dvh-2.5rem)] lg:h-[calc(100dvh-2.5rem)]' : 'min-h-dvh lg:h-dvh'} lg:overflow-hidden`}>
    {error && <div role="alert" className="flex shrink-0 items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700"><span>{error}</span><button className={pill} onClick={() => void load()}>Reintentar</button></div>}
    {loading ? <div role="status" className="m-6 flex flex-1 animate-pulse items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">Cargando archivos y actividad...</div> : !version ? <section className="m-auto max-w-lg p-10 text-center"><h2 className="text-xl font-semibold">{data ? 'Todavia no hay archivos finalizados' : 'No se pudo abrir esta revision'}</h2><p className="mt-3 text-sm text-slate-500">{data?.pending_count ? 'La subida sigue pendiente. El equipo debe finalizarla para mostrar el archivo aqui.' : data ? 'Este enlace corresponde a una pieza sin versiones disponibles. Pide al equipo que complete la subida.' : 'El enlace puede haber vencido o sido revocado. Reintenta o solicita un nuevo enlace.'}</p><button className={`${pill} mt-5`} onClick={() => void load()}>Volver a cargar</button></section> : <div className="grid min-h-0 flex-1 gap-4 p-3 md:p-5 lg:grid-cols-[minmax(0,1fr)_390px]">
      <section className="flex min-h-0 min-w-0 flex-col gap-3">
        <div className="relative min-h-0 min-w-0 flex-1">
        {!isVideo && version.url && !mediaFailed && <div aria-label="Zoom de imagen" className="absolute right-3 top-3 z-30 flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 p-1 shadow-sm"><button type="button" aria-label="Alejar imagen" className={pill} disabled={zoom <= .25} onClick={() => changeZoom(zoomRef.current / 1.25)}>-</button><output className="min-w-12 text-center text-xs">{Math.round(zoom * 100)}%</output><button type="button" aria-label="Acercar imagen" className={pill} disabled={zoom >= 4} onClick={() => changeZoom(zoomRef.current * 1.25)}>+</button><button type="button" aria-label="Restablecer zoom" className={pill} onClick={() => changeZoom(1)}>Restablecer</button></div>}
        <div ref={viewport} tabIndex={0} aria-label="Visor de archivo; usa la rueda para ampliar y arrastra el fondo para recorrer la imagen" onPointerDown={e => { if (isVideo || placing || drag || e.button !== 0 || (e.target as HTMLElement).closest('button')) return; const box = e.currentTarget; pan.current = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop }; box.setPointerCapture(e.pointerId); }} onPointerMove={e => { if (!pan.current) return; e.currentTarget.scrollLeft = pan.current.left - (e.clientX - pan.current.x); e.currentTarget.scrollTop = pan.current.top - (e.clientY - pan.current.y); }} onPointerUp={() => { pan.current = null; }} onPointerCancel={() => { pan.current = null; }} className={`no-scrollbar h-[55dvh] min-h-[260px] max-w-full overflow-auto overscroll-contain rounded-2xl border bg-white lg:h-full ${!isVideo && !placing ? 'cursor-grab touch-pan-x touch-pan-y' : ''} ${placing || drag ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200'}`}>
          <div className="flex min-h-full min-w-full w-max items-start justify-start p-4">
          {!version.url || mediaFailed ? <div className="max-w-sm p-8 text-center"><h3 className="font-semibold">{version.status === 'deleted' ? 'Archivo eliminado' : version.status === 'archived' ? 'Original archivado' : 'No se pudo mostrar el archivo'}</h3><p className="mt-2 text-sm text-slate-500">{version.media_error || 'El historial y los comentarios se conservan. Actualiza los enlaces o solicita el original al equipo.'}</p><button className={`${pill} mt-4`} onClick={() => void load()}>Actualizar enlaces</button></div> : <div ref={media} style={!isVideo && imageSize.width ? { width: imageSize.width * zoom, height: imageSize.height * zoom } : undefined} className={`relative w-fit shrink-0 ${placing ? 'cursor-crosshair' : ''}`} onClick={e => { if (!(e.target as HTMLElement).closest('button') && placing) { const p = coordinates(e.clientX, e.clientY); if (p) draft(p); } }}>
            {isVideo ? <video key={version.id} ref={video} src={version.url} playsInline preload="metadata" controls={!placing && !drag} className="block max-h-[50dvh] max-w-[min(80vw,900px)] lg:max-w-[calc(100vw-470px)] lg:max-h-[85dvh]" onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onError={() => setMediaFailed(true)} /> : <img key={version.id} src={version.url} alt={version.filename} draggable={false} onLoad={e => { const image = e.currentTarget; const box = viewport.current; if (!box) return; const fit = Math.min(1, (box.clientWidth - 32) / image.naturalWidth, (box.clientHeight - 32) / image.naturalHeight); setImageSize({ width: image.naturalWidth * fit, height: image.naturalHeight * fit }); }} onError={() => setMediaFailed(true)} style={imageSize.width ? { width: '100%', height: '100%' } : { maxWidth: '80vw', maxHeight: '50dvh' }} className="block max-w-none" />}
            {pins.map((a, i) => {
              if (isVideo && (a.seconds === null || Math.abs(a.seconds - time) >= 1) && highlight !== a.id) return null;
              const p = drag?.id === a.id && drag.point ? drag.point : { x: a.x!, y: a.y! };
              return <button key={a.id} type="button" aria-label={`Punto ${i + 1}: ${a.body}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} className={`absolute z-10 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow-md ${a.resolved ? 'bg-emerald-600' : 'bg-blue-600'} ${highlight === a.id ? 'ring-4 ring-blue-300' : ''}`} onClick={() => focusAnnotation(a)} onPointerDown={a.can_edit && !busy ? e => startDrag(e, a.id) : undefined} {...dragProps}>{i + 1}</button>;
            })}
            {(drag?.id === null ? drag.point : point) && (() => { const p = drag?.id === null ? drag.point! : point!; return <button type="button" aria-label="Mover punto nuevo" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} className="absolute z-20 h-9 w-9 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-blue-600 text-white" onPointerDown={e => startDrag(e, null)} {...dragProps}>+</button>; })()}
          </div>}
          </div>
        </div>
        </div>
      </section>
      <aside aria-label="Actividad de revision" className="no-scrollbar flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-2xl border border-slate-200 bg-white">
        <header className="space-y-3 border-b border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Espacio de revision</span><button type="button" className={pill} disabled={busy || loading} onClick={() => void load()}>Actualizar</button></div><h1 className="break-words text-lg font-semibold">{data?.entity_title || data?.title || 'Revision de archivos'}</h1>{!internal && data?.me && <a href="/dashboard" className="inline-block text-sm font-medium text-blue-600">Volver a la app</a>}</header>
        {!!data?.pieces?.length && <nav aria-label="Piezas compartidas" className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 p-4">{data.pieces.map(p => {
          const latest = p.versions.filter(v => v.status === 'ready').at(-1);
          return <button key={p.id} type="button" disabled={busy} aria-pressed={piece?.id === p.id} onClick={() => { setSelectedPiece(p.id); setSelected(''); clearDraft(); setHighlight(null); setMediaFailed(false); setTime(0); }} className={`w-24 rounded-xl border p-1.5 text-left ${piece?.id === p.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>{latest?.url && latest.mime.startsWith('image/') ? <img src={latest.url} alt="" className="h-12 w-full rounded-lg object-contain" /> : <span className="block py-3 text-xs">Archivo</span>}<span className="block truncate text-xs">{p.title}</span></button>;
        })}</nav>}
        <div className="space-y-3 p-4"><div className="min-w-0"><h2 className="break-words text-sm font-semibold">{piece?.title || data?.title}</h2><p className="break-all text-xs text-slate-500">Version {versions.indexOf(version) + 1} · {version.filename}</p></div>
          <div className="flex gap-2"><button type="button" className={`${pill} touch-none`} disabled={!version.url || mediaFailed || busy} onPointerDown={e => startDrag(e, null)} {...dragProps} onClick={() => { if (dropped.current) { dropped.current = false; return; } setPlacing(!placing); if (video.current) video.current.pause(); }}>+ Agregar punto</button>{version.url && <a href={version.url} target="_blank" rel="noreferrer" className={pill}>Abrir original</a>}</div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-500"><span>{placing || drag ? 'Toca el archivo para ubicar el punto. Escape cancela.' : 'Activa Agregar punto para comentar. En imagen: rueda para zoom y arrastrar el fondo para desplazar.'}</span>{isVideo && version.url && <button className={pill} onClick={() => { video.current?.pause(); setSeconds(video.current?.currentTime ?? 0); setPoint(null); setReply(null); composer.current?.focus(); }}>Comentar momento actual</button>}</div>
        <nav aria-label="Versiones de esta pieza" className="flex shrink-0 gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3">{versions.map((v, i) => <button key={v.id} type="button" disabled={busy} aria-pressed={version.id === v.id} onClick={() => { setSelected(v.id); clearDraft(); setHighlight(null); setMediaFailed(false); setTime(0); }} className={`w-28 shrink-0 rounded-xl border p-1.5 text-left ${version.id === v.id ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500' : 'border-slate-200'}`}>
          {v.url && v.mime.startsWith('image/') ? <img src={v.url} alt="" loading="lazy" className="h-14 w-full rounded-lg bg-slate-100 object-contain" /> : <span className="flex h-14 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">{v.status === 'deleted' ? 'Eliminado' : v.status === 'archived' ? 'Archivado' : 'Video'}</span>}<span className="mt-1 block text-xs font-semibold">Version {i + 1}</span><span className="block truncate text-[10px] text-slate-500">{v.filename}</span></button>)}</nav>
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="text-xs font-bold uppercase tracking-[.16em]">Actividad</h2><span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-500">{threads.filter(a => !a.resolved).length} pendientes</span></div>
        <div className="shrink-0 space-y-3 p-4">
          {!threads.length && <div className="px-5 py-10 text-center"><p className="text-sm font-semibold">El primer comentario empieza aqui</p><p className="mt-2 text-xs leading-5 text-slate-500">Marca un punto sobre el archivo para dejar una indicacion precisa, o escribe un comentario general.</p></div>}
          {[...threads].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)).map(a => <article id={`activity-${a.id}`} key={a.id} onMouseEnter={() => setHighlight(a.id)} onMouseLeave={() => setHighlight(null)} onFocus={() => setHighlight(a.id)} onBlur={() => setHighlight(null)} className={`rounded-xl border p-3 transition-colors ${highlight === a.id ? 'border-blue-400 bg-blue-50' : 'border-slate-200'}`}>
            <div className="flex items-start gap-2">{a.guest ? <ReviewGuestAvatar seed={a.guest_avatar_seed || a.author_name} /> : a.avatar_url ? <img src={a.avatar_url} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">{a.author_name.slice(0, 2).toUpperCase()}</span>}<div className="min-w-0 flex-1"><p className="break-words text-xs font-semibold">{a.author_name}</p><p className="text-[10px] text-slate-400">{new Date(a.created_at).toLocaleString()}{a.guest ? ' · Invitado no verificado' : ''}</p></div></div>
            <div className="my-2 flex gap-2">{a.x !== null && <button className="text-xs font-semibold text-blue-600" onClick={() => focusAnnotation(a)}>Punto {pins.findIndex(p => p.id === a.id) + 1}</button>}{a.seconds !== null && <button className="text-xs text-blue-600" onClick={() => focusAnnotation(a)}>{a.seconds.toFixed(1)} s</button>}<span className={`text-[10px] ${a.resolved ? 'text-emerald-600' : 'text-slate-400'}`}>{a.resolved ? 'Resuelto' : 'Pendiente'}</span></div>
            <p className="whitespace-pre-wrap break-words text-sm leading-6">{a.body}</p>
            {version.annotations.filter(r => r.parent_id === a.id).map(r => <div key={r.id} className="mt-3 border-l-2 border-slate-200 pl-3"><div className="flex items-center gap-2">{r.guest ? <ReviewGuestAvatar seed={r.guest_avatar_seed || r.author_name} /> : r.avatar_url ? <img src={r.avatar_url} alt="" className="h-6 w-6 rounded-full object-cover" /> : <span className="text-xs font-semibold">{r.author_name.slice(0, 2).toUpperCase()}</span>}<p className="text-[10px] text-slate-500">{r.author_name}{r.guest ? ' · No verificado' : ''} · {new Date(r.created_at).toLocaleString()}</p></div><p className="whitespace-pre-wrap break-words text-xs leading-5">{r.body}</p></div>)}
            <div className="mt-3 flex gap-4 text-xs"><button className="text-blue-600" onClick={() => { clearDraft(); setReply(a.id); composer.current?.focus(); }}>Responder</button>{a.can_edit && <button disabled={busy} className="text-slate-500" onClick={() => void mutate({ action: 'resolve', annotation_id: a.id, resolved: !a.resolved })}>{a.resolved ? 'Reabrir' : 'Resolver'}</button>}</div>
          </article>)}
        </div>
        <form className="shrink-0 space-y-2 border-t border-slate-200 bg-slate-50 p-4" onSubmit={e => { e.preventDefault(); void mutate({ action: 'comment', name, body, parent_id: reply, ...(!reply && point ? point : {}), seconds: reply ? null : seconds }); }}>
          <div className="flex items-center justify-between text-[11px] text-slate-500"><span>{reply ? 'Respuesta al hilo' : point ? 'Nuevo punto sobre el archivo' : seconds !== null ? `Momento ${seconds.toFixed(1)} s` : 'Comentario general'}</span>{(point || reply || seconds !== null || placing) && <button type="button" className="text-blue-600" onClick={clearDraft}>Cancelar seleccion</button>}</div>
          {!internal && (data?.me ? <div className="flex items-center gap-2">{data.me.avatar_url ? <img src={data.me.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs text-white">{data.me.full_name?.slice(0, 2).toUpperCase()}</span>}<span className="text-xs font-semibold">{data.me.full_name}<span className="block text-[10px] font-normal text-slate-500">Cuenta verificada</span></span></div> : <div className="flex items-center gap-2">{avatarSeed && <ReviewGuestAvatar seed={avatarSeed} />}<label className="min-w-0 flex-1 text-[10px] text-slate-500">Alias temporal editable, recordado en este navegador<input aria-label="Tu nombre para invitados no verificados" placeholder="Tu alias temporal" maxLength={80} value={name} onChange={e => editGuestName(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base md:text-xs" /></label></div>)}
          <textarea ref={composer} aria-label="Comentario" placeholder="Escribe una indicacion o comentario..." required maxLength={4000} value={body} onChange={e => setBody(e.target.value)} className="min-h-20 w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-base md:text-sm" />
          <button disabled={busy || !body.trim()} type="submit" className="w-full rounded-full bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40">{busy ? 'Enviando...' : 'Enviar comentario'}</button>
        </form>
      </aside>
    </div>}
  </main>;
}
