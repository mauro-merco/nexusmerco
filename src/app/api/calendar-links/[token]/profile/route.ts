import { NextResponse } from 'next/server';
import { getSupabaseAdmin, resolveCalendarLink, resolveCalendarViewer } from '@/lib/calendar-access-server';

async function handle(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const db = getSupabaseAdmin();
    const resolved = await resolveCalendarLink(db, (await params).token, 'social');
    if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    const viewer = await resolveCalendarViewer(request, db, resolved.link);
    if (!viewer) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    if (!resolved.client.social_calendar_enabled && !resolved.client.ads_calendar_enabled) return NextResponse.json({ error: 'Calendario no disponible' }, { status: 404 });
    if (request.method !== 'GET') {
      const form = await request.formData();
      if ([...form.keys()].some(key => key !== 'full_name' && key !== 'file')) return NextResponse.json({ error: 'Solo se permite nombre y avatar' }, { status: 400 });
      const name = form.get('full_name');
      const file = form.get('file');
      const updates: { full_name?: string; avatar_url?: string } = {};
      if (name !== null) {
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) return NextResponse.json({ error: 'Ingresá un nombre de hasta 120 caracteres' }, { status: 400 });
        updates.full_name = name.trim();
      }
      if (file !== null) {
        const extensions: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
        if (!(file instanceof File) || !extensions[file.type] || !file.size || file.size > 2 * 1024 * 1024) return NextResponse.json({ error: 'Usá PNG, JPG, WEBP o GIF de hasta 2 MB' }, { status: 400 });
        const bytes = new Uint8Array(await file.arrayBuffer());
        const signature = (offset: number, values: number[]) => values.every((value, index) => bytes[offset + index] === value);
        const valid = file.type === 'image/png' ? signature(0, [137, 80, 78, 71, 13, 10, 26, 10]) : file.type === 'image/jpeg' ? signature(0, [255, 216, 255]) : file.type === 'image/webp' ? signature(0, [82, 73, 70, 70]) && signature(8, [87, 69, 66, 80]) : signature(0, [71, 73, 70, 56]) && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97;
        if (!valid) return NextResponse.json({ error: 'La imagen no coincide con su formato' }, { status: 400 });
        const path = `${viewer.id}/${crypto.randomUUID()}.${extensions[file.type]}`;
        const { error } = await db.storage.from('avatars').upload(path, bytes, { contentType: file.type, upsert: false });
        if (error) throw error;
        updates.avatar_url = db.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      }
      if (!Object.keys(updates).length) return NextResponse.json({ error: 'No hay cambios' }, { status: 400 });
      const { error } = await db.from('users').update(updates).eq('id', viewer.id);
      if (error) throw error;
    }
    const { data, error } = await db.from('users').select('full_name, avatar_url').eq('id', viewer.id).single();
    if (error) throw error;
    return NextResponse.json({ data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'No se pudo guardar o cargar el perfil' }, { status: 500 });
  }
}
export { handle as GET, handle as PATCH, handle as PUT };
