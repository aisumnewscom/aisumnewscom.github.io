import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import StoryViewer from '@/components/StoryViewer';
import {slugifyTitle} from '@/lib/categories';
import {isSupportedLanguage} from '@/lib/languages';
import {
  MAX_STATIC_DYNAMIC_PARAMS,
  fetchAllTranslatedArticlesForStaticParams,
  fetchArticleByIdForMetadata,
} from '@/lib/supabase';
import {
  buildStoryNewsArticleJsonLd,
  buildStoryPageMetadata,
} from '@/lib/story-metadata';

export async function generateStaticParams() {
  if (process.env.GITHUB_PAGES !== 'true') {
    return [];
  }
  try {
    const items = await fetchAllTranslatedArticlesForStaticParams(
      MAX_STATIC_DYNAMIC_PARAMS
    );
    if (items.length > 0) {
      return items.slice(0, MAX_STATIC_DYNAMIC_PARAMS).map((item) => ({
        lang: item.language_code,
        id: String(item.article_id),
        slug: slugifyTitle(item.slug_title),
      }));
    }
  } catch {
    // Fallback below if offline during static build
  }
  return [{lang: 'hi', id: '1', slug: 'story'}];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{lang: string; id: string; slug: string}>;
}): Promise<Metadata> {
  const {lang, id, slug} = await params;
  if (!isSupportedLanguage(lang)) {
    return {title: 'inbrief'};
  }
  return buildStoryPageMetadata(Number(id), slug, lang.toLowerCase());
}

export default async function LocalizedStoryDetailPage({
  params,
}: {
  params: Promise<{lang: string; id: string; slug: string}>;
}) {
  const {lang, id} = await params;
  if (!isSupportedLanguage(lang)) {
    notFound();
  }

  const normalizedLang = lang.toLowerCase();
  const numericId = Number(id);
  let article = Number.isFinite(numericId)
    ? await fetchArticleByIdForMetadata(numericId, normalizedLang)
    : null;
  if (!article && Number.isFinite(numericId)) {
    article = await fetchArticleByIdForMetadata(numericId, null);
  }
  const jsonLd = article
    ? buildStoryNewsArticleJsonLd(article, normalizedLang)
    : null;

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
          langCode={normalizedLang}
          initialArticleId={Number.isFinite(numericId) ? numericId : null}
        />
      </Suspense>
    </>
  );
}
