import type {Metadata} from 'next';
import NewsFeed from '@/components/NewsFeed';
import {
  DEFAULT_CATEGORIES,
  deslugifyFallback,
  findCategoryBySlug,
  slugifyCategory,
} from '@/lib/categories';
import {
  MAX_STATIC_DYNAMIC_PARAMS,
  fetchKnownCategories,
} from '@/lib/supabase';

export async function generateStaticParams() {
  if (process.env.GITHUB_PAGES !== 'true') {
    return [];
  }
  const categories = await fetchKnownCategories();
  return categories.slice(0, MAX_STATIC_DYNAMIC_PARAMS).map((category) => ({
    slug: slugifyCategory(category),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{slug: string}>;
}): Promise<Metadata> {
  const {slug} = await params;
  const known = [...DEFAULT_CATEGORIES];
  const label = findCategoryBySlug(known, slug) ?? deslugifyFallback(slug);

  return {
    title: `${label} — inbrief`,
    description: `Concise news summaries in ${label} on inbrief.`,
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{slug: string}>;
}) {
  const {slug} = await params;
  return <NewsFeed categorySlug={slug} />;
}
