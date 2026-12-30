import {DEFAULT_CATEGORIES} from './categories';
import {normalizeLanguageCode} from './languages';

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://supabase.narzary.com';

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_tzRsj34yF1mgWhTzOKJLDD_c6vOL8xK';

export const ARTICLES_PAGE_SIZE = 10;
export const MAX_STATIC_DYNAMIC_PARAMS = 1000000;

export interface InbriefArticle {
  id: number;
  source_url: string;
  link_key?: string | null;
  feed_url?: string | null;
  publisher_name: string | null;
  original_title?: string | null;
  title: string;
  body: string;
  image_url: string | null;
  published_at: string | null;
  category: string | null;
  created_at?: string | null;
  language_code?: string | null;
  language_name?: string | null;
  translated_at?: string | null;
}

interface TranslatedArticleRow {
  id: number;
  article_id: number;
  language_code: string;
  language_name: string | null;
  source_language: string | null;
  title: string;
  body: string;
  translated_at: string | null;
  inbrief_articles: {
    id: number;
    source_url: string;
    publisher_name: string | null;
    original_title: string | null;
    title: string;
    image_url: string | null;
    published_at: string | null;
    category: string | null;
    created_at: string | null;
  } | null;
}

const ARTICLE_SELECT =
  'id,source_url,publisher_name,original_title,title,body,image_url,published_at,category,created_at';

const TRANSLATED_SELECT =
  'id,article_id,language_code,language_name,source_language,title,body,translated_at,inbrief_articles!inner(id,source_url,publisher_name,original_title,title,image_url,published_at,category,created_at)';

function mapTranslatedRow(row: TranslatedArticleRow): InbriefArticle | null {
  const base = row.inbrief_articles;
  if (!base) return null;
  return {
    id: base.id,
    source_url: base.source_url,
    publisher_name: base.publisher_name,
    original_title: base.original_title || base.title,
    title: row.title,
    body: row.body,
    image_url: base.image_url,
    published_at: base.published_at,
    category: base.category,
    created_at: base.created_at || row.translated_at,
    language_code: row.language_code,
    language_name: row.language_name,
    translated_at: row.translated_at,
  };
}

let publishColumnSupport: 'unknown' | 'yes' | 'no' = 'unknown';

async function fetchJsonWithPublishFallback<T>(
  buildEndpoint: (includePublishedFilter: boolean) => string,
  cacheOption: RequestInit = {cache: 'no-store'}
): Promise<{ok: boolean; status: number; data: T | null}> {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    Accept: 'application/json',
  };

  if (publishColumnSupport !== 'no') {
    const response = await fetch(buildEndpoint(true), {
      headers,
      ...cacheOption,
    });
    if (response.ok) {
      publishColumnSupport = 'yes';
      return {ok: true, status: response.status, data: (await response.json()) as T};
    }
    if (response.status === 400) {
      const errText = await response.text().catch(() => '');
      if (errText.includes('is_published')) {
        publishColumnSupport = 'no';
      } else {
        return {ok: false, status: response.status, data: null};
      }
    } else {
      return {ok: false, status: response.status, data: null};
    }
  }

  const fallbackResponse = await fetch(buildEndpoint(false), {
    headers,
    ...cacheOption,
  });
  if (!fallbackResponse.ok) {
    return {ok: false, status: fallbackResponse.status, data: null};
  }
  return {
    ok: true,
    status: fallbackResponse.status,
    data: (await fallbackResponse.json()) as T,
  };
}

export async function fetchArticlesPage(
  offset = 0,
  limit = ARTICLES_PAGE_SIZE,
  categoryName?: string | null,
  langCode?: string | null
): Promise<InbriefArticle[]> {
  const normalizedLang = normalizeLanguageCode(langCode);

  if (normalizedLang) {
    const categoryFilter = categoryName
      ? `&inbrief_articles.category=eq.${encodeURIComponent(categoryName)}`
      : '';
    const imageFilter = '&inbrief_articles.image_url=not.is.null&inbrief_articles.image_url=neq.';

    const result = await fetchJsonWithPublishFallback<TranslatedArticleRow[]>(
      (withPub) =>
        `${SUPABASE_URL}/rest/v1/inbrief_translated?select=${TRANSLATED_SELECT}&language_code=eq.${encodeURIComponent(normalizedLang)}${categoryFilter}${imageFilter}${withPub ? '&inbrief_articles.is_published=eq.true' : ''}&order=translated_at.desc,article_id.desc&limit=${limit}&offset=${offset}`
    );

    if (!result.ok || !Array.isArray(result.data)) {
      throw new Error(`Failed to load translated articles (${result.status})`);
    }

    return result.data
      .map(mapTranslatedRow)
      .filter((item): item is InbriefArticle => item !== null);
  }

  const categoryFilter = categoryName
    ? `&category=eq.${encodeURIComponent(categoryName)}`
    : '';
  const imageFilter = '&image_url=not.is.null&image_url=neq.';

  const result = await fetchJsonWithPublishFallback<InbriefArticle[]>(
    (withPub) =>
      `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}${categoryFilter}${imageFilter}${withPub ? '&is_published=eq.true' : ''}&order=published_at.desc.nullslast,created_at.desc&limit=${limit}&offset=${offset}`
  );

  if (!result.ok || !Array.isArray(result.data)) {
    throw new Error(`Failed to load articles (${result.status})`);
  }

  return result.data;
}

export async function fetchTodaysArticles(
  sinceIso: string,
  categoryName?: string | null,
  langCode?: string | null
): Promise<InbriefArticle[]> {
  const BATCH_SIZE = 100;
  const MAX_TODAY_ARTICLES = 1000;
  const normalizedLang = normalizeLanguageCode(langCode);
  const encodedSince = encodeURIComponent(sinceIso);

  if (normalizedLang) {
    const categoryFilter = categoryName
      ? `&inbrief_articles.category=eq.${encodeURIComponent(categoryName)}`
      : '';
    const dateFilter = `&inbrief_articles.published_at=gte.${encodedSince}`;
    const imageFilter = '&inbrief_articles.image_url=not.is.null&inbrief_articles.image_url=neq.';
    const collected: InbriefArticle[] = [];
    let offset = 0;

    while (offset < MAX_TODAY_ARTICLES) {
      const result = await fetchJsonWithPublishFallback<TranslatedArticleRow[]>(
        (withPub) =>
          `${SUPABASE_URL}/rest/v1/inbrief_translated?select=${TRANSLATED_SELECT}&language_code=eq.${encodeURIComponent(normalizedLang)}${categoryFilter}${dateFilter}${imageFilter}${withPub ? '&inbrief_articles.is_published=eq.true' : ''}&order=translated_at.desc,article_id.desc&limit=${BATCH_SIZE}&offset=${offset}`
      );

      if (!result.ok) {
        throw new Error(`Failed to load today's translated articles (${result.status})`);
      }

      const rows = result.data;
      if (!Array.isArray(rows) || rows.length === 0) {
        break;
      }

      const mapped = rows
        .map(mapTranslatedRow)
        .filter((item): item is InbriefArticle => item !== null);
      collected.push(...mapped);
      if (rows.length < BATCH_SIZE) {
        break;
      }
      offset += rows.length;
    }

    return collected;
  }

  const categoryFilter = categoryName
    ? `&category=eq.${encodeURIComponent(categoryName)}`
    : '';
  const dateFilter = `&or=(published_at.gte.${encodedSince},and(published_at.is.null,created_at.gte.${encodedSince}))`;
  const imageFilter = '&image_url=not.is.null&image_url=neq.';

  const collected: InbriefArticle[] = [];
  let offset = 0;

  while (offset < MAX_TODAY_ARTICLES) {
    const result = await fetchJsonWithPublishFallback<InbriefArticle[]>(
      (withPub) =>
        `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}${categoryFilter}${dateFilter}${imageFilter}${withPub ? '&is_published=eq.true' : ''}&order=published_at.desc.nullslast,created_at.desc&limit=${BATCH_SIZE}&offset=${offset}`
    );

    if (!result.ok) {
      throw new Error(`Failed to load today's articles (${result.status})`);
    }

    const batch = result.data;
    if (!Array.isArray(batch) || batch.length === 0) {
      break;
    }

    collected.push(...batch);
    if (batch.length < BATCH_SIZE) {
      break;
    }
    offset += batch.length;
  }

  return collected;
}

export async function fetchArticleById(
  id: number,
  langCode?: string | null
): Promise<InbriefArticle | null> {
  const normalizedLang = normalizeLanguageCode(langCode);

  if (normalizedLang) {
    const result = await fetchJsonWithPublishFallback<TranslatedArticleRow[]>(
      (withPub) =>
        `${SUPABASE_URL}/rest/v1/inbrief_translated?select=${TRANSLATED_SELECT}&language_code=eq.${encodeURIComponent(normalizedLang)}&article_id=eq.${id}${withPub ? '&inbrief_articles.is_published=eq.true' : ''}&limit=1`
    );
    if (!result.ok || !Array.isArray(result.data) || result.data.length === 0) {
      return null;
    }
    return mapTranslatedRow(result.data[0]);
  }

  const result = await fetchJsonWithPublishFallback<InbriefArticle[]>(
    (withPub) =>
      `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}&id=eq.${id}${withPub ? '&is_published=eq.true' : ''}&limit=1`
  );

  if (!result.ok || !Array.isArray(result.data) || result.data.length === 0) {
    return null;
  }

  return result.data[0];
}

export async function fetchArticleByIdForMetadata(
  id: number,
  langCode?: string | null
): Promise<InbriefArticle | null> {
  if (!Number.isFinite(id)) return null;
  const normalizedLang = normalizeLanguageCode(langCode);

  const fetchCacheOption: RequestInit =
    process.env.GITHUB_PAGES !== 'true' ? {cache: 'no-store'} : {};

  try {
    if (normalizedLang) {
      const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_translated?select=${TRANSLATED_SELECT}&language_code=eq.${encodeURIComponent(normalizedLang)}&article_id=eq.${id}&limit=1`;
      const response = await fetch(endpoint, {
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
          Accept: 'application/json',
        },
        ...fetchCacheOption,
      });
      if (!response.ok) {
        return null;
      }
      const rows = (await response.json()) as TranslatedArticleRow[];
      if (Array.isArray(rows) && rows.length > 0) {
        return mapTranslatedRow(rows[0]);
      }
      return null;
    }

    const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}&id=eq.${id}&limit=1`;
    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: 'application/json',
      },
      ...fetchCacheOption,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as InbriefArticle[];
    return Array.isArray(data) && data.length > 0 ? data[0] : null;
  } catch {
    return null;
  }
}

export async function fetchAllTranslatedArticlesForStaticParams(
  maxItems = MAX_STATIC_DYNAMIC_PARAMS
): Promise<
  Array<{language_code: string; article_id: number; slug_title: string}>
> {
  const safeMax = Math.max(0, Math.min(maxItems, MAX_STATIC_DYNAMIC_PARAMS));
  if (safeMax === 0) return [];

  const results: Array<{
    language_code: string;
    article_id: number;
    slug_title: string;
  }> = [];
  const seen = new Set<string>();
  const pageSize = Math.min(1000, safeMax);
  let offset = 0;

  while (results.length < safeMax) {
    const remaining = safeMax - results.length;
    const limit = Math.min(pageSize, remaining);
    const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_translated?select=article_id,language_code,title,inbrief_articles!inner(original_title,title)&order=translated_at.desc,article_id.desc&limit=${limit}&offset=${offset}`;
    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) break;
    const rows = (await response.json()) as Array<{
      article_id: number;
      language_code: string;
      title: string;
      inbrief_articles: {original_title: string | null; title: string} | null;
    }>;
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      if (results.length >= safeMax) break;
      const normalized = normalizeLanguageCode(row.language_code);
      if (!normalized) continue;
      const dedupeKey = `${normalized}:${row.article_id}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({
        language_code: normalized,
        article_id: row.article_id,
        slug_title:
          row.inbrief_articles?.original_title ||
          row.inbrief_articles?.title ||
          row.title,
      });
    }
    if (rows.length < limit) break;
    offset += rows.length;
  }

  return results;
}

export async function fetchArticles(
  limit = 300,
  langCode?: string | null
): Promise<InbriefArticle[]> {
  return fetchArticlesPage(0, limit, null, langCode);
}

export async function fetchKnownCategories(): Promise<string[]> {
  try {
    const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=category&limit=500`;
    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) return [...DEFAULT_CATEGORIES];
    const rows = (await response.json()) as Array<{category: string | null}>;
    const set = new Set<string>(DEFAULT_CATEGORIES);
    for (const row of rows) {
      if (row.category && row.category.trim()) {
        set.add(row.category.trim());
      }
    }
    return Array.from(set);
  } catch {
    return [...DEFAULT_CATEGORIES];
  }
}

export function formatPublisherName(
  raw: string | null | undefined,
  sourceUrl?: string | null
): string {
  if (raw && raw.trim()) {
    // Remove "Google News" (case-insensitive) and tidy up leftover outer separators
    let cleaned = raw
      .replace(/google\s+news/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[\s\-:|]+|[\s\-:|]+$/g, '')
      .trim();

    // If publisher name contains "-" or ":", keep only the first title
    const separatorIdx = cleaned.search(/[-:]/);
    if (separatorIdx !== -1) {
      const firstTitle = cleaned.slice(0, separatorIdx).trim();
      if (firstTitle) {
        cleaned = firstTitle;
      } else {
        cleaned = cleaned
          .slice(separatorIdx + 1)
          .replace(/^[\s\-:|]+/, '')
          .trim();
      }
    }

    if (cleaned.includes('|')) {
      const parts = cleaned
        .split('|')
        .map((p) => p.trim())
        .filter(Boolean);
      const last = parts[parts.length - 1];
      if (last) {
        return last;
      }
    }

    if (cleaned) {
      return cleaned;
    }
  }

  if (sourceUrl) {
    try {
      const parsed = new URL(sourceUrl);
      return parsed.hostname.replace(/^www\./, '');
    } catch {
      // Fallback below
    }
  }

  return 'Original Source';
}

export function getSafeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatPublishedDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function estimateReadSeconds(body: string | null | undefined): string {
  if (!body) return '15 sec read';
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(15, Math.round((words / 220) * 60));
  if (seconds < 60) return `${seconds} sec read`;
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min read`;
}
