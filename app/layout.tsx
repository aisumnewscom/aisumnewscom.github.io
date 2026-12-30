import type {Metadata} from 'next';
import Script from 'next/script';
import './globals.css';
import {ThemeProvider} from '@/components/ThemeProvider';
import {AuthProvider} from '@/components/AuthProvider';
import MobileAppPrompt from '@/components/MobileAppPrompt';

import {resolveSitemapBaseUrl} from '@/lib/sitemap-xml';
import {DEFAULT_ARTICLE_IMAGE_PATH, getPublicAssetPath} from '@/lib/assets';

const baseUrl = resolveSitemapBaseUrl();
const defaultOgImage = `${baseUrl}${DEFAULT_ARTICLE_IMAGE_PATH}`;

export const metadata: Metadata = {
  metadataBase: new URL(`${baseUrl}/`),
  title: 'inbrief — Concise News Summaries',
  description:
    'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
  icons: {
    icon: [
      {url: getPublicAssetPath('/favicon.ico'), sizes: 'any'},
      {
        url: getPublicAssetPath('/favicon-32x32.png'),
        sizes: '32x32',
        type: 'image/png',
      },
      {
        url: getPublicAssetPath('/favicon-16x16.png'),
        sizes: '16x16',
        type: 'image/png',
      },
    ],
    shortcut: [getPublicAssetPath('/favicon.ico')],
    apple: [
      {
        url: getPublicAssetPath('/apple-touch-icon.png'),
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  },
  openGraph: {
    siteName: 'inbrief',
    title: 'inbrief — Concise News Summaries',
    description:
      'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
    type: 'website',
    images: [
      {
        url: defaultOgImage,
        secureUrl: defaultOgImage,
        width: 1376,
        height: 768,
        type: 'image/jpeg',
        alt: 'inbrief — Concise News Summaries',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'inbrief — Concise News Summaries',
    description:
      'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
    images: [
      {
        url: defaultOgImage,
        alt: 'inbrief — Concise News Summaries',
      },
    ],
  },
  other: {
    'google-adsense-account': 'ca-pub-0175657744917151',
  },
};

const themeInitScript = `
  (function() {
    try {
      var saved = localStorage.getItem('inbrief-theme');
      var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (saved === 'dark' || (!saved && prefersDark)) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch (e) {}
  })();
`;

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'inbrief',
  description:
    'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
        <script dangerouslySetInnerHTML={{__html: themeInitScript}} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{__html: JSON.stringify(structuredData)}}
        />
      </head>
      <body
        className="min-h-screen bg-[#F8F6F1] text-[#181613] antialiased transition-colors duration-200 dark:bg-[#111110] dark:text-[#F3F0EA]"
        suppressHydrationWarning
      >
        <ThemeProvider>
          <AuthProvider>
            {children}
            <MobileAppPrompt />
          </AuthProvider>
        </ThemeProvider>
        <Script
          id="google-adsense"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-0175657744917151"
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
      </body>
    </html>
  );
}
