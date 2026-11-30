'use client';

import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CalendarViewerProfile({ token, authToken, onUpdate }: { token: string; authToken: string; onUpdate: (profile: { full_name: string; avatar_url: string | null }) => void }) {
  const [profile, setProfile] = useState<{ full_name: string; avatar_url: string | null } | null>(null);
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`/api/calendar-links/${token}/profile`, { headers: { Authorization: `Bearer ${authToken}` } }).then(async res => {
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      if (active) { setProfile(json.data); setName(json.data.full_name || ''); }
    }).catch(() => { if (active) setError('No se pudo cargar tu perfil'); });
    return () => { active = false; };
  }, [token, authToken]);
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger aria-label="Mi perfil" className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-white text-sky-800">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : profile?.full_name?.charAt(0).toUpperCase() || 'P'}</DialogTrigger><DialogContent className="rounded-3xl"><DialogHeader><DialogTitle>Mi perfil</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const body = new FormData(); body.set('full_name', name); if (file) body.set('file', file);
      const res = await fetch(`/api/calendar-links/${token}/profile`, { method: 'PATCH', headers: { Authorization: `Bearer ${authToken}` }, body });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      setProfile(json.data); setFile(null); onUpdate(json.data); setOpen(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); } finally { setBusy(false); }
  }}><label className="block space-y-2"><span>Nombre</span><Input value={name} onChange={e => setName(e.target.value)} required maxLength={120} disabled={!profile || busy} /></label><label className="block space-y-2"><span>Avatar</span><Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => setFile(e.target.files?.[0] || null)} disabled={busy} /><span className="text-xs text-muted-foreground">PNG, JPG, WEBP o GIF. Hasta 2 MB.</span></label>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button disabled={busy || !profile} type="submit" className="rounded-full">{busy ? 'Guardando...' : 'Guardar perfil'}</Button></form></DialogContent></Dialog>;
}
