export type UserRole = 'admin' | 'operador' | 'client';

export const ALL_MODULES = ['dashboard', 'datos', 'wizard', 'tareas', 'equipo', 'analysis', 'integrations', 'insights', 'calendarios', 'documentos', 'mensajes', 'salas', 'sugerencias', 'desarrollo', 'roadmap'] as const;
export type ModuleId = typeof ALL_MODULES[number];

export const DEFAULT_MODULES: Record<UserRole, ModuleId[]> = {
  admin: ['dashboard', 'datos', 'tareas', 'equipo', 'calendarios', 'documentos', 'mensajes', 'salas', 'sugerencias', 'desarrollo'],
  operador: ['dashboard', 'datos', 'tareas', 'equipo', 'calendarios', 'documentos', 'mensajes', 'salas', 'sugerencias', 'desarrollo'],
  client: ['dashboard', 'datos', 'calendarios', 'documentos', 'mensajes', 'salas', 'sugerencias'],
};

export interface User {
  id: string;
  role: UserRole;
  full_name: string;
  avatar_url: string;
  email: string;
  visible_modules: ModuleId[];
  allowed_client_ids?: string[] | null;
  client_id?: string | null;
  totp_enabled?: boolean;
  bio?: string;
  headline?: string;
  is_public?: boolean;
}

export interface Client {
  id: string;
  name: string;
  industry: string;
  status: 'active' | 'paused' | 'onboarding';
  logo_url: string;
}

export interface WeeklyMetrics {
  total_spend: number;
  total_conversions: number;
  total_revenue: number;
  roas: number;
  cpa: number;
  impressions: number;
  clicks: number;
  platforms: {
    google: { spend: number; impressions: number; clicks: number; conversions: number; revenue: number };
    meta: { spend: number; impressions: number; clicks: number; conversions: number; revenue: number };
  };
}

export interface WeeklyInput {
  id: string;
  client_id: string;
  client_name: string;
  week_start_date: string;
  metrics: WeeklyMetrics;
  context_notes: string;
  status: 'draft' | 'completed';
  ecommerce_milestones: string[];
}

export interface Optimization {
  id: string;
  weekly_input_id: string;
  client_name: string;
  platform: 'google' | 'meta' | 'tiktok' | 'shopify';
  action_taken: string;
  expected_impact: string;
  created_at: string;
}

export interface LegacyTask {
  id: string;
  client_id: string;
  client_name: string;
  title: string;
  description: string;
  status: 'todo' | 'in-progress' | 'done';
  due_date: string;
  assignee: string;
}

export interface Integration {
  id: string;
  client_id: string;
  client_name: string;
  google_connected: boolean;
  meta_connected: boolean;
  shopify_connected: boolean;
  tiktok_connected: boolean;
}

export interface AIInsight {
  id: string;
  client_id: string;
  query: string;
  response: string;
  created_at: string;
}

export interface CampaignMetric {
  id: string;
  client_id: string;
  week_start_date: string;
  name: string;
  type: string;
  impressions: number;
  clicks: number;
  cost: number;
  conversions: number;
  revenue: number;
  ctr: number;
  cpc: number;
  roas: number;
}

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  moduleId: ModuleId;
  roles: UserRole[];
}

export type PostType = 'historia' | 'reel' | 'carrusel' | 'posteo' | 'sugerencia';
export type IdeaStatus = 'borrador' | 'en_revision' | 'espera_cliente' | 'necesita_modificaciones' | 'idea_aprobada' | 'idea_rechazada' | 'listo_para_disenar' | 'ejecutando' | 'diseno_listo' | 'aprobada' | 'listo_para_postear' | 'programando' | 'posteado';
export type Responsable = 'nico' | 'mau';
export type WorkRole = 'lead' | 'executor' | 'reviewer';

export interface WorkAssignee extends User {
  work_role: WorkRole;
}

export interface SocialIdea {
  id: string;
  client_id: string;
  title: string;
  description: string;
  brief: string;
  eje_contenido: string;
  copy_text: string;
  responsable: Responsable;
  post_type: PostType;
  status: IdeaStatus;
  publish_date: string;
  author_id: string | null;
  completed_at: string | null;
  needs_client_material?: boolean;
  client_material_note?: string;
  created_at: string;
  updated_at: string;
  assignees: WorkAssignee[];
}

export interface SocialAttachment {
  id: string;
  idea_id: string;
  type: 'image' | 'video' | 'link';
  url: string;
  preview_url: string;
  name: string;
  created_at: string;
}

export interface SocialComment {
  id: string;
  idea_id: string;
  user_id: string;
  content: string;
  parent_id: string | null;
  guest_name: string | null;
  action_type: string;
  created_at: string;
  user?: User;
  replies?: SocialComment[];
  annotations?: SocialAnnotation[];
}

export interface SocialAnnotation {
  id: string;
  comment_id: string;
  attachment_id: string;
  x: number;
  y: number;
  label: string;
  created_at: string;
}

/** Tasks use the idea workflow minus the idea/publication-only states, plus two task terminals. */
export type TaskStatus = Exclude<IdeaStatus, 'idea_aprobada' | 'idea_rechazada' | 'listo_para_postear' | 'programando' | 'posteado'> | 'problemas' | 'cerrada';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskRole = WorkRole;

export type TaskDepartment = 
  | 'diseno_redes' | 'diseno_ads' | 'diseno_web'
  | 'pauta_google' | 'pauta_meta' | 'pauta_tiktok'
  | 'contenido_copy' | 'contenido_estrategia'
  | 'desarrollo_web' | 'desarrollo_ecommerce'
  | 'atencion_consultas' | 'atencion_reportes';

export interface TaskAssignee extends User {
  task_role: TaskRole;
}

export interface Task {
  id: string;
  client_id: string;
  title: string;
  description: string;
  /** Type of the task: one of the ids in TASK_TYPE_CATEGORIES (e.g. redes_piezas, ads_gestion, web_landing...). */
  task_type: string | null;
  /** Department responsible for this task */
  department: TaskDepartment | null;
  status: TaskStatus;
  /** What is blocking the task. Required whenever status becomes `problemas`. */
  problem_note?: string | null;
  /** Mirrors the ideas' "NECESITO MATERIAL DEL CLIENTE" flag. */
  needs_client_material?: boolean;
  /** What material the client has to send. */
  client_material_note?: string | null;
  author_id: string | null;
  priority: TaskPriority;
  /** Task start date (creation date by default) */
  start_date: string | null;
  /** Task due date (calculated from start_date + sla_hours) */
  due_date: string | null;
  /** SLA in hours for this task (department default or custom) */
  sla_hours: number;
  /** Urgent flag (max 1 per department) */
  is_urgent: boolean;
  /** Task that blocks this one */
  blocked_by_task_id: string | null;
  /** @deprecated superseded by pieces_stories/pieces_feed/pieces_reels; kept for tasks created before the breakdown existed */
  pieces_count: number | null;
  pieces_stories: number | null;
  pieces_feed: number | null;
  pieces_reels: number | null;
  completed_at: string | null;
  closed_at?: string | null;
  closed_by?: string | null;
  closure_effort?: 'low' | 'medium' | 'high' | 'very_high' | null;
  actual_minutes?: number | null;
  closure_summary?: string | null;
  closure_backup_pending?: boolean;
  position: number;
  share_token: string;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  assignees: TaskAssignee[];
  /** Role this user holds in the task (set when the task comes from a profile query). */
  my_role?: TaskRole | null;
  /** All roles this user holds in the task. */
  my_roles?: TaskRole[];
  author?: User | null;
  client?: Client | null;
  comment_count?: number;
  attachment_count?: number;
  blocked_by?: Task | null;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  parent_id: string | null;
  created_at: string;
  user?: User;
  replies?: TaskComment[];
}

export interface TaskAttachment {
  id: string;
  task_id: string;
  url: string;
  name: string;
  type: string;
  created_at: string;
}

export type SuggestionType = 'suggestion' | 'bug';
export type SuggestionStatus = 'abierta' | 'en_revision' | 'implementada' | 'descartada';

export interface SuggestionAuthor extends User {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string;
}

export interface SuggestionComment {
  id: string;
  suggestion_id: string;
  author_id: string;
  parent_id: string | null;
  content: string;
  created_at: string;
  author?: SuggestionAuthor | null;
  replies?: SuggestionComment[];
}

export interface Suggestion {
  id: string;
  author_id: string;
  type: SuggestionType;
  title: string;
  content: string;
  status: SuggestionStatus;
  created_at: string;
  updated_at: string;
  author?: SuggestionAuthor | null;
  comment_count?: number;
  like_count?: number;
  liked_by_me?: boolean;
  comments?: SuggestionComment[];
}

export interface Notification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  task_id: string | null;
  link: string | null;
  read: boolean;
  deleted_at: string | null;
  created_at: string;
}

export interface Reminder {
  id: string;
  user_id: string;
  title: string;
  description: string;
  reminder_at: string;
  done: boolean;
  notified: boolean;
  created_at: string;
}

export type DocumentKind = 'documento' | 'nota' | 'reunion' | 'brief';
export type DocumentStatus = 'borrador' | 'en_revision' | 'aprobado' | 'final';

export interface DocumentLinkedTask {
  id: string;
  title: string;
  status: string;
  client_id: string | null;
  due_date?: string | null;
}

export interface NexusDocument {
  id: string;
  owner_id: string;
  client_id?: string | null;
  client?: Client | null;
  title: string;
  content: string;
  excerpt?: string;
  is_public?: boolean;
  kind?: DocumentKind;
  status?: DocumentStatus;
  tags?: string[];
  color?: string | null;
  icon?: string | null;
  archived_at?: string | null;
  last_edited_by?: string | null;
  last_editor?: User | null;
  linked_tasks?: DocumentLinkedTask[];
  comment_count?: number;
  is_favorite?: boolean;
  last_viewed_at?: string | null;
  created_at: string;
  updated_at: string;
  owner?: User | null;
  shared_users?: User[];
  is_shared_with_me?: boolean;
  is_client_doc?: boolean;
  can_edit?: boolean;
}

export interface DocumentComment {
  id: string;
  document_id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  resolved: boolean;
  created_at: string;
  updated_at: string;
  user?: Pick<User, 'id' | 'full_name' | 'avatar_url' | 'email'> | null;
  replies?: DocumentComment[];
}

export interface ClientWallMessage {
  id: string;
  client_id: string;
  user_id: string | null;
  content: string;
  created_at: string;
  user?: User | null;
}

export interface DocumentShare {
  id: string;
  document_id: string;
  user_id: string;
  created_at: string;
  user?: User | null;
}

export interface StickyNote {
  id: string;
  user_id: string;
  title: string;
  content: string;
  color: string;
  category: string;
  category_color: string | null;
  is_public?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  sender_id: string;
  recipient_id: string | null;
  group_id?: string | null;
  content: string;
  read: boolean;
  read_at: string | null;
  created_at: string;
  sender?: User | null;
  recipient?: User | null;
}

export interface MessageGroupMember {
  user_id: string;
  last_read_at: string;
  user?: User | null;
}

export interface MessageGroup {
  id: string;
  name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  members: MessageGroupMember[];
}

export interface EcommerceDate {
  id: string;
  client_id: string;
  name: string;
  color: string;
  start_date: string;
  end_date: string;
  created_at: string;
}

export interface ProfileWorkItem {
  id: string;
  source: 'social' | 'ads';
  client_id: string;
  client?: Pick<Client, 'id' | 'name'> | null;
  title: string;
  status: IdeaStatus;
  post_type: PostType;
  publish_date: string;
  completed_at: string | null;
  created_at: string;
  my_role: WorkRole;
  my_roles: WorkRole[];
}

export interface WorkStatsItem {
  id: string;
  source: 'task' | 'social' | 'ads';
  client_id: string;
  title: string;
  status: string;
  state: 'active' | 'closed';
  created_at: string;
  scheduled_at: string | null;
  completed_at: string | null;
  post_type: PostType | null;
  piece_count: number;
  assignees: WorkAssignee[];
}

export interface PublicProfile {
  user: User | null;
  tasks: Task[];
  work_items: ProfileWorkItem[];
  documents: NexusDocument[];
  notes: StickyNote[];
}

// ---------------------------------------------------------------------------
// Salas (Discord-style rooms): boletines (announcement channels) + chat rooms.
// ---------------------------------------------------------------------------

export type SalaKind = 'chat' | 'boletin';
export type SalaVisibility = 'publica' | 'privada';
export type SalaMemberRole = 'owner' | 'moderator' | 'member';

export type SalaParticipationAction =
  | 'joined'
  | 'left'
  | 'message_sent'
  | 'reply_sent'
  | 'bulletin_published'
  | 'reaction_added'
  | 'reaction_removed'
  | 'message_viewed'
  | 'message_deleted'
  | 'message_edited'
  | 'room_created'
  | 'room_updated'
  | 'room_deleted';

export interface SalaAuthor {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  email?: string | null;
  role?: UserRole;
}

export interface SalaMember {
  sala_id: string;
  user_id: string;
  role: SalaMemberRole;
  last_read_at: string;
  user?: SalaAuthor | null;
}

export interface SalaMessageReaction {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
  users: SalaAuthor[];
}

export interface SalaMessage {
  id: string;
  sala_id: string;
  author_id: string | null;
  content: string;
  parent_id: string | null;
  pinned: boolean;
  edited_at: string | null;
  created_at: string;
  author?: SalaAuthor | null;
  reactions?: SalaMessageReaction[];
  readers?: SalaAuthor[];
  read_count?: number;
  read_by_me?: boolean;
  replies?: SalaMessage[];
}

export interface Sala {
  id: string;
  name: string;
  description: string;
  kind: SalaKind;
  visibility: SalaVisibility;
  emoji: string;
  color: string;
  created_by: string | null;
  archived: boolean;
  position: number;
  created_at: string;
  updated_at: string;
  joined?: boolean;
  my_role?: SalaMemberRole | null;
  member_count?: number;
  unread?: number;
  message_count?: number;
  members?: SalaMember[];
  last_message?: SalaMessage | null;
}

export interface SalaParticipationStats {
  messages: number;
  replies: number;
  bulletins: number;
  reactions: number;
  views: number;
  rooms: number;
  total: number;
}

export interface SalaParticipationRoom {
  sala_id: string | null;
  sala_name: string;
  total: number;
  messages: number;
  replies: number;
  bulletins: number;
  reactions: number;
  views: number;
  last_at: string;
}

export interface SalaParticipationEvent {
  id: string;
  sala_id: string | null;
  sala_name: string;
  message_id: string | null;
  user_id: string;
  action: SalaParticipationAction;
  emoji: string | null;
  detail: string | null;
  created_at: string;
}

export interface SalaParticipation {
  user: SalaAuthor | null;
  stats: SalaParticipationStats;
  rooms: SalaParticipationRoom[];
  events: SalaParticipationEvent[];
}
