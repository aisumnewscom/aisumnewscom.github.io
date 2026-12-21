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
  SUPPORTED_LANGUAGES,
  getLanguageInfo,
  isSupportedLanguage,
} from '@/lib/languages';
import {fetchKnownCategories} from '@/lib/supabase';

import {resolveSitemapBaseUrl} from '@/lib/sitemap-xml';

export async function generateStaticParams() {
  const categories = await fetchKnownCategories();
  const params: Array<{lang: string; slug: string}> = [];

  for (const lang of SUPPORTED_LANGUAGES) {
    for (const category of categories) {
      params.push({
        lang: lang.code,
        slug: slugifyCategory(category),
      });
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
  const defaultOgImage = `${baseUrl}/og-default.jpg`;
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
