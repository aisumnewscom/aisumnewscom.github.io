import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import StoryViewer from '@/components/StoryViewer';

import {resolveSitemapBaseUrl} from '@/lib/sitemap-xml';

const storyBaseUrl = resolveSitemapBaseUrl();
const storyDefaultImage = `${storyBaseUrl}/inbrief_default_image.jpg`;

export const metadata: Metadata = {
  title: 'Story — inbrief',
  description: 'Read concise news stories on inbrief.',
  openGraph: {
    type: 'website',
    siteName: 'inbrief',
    title: 'Story — inbrief',
    description: 'Read concise news stories on inbrief.',
    images: [
      {
        url: storyDefaultImage,
        secureUrl: storyDefaultImage,
        width: 1376,
        height: 768,
        type: 'image/jpeg',
        alt: 'inbrief',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Story — inbrief',
    description: 'Read concise news stories on inbrief.',
    images: [{url: storyDefaultImage, alt: 'inbrief'}],
  },
};

export default function StoryPage() {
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
      <StoryViewer />
    </Suspense>
  );
}
