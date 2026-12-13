import {
  buildSitemapIndexXml,
  getSitemapCategoryBuckets,
  resolveSitemapBaseUrl,
  toIsoDate,
} from '@/lib/sitemap-xml';

export const dynamic = 'force-static';

export async function GET() {
  const baseUrl = resolveSitemapBaseUrl();
  const buckets = await getSitemapCategoryBuckets();
  const fallbackNow = new Date().toISOString();

  const latestArticle = buckets
    .flatMap((b) => b.articles)
    .sort((a, b) => {
      const tA = Date.parse(a.published_at || a.created_at || '') || 0;
      const tB = Date.parse(b.published_at || b.created_at || '') || 0;
      return tB - tA;
    })[0];

  const mainLastMod = latestArticle
    ? toIsoDate(latestArticle.published_at || latestArticle.created_at)
    : fallbackNow;

  const indexEntries = [
    {
      loc: `${baseUrl}/sitemap/main.xml`,
      lastmod: mainLastMod,
    },
    ...buckets.map((bucket) => {
      const top = bucket.articles[0];
      return {
        loc: `${baseUrl}/sitemap/${bucket.slug}.xml`,
        lastmod: top ? toIsoDate(top.published_at || top.created_at) : fallbackNow,
      };
    }),
  ];

  const xml = buildSitemapIndexXml(indexEntries);

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
