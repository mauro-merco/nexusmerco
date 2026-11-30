import { NextResponse } from 'next/server';
import { canAccessClient, getAdminClient, getRequestUser } from '@/lib/api-security';
import { readEntityActivity } from '@/lib/activity-events';

export async function GET(request: Request) {
  try {
    const db = getAdminClient();
    const user = await getRequestUser(request, db);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const type = params.get('type');
    const id = params.get('id');
    const table = type === 'task' ? 'tasks' : type === 'social_idea' ? 'social_ideas' : type === 'ads_idea' ? 'ads_ideas' : null;
    if (!table || !id) return NextResponse.json({ error: 'Entidad invalida' }, { status: 400 });
    const { data: entity, error } = await db.from(table).select('id, client_id').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!entity || !canAccessClient(user, entity.client_id)) return NextResponse.json({ error: 'No disponible' }, { status: 404 });
    return NextResponse.json({ data: await readEntityActivity(db, entity.client_id, type!, [id]) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'No se pudo cargar la actividad' }, { status: 500 });
  }
}
