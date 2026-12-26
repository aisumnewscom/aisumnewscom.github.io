import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import StoryViewer from '@/components/StoryViewer';
import {
  MAX_STATIC_DYNAMIC_PARAMS,
  fetchArticleByIdForMetadata,
} from '@/lib/supabase';
import {fetchAllArticlesForSitemap} from '@/lib/sitemap-xml';
import {slugifyTitle} from '@/lib/categories';
import {
  buildStoryNewsArticleJsonLd,
  buildStoryPageMetadata,
} from '@/lib/story-metadata';

export async function generateStaticParams() {
  if (process.env.GITHUB_PAGES !== 'true') {
    return [];
  }
  try {
    const articles = await fetchAllArticlesForSitemap(MAX_STATIC_DYNAMIC_PARAMS);
    if (articles.length > 0) {
      return articles.slice(0, MAX_STATIC_DYNAMIC_PARAMS).map((article) => ({
        id: String(article.id),
        slug: slugifyTitle(article.original_title || article.title),
      }));
    }
  } catch {
    // Fallback below if offline during static build
  }
  return [{id: '1', slug: 'story'}];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{id: string; slug: string}>;
}): Promise<Metadata> {
  const {id, slug} = await params;
  return buildStoryPageMetadata(Number(id), slug);
}

export default async function StoryDetailPage({
  params,
}: {
  params: Promise<{id: string; slug: string}>;
}) {
  const {id} = await params;
  const numericId = Number(id);
  const article = Number.isFinite(numericId)
    ? await fetchArticleByIdForMetadata(numericId)
    : null;
  if (!article) {
    notFound();
  }
  const jsonLd = buildStoryNewsArticleJsonLd(article);

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLd)}}
        />
      )}
      <Suspense
        fallback={
          <div className="flex min-h-[100dvh] w-full flex-col bg-[#F8F6F1] dark:bg-[#111110]">
            <div className="h-14 border-b border-[#E6E1D6] dark:border-[#2B2925]" />
            <div className="mx-auto flex w-full max-w-[920px] flex-1 p-6">
              <div className="h-[460px] flex-1 animate-pulse rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]" />
            </div>
          </div>
        }
      >
        <StoryViewer
          initialArticleId={Number.isFinite(numericId) ? numericId : null}
        />
      </Suspense>
    </>
  );
}
