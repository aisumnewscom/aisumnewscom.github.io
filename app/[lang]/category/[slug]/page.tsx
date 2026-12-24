import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import NewsFeed from '@/components/NewsFeed';
import {
  DEFAULT_CATEGORIES,
  deslugifyFallback,
  findCategoryBySlug,
  slugifyCategory,
} from '@/lib/categories';
import {
  DEFAULT_SELECTED_LANGUAGES,
  SUPPORTED_LANGUAGES,
  getLanguageInfo,
  isSupportedLanguage,
} from '@/lib/languages';
import {
  MAX_STATIC_DYNAMIC_PARAMS,
  fetchKnownCategories,
} from '@/lib/supabase';

import {resolveSitemapBaseUrl} from '@/lib/sitemap-xml';

export async function generateStaticParams() {
  if (process.env.GITHUB_PAGES !== 'true') {
    return [];
  }

  const categories = await fetchKnownCategories();
  const params: Array<{lang: string; slug: string}> = [];
  const seen = new Set<string>();
  const defaultLangSet = new Set<string>(DEFAULT_SELECTED_LANGUAGES);

  const orderedLanguages = [
    ...SUPPORTED_LANGUAGES.filter((l) => defaultLangSet.has(l.code)),
    ...SUPPORTED_LANGUAGES.filter((l) => !defaultLangSet.has(l.code)),
  ];

  // Prioritize default languages across default categories first, then fill up to MAX_STATIC_DYNAMIC_PARAMS (< 100)
  for (const lang of orderedLanguages) {
    for (const category of DEFAULT_CATEGORIES) {
      if (params.length >= MAX_STATIC_DYNAMIC_PARAMS) return params;
      const slug = slugifyCategory(category);
      const key = `${lang.code}:${slug}`;
      if (!seen.has(key)) {
        seen.add(key);
        params.push({lang: lang.code, slug});
      }
    }
  }

  for (const lang of orderedLanguages) {
    for (const category of categories) {
      if (params.length >= MAX_STATIC_DYNAMIC_PARAMS) return params;
      const slug = slugifyCategory(category);
      const key = `${lang.code}:${slug}`;
      if (!seen.has(key)) {
        seen.add(key);
        params.push({lang: lang.code, slug});
      }
    }
  }

  return params;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{lang: string; slug: string}>;
}): Promise<Metadata> {
  const {lang, slug} = await params;
  const info = getLanguageInfo(lang);
  if (!info) {
    return {
      title: 'inbrief',
    };
  }
  const known = [...DEFAULT_CATEGORIES];
  const label = findCategoryBySlug(known, slug) ?? deslugifyFallback(slug);
  const baseUrl = resolveSitemapBaseUrl();
  const defaultOgImage = `${baseUrl}/inbrief_default_image.jpg`;
  const title = `${label} — inbrief (${info.name})`;
  const description = `Concise news summaries in ${info.name} (${info.nativeName}) under ${label} on inbrief.`;

  return {
    title,
    description,
    openGraph: {
      siteName: 'inbrief',
      title,
      description,
      type: 'website',
      url: `${baseUrl}/${info.code}/category/${encodeURIComponent(slug)}/`,
      locale: info.bcp47.replace('-', '_'),
      images: [
        {
          url: defaultOgImage,
          secureUrl: defaultOgImage,
          width: 1376,
          height: 768,
          type: 'image/jpeg',
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [{url: defaultOgImage, alt: title}],
    },
  };
}

export default async function LocalizedCategoryPage({
  params,
}: {
  params: Promise<{lang: string; slug: string}>;
}) {
  const {lang, slug} = await params;
  if (!isSupportedLanguage(lang)) {
    notFound();
  }

  return <NewsFeed langCode={lang.toLowerCase()} categorySlug={slug} />;
}
