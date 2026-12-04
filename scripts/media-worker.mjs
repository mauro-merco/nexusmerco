// Run outside Next/Vercel with a persistent Node process and temporary disk.
import { createClient } from '@supabase/supabase-js';
import archiver from 'archiver';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline, finished } from 'node:stream/promises';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Configure Supabase URL and service role in .env.local');
const db = createClient(url, key, { auth: { persistSession: false } });
const maxPart = 400 * 1024 * 1024;
const safe = value => String(value).normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 100) || 'archivo';
const csv = value => { const text = String(value ?? ''); return `"${(/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replace(/"/g, '""')}"`; };
function requireData(response) { if (response.error) throw response.error; return response.data; }

async function prepare(job) {
  const directory = await mkdtemp(join(tmpdir(), 'nexus-media-'));
  try {
    const entries = job.manifest;
    if (!Array.isArray(entries) || !entries.length) throw new Error('Empty manifest');
    const groups = [[]]; let bytes = 0;
    for (const entry of entries) {
      if (!Number.isSafeInteger(Number(entry.bytes)) || entry.bytes <= 0 || entry.bytes > 300 * 1024 * 1024) throw new Error('Invalid snapshot size');
      if (bytes && bytes + Number(entry.bytes) > maxPart) { groups.push([]); bytes = 0; }
      groups.at(-1).push(entry); bytes += Number(entry.bytes);
    }
    const outputs = [];
    for (let index = 0; index < groups.length; index++) {
      if (job.task_id && entries.some(entry => entry.media_pieces.entity_type !== 'task' || entry.media_pieces.entity_id !== job.task_id)) throw new Error('Task snapshot scope mismatch');
      const name = `${safe(entries[0].client_name)}_${job.task_id ? `tarea_${job.task_id}` : job.month}_${index + 1}-de-${groups.length}.zip`;
      const local = join(directory, name);
      const archive = archiver('zip', { store: true, forceZip64: true });
      const destination = createWriteStream(local);
      const completed = pipeline(archive, destination);
      // Attach rejection handling immediately; source failures must not become
      // unhandled rejections while the next original is being fetched.
      void completed.catch(() => {});
      const rows = [['client', 'date_utc', 'entity_type', 'entity_id', 'title', 'piece_id', 'version_id', 'filename', 'bytes', 'zip_path']];
      try {
        for (const entry of groups[index]) {
          const v = requireData(await db.from('media_versions').select('status,storage_path,bytes').eq('id', entry.id).single());
          if (v.status !== 'ready' || v.storage_path !== entry.storage_path || Number(v.bytes) !== Number(entry.bytes)) throw new Error('Original changed or archived; prepare a new snapshot');
          const signed = requireData(await db.storage.from('media-originals').createSignedUrl(entry.storage_path, 3600));
          const response = await fetch(signed.signedUrl, { signal: AbortSignal.timeout(30 * 60 * 1000) });
          if (!response.ok || !response.body || Number(response.headers.get('content-length')) !== Number(entry.bytes)) throw new Error('Original download incomplete');
          const zipPath = `${safe(entry.client_name)}/${entry.finalized_at.slice(0, 10)}/${safe(entry.media_pieces.entity_type)}_${entry.media_pieces.entity_id}/${safe(entry.media_pieces.title)}_${entry.piece_id}/${entry.id}/${safe(entry.filename)}`;
          const source = Readable.fromWeb(response.body);
          const consumed = finished(source);
          void consumed.catch(() => {});
          archive.append(source, { name: zipPath });
          await consumed;
          rows.push([entry.client_name, entry.finalized_at, entry.media_pieces.entity_type, entry.media_pieces.entity_id, entry.media_pieces.title, entry.piece_id, entry.id, entry.filename, entry.bytes, zipPath]);
        }
        archive.append('\uFEFF' + rows.map(row => row.map(csv).join(',')).join('\r\n'), { name: 'index.csv' });
        await archive.finalize();
        await completed;
      } catch (error) { archive.destroy(error instanceof Error ? error : new Error(String(error))); await completed.catch(() => {}); throw error; }
      const info = await stat(local);
      if (info.size > 450 * 1024 * 1024) throw new Error('ZIP exceeds archive bucket limit');
      const path = `${job.client_id}/${job.id}/${index + 1}.zip`;
      // Node streams upload from disk with Content-Length; no media is buffered
      // in a Next request, browser heap, or a single worker memory allocation.
      const response = await fetch(`${url}/storage/v1/object/media-archives/${path}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/zip', 'Content-Length': String(info.size) },
        body: createReadStream(local), duplex: 'half', signal: AbortSignal.timeout(30 * 60 * 1000),
      });
      if (!response.ok) throw new Error(`ZIP upload failed (${response.status})`);
      outputs.push({ name, path, bytes: info.size });
      requireData(await db.from('media_monthly_archives').update({ outputs }).eq('id', job.id).eq('status', 'processing'));
      await rm(local);
    }
    requireData(await db.from('media_monthly_archives').update({ status: 'ready', outputs, error: null }).eq('id', job.id).eq('status', 'processing'));
  } finally { await rm(directory, { recursive: true, force: true }); }
}

let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });
while (!stopping) {
  try {
    const deletions = requireData(await db.from('media_monthly_archives').select('*').eq('status', 'delete_queued').order('created_at').limit(1));
    const deletion = deletions[0];
    if (deletion) {
      const claimed = requireData(await db.from('media_monthly_archives').update({ status: 'deleting' }).eq('id', deletion.id).eq('status', 'delete_queued').select('id'));
      if (!claimed.length) continue;
      try {
        if (!deletion.drive_url || !deletion.confirmed_at || !deletion.deleted_by || !deletion.outputs.length) throw new Error('Missing explicit deletion authorization or backup');
        for (const entry of deletion.manifest) {
          const version = requireData(await db.from('media_versions').select('id,storage_path,status,piece_id').eq('id', entry.id).single());
          if (version.storage_path !== entry.storage_path || version.piece_id !== entry.piece_id) throw new Error('Snapshot mismatch');
          if (version.status === 'archived') continue;
          if (version.status !== 'ready') throw new Error('Original is not finalized');
          requireData(await db.storage.from('media-originals').remove([entry.storage_path]));
          requireData(await db.from('media_versions').update({ status: 'archived', archived_at: new Date().toISOString() }).eq('id', entry.id));
        }
        requireData(await db.from('media_monthly_archives').update({ status: 'deleted', deleted_at: new Date().toISOString(), error: null }).eq('id', deletion.id).eq('status', 'deleting'));
      } catch (error) {
        console.error(`Deletion ${deletion.id} failed`, error);
        requireData(await db.from('media_monthly_archives').update({ status: 'ready', error: 'Borrado parcial; un administrador puede reintentar la misma instantanea.' }).eq('id', deletion.id).eq('status', 'deleting'));
      }
      continue;
    }
    const jobs = requireData(await db.from('media_monthly_archives').select('*').eq('status', 'queued').order('created_at').limit(1));
    const job = jobs[0];
    if (!job) { await new Promise(resolve => setTimeout(resolve, 5000)); continue; }
    const claimed = requireData(await db.from('media_monthly_archives').update({ status: 'processing' }).eq('id', job.id).eq('status', 'queued').select('id'));
    if (!claimed.length) continue;
    console.info(`Preparing media archive ${job.id}`);
    try { await prepare(job); }
    catch (error) {
      console.error(`Archive ${job.id} failed`, error);
      requireData(await db.from('media_monthly_archives').update({ status: 'failed', error: 'No se pudo preparar. El equipo debe revisar el log del worker y crear una nueva solicitud.' }).eq('id', job.id).eq('status', 'processing'));
    }
  } catch (error) { console.error('Media worker error', error); await new Promise(resolve => setTimeout(resolve, 10000)); }
}
