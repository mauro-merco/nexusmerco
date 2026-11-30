import { calendarHref } from '@/lib/calendar-routes';
import { provideClientMaterial } from '@/lib/provide-client-material';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { enrichIdeasWithAssignees, hasEveryWorkRole, normalizeWorkAssignees, syncIdeaAssignees } from '@/lib/idea-assignees-server';
import { canAccessClient, getRequestUser } from '@/lib/api-security';
import { logActivity, type ActivityLogInput } from '@/lib/activity-events';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function createMaterialBotComment(ideaId: string, note: string, clientId?: string) {
  if (!note.trim()) return;
  const { data: bot } = await supabase.from('users').select('id').eq('email', 'bot@mercodigital.com').maybeSingle();
  const { data: fallback } = bot?.id ? { data: bot } : await supabase.from('users').select('id').in('role', ['admin', 'operador']).limit(1).maybeSingle();
  const user_id = fallback?.id;
  if (!user_id) return;
  const clientName = clientId ? (await supabase.from('clients').select('name').eq('id', clientId).maybeSingle()).data?.name : 'cliente';
  await supabase.from('social_comments').insert({ idea_id: ideaId, user_id, content: `🤖 MERCO BOT: Para esta idea se necesita "${note.trim()}" de parte del equipo de ${clientName || 'cliente'}.` });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getRequestUser(request, supabase);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const { id } = await params;
    const { data, error } = await supabase
      .from('social_ideas')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      console.error('GET /api/social-ideas/[id] Supabase error:', JSON.stringify(error));
      throw error;
    }
    if (!canAccessClient(user, data.client_id)) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }
    const [enriched] = await enrichIdeasWithAssignees(supabase, 'social_idea_assignees', [data]);
    return NextResponse.json({ data: enriched });
  } catch (e) {
    console.error('GET /api/social-ideas/[id] error:', e);
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getRequestUser(request, supabase);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const { id } = await params;
    const { data: targetIdea, error: targetError } = await supabase
      .from('social_ideas')
      .select('*')
      .eq('id', id)
      .single();
    if (targetError) throw targetError;
    if (!canAccessClient(user, targetIdea.client_id)) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }
    const body = await request.json();
    if (body.action_type === 'material_provided') {
      const updated = await provideClientMaterial(supabase, 'social_ideas', targetIdea, user.id);
      const [data] = await enrichIdeasWithAssignees(supabase, 'social_idea_assignees', [updated]);
      return NextResponse.json({ data });
    }
    if (Array.isArray(body.assignees) && !hasEveryWorkRole(normalizeWorkAssignees(body.assignees))) {
      return NextResponse.json({ error: 'Responsable, ejecutor y control son obligatorios' }, { status: 400 });
    }
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (body.title !== undefined) updates.title = body.title;
    if (body.description !== undefined) updates.description = body.description;
    if (body.brief !== undefined) updates.brief = body.brief;
    if (body.eje_contenido !== undefined) updates.eje_contenido = body.eje_contenido;
    if (body.responsable !== undefined) updates.responsable = body.responsable;
    if (body.post_type !== undefined) updates.post_type = body.post_type;
    if (body.status !== undefined) updates.status = body.status;
    if (body.publish_date !== undefined) updates.publish_date = body.publish_date;
    if (body.needs_client_material !== undefined) updates.needs_client_material = body.needs_client_material;
    if (body.client_material_note !== undefined) updates.client_material_note = body.client_material_note;

     if (body.copy_text !== undefined) updates.copy_text = body.copy_text;
    if (body.status !== undefined) {
      if (body.status === 'posteado' && targetIdea.status !== 'posteado') updates.completed_at = new Date().toISOString();
      if (body.status !== 'posteado' && targetIdea.status === 'posteado') updates.completed_at = null;
    }

     const newCols = ['brief', 'eje_contenido', 'responsable', 'copy_text'];
    let result = await supabase
      .from('social_ideas')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (result.error && (result.error.code === '42703' || result.error.message?.includes('column'))) {
      const fallbackUpdates = { ...updates };
      for (const col of newCols) delete fallbackUpdates[col];
      delete fallbackUpdates.completed_at;
      result = await supabase
        .from('social_ideas')
        .update(fallbackUpdates)
        .eq('id', id)
        .select()
        .single();
    }

    if (result.error) {
      console.error('PUT /api/social-ideas/[id] Supabase error:', JSON.stringify(result.error));
      return NextResponse.json({ error: result.error.message || JSON.stringify(result.error) }, { status: 500 });
    }

    const events: ActivityLogInput[] = [];
    const updatedIdea = result.data;
    if (body.publish_date !== undefined && updatedIdea.publish_date !== targetIdea.publish_date) {
      events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'date_moved', fromValue: targetIdea.publish_date, toValue: updatedIdea.publish_date, actorId: user.id });
    }
    const editedFields = ['description', 'brief', 'eje_contenido', 'copy_text', 'responsable', 'post_type', 'client_material_note'].filter(field => body[field] !== undefined && JSON.stringify(updatedIdea[field]) !== JSON.stringify(targetIdea[field]));
    if (editedFields.length) events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'updated', detail: 'Actualizó el contenido de la idea', actorId: user.id });
    if (body.title !== undefined && body.title !== targetIdea.title) {
      events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'updated', detail: 'Editó el título', fromValue: targetIdea.title, toValue: body.title, actorId: user.id });
    }
    if (body.status !== undefined && body.status !== targetIdea.status) {
      events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'status_changed', detail: 'Cambió el estado', fromValue: targetIdea.status, toValue: body.status, actorId: user.id });
      if (body.status === 'posteado') events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'completed', detail: 'Publicó la idea', actorId: user.id });
    }
    if (body.needs_client_material === true && !targetIdea.needs_client_material) {
      events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'material_requested', detail: String(body.client_material_note || ''), actorId: user.id });
    }

    if (body.needs_client_material === true && body.client_material_note) {
      await createMaterialBotComment(id, body.client_material_note, result.data.client_id);
    }
    if (Array.isArray(body.assignees)) {
      const { added, removed } = await syncIdeaAssignees(supabase, 'social_idea_assignees', id, body.assignees);
      const ids = [...new Set([...added.map(a => a.user_id), ...removed.map((r: { user_id: string }) => r.user_id)])];
      const names: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: people } = await supabase.from('users').select('id, full_name, email').in('id', ids);
        for (const p of people || []) names[p.id] = p.full_name || p.email || '';
      }
      for (const a of added) events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'assignee_added', detail: names[a.user_id] || '', toValue: a.role, actorId: user.id });
      for (const r of removed) events.push({ clientId: updatedIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: updatedIdea.title, action: 'assignee_removed', detail: names[r.user_id] || '', fromValue: r.role, actorId: user.id });
      if (added.length > 0) {
        const notifyIds = [...new Set(added.map(a => a.user_id))];
        await supabase.from('notifications').insert(notifyIds.map(user_id => ({
          user_id,
          type: 'calendar_piece_assigned',
          title: 'Te asignaron una pieza de Redes',
          message: `Fuiste asignado en: ${result.data.title}`,
          link: calendarHref(result.data.client_id, { month: String(result.data.publish_date).slice(0, 7), idea: id }),
        })));
      }
    }
    await logActivity(supabase, events);
    const [enriched] = await enrichIdeasWithAssignees(supabase, 'social_idea_assignees', [result.data]);
    return NextResponse.json({ data: enriched });
  } catch (e) {
    console.error('PUT /api/social-ideas/[id] error:', e);
    const msg = e instanceof Error ? e.message : typeof e === 'object' ? JSON.stringify(e) : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getRequestUser(request, supabase);
    if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    const { id } = await params;
    const { data: targetIdea, error: targetError } = await supabase
      .from('social_ideas')
      .select('client_id, title')
      .eq('id', id)
      .single();
    if (targetError) throw targetError;
    if (!canAccessClient(user, targetIdea.client_id)) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }
    const { error } = await supabase.from('social_ideas').delete().eq('id', id);
    if (error) {
      console.error('DELETE /api/social-ideas/[id] Supabase error:', JSON.stringify(error));
      throw error;
    }
    await logActivity(supabase, { clientId: targetIdea.client_id, area: 'social', entityType: 'social_idea', entityId: id, entityTitle: targetIdea.title, action: 'deleted', detail: 'Eliminó la idea de Redes', actorId: user.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('DELETE /api/social-ideas/[id] error:', e);
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}
