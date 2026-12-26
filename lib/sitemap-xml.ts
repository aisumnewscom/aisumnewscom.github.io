import {DEFAULT_CATEGORIES, slugifyCategory, slugifyTitle} from './categories';
import {
  InbriefArticle,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from './supabase';

export interface SitemapCategoryBucket {
  name: string;
  slug: string;
  articles: InbriefArticle[];
}

export const CATEGORY_SITEMAP_PAGE_SIZE = 1000;

export function getCategorySitemapPageCount(articleCount: number): number {
  if (articleCount <= 0) return 1;
  return Math.ceil(articleCount / CATEGORY_SITEMAP_PAGE_SIZE);
}

export function getCategorySitemapFilename(
  categorySlug: string,
  pageNumber?: number,
  articleCount = 0
): string {
  const pageCount = getCategorySitemapPageCount(articleCount);
  if (pageCount <= 1 || pageNumber == null) return `${categorySlug}.xml`;
  return `${categorySlug}-${pageNumber}.xml`;
}

export function resolveSitemapBaseUrl(): string {
  const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim();
  const normalizedBasePath = rawBasePath
    ? `/${rawBasePath.replace(/^\/+|\/+$/g, '')}`
    : '';

  const explicitWebsiteUrl =
    process.env.WEBSITE_URL ||
    process.env.NEXT_PUBLIC_WEBSITE_URL ||
    process.env.website_url;

  if (explicitWebsiteUrl && explicitWebsiteUrl.trim()) {
    return explicitWebsiteUrl.trim().replace(/\/+$/, '');
  }

  const explicitSiteUrl =
    process.env.SITE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.APP_URL;

  if (explicitSiteUrl && explicitSiteUrl.trim()) {
    const cleanExplicit = explicitSiteUrl.trim().replace(/\/+$/, '');
    if (normalizedBasePath && !cleanExplicit.endsWith(normalizedBasePath)) {
      return `${cleanExplicit}${normalizedBasePath}`;
    }
    return cleanExplicit;
  }

  const ghOwner = process.env.GITHUB_REPOSITORY_OWNER;
  const ghRepoFull = process.env.GITHUB_REPOSITORY;
  if (ghOwner && ghRepoFull) {
    const repoName = ghRepoFull.split('/')[1] || '';
    const isUserSite =
      repoName.toLowerCase() === `${ghOwner.toLowerCase()}.github.io`;
    const repoPath = isUserSite || !repoName ? '' : `/${repoName}`;
    return `https://${ghOwner}.github.io${repoPath}`;
  }

  return `https://inbrief.news${normalizedBasePath}`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function toIsoDate(raw: string | null | undefined): string {
  if (!raw) return new Date().toISOString();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

export async function fetchAllArticlesForSitemap(
  maxItems?: number
): Promise<InbriefArticle[]> {
  const hasCap = typeof maxItems === 'number' && Number.isFinite(maxItems);
  const safeMax = hasCap ? Math.max(0, Math.floor(maxItems)) : Infinity;
  if (safeMax === 0) return [];

  const allArticles: InbriefArticle[] = [];
  const pageSize = hasCap ? Math.min(1000, safeMax) : 1000;
  let offset = 0;

  while (allArticles.length < safeMax) {
    const remaining = safeMax - allArticles.length;
    const limit = hasCap ? Math.min(pageSize, remaining) : pageSize;
    const endpoint = `${SUPABASE_URL}/rest/v1/inbrief_articles?select=id,source_url,publisher_name,original_title,title,body,image_url,published_at,category,created_at&order=published_at.desc.nullslast,created_at.desc&limit=${limit}&offset=${offset}`;
    const response = await fetch(endpoint, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      break;
    }

    const batch = (await response.json()) as InbriefArticle[];
    if (!Array.isArray(batch) || batch.length === 0) {
      break;
    }

    allArticles.push(...batch.slice(0, remaining));
    if (batch.length < limit) {
      break;
    }
    offset += batch.length;
  }

  return allArticles;
}

export async function getSitemapCategoryBuckets(): Promise<SitemapCategoryBucket[]> {
  const articles = await fetchAllArticlesForSitemap();
  const map = new Map<string, SitemapCategoryBucket>();

  for (const name of DEFAULT_CATEGORIES) {
    const slug = slugifyCategory(name);
    if (slug) {
      map.set(slug, {name, slug, articles: []});
    }
  }

  for (const article of articles) {
    const catName =
      article.category && article.category.trim()
        ? article.category.trim()
        : 'General';
    const slug = slugifyCategory(catName) || 'general';
    if (!map.has(slug)) {
      map.set(slug, {name: catName, slug, articles: []});
    }
    map.get(slug)!.articles.push(article);
  }

  return Array.from(map.values());
}

export function buildSitemapIndexXml(
  entries: Array<{loc: string; lastmod: string}>
): string {
  const body = entries
    .map(
      (entry) => `  <sitemap>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
  </sitemap>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</sitemapindex>
`;
}

export function buildUrlsetXml(
  entries: Array<{
    loc: string;
    lastmod: string;
    changefreq: string;
    priority: string;
  }>
): string {
  const body = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${escapeXml(entry.changefreq)}</changefreq>
    <priority>${escapeXml(entry.priority)}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

export function buildStoryCanonicalUrl(
  baseUrl: string,
  article: Pick<InbriefArticle, 'id' | 'title' | 'original_title'>
): string {
  return `${baseUrl.replace(/\/+$/, '')}/story/${article.id}/${slugifyTitle(article.original_title || article.title)}`;
}
