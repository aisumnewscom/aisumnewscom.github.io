import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import NewsFeed from '@/components/NewsFeed';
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
  if (!info) {
    return {
      title: 'inbrief — Concise News Summaries',
    };
  }

  return {
    title: `inbrief (${info.name}) — ${info.nativeName} News Summaries`,
    description: `Short, concise news summaries translated into ${info.name} (${info.nativeName}) across national, markets, health, environment, and culture.`,
    openGraph: {
      siteName: 'inbrief',
      title: `inbrief (${info.name}) — ${info.nativeName} News Summaries`,
      description: `Short, concise news summaries translated into ${info.name} (${info.nativeName}) on inbrief.`,
      type: 'website',
      locale: info.bcp47.replace('-', '_'),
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
