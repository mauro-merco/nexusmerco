'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Upload } from 'tus-js-client';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/auth-store';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { PublicMediaReview } from '@/components/public-media-review';
import { Copy, ExternalLink, Film, ImagePlus, Images, Link2, MessageCircle, RefreshCw, ShieldOff, Trash2, UploadCloud } from 'lucide-react';

type Annotation = { id: string; parent_id: string | null; body: string; author_name: string; guest: boolean; created_at: string; resolved: boolean; x: number | null; y: number | null; seconds: number | null };
type Version = { id: string; filename: string; mime: string; status: string; url: string | null; created_at: string; storage_deleted_at?: string | null; annotations: Annotation[] };
type Piece = { id: string; title: string; versions: Version[]; pending?: { id: string; filename: string }[]; links: { token: string; scope: 'piece' | 'entity' }[] };
function MediaAction({ tip, ...props }: ComponentProps<typeof Button> & { tip: string }) {
  return <Tooltip><TooltipTrigger render={<Button {...props} />} /><TooltipContent>{tip}</TooltipContent></Tooltip>;
}
async function api(url: string, body?: unknown) {
  const response = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'No se pudo completar');
  return data;
}

export function EntityMedia({ type, id }: { type: 'task' | 'social_idea' | 'ads_idea'; id: string }) {
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [canUpload, setCanUpload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [target, setTarget] = useState('');
  const [review, setReview] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Version | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<Upload | null>(null);
  const reservation = useRef<{ file: File; version_id: string; path: string; token: string; bucket: string; endpoint: string } | null>(null);
  const mounted = useRef(true);
  const base = { type, id };
  async function load() {
    try { const data = await api(`/api/media?type=${type}&id=${id}`); if (mounted.current) { setPieces(data.data); setCanUpload(data.canUpload); } }
    catch (e) { if (mounted.current) setError((e as Error).message); }
  }
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; void uploadRef.current?.abort(); }; }, [type, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!localFile) { setPreview(''); return; }
    const url = URL.createObjectURL(localFile); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [localFile]);
  async function send(file?: File) {
    if (busy || actionBusy) return;
    if (file) {
      if (reservation.current) { setError('Reintenta o cancela la subida pendiente antes de seleccionar otro archivo.'); return; }
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];
      if (!allowed.includes(file.type) || file.size <= 0 || file.size > (file.type.startsWith('video/') ? 300 : 20) * 1024 * 1024) { setError('Usa JPG, PNG, WebP o GIF hasta 20 MB; MP4 o WebM hasta 300 MB.'); return; }
      setLocalFile(file); setProgress(0);
    }
    setError(''); setBusy(true);
    try {
      if (file) {
        const data = await api('/api/media', { ...base, action: 'upload', filename: file.name, mime: file.type, bytes: file.size, piece_id: target || undefined });
        reservation.current = { ...data, file };
        await load();
      }
      const r = reservation.current;
      if (!r) throw new Error('Selecciona un archivo');
      if (!file) {
        const renewed = await api('/api/media', { ...base, action: 'renew', version_id: r.version_id });
        if (renewed.finalized) { reservation.current = null; setLocalFile(null); await load(); return; }
        r.token = renewed.token;
      }
      const { getSupabase } = await import('@/lib/supabase');
      const { data: { session }, error: sessionError } = await getSupabase().auth.getSession();
      if (sessionError || !session?.access_token) throw new Error('Tu sesion vencio. Volve a ingresar antes de subir el archivo.');
      await new Promise<void>((resolve, reject) => {
        const upload = new Upload(r.file, {
          endpoint: r.endpoint,
          chunkSize: 6 * 1024 * 1024,
          retryDelays: [0, 1000, 3000, 5000, 10000],
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            'x-signature': r.token,
            apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          },
          metadata: { bucketName: r.bucket, objectName: r.path, contentType: r.file.type, cacheControl: '0' },
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          fingerprint: async () => `nexus-media:${r.version_id}`,
          onProgress: (sent, total) => { if (mounted.current) setProgress(Math.round(sent / total * 100)); },
          onError: error => {
            const status = 'originalResponse' in error ? error.originalResponse?.getStatus() : undefined;
            reject(new Error(status === 403 && /row.level security/i.test(error.message) ? 'Storage rechazo la reserva de subida. Falta aplicar la migracion 00089_media_upload_policies.sql o revisar sus politicas en Supabase.' : status === 401 ? 'Tu sesion de Storage vencio. Volve a ingresar y reintenta la subida.' : 'No se pudo subir el archivo. Reintenta para continuar la misma subida.'));
          },
          onSuccess: () => resolve(),
        });
        uploadRef.current = upload;
        void upload.findPreviousUploads().then(previous => { if (previous[0]) upload.resumeFromPreviousUpload(previous[0]); upload.start(); }).catch(reject);
      });
      await api('/api/media', { ...base, action: 'finalize', version_id: r.version_id });
      reservation.current = null;
      setLocalFile(null);
      await load();
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) setBusy(false); }
  }
  async function share(piece: Piece, revoke = false, scope: 'piece' | 'entity' = 'piece') {
    setActionBusy(true);
    try {
      setError('');
      await api('/api/media', { ...base, action: revoke ? 'revoke' : 'share', piece_id: piece.id, scope });
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setActionBusy(false); }
  }
  const colorful = 'h-11 rounded-xl px-4 font-semibold shadow-sm motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-blue-500';
  const shareAnchor = pieces.find(p => p.versions.some(v => v.status === 'ready'));
  const collectionLinks = pieces.flatMap(p => p.links.filter(l => l.scope === 'entity').map(l => ({ ...l, piece: p })));
  return <TooltipProvider><section className="min-w-0 shrink-0 space-y-4 rounded-2xl border border-blue-500/20 bg-card p-4 sm:p-5">
    <div className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20"><Images className="size-6" /></span><div><h3 className="text-lg font-bold tracking-tight">MediaKit</h3><p className="text-xs leading-5 text-muted-foreground">Imagenes, videos y feedback en un solo lugar. Cada version conserva su revision.</p></div></div>
    {canUpload && <div onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }} onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length !== 1) { setError('Arrastra un archivo por vez.'); return; } void send(e.dataTransfer.files[0]); }} className={`space-y-3 rounded-2xl border-2 border-dashed p-4 ${dragging ? 'border-blue-500 bg-blue-500/15' : 'border-blue-500/25 bg-blue-500/5'}`}>
      <div className="flex items-center gap-3"><UploadCloud className="size-7 shrink-0 text-blue-500" /><div><p className="text-sm font-semibold">Arrastra tu pieza hasta aqui</p><p className="text-xs text-muted-foreground">Imagen hasta 20 MB · MP4 / WebM hasta 300 MB</p></div></div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Destino de la subida" value={target} onChange={e => setTarget(e.target.value)} disabled={busy || !!reservation.current} className="h-11 min-w-0 max-w-full flex-1 rounded-xl border bg-background px-3 text-sm"><option value="">Nueva pieza</option>{pieces.map(p => <option key={p.id} value={p.id}>Nueva version: {p.title}</option>)}</select>
        <input ref={fileInput} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void send(file); }} />
        <MediaAction tip="Seleccionar una imagen o video; no reemplaza versiones anteriores" className={`${colorful} bg-blue-600 text-white hover:bg-blue-700`} disabled={busy || actionBusy || !!reservation.current} onClick={() => fileInput.current?.click()}><ImagePlus className="size-4" />{busy ? `Subiendo ${progress}%` : 'Subir archivo'}</MediaAction>
        {!busy && reservation.current && <MediaAction tip="Continua la misma subida sin crear otra version" className={`${colorful} bg-amber-500 text-black hover:bg-amber-400`} onClick={() => void send()}><RefreshCw className="size-4" />Reintentar</MediaAction>}
      </div>
      {localFile && preview && <div className="flex items-center gap-3 rounded-xl border bg-background p-2">{localFile.type.startsWith('image/') ? <img src={preview} alt={`Vista previa local: ${localFile.name}`} className="size-16 rounded-lg object-cover" /> : <Film className="m-3 size-10 text-blue-500" />}<div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{localFile.name}</p><p className="text-xs text-muted-foreground">{busy ? `Subiendo ${progress}%` : 'Vista previa local; aun no finalizada'}</p>{busy && <progress aria-label="Progreso de subida" value={progress} max={100} className="mt-2 h-2 w-full accent-blue-600" />}</div>{!busy && !reservation.current && <Button variant="ghost" onClick={() => setLocalFile(null)}>Descartar</Button>}</div>}
    </div>}
    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    {notice && <p role="status" className="text-xs text-emerald-600">{notice}</p>}
    {canUpload && (shareAnchor || collectionLinks.length > 0) && <div className="space-y-2 rounded-xl border border-violet-500/20 bg-violet-500/5 p-3"><p className="text-sm font-semibold">Enlace publico de piezas</p><p className="text-xs text-muted-foreground">Comparte todas las piezas y sus versiones, incluidas las futuras. Permite marcar puntos y comentar sin mostrar datos de la tarea. Cualquier persona con el enlace puede acceder.</p>{!collectionLinks.length && shareAnchor && <Button disabled={busy || actionBusy} onClick={() => void share(shareAnchor, false, 'entity')}><Link2 className="size-4" />Compartir todas las piezas</Button>}{collectionLinks.map(link => <div key={link.token} className="flex flex-wrap items-center gap-2"><a href={`/r/${link.token}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all text-xs underline">/r/{link.token}</a><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/r/${link.token}`); setNotice('Enlace de todas las piezas copiado'); } catch { setError('No se pudo copiar el enlace.'); } }}><Copy className="size-4" />Copiar</Button><Button variant="ghost" disabled={actionBusy} onClick={() => void share(link.piece, true, 'entity')}><ShieldOff className="size-4" />Revocar</Button></div>)}</div>}
    {!pieces.length && <div className="rounded-xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">Las piezas que subas apareceran aqui con su vista previa y comentarios.</div>}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{pieces.map(original => {
      const piece = { ...original, links: original.links.filter(link => link.scope === 'piece') };
      const latest = piece.versions.filter(v => v.status === 'ready').at(-1);
      const last = latest || piece.versions.at(-1);
      return <article key={piece.id} className="overflow-hidden rounded-2xl border bg-background shadow-sm">
        <button type="button" disabled={!piece.versions.length} aria-label={`Abrir y comentar ${piece.title}`} onClick={() => setReview(piece.id)} className="group relative flex h-32 w-full items-center justify-center overflow-hidden bg-muted/40 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default">
          {latest?.url && latest.mime.startsWith('image/') ? <img src={latest.url} alt={piece.title} loading="lazy" className="h-full w-full object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.02]" /> : latest?.url && latest.mime.startsWith('video/') ? <video src={latest.url} preload="metadata" muted playsInline className="h-full w-full object-contain" /> : <div className="flex flex-col items-center gap-2 text-muted-foreground"><Images className="size-10" /><span className="text-xs">{last?.status === 'deleted' ? 'Archivo eliminado · historial conservado' : last?.status === 'archived' ? 'Original archivado' : 'Subida pendiente'}</span></div>}
          {piece.versions.length > 0 && <span className="absolute bottom-3 right-3 flex items-center gap-2 rounded-full bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-lg"><MessageCircle className="size-4" />Abrir y comentar</span>}
        </button>
        <div className="space-y-3 p-4"><div><h4 className="break-words text-sm font-bold">{piece.title}</h4><p className="mt-1 text-xs text-muted-foreground">{piece.versions.length} versiones · {piece.versions.reduce((n, v) => n + v.annotations.length, 0)} comentarios</p></div>
          {canUpload && piece.pending?.map(v => <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/10 p-3 text-xs"><span className="break-all">Subida pendiente: {v.filename}</span><Button className="h-10 rounded-xl" variant="outline" disabled={busy || actionBusy} onClick={async () => { setActionBusy(true); try { await uploadRef.current?.abort(); await api('/api/media', { ...base, action: 'cancel', version_id: v.id }); if (reservation.current?.version_id === v.id) { reservation.current = null; setLocalFile(null); } await load(); } catch (e) { setError((e as Error).message); } finally { setActionBusy(false); } }}>Cancelar subida</Button></div>)}
          <div className="flex flex-wrap gap-2">
            <MediaAction tip="Marca puntos, arrastralos y responde desde esta tarea, sin enlace publico" className={`${colorful} bg-blue-600 text-white hover:bg-blue-700`} disabled={!piece.versions.length} onClick={() => setReview(piece.id)}><MessageCircle className="size-4" />Revisar pieza</MediaAction>
            {latest?.url && <Tooltip><TooltipTrigger render={<a href={latest.url} target="_blank" rel="noreferrer" className={`${colorful} inline-flex items-center gap-2 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300`} />}><ExternalLink className="size-4" />Abrir original</TooltipTrigger><TooltipContent>Abrir el archivo a tamano completo</TooltipContent></Tooltip>}
            {canUpload && <MediaAction tip="Crea un enlace para invitados; no es necesario para la revision interna" className={`${colorful} bg-violet-600 text-white hover:bg-violet-700`} disabled={busy || actionBusy || !latest} onClick={() => void share(piece)}><Link2 className="size-4" />Compartir</MediaAction>}
          </div>
          {piece.links?.map(link => <div key={link.token} className="flex flex-wrap items-center gap-2 rounded-xl bg-violet-500/5 p-2"><a href={`/r/${link.token}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 px-2 text-xs font-medium text-violet-600 dark:text-violet-300"><ExternalLink className="size-4" />Revision compartida</a><MediaAction tip="Copia el enlace publico para compartir con invitados" variant="outline" className="h-10 rounded-xl" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/r/${link.token}`); setNotice('Enlace copiado'); } catch { setError('No se pudo copiar. Abre la revision y copia la URL.'); } }}><Copy className="size-4" />Copiar enlace</MediaAction></div>)}
          {canUpload && <div className="flex flex-wrap items-center gap-2 border-t pt-3">{piece.links?.length > 0 && <MediaAction tip="Desactiva todos los enlaces publicos de esta pieza" variant="ghost" className="h-10 rounded-xl text-violet-600" disabled={actionBusy} onClick={() => void share(piece, true)}><ShieldOff className="size-4" />Revocar enlaces</MediaAction>}{piece.versions.filter(v => v.status === 'ready' || v.status === 'deleted').map((v) => <MediaAction key={v.id} tip={`Elimina definitivamente ${v.filename}, sus comentarios, puntos y actividad`} variant="ghost" className="h-10 rounded-xl bg-red-500/10 text-red-600 hover:bg-red-500/20 dark:text-red-400" disabled={busy || actionBusy} onClick={() => setDeleting(v)}><Trash2 className="size-4" />{v.status === 'deleted' ? 'Completar borrado' : 'Eliminar'} V{piece.versions.indexOf(v) + 1}</MediaAction>)}</div>}
        </div>
      </article>;
    })}</div>
    <Dialog open={!!review} onOpenChange={open => { if (!open) { setReview(null); void load(); } }}><DialogContent className="h-dvh max-h-dvh w-screen max-w-none gap-0 overflow-y-auto rounded-none p-0 pt-10 sm:max-w-none"><DialogTitle className="sr-only">Revision interna de la pieza</DialogTitle><DialogDescription className="sr-only">Versiones, puntos y comentarios con tu identidad verificada.</DialogDescription>{review && <PublicMediaReview internal={{ type, id, piece: review }} />}</DialogContent></Dialog>
    <Dialog open={!!deleting} onOpenChange={open => { if (!open && !actionBusy) setDeleting(null); }}><DialogContent><DialogTitle>Eliminar version definitivamente</DialogTitle><DialogDescription>Se eliminara {deleting?.filename} con todos sus comentarios, respuestas, puntos y actividad asociada. Si es la ultima version, tambien desaparece la tarjeta. No afecta otras versiones ni copias en Drive. Los enlaces del archivo ya emitidos pueden seguir en cache hasta 15 minutos.</DialogDescription><p className="text-xs text-muted-foreground">Las versiones de backups activos o confirmados estan protegidas. El flujo separado de archivar originales respaldados conserva su historial.</p><div className="flex justify-end gap-2"><Button variant="ghost" disabled={actionBusy} onClick={() => setDeleting(null)}>Cancelar</Button><Button variant="destructive" disabled={actionBusy} onClick={async () => { if (!deleting) return; setActionBusy(true); setError(''); try { await api('/api/media', { ...base, action: 'delete_version', version_id: deleting.id }); setDeleting(null); setTarget(''); setNotice('Version, comentarios, puntos y actividad eliminados.'); window.dispatchEvent(new Event('calendar-comments-changed')); } catch (e) { setError((e as Error).message); setDeleting(null); } finally { await load(); setActionBusy(false); } }}><Trash2 className="size-4" />{actionBusy ? 'Eliminando...' : 'Eliminar definitivamente'}</Button></div></DialogContent></Dialog>
  </section></TooltipProvider>;
}

type MonthlyArchive = { id: string; month: string; status: string; error: string | null; drive_url: string | null; confirmed_at: string | null; confirmed_by: string | null; deleted_at: string | null; deleted_by: string | null; downloads: { name: string; url: string }[] };
export function MonthlyMediaArchive({ type, id, selectedMonth }: { type: 'task' | 'month'; id: string; selectedMonth?: string }) {
  const staff = useAuthStore(s => s.user?.role === 'admin' || s.user?.role === 'operador');
  const task = type === 'task';
  const previous = new Date(); previous.setUTCDate(1); previous.setUTCMonth(previous.getUTCMonth() - 1);
  const [month, setMonth] = useState(selectedMonth || previous.toISOString().slice(0, 7));
  const [backup, setBackup] = useState<{ ready: boolean; pending: boolean; count: number } | null>(null);
  const [archives, setArchives] = useState<MonthlyArchive[]>([]);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drive, setDrive] = useState('');
  const [backupComplete, setBackupComplete] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const endpoint = '/api/media/archives';
  async function load() {
    try { const response = await api(`${endpoint}?type=${type}&id=${id}`); setArchives(response.data); setAdmin(response.admin); setBackup(response.backup); }
    catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { if (!staff) return; void load(); const timer = setInterval(() => void load(), 15000); return () => clearInterval(timer); }, [type, id, staff]); // eslint-disable-line react-hooks/exhaustive-deps
  async function action(payload: Record<string, unknown>) {
    setBusy(true); setError('');
    try { await api(endpoint, { type, id, ...payload }); setConfirmation(''); await load(); if (task && payload.action === 'confirm') { const state = await api(`${endpoint}?type=task&id=${id}`); if (state.backup?.ready) window.dispatchEvent(new CustomEvent('task-backup-updated', { detail: { id, pending: false } })); } }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const archive = task ? archives[0] : archives.find(a => a.month === month && a.status !== 'failed') || archives.find(a => a.month === month);
  const labels: Record<string, string> = { queued: 'En cola: requiere el worker de archivos activo', processing: 'Preparando ZIP', ready: 'ZIP listos para descargar', failed: 'Preparacion fallida', delete_queued: 'Borrado autorizado por administrador: en cola del worker', deleting: 'Eliminando originales de la instantanea', deleted: 'Originales archivados; historial conservado' };
  if (!staff) return null;
  return <details id={task ? `task-backup-${id}` : undefined} open={task || undefined} className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900 dark:bg-blue-950/20">
    <summary className="cursor-pointer text-sm font-semibold">{task ? 'Backup de piezas de esta tarea' : 'PREPARAR ZIP DEL MES'}</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-muted-foreground">{task ? 'Incluye solo las versiones originales finalizadas de esta tarea, sin filtro de mes. Descarga todos los ZIP, subilos manualmente a Drive y confirma el enlace antes de cerrar.' : 'Incluye todas las tareas, Redes y ADS del cliente. El mes corresponde a la finalizacion de la subida en UTC, no a la fecha de publicacion.'} No se elimina nada automaticamente. El enlace y la confirmacion son una declaracion del equipo, no una verificacion automatica de Drive.</p>
      {task && backup && <p className="text-sm">{backup.pending ? 'Hay subidas pendientes: terminalas o cancelalas antes de cerrar.' : backup.count === 0 ? 'No hay piezas originales alojadas para archivar. No se requiere un ZIP para cerrar.' : backup.ready ? 'Respaldo confirmado y actualizado. Ya podes volver a cerrar la tarea.' : 'Esta tarea no tiene backup de piezas actualizado. Si omitis este paso, sigue abierta.'}</p>}
      {!task && <input aria-label="Mes cerrado" type="month" value={month} onChange={e => { setMonth(e.target.value); setDrive(''); setBackupComplete(false); setConfirmation(''); }} className="rounded-xl border bg-background p-2" />}
      {(!archive || ['failed', 'deleted'].includes(archive.status) || task && archive.confirmed_at && !backup?.ready) && <Button size="sm" disabled={busy || !month || task && (!backup || backup.pending || backup.count === 0)} onClick={() => void action({ action: 'prepare', month })}>{task ? 'Preparar ZIP de esta tarea' : 'Preparar ZIP del mes'}</Button>}
      {archive && <div className="space-y-3">
        <p className="text-sm">{labels[archive.status] || archive.status}</p>
        {archive.error && <p className="text-xs text-red-600">{archive.error}</p>}
        {archive.downloads.map(file => <a className="block break-all text-sm text-blue-600 underline" key={file.name} href={file.url} rel="noreferrer">Descargar {file.name}</a>)}
        {archive.drive_url && <p className="break-all text-xs">Respaldo: <a className="underline" href={archive.drive_url} target="_blank" rel="noreferrer">Google Drive</a><br />Confirmado {archive.confirmed_at ? new Date(archive.confirmed_at).toLocaleString() : ''} · Usuario {archive.confirmed_by}</p>}
        {archive.deleted_at && <p className="break-all text-xs">Eliminado {new Date(archive.deleted_at).toLocaleString()} · Administrador {archive.deleted_by}</p>}
        {archive.status === 'ready' && !archive.confirmed_at && <>
          <input aria-label="URL del respaldo" type="url" placeholder="https://drive.google.com/drive/folders/..." value={drive} onChange={e => setDrive(e.target.value)} className="w-full rounded-xl border bg-background p-2 text-base" />
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={backupComplete} onChange={e => setBackupComplete(e.target.checked)} />Subi todos los ZIP a Drive y verifique que el respaldo esta completo y se puede descargar.</label>
          <Button size="sm" disabled={busy || !drive || !backupComplete} onClick={() => void action({ action: 'confirm', archive_id: archive.id, drive_url: drive, backup_complete: backupComplete })}>Confirmar respaldo manual</Button>
        </>}
        {admin && archive.status === 'ready' && archive.confirmed_at && <div className="space-y-2 rounded-xl border border-red-300 p-3">
          <p className="text-xs text-red-600">Accion separada e irreversible. Elimina SOLO los originales incluidos en estos ZIP. Los enlaces firmados emitidos antes del borrado pueden seguir en cache hasta 15 minutos. Los comentarios y versiones se conservan.</p>
          <input aria-label="Confirmacion de borrado" value={confirmation} onChange={e => setConfirmation(e.target.value)} placeholder={`ELIMINAR ${archive.month}`} className="w-full rounded-xl border bg-background p-2" />
          <Button size="sm" variant="destructive" disabled={busy || confirmation !== `ELIMINAR ${archive.month}`} onClick={() => void action({ action: 'delete', archive_id: archive.id, confirmation })}>Eliminar originales respaldados</Button>
        </div>}
      </div>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  </details>;
}

export { PublicMediaReview as MediaReview } from '@/components/public-media-review';
