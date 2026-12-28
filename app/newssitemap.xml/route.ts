import {
  NEWS_SITEMAP_LIMIT,
  buildNewsSitemapXml,
  fetchAllArticlesForSitemap,
  resolveSitemapBaseUrl,
} from '@/lib/sitemap-xml';

export const dynamic = 'force-static';

export async function GET() {
  const baseUrl = resolveSitemapBaseUrl();
  const articles = await fetchAllArticlesForSitemap(NEWS_SITEMAP_LIMIT);
  const xml = buildNewsSitemapXml(baseUrl, articles, {
    publicationName: 'inbrief',
    languageCode: 'en',
    limit: NEWS_SITEMAP_LIMIT,
  });

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
