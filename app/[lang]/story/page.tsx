import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import StoryViewer from '@/components/StoryViewer';
import {
  SUPPORTED_LANGUAGES,
  getLanguageInfo,
  isSupportedLanguage,
} from '@/lib/languages';

export function generateStaticParams() {
  return SUPPORTED_LANGUAGES.map((lang) => ({
    lang: lang.code,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{lang: string}>;
}): Promise<Metadata> {
  const {lang} = await params;
  const info = getLanguageInfo(lang);
  return {
    title: info ? `Story — inbrief (${info.name})` : 'Story — inbrief',
    description: info
      ? `Read concise news stories translated into ${info.name} on inbrief.`
      : 'Read concise news stories on inbrief.',
  };
}

export default async function LocalizedStoryIndexPage({
  params,
}: {
  params: Promise<{lang: string}>;
}) {
  const {lang} = await params;
  if (!isSupportedLanguage(lang)) {
    notFound();
  }

  return (
    <Suspense
      fallback={
        <div className="flex h-[100dvh] w-full flex-col bg-[#F8F6F1] dark:bg-[#111110]">
          <div className="h-14 border-b border-[#E6E1D6] dark:border-[#2B2925]" />
          <div className="mx-auto flex w-full max-w-[960px] flex-1 p-6">
            <div className="flex-1 animate-pulse rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]" />
          </div>
        </div>
      }
    >
      <StoryViewer langCode={lang.toLowerCase()} />
    </Suspense>
  );
}
