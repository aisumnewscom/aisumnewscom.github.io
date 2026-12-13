import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import StoryViewer from '@/components/StoryViewer';
import {fetchArticles} from '@/lib/supabase';

export async function generateStaticParams() {
  try {
    const articles = await fetchArticles(300);
    if (articles.length > 0) {
      return articles.map((article) => ({
        id: String(article.id),
      }));
    }
  } catch {
    // Fallback below if offline during static build
  }
  return [{id: '1'}];
}

export const metadata: Metadata = {
  title: 'Story — inbrief',
  description: 'Concise news summary on inbrief.',
};

export default async function StoryByIdPage({
  params,
}: {
  params: Promise<{id: string}>;
}) {
  const {id} = await params;
  const numericId = Number(id);

  return (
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
  );
}
