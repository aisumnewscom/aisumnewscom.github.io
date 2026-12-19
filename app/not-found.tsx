'use client';

import React, {Suspense, useSyncExternalStore} from 'react';
import Link from 'next/link';
import NewsFeed from '@/components/NewsFeed';
import StoryViewer from '@/components/StoryViewer';
import Header from '@/components/Header';
import {parseLocalizedPathname} from '@/lib/languages';

const emptySubscribe = () => () => {};

function getPathnameSnapshot(): string {
  if (typeof window === 'undefined') return '';
  return window.location.pathname;
}

export default function NotFound() {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const pathname = useSyncExternalStore(emptySubscribe, getPathnameSnapshot, () => '');

  if (!mounted) {
    return <div className="min-h-screen bg-[#F8F6F1] dark:bg-[#111110]" />;
  }

  const parsed = parseLocalizedPathname(pathname);

  if (parsed.categorySlug) {
    return (
      <NewsFeed
        langCode={parsed.langCode}
        categorySlug={parsed.categorySlug}
      />
    );
  }

  if (parsed.storyId !== null || parsed.isStoryIndex) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F8F6F1] dark:bg-[#111110]" />}>
        <StoryViewer
          langCode={parsed.langCode}
          initialArticleId={parsed.storyId}
        />
      </Suspense>
    );
  }

  if (parsed.langCode) {
    return <NewsFeed langCode={parsed.langCode} categorySlug={null} />;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header activeCategory={null} />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#B43B1B] dark:text-[#E05A36]">
          404
        </p>
        <h1 className="mt-3 font-serif text-3xl font-semibold text-[#181613] dark:text-[#F3F0EA]">
          Edition page not found
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
          The page you requested is unavailable. Return to the main briefing to browse all categories.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-[42px] items-center rounded-lg bg-[#181613] px-5 py-2.5 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#322E28] dark:bg-[#F3F0EA] dark:text-[#111110]"
        >
          Return to Today&apos;s Briefing
        </Link>
      </main>
    </div>
  );
}
