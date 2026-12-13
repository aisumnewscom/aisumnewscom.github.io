import {
  buildStoryCanonicalUrl,
  buildUrlsetXml,
  getSitemapCategoryBuckets,
  resolveSitemapBaseUrl,
  toIsoDate,
} from '@/lib/sitemap-xml';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const buckets = await getSitemapCategoryBuckets();
  return [
    {slug: 'main.xml'},
    ...buckets.map((bucket) => ({
      slug: `${bucket.slug}.xml`,
    })),
  ];
}

export async function GET(
  _request: Request,
  context: {params: Promise<{slug: string}>}
) {
  const {slug} = await context.params;
  const cleanSlug = slug.replace(/\.xml$/i, '').toLowerCase();
  const baseUrl = resolveSitemapBaseUrl();
  const buckets = await getSitemapCategoryBuckets();
  const fallbackNow = new Date().toISOString();

  if (cleanSlug === 'main') {
    const entries = [
      {
        loc: `${baseUrl}/`,
        lastmod: fallbackNow,
        changefreq: 'hourly',
        priority: '1.0',
      },
      {
        loc: `${baseUrl}/story/`,
        lastmod: fallbackNow,
        changefreq: 'hourly',
        priority: '0.8',
      },
      ...buckets.map((bucket) => {
        const top = bucket.articles[0];
        return {
          loc: `${baseUrl}/category/${bucket.slug}/`,
          lastmod: top
            ? toIsoDate(top.published_at || top.created_at)
            : fallbackNow,
          changefreq: 'hourly',
          priority: '0.9',
        };
      }),
    ];

    return new Response(buildUrlsetXml(entries), {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
      },
    });
  }

  const targetBucket = buckets.find((b) => b.slug === cleanSlug);
  if (!targetBucket) {
    return new Response(buildUrlsetXml([]), {
      status: 404,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
      },
    });
  }

  const top = targetBucket.articles[0];
  const categoryLastMod = top
    ? toIsoDate(top.published_at || top.created_at)
    : fallbackNow;

  const entries = [
    {
      loc: `${baseUrl}/category/${targetBucket.slug}/`,
      lastmod: categoryLastMod,
      changefreq: 'hourly',
      priority: '0.9',
    },
    ...targetBucket.articles.map((article) => ({
      loc: buildStoryCanonicalUrl(baseUrl, article),
      lastmod: toIsoDate(article.published_at || article.created_at),
      changefreq: 'daily',
      priority: '0.8',
    })),
  ];

  return new Response(buildUrlsetXml(entries), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
}
