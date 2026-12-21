import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import StoryViewer from '@/components/StoryViewer';
import {fetchArticleByIdForMetadata} from '@/lib/supabase';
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
    const articles = await fetchAllArticlesForSitemap();
    if (articles.length > 0) {
      const paramsList: Array<{id: string; slug: string}> = [];
      const seen = new Set<string>();
      for (const article of articles) {
        const primarySlug = slugifyTitle(article.original_title || article.title);
        const titleSlug = slugifyTitle(article.title);
        for (const slug of [primarySlug, titleSlug]) {
          const key = `${article.id}:${slug}`;
          if (!seen.has(key)) {
            seen.add(key);
            paramsList.push({id: String(article.id), slug});
          }
        }
      }
      return paramsList;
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
  const jsonLd = article ? buildStoryNewsArticleJsonLd(article) : null;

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
