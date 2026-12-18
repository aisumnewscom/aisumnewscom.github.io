import {DEFAULT_CATEGORIES} from './categories';

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://supabase.narzary.com';

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_tzRsj34yF1mgWhTzOKJLDD_c6vOL8xK';

export const ARTICLES_PAGE_SIZE = 10;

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
}

const ARTICLE_SELECT =
  'id,source_url,publisher_name,original_title,title,body,image_url,published_at,category,created_at';

export async function fetchArticlesPage(
  offset = 0,
  limit = ARTICLES_PAGE_SIZE,
  categoryName?: string | null
): Promise<InbriefArticle[]> {
  const categoryFilter = categoryName
    ? `&category=eq.${encodeURIComponent(categoryName)}`
    : '';
  const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}${categoryFilter}&order=published_at.desc.nullslast,created_at.desc&limit=${limit}&offset=${offset}`;

  const response = await fetch(endpoint, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Failed to load articles (${response.status})`);
  }

  const data = (await response.json()) as InbriefArticle[];
  return Array.isArray(data) ? data : [];
}

export async function fetchTodaysArticles(
  sinceIso: string,
  categoryName?: string | null
): Promise<InbriefArticle[]> {
  const BATCH_SIZE = 100;
  const MAX_TODAY_ARTICLES = 1000;
  const categoryFilter = categoryName
    ? `&category=eq.${encodeURIComponent(categoryName)}`
    : '';
  const encodedSince = encodeURIComponent(sinceIso);
  const dateFilter = `&or=(published_at.gte.${encodedSince},and(published_at.is.null,created_at.gte.${encodedSince}))`;

  const collected: InbriefArticle[] = [];
  let offset = 0;

  while (offset < MAX_TODAY_ARTICLES) {
    const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}${categoryFilter}${dateFilter}&order=published_at.desc.nullslast,created_at.desc&limit=${BATCH_SIZE}&offset=${offset}`;

    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`Failed to load today's articles (${response.status})`);
    }

    const batch = (await response.json()) as InbriefArticle[];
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

export async function fetchArticleById(id: number): Promise<InbriefArticle | null> {
  const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}&id=eq.${id}&limit=1`;

  const response = await fetch(endpoint, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as InbriefArticle[];
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

export async function fetchArticleByIdForMetadata(
  id: number
): Promise<InbriefArticle | null> {
  if (!Number.isFinite(id)) return null;
  const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=${ARTICLE_SELECT}&id=eq.${id}&limit=1`;

  try {
    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: 'application/json',
      },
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

export async function fetchArticles(limit = 300): Promise<InbriefArticle[]> {
  return fetchArticlesPage(0, limit);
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
