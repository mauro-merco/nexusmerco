import { NextResponse } from 'next/server';
import { canAccessClient, getBearerToken, isStaff } from '@/lib/api-security';
import { getSupabaseAdmin, hasCalendarAccess, isCalendarType, isValidMonth, resolveCalendarLink } from '@/lib/calendar-access-server';

// Uses portal authentication, not dashboard/2FA authorization. Never grants internal access.
export async function GET(request: Request) {
  const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
  try {
    const db = getSupabaseAdmin();
    const bearer = getBearerToken(request);
    if (!bearer) return reply({ error: 'Inicia sesion para abrir el calendario.' }, 401);
    const { data: auth, error: authError } = await db.auth.getUser(bearer);
    if (authError || !auth.user) return reply({ error: 'Inicia sesion para abrir el calendario.' }, 401);
    const query = new URL(request.url).searchParams;
    const clientId = query.get('client_id') || '';
    let month = query.get('month');
    let type = query.get('type') || 'social';
    const idea = query.get('idea');
    if (!/^[0-9a-f-]{36}$/i.test(clientId) || (month && !isValidMonth(month)) || !isCalendarType(type) || (idea && !/^[0-9a-f-]{36}$/i.test(idea))) return reply({ error: 'Enlace invalido' }, 400);
    const { data: user, error: userError } = await db.from('users').select('role, client_id, allowed_client_ids, visible_modules').eq('id', auth.user.id).maybeSingle();
    if (userError) throw userError;
    const internal = canAccessClient(user, clientId) && user?.visible_modules?.includes('calendarios');
    if (internal && (isStaff(user) || user?.client_id === clientId)) return reply({ internal: true });
    // Restricted staff must not bypass their dashboard scope through legacy share rules.
    if (isStaff(user)) return reply({ error: 'No tenes acceso a este calendario.' }, 403);

    const { data: portals, error: portalError } = await db.from('calendar_client_portals').select('token').eq('client_id', clientId).eq('enabled', true).order('token');
    if (portalError && !['42P01', 'PGRST205'].includes(portalError.code)) throw portalError;
    const { data: shares, error: shareError } = await db.from('calendar_share_links').select('token').eq('client_id', clientId).eq('enabled', true).order('token');
    if (shareError) throw shareError;
    const candidates: { token: string }[] = [];
    for (const candidate of [...(portals || []), ...(shares || [])]) {
      const resolved = await resolveCalendarLink(db, candidate.token, type);
      if (!('error' in resolved) && resolved.client.id === clientId && await hasCalendarAccess(request, db, resolved.link)) candidates.push(candidate);
    }
    if (!candidates.length) return reply({ error: 'No tenes acceso a este calendario compartido.' }, 403);

    // Resolve the idea only within this client; its real source/month must fit the share.
    if (idea) {
      let found = false;
      const sources = type === 'ads' ? ['ads' as const] : ['social' as const, 'ads' as const];
      for (const source of sources) {
        const { data, error } = await db.from(source === 'ads' ? 'ads_ideas' : 'social_ideas').select('publish_date').eq('client_id', clientId).eq('id', idea).maybeSingle();
        if (error) throw error;
        if (data?.publish_date) { type = source; month = data.publish_date.slice(0, 7); found = true; break; }
      }
      if (!found) return reply({ error: 'Calendario no disponible' }, 404);
    }
    for (const candidate of candidates) {
      const resolved = await resolveCalendarLink(db, candidate.token, type as 'social' | 'ads');
      if ('error' in resolved || resolved.client.id !== clientId) continue;
      if (resolved.month && resolved.month !== month) continue;
      if (type === 'ads' && !resolved.client.ads_calendar_enabled) continue;
      if (resolved.type === 'social' && !resolved.client.social_calendar_enabled) continue;
      if (resolved.type === 'ads' && (!resolved.client.ads_calendar_enabled || type !== 'ads')) continue;
      if (!await hasCalendarAccess(request, db, resolved.link)) continue;
      const params = new URLSearchParams({ type });
      if (month) params.set('month', month);
      if (idea) params.set('idea', idea);
      if (query.get('vista') === 'agenda') params.set('vista', 'agenda');
      return reply({ href: `/c/${encodeURIComponent(candidate.token)}?${params}` });
    }
    return reply({ error: 'No tenes acceso a este calendario compartido.' }, 403);
  } catch (error) {
    console.error('Calendar deep link resolution:', error);
    return reply({ error: 'No se pudo abrir el calendario compartido.' }, 500);
  }
}
