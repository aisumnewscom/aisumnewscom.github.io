import {
  buildStoryCanonicalUrl,
  buildUrlsetXml,
  CATEGORY_SITEMAP_PAGE_SIZE,
  getCategorySitemapPageCount,
  getSitemapCategoryBuckets,
  resolveSitemapBaseUrl,
  toIsoDate,
} from '@/lib/sitemap-xml';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const buckets = await getSitemapCategoryBuckets();
  return [
    {slug: 'main.xml'},
    ...buckets.flatMap((bucket) => {
      const pageCount = getCategorySitemapPageCount(bucket.articles.length);
      if (pageCount === 1) {
        return [{slug: `${bucket.slug}.xml`}];
      }
      return Array.from({length: pageCount}, (_, index) => ({
        slug: `${bucket.slug}-${index + 1}.xml`,
      }));
    }),
  ];
}

export async function GET(
  _request: Request,
  context: {params: Promise<{slug: string}>}
) {
  const {slug} = await context.params;
  const cleanSlug = slug.replace(/\.xml$/i, '').toLowerCase();
  const paginatedSlugMatch = cleanSlug.match(/^(.*)-(\d+)$/);
  const categorySlug = paginatedSlugMatch?.[1] ?? cleanSlug;
  const requestedPage = paginatedSlugMatch
    ? Number.parseInt(paginatedSlugMatch[2], 10)
    : 1;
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

  const directBucket = buckets.find((b) => b.slug === cleanSlug);
  const targetBucket = directBucket ?? buckets.find((b) => b.slug === categorySlug);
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

  const pageCount = getCategorySitemapPageCount(targetBucket.articles.length);
  if (
    requestedPage < 1 ||
    requestedPage > pageCount ||
    (pageCount === 1 && paginatedSlugMatch) ||
    (directBucket != null && pageCount > 1)
  ) {
    return new Response(buildUrlsetXml([]), {
      status: 404,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
      },
    });
  }

  const start = (requestedPage - 1) * CATEGORY_SITEMAP_PAGE_SIZE;
  const pageArticles = targetBucket.articles.slice(
    start,
    start + CATEGORY_SITEMAP_PAGE_SIZE
  );
  const entries = [
    ...(requestedPage === 1
      ? [{
          loc: `${baseUrl}/category/${targetBucket.slug}/`,
          lastmod: categoryLastMod,
          changefreq: 'hourly',
          priority: '0.9',
        }]
      : []),
    ...pageArticles.map((article) => ({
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
