import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import NewsFeed from '@/components/NewsFeed';
import {
  getLanguageInfo,
  isSupportedLanguage,
} from '@/lib/languages';

import {resolveSitemapBaseUrl} from '@/lib/sitemap-xml';

export function generateStaticParams() {
  if (process.env.GITHUB_PAGES !== 'true') {
    return [];
  }
  // Next.js `output: 'export'` requires at least one param for dynamic routes.
  return [{lang: 'hi'}];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{lang: string}>;
}): Promise<Metadata> {
  const {lang} = await params;
  const info = getLanguageInfo(lang);
  if (!info) {
    return {
      title: 'inbrief — Concise News Summaries',
    };
  }

  const baseUrl = resolveSitemapBaseUrl();
  const defaultOgImage = `${baseUrl}/inbrief_default_image.jpg`;
  const title = `inbrief (${info.name}) — ${info.nativeName} News Summaries`;
  const description = `Short, concise news summaries translated into ${info.name} (${info.nativeName}) across national, markets, health, environment, and culture.`;

  return {
    title,
    description,
    openGraph: {
      siteName: 'inbrief',
      title,
      description,
      type: 'website',
      url: `${baseUrl}/${info.code}/`,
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

export default async function LocalizedHomePage({
  params,
}: {
  params: Promise<{lang: string}>;
}) {
  const {lang} = await params;
  if (!isSupportedLanguage(lang)) {
    notFound();
  }

  return <NewsFeed langCode={lang.toLowerCase()} categorySlug={null} />;
}
