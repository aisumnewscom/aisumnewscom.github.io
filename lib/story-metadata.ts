import type {Metadata} from 'next';
import {slugifyTitle} from './categories';
import {resolveSitemapBaseUrl, toIsoDate} from './sitemap-xml';
import {
  InbriefArticle,
  fetchArticleByIdForMetadata,
  formatPublisherName,
  getSafeExternalUrl,
} from './supabase';

export function buildMetaDescriptionFromBody(
  body: string | null | undefined,
  maxLength = 200
): string {
  const cleaned = (body || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Concise news summary on inbrief.';
  if (cleaned.length <= maxLength) return cleaned;
  const sliced = cleaned.slice(0, maxLength - 3);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.trimEnd()}...`;
}

export async function buildStoryPageMetadata(
  articleId: number,
  fallbackSlug?: string
): Promise<Metadata> {
  const article = Number.isFinite(articleId)
    ? await fetchArticleByIdForMetadata(articleId)
    : null;
  const baseUrl = resolveSitemapBaseUrl();

  if (article) {
    const articleTitle = article.title.trim();
    const description = buildMetaDescriptionFromBody(article.body);
    const safeImage = getSafeExternalUrl(article.image_url);
    const canonicalUrl = `${baseUrl}/story/${article.id}/${slugifyTitle(articleTitle)}/`;
    const publishedIso =
      article.published_at || article.created_at
        ? toIsoDate(article.published_at || article.created_at)
        : undefined;

    return {
      title: `${articleTitle} — inbrief`,
      description,
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        type: 'article',
        url: canonicalUrl,
        siteName: 'inbrief',
        title: articleTitle,
        description,
        ...(publishedIso ? {publishedTime: publishedIso} : {}),
        ...(article.category ? {section: article.category} : {}),
        ...(safeImage
          ? {
              images: [
                {
                  url: safeImage,
                  alt: articleTitle,
                },
              ],
            }
          : {}),
      },
      twitter: {
        card: safeImage ? 'summary_large_image' : 'summary',
        title: articleTitle,
        description,
        ...(safeImage ? {images: [safeImage]} : {}),
      },
    };
  }

  const readable = (fallbackSlug || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  const fallbackTitle = readable || 'Story';
  const fallbackDescription = 'Concise news summary on inbrief.';

  return {
    title: `${fallbackTitle} — inbrief`,
    description: fallbackDescription,
    openGraph: {
      type: 'article',
      siteName: 'inbrief',
      title: fallbackTitle,
      description: fallbackDescription,
    },
    twitter: {
      card: 'summary',
      title: fallbackTitle,
      description: fallbackDescription,
    },
  };
}

export function buildStoryNewsArticleJsonLd(article: InbriefArticle) {
  const baseUrl = resolveSitemapBaseUrl();
  const canonicalUrl = `${baseUrl}/story/${article.id}/${slugifyTitle(article.title)}/`;
  const safeImage = getSafeExternalUrl(article.image_url);

  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: buildMetaDescriptionFromBody(article.body),
    ...(safeImage ? {image: [safeImage]} : {}),
    ...(article.published_at || article.created_at
      ? {datePublished: toIsoDate(article.published_at || article.created_at)}
      : {}),
    ...(article.category ? {articleSection: article.category} : {}),
    publisher: {
      '@type': 'Organization',
      name: formatPublisherName(article.publisher_name, article.source_url),
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
  };
}
