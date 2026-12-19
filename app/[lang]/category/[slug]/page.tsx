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

  return {
    title: `${label} — inbrief (${info.name})`,
    description: `Concise news summaries in ${info.name} (${info.nativeName}) under ${label} on inbrief.`,
    openGraph: {
      siteName: 'inbrief',
      title: `${label} — inbrief (${info.name})`,
      description: `Concise news summaries in ${info.name} under ${label} on inbrief.`,
      locale: info.bcp47.replace('-', '_'),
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
