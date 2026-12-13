import type {Metadata} from 'next';
import Script from 'next/script';
import {Fraunces, Plus_Jakarta_Sans} from 'next/font/google';
import './globals.css';
import {ThemeProvider} from '@/components/ThemeProvider';

import {resolveSitemapBaseUrl} from '@/lib/sitemap-xml';

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
  weight: ['400', '500', '600', '700'],
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  metadataBase: new URL(resolveSitemapBaseUrl()),
  title: 'inbrief — Concise News Summaries',
  description:
    'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
  openGraph: {
    siteName: 'inbrief',
    title: 'inbrief — Concise News Summaries',
    description:
      'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'inbrief — Concise News Summaries',
    description:
      'Short, verified news summaries across national, markets, health, environment, and culture with clean editorial typography.',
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
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakartaSans.variable}`}
      suppressHydrationWarning
    >
      <head>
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
        <ThemeProvider>{children}</ThemeProvider>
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
