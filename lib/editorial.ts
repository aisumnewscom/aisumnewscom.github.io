import {getLanguageInfo, SUPPORTED_LANGUAGES} from './languages';
import {getSupabaseBrowserClient} from './supabase-client';

export type UserRole = 'user' | 'moderator' | 'super_admin';
export type EditStatus = 'pending' | 'approved' | 'rejected';

export const MAX_PARTICIPATING_LANGUAGES = 5;
export const NORMAL_USER_MAX_EDIT_DAYS = 7;
export const MODERATOR_MAX_EDIT_DAYS = 30;

export const ENGLISH_LANGUAGE_ENTRY = {
  code: 'en' as const,
  name: 'English',
  nativeName: 'English',
  dir: 'ltr' as const,
  bcp47: 'en-IN',
};

export interface ParticipatingLanguageOption {
  code: string;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  bcp47: string;
}

export function getParticipatingLanguageInfo(
  code: string | null | undefined
): ParticipatingLanguageOption {
  const normalized = (code || 'en').trim().toLowerCase();
  if (normalized === 'en') {
    return ENGLISH_LANGUAGE_ENTRY;
  }
  const found = getLanguageInfo(normalized);
  if (found) {
    return {
      code: found.code,
      name: found.name,
      nativeName: found.nativeName,
      dir: found.dir,
      bcp47: found.bcp47,
    };
  }
  return {
    code: normalized,
    name: normalized.toUpperCase(),
    nativeName: normalized.toUpperCase(),
    dir: 'ltr',
    bcp47: normalized,
  };
}

export const ALL_PARTICIPATING_LANGUAGES: ParticipatingLanguageOption[] = [
  ENGLISH_LANGUAGE_ENTRY,
  ...SUPPORTED_LANGUAGES.map((l) => ({
    code: l.code,
    name: l.name,
    nativeName: l.nativeName,
    dir: l.dir,
    bcp47: l.bcp47,
  })),
];

export interface InbriefProfile {
  id: string;
  email: string | null;
  display_name: string;
  bio: string;
  role: UserRole;
  referral_code?: string | null;
  referred_by?: string | null;
  referral_count?: number;
  referral_disabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface InbriefUserLanguageRow {
  language_code: string;
  is_default: boolean;
  can_moderate: boolean;
}

export interface EditorialArticle {
  id: number;
  title: string;
  body: string;
  original_title: string | null;
  category: string | null;
  publisher_name: string | null;
  source_url: string;
  image_url: string | null;
  published_at: string | null;
  created_at: string | null;
  is_published?: boolean;
  unpublished_at?: string | null;
  unpublish_reason?: string | null;
  updated_at?: string | null;
}

export interface ArticleTranslationRow {
  id: number;
  article_id: number;
  language_code: string;
  language_name: string | null;
  title: string;
  body: string;
  translated_at: string | null;
}

export interface CategoryEditRow {
  id: number;
  article_id: number;
  current_category: string | null;
  proposed_category: string;
  reason: string | null;
  submitted_by: string;
  status: EditStatus;
  reviewed_by: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  article?: {
    id: number;
    title: string;
    published_at: string | null;
    created_at: string | null;
  } | null;
  submitter?: {display_name: string; email: string | null} | null;
}

export interface ArticleEditRow {
  id: number;
  article_id: number;
  original_title: string;
  original_body: string;
  proposed_title: string;
  proposed_body: string;
  proposed_category: string | null;
  edit_note: string | null;
  submitted_by: string;
  status: EditStatus;
  reviewed_by: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  article?: {
    id: number;
    title: string;
    category: string | null;
    published_at: string | null;
    created_at: string | null;
  } | null;
  submitter?: {display_name: string; email: string | null} | null;
}

export interface TranslationEditRow {
  id: number;
  article_id: number;
  translated_id: number | null;
  language_code: string;
  language_name: string | null;
  original_title: string | null;
  original_body: string | null;
  proposed_title: string;
  proposed_body: string;
  edit_note: string | null;
  submitted_by: string;
  status: EditStatus;
  reviewed_by: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  article?: {
    id: number;
    title: string;
    body: string;
    published_at: string | null;
    created_at: string | null;
  } | null;
  submitter?: {display_name: string; email: string | null} | null;
}

export interface ModerationLogRow {
  id: number;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  language_code: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor?: {display_name: string; email: string | null} | null;
}

export interface AdminProfileRow extends InbriefProfile {
  languages?: InbriefUserLanguageRow[];
}

export function getRoleLabel(role: UserRole | null | undefined): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'moderator':
      return 'Moderator';
    default:
      return 'Contributor';
  }
}

export function getEditWindowLabel(role: UserRole | null | undefined): string {
  switch (role) {
    case 'super_admin':
      return 'Any article age';
    case 'moderator':
      return 'Up to 1 month old';
    default:
      return 'Less than 1 week old';
  }
}

export function getArticleAgeDays(
  publishedAt: string | null | undefined,
  createdAt?: string | null | undefined
): number {
  const raw = publishedAt || createdAt;
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
}

export function getArticleEditEligibility(
  role: UserRole | null | undefined,
  publishedAt: string | null | undefined,
  createdAt?: string | null | undefined
): {canEdit: boolean; ageDays: number; reason: string | null} {
  const ageDays = getArticleAgeDays(publishedAt, createdAt);
  if (role === 'super_admin') {
    return {canEdit: true, ageDays, reason: null};
  }
  if (role === 'moderator') {
    if (ageDays >= MODERATOR_MAX_EDIT_DAYS) {
      return {
        canEdit: false,
        ageDays,
        reason: 'Moderators can only edit or review articles less than 30 days old.',
      };
    }
    return {canEdit: true, ageDays, reason: null};
  }
  if (ageDays >= NORMAL_USER_MAX_EDIT_DAYS) {
    return {
      canEdit: false,
      ageDays,
      reason: 'Contributors cannot edit articles that are 1 week old or older.',
    };
  }
  return {canEdit: true, ageDays, reason: null};
}

export function formatRelativeAge(ageDays: number): string {
  if (ageDays < 1) {
    const hrs = Math.max(1, Math.round(ageDays * 24));
    return `${hrs}h old`;
  }
  const days = Math.floor(ageDays);
  if (days === 1) return '1 day old';
  if (days < 30) return `${days} days old`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month old' : `${months} months old`;
}

export function isMissingSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as {code?: string; message?: string};
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST202' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

export function formatEditorialError(error: unknown): string {
  if (isMissingSchemaError(error)) {
    return 'The inbrief_* account and moderation tables have not been set up in Supabase yet. Run supabase/inbrief_auth_and_moderation.sql in the Supabase SQL Editor to enable saving and reviews.';
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as {message: unknown}).message || 'Something went wrong.');
  }
  return 'Something went wrong.';
}

export async function fetchDashboardArticles(options: {
  search?: string;
  category?: string;
  publishedFilter?: 'all' | 'published' | 'unpublished';
  limit?: number;
  offset?: number;
}): Promise<{articles: EditorialArticle[]; hasPublishColumn: boolean}> {
  const client = getSupabaseBrowserClient();
  const limit = options.limit ?? 30;
  const offset = options.offset ?? 0;

  const baseSelect =
    'id,title,body,original_title,category,publisher_name,source_url,image_url,published_at,created_at';
  const fullSelect = `${baseSelect},is_published,unpublished_at,unpublish_reason,updated_at`;

  const applyFilters = (withPublish: boolean) => {
    let query = client
      .from('inbrief_articles')
      .select(withPublish ? fullSelect : baseSelect)
      .order('published_at', {ascending: false, nullsFirst: false})
      .order('created_at', {ascending: false})
      .range(offset, offset + limit - 1);

    if (options.category && options.category !== 'all') {
      query = query.eq('category', options.category);
    }
    if (options.search && options.search.trim()) {
      const term = options.search.trim().replace(/[%,]/g, '');
      const numeric = Number(term);
      if (Number.isInteger(numeric) && numeric > 0) {
        query = query.or(`id.eq.${numeric},title.ilike.%${term}%`);
      } else {
        query = query.ilike('title', `%${term}%`);
      }
    }
    if (withPublish && options.publishedFilter === 'published') {
      query = query.eq('is_published', true);
    } else if (withPublish && options.publishedFilter === 'unpublished') {
      query = query.eq('is_published', false);
    }
    return query;
  };

  const fullRes = await applyFilters(true);
  if (!fullRes.error) {
    return {
      articles: (fullRes.data as unknown as EditorialArticle[]) || [],
      hasPublishColumn: true,
    };
  }

  if (isMissingSchemaError(fullRes.error)) {
    const fallbackRes = await applyFilters(false);
    if (fallbackRes.error) throw fallbackRes.error;
    return {
      articles: ((fallbackRes.data as unknown as EditorialArticle[]) || []).map(
        (a) => ({...a, is_published: true})
      ),
      hasPublishColumn: false,
    };
  }

  throw fullRes.error;
}

export async function fetchDashboardArticleById(
  articleId: number
): Promise<{article: EditorialArticle | null; hasPublishColumn: boolean}> {
  const client = getSupabaseBrowserClient();
  const baseSelect =
    'id,title,body,original_title,category,publisher_name,source_url,image_url,published_at,created_at';
  const fullSelect = `${baseSelect},is_published,unpublished_at,unpublish_reason,updated_at`;

  const res = await client
    .from('inbrief_articles')
    .select(fullSelect)
    .eq('id', articleId)
    .maybeSingle();

  if (!res.error) {
    return {
      article: (res.data as unknown as EditorialArticle) || null,
      hasPublishColumn: true,
    };
  }

  if (isMissingSchemaError(res.error)) {
    const fallback = await client
      .from('inbrief_articles')
      .select(baseSelect)
      .eq('id', articleId)
      .maybeSingle();
    if (fallback.error) throw fallback.error;
    return {
      article: fallback.data
        ? {...(fallback.data as unknown as EditorialArticle), is_published: true}
        : null,
      hasPublishColumn: false,
    };
  }

  throw res.error;
}

export async function fetchArticleTranslationForEdit(
  articleId: number,
  languageCode: string
): Promise<ArticleTranslationRow | null> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client
    .from('inbrief_translated')
    .select('id,article_id,language_code,language_name,title,body,translated_at')
    .eq('article_id', articleId)
    .eq('language_code', languageCode.toLowerCase())
    .maybeSingle();

  if (error) throw error;
  return (data as unknown as ArticleTranslationRow) || null;
}

export async function submitCategoryEdit(params: {
  articleId: number;
  proposedCategory: string;
  reason?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_submit_category_edit', {
    p_article_id: params.articleId,
    p_proposed_category: params.proposedCategory,
    p_reason: params.reason || null,
  });
  if (error) throw error;
  return data;
}

export async function submitArticleEdit(params: {
  articleId: number;
  proposedTitle: string;
  proposedBody: string;
  proposedCategory?: string | null;
  editNote?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_submit_article_edit', {
    p_article_id: params.articleId,
    p_proposed_title: params.proposedTitle,
    p_proposed_body: params.proposedBody,
    p_proposed_category: params.proposedCategory || null,
    p_edit_note: params.editNote || null,
  });
  if (error) throw error;
  return data;
}

export async function submitTranslationEdit(params: {
  articleId: number;
  languageCode: string;
  languageName: string;
  proposedTitle: string;
  proposedBody: string;
  editNote?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_submit_translation_edit', {
    p_article_id: params.articleId,
    p_language_code: params.languageCode,
    p_language_name: params.languageName,
    p_proposed_title: params.proposedTitle,
    p_proposed_body: params.proposedBody,
    p_edit_note: params.editNote || null,
  });
  if (error) throw error;
  return data;
}

export async function reviewCategoryEdit(params: {
  editId: number;
  decision: 'approved' | 'rejected';
  reviewNote?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_review_category_edit', {
    p_edit_id: params.editId,
    p_decision: params.decision,
    p_review_note: params.reviewNote || null,
  });
  if (error) throw error;
  return data;
}

export async function reviewArticleEdit(params: {
  editId: number;
  decision: 'approved' | 'rejected';
  reviewNote?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_review_article_edit', {
    p_edit_id: params.editId,
    p_decision: params.decision,
    p_review_note: params.reviewNote || null,
  });
  if (error) throw error;
  return data;
}

export async function reviewTranslationEdit(params: {
  editId: number;
  decision: 'approved' | 'rejected';
  reviewNote?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_review_translation_edit', {
    p_edit_id: params.editId,
    p_decision: params.decision,
    p_review_note: params.reviewNote || null,
  });
  if (error) throw error;
  return data;
}

export async function directSaveArticle(params: {
  articleId: number;
  title: string;
  body: string;
  category: string | null;
  note?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_direct_save_article', {
    p_article_id: params.articleId,
    p_title: params.title,
    p_body: params.body,
    p_category: params.category,
    p_note: params.note || null,
  });
  if (error) throw error;
  return data;
}

export async function directSaveTranslation(params: {
  articleId: number;
  languageCode: string;
  languageName: string;
  title: string;
  body: string;
  note?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_direct_save_translation', {
    p_article_id: params.articleId,
    p_language_code: params.languageCode,
    p_language_name: params.languageName,
    p_title: params.title,
    p_body: params.body,
    p_note: params.note || null,
  });
  if (error) throw error;
  return data;
}

export async function setArticlePublished(params: {
  articleId: number;
  isPublished: boolean;
  reason?: string;
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_set_article_published', {
    p_article_id: params.articleId,
    p_is_published: params.isPublished,
    p_reason: params.reason || null,
  });
  if (error) throw error;
  return data;
}

export async function fetchSubmissionsBundle(options: {
  scope: 'mine' | 'queue';
  userId: string;
  statusFilter?: EditStatus | 'all';
}): Promise<{
  categoryEdits: CategoryEditRow[];
  articleEdits: ArticleEditRow[];
  translationEdits: TranslationEditRow[];
}> {
  const client = getSupabaseBrowserClient();

  let catQuery = client
    .from('inbrief_category_edits')
    .select(
      '*,article:inbrief_articles(id,title,published_at,created_at),submitter:inbrief_profiles!inbrief_category_edits_submitted_by_fkey(display_name,email)'
    )
    .order('created_at', {ascending: false})
    .limit(100);

  let artQuery = client
    .from('inbrief_article_edits')
    .select(
      '*,article:inbrief_articles(id,title,category,published_at,created_at),submitter:inbrief_profiles!inbrief_article_edits_submitted_by_fkey(display_name,email)'
    )
    .order('created_at', {ascending: false})
    .limit(100);

  let trQuery = client
    .from('inbrief_translation_edits')
    .select(
      '*,article:inbrief_articles(id,title,body,published_at,created_at),submitter:inbrief_profiles!inbrief_translation_edits_submitted_by_fkey(display_name,email)'
    )
    .order('created_at', {ascending: false})
    .limit(100);

  if (options.scope === 'mine') {
    catQuery = catQuery.eq('submitted_by', options.userId);
    artQuery = artQuery.eq('submitted_by', options.userId);
    trQuery = trQuery.eq('submitted_by', options.userId);
  }

  if (options.statusFilter && options.statusFilter !== 'all') {
    catQuery = catQuery.eq('status', options.statusFilter);
    artQuery = artQuery.eq('status', options.statusFilter);
    trQuery = trQuery.eq('status', options.statusFilter);
  }

  const [catRes, artRes, trRes] = await Promise.all([
    catQuery,
    artQuery,
    trQuery,
  ]);

  if (catRes.error) throw catRes.error;
  if (artRes.error) throw artRes.error;
  if (trRes.error) throw trRes.error;

  return {
    categoryEdits: (catRes.data as unknown as CategoryEditRow[]) || [],
    articleEdits: (artRes.data as unknown as ArticleEditRow[]) || [],
    translationEdits: (trRes.data as unknown as TranslationEditRow[]) || [],
  };
}

export async function fetchAllProfilesForAdmin(): Promise<AdminProfileRow[]> {
  const client = getSupabaseBrowserClient();
  const [profilesRes, langsRes] = await Promise.all([
    client
      .from('inbrief_profiles')
      .select('id,email,display_name,bio,role,created_at,updated_at')
      .order('created_at', {ascending: false})
      .limit(200),
    client
      .from('inbrief_user_languages')
      .select('user_id,language_code,is_default,can_moderate'),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (langsRes.error) throw langsRes.error;

  const langMap = new Map<string, InbriefUserLanguageRow[]>();
  for (const row of (langsRes.data || []) as Array<
    InbriefUserLanguageRow & {user_id: string}
  >) {
    const existing = langMap.get(row.user_id) || [];
    existing.push({
      language_code: row.language_code,
      is_default: row.is_default,
      can_moderate: row.can_moderate,
    });
    langMap.set(row.user_id, existing);
  }

  return ((profilesRes.data || []) as InbriefProfile[]).map((profile) => ({
    ...profile,
    languages: langMap.get(profile.id) || [],
  }));
}

export async function updateUserRoleAdmin(params: {
  targetUserId: string;
  role: UserRole;
  moderatedLanguages?: string[];
}) {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_admin_update_user_role', {
    p_target_user_id: params.targetUserId,
    p_role: params.role,
    p_moderated_languages: params.moderatedLanguages ?? null,
  });
  if (error) throw error;
  return data;
}

export async function fetchModerationLogs(
  limit = 60
): Promise<ModerationLogRow[]> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client
    .from('inbrief_moderation_logs')
    .select(
      '*,actor:inbrief_profiles!inbrief_moderation_logs_actor_id_fkey(display_name,email)'
    )
    .order('created_at', {ascending: false})
    .limit(limit);

  if (error) throw error;
  return (data as unknown as ModerationLogRow[]) || [];
}
