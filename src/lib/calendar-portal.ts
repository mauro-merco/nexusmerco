import type { IdeaStatus, PostType } from '@/lib/types';

export type PortalIdea = { id: string; title: string; publish_date: string; status: IdeaStatus; post_type: PostType; calendar_type: 'social' | 'ads'; needs_client_material?: boolean; client_material_note?: string | null };
const RESOLVED_STATUSES = new Set<IdeaStatus>(['idea_aprobada', 'aprobada', 'diseno_listo', 'posteado']);
export function portalCategory(idea: Pick<PortalIdea, 'status' | 'needs_client_material'>) {
  if (RESOLVED_STATUSES.has(idea.status)) return 'resolved';
  if (idea.needs_client_material || idea.status === 'necesita_modificaciones') return 'attention';
  return 'active';
}
