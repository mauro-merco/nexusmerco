import type { SupabaseClient } from '@supabase/supabase-js';
import { logActivity } from '@/lib/activity-events';

// The caller must authorize the entity and shared-link scope first.
export async function provideClientMaterial(db: SupabaseClient<any, any, any, any, any>, table: 'tasks' | 'social_ideas' | 'ads_ideas', target: { id: string; client_id: string; title: string }, actorId: string) {
  const { data, error } = await db.from(table).update({ needs_client_material: false, updated_at: new Date().toISOString() })
    .eq('id', target.id).eq('client_id', target.client_id).eq('needs_client_material', true).select('*').maybeSingle();
  if (error) throw error;
  if (data) {
    await logActivity(db, { clientId: target.client_id, area: table === 'tasks' ? 'task' : table === 'ads_ideas' ? 'ads' : 'social',
      entityType: table === 'tasks' ? 'task' : table === 'ads_ideas' ? 'ads_idea' : 'social_idea', entityId: target.id,
      entityTitle: target.title, action: 'material_provided', actorId, createdAt: new Date().toISOString() });
    return data;
  }
  const result = await db.from(table).select('*').eq('id', target.id).eq('client_id', target.client_id).single();
  if (result.error) throw result.error;
  return result.data;
}
