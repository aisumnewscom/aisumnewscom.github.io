import type {Metadata} from 'next';
import {slugifyTitle} from './categories';
import {getLanguageInfo, getLanguagePrefix} from './languages';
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

export function getDefaultOgImageUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/inbrief_default_image.jpg`;
}

async function resolveRuntimeBaseUrl(): Promise<string> {
  if (process.env.GITHUB_PAGES === 'true') {
    return resolveSitemapBaseUrl();
  }
  try {
    const {headers} = await import('next/headers');
    const h = await headers();
    const rawHost = h.get('x-forwarded-host') || h.get('host');
    if (rawHost) {
      const host = rawHost.split(',')[0].trim();
      const rawProto = h.get('x-forwarded-proto');
      const proto = rawProto
        ? rawProto.split(',')[0].trim()
        : host.startsWith('localhost') || host.startsWith('127.0.0.1')
          ? 'http'
          : 'https';
      const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim();
      const normalizedBasePath = rawBasePath
        ? `/${rawBasePath.replace(/^\/+|\/+$/g, '')}`
        : '';
      return `${proto}://${host}${normalizedBasePath}`;
    }
  } catch {
    // Fallback outside request context or during static export
  }
  return resolveSitemapBaseUrl();
}

export async function buildStoryPageMetadata(
  articleId: number,
  fallbackSlug?: string,
  langCode?: string | null
): Promise<Metadata> {
  const langInfo = getLanguageInfo(langCode);
  const resolvedLang = langInfo?.code ?? null;
  const langPrefix = getLanguagePrefix(resolvedLang);
  let article = Number.isFinite(articleId)
    ? await fetchArticleByIdForMetadata(articleId, resolvedLang)
    : null;
  if (!article && resolvedLang && Number.isFinite(articleId)) {
    article = await fetchArticleByIdForMetadata(articleId, null);
  }
  const baseUrl = await resolveRuntimeBaseUrl();
  const defaultOgImage = getDefaultOgImageUrl(baseUrl);

  if (article) {
    const articleTitle = article.title.trim();
    const slugSource = article.original_title || articleTitle;
    const description = buildMetaDescriptionFromBody(article.body);
    const safeImage = getSafeExternalUrl(article.image_url);
    const resolvedImage = safeImage || defaultOgImage;
    const canonicalUrl = `${baseUrl}${langPrefix}/story/${article.id}/${slugifyTitle(slugSource)}/`;
    const publishedIso =
      article.published_at || article.created_at
        ? toIsoDate(article.published_at || article.created_at)
        : undefined;
    const publisher = formatPublisherName(article.publisher_name, article.source_url);
    const titleSuffix = langInfo ? `inbrief (${langInfo.name})` : 'inbrief';

    const ogImageDescriptor = safeImage
      ? {
          url: safeImage,
          ...(safeImage.startsWith('https://') ? {secureUrl: safeImage} : {}),
          alt: articleTitle,
        }
      : {
          url: defaultOgImage,
          secureUrl: defaultOgImage,
          width: 1376,
          height: 768,
          type: 'image/jpeg',
          alt: articleTitle,
        };

    return {
      title: `${articleTitle} — ${titleSuffix}`,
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
        ...(langInfo ? {locale: langInfo.bcp47.replace('-', '_')} : {}),
        ...(publishedIso ? {publishedTime: publishedIso} : {}),
        ...(article.category ? {section: article.category} : {}),
        authors: [publisher],
        images: [ogImageDescriptor],
      },
      twitter: {
        card: 'summary_large_image',
        title: articleTitle,
        description,
        images: [
          {
            url: resolvedImage,
            alt: articleTitle,
          },
        ],
      },
    };
  }

  const readable = (fallbackSlug || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  const fallbackTitle = readable || 'Story';
  const fallbackDescription = langInfo
    ? `Concise news summary in ${langInfo.name} on inbrief.`
    : 'Concise news summary on inbrief.';
  const titleSuffix = langInfo ? `inbrief (${langInfo.name})` : 'inbrief';
  const canonicalFallback = Number.isFinite(articleId)
    ? `${baseUrl}${langPrefix}/story/${articleId}/${fallbackSlug || 'story'}/`
    : `${baseUrl}${langPrefix}/story/`;

  return {
    title: `${fallbackTitle} — ${titleSuffix}`,
    description: fallbackDescription,
    openGraph: {
      type: 'article',
      url: canonicalFallback,
      siteName: 'inbrief',
      title: fallbackTitle,
      description: fallbackDescription,
      images: [
        {
          url: defaultOgImage,
          secureUrl: defaultOgImage,
          width: 1376,
          height: 768,
          type: 'image/jpeg',
          alt: fallbackTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fallbackTitle,
      description: fallbackDescription,
      images: [
        {
          url: defaultOgImage,
          alt: fallbackTitle,
        },
      ],
    },
  };
}

export function buildStoryNewsArticleJsonLd(
  article: InbriefArticle,
  langCode?: string | null
) {
  const baseUrl = resolveSitemapBaseUrl();
  const langInfo = getLanguageInfo(langCode ?? article.language_code);
  const langPrefix = getLanguagePrefix(langInfo?.code ?? null);
  const slugSource = article.original_title || article.title;
  const canonicalUrl = `${baseUrl}${langPrefix}/story/${article.id}/${slugifyTitle(slugSource)}/`;
  const safeImage = getSafeExternalUrl(article.image_url);
  const resolvedImage = safeImage || getDefaultOgImageUrl(baseUrl);

  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: buildMetaDescriptionFromBody(article.body),
    ...(langInfo ? {inLanguage: langInfo.code} : {}),
    image: [resolvedImage],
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
