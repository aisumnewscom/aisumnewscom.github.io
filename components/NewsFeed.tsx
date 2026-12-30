'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {MotionConfig, motion} from 'motion/react';
import {AlertCircle, Loader2, RefreshCw, Search, X} from 'lucide-react';
import Header from './Header';
import {SITE_LOGO_PATH, getPublicAssetPath} from '@/lib/assets';
import LanguageBar from './LanguageBar';
import ArticleCard from './ArticleCard';
import ShareModal from './ShareModal';
import SponsoredAdSlot from './SponsoredAdSlot';
import {useTheme} from './ThemeProvider';
import {
  InbriefArticle,
  formatPublisherName,
  getSafeExternalUrl,
} from '@/lib/supabase';
import {
  ensureInitialArticles,
  fetchNextArticlesBatch,
  getArticleStoreServerSnapshot,
  getArticleStoreSnapshot,
  subscribeArticleStore,
  syncTodaysArticlesInBackground,
} from '@/lib/article-store';
import {
  DEFAULT_CATEGORIES,
  buildStoryHref,
  deslugifyFallback,
  findCategoryBySlug,
  slugifyCategory,
} from '@/lib/categories';
import {
  GeneratedShareAssets,
  triggerArticleShare,
} from '@/lib/share-card';
import {
  TIME_GROUPING_OPTIONS,
  TimeGrouping,
  groupArticlesByPeriod,
} from '@/lib/article-grouping';

import {
  SUPPORTED_LANGUAGES,
  buildLocalizedCategoryPath,
  buildLocalizedHomePath,
  getLanguageInfo,
  parseLocalizedPathname,
} from '@/lib/languages';

interface NewsFeedProps {
  categorySlug?: string | null;
  langCode?: string | null;
}

interface ShareModalState {
  article: InbriefArticle;
  shareUrl: string;
  assets: GeneratedShareAssets;
}

const emptySubscribe = () => () => {};
let clientAdSeed: number | null = null;

function getClientAdSeed(): number {
  if (clientAdSeed === null) {
    clientAdSeed = Math.floor(Math.random() * 1_000_000) + 1;
  }
  return clientAdSeed;
}

function pickRandomAdInterval(seed: number, stepIndex: number): number {
  // Deterministic 3 to 7 gap derived from session random seed + slot index
  const mixed = Math.imul(seed ^ (stepIndex + 1), 2654435761) >>> 0;
  return (mixed % 5) + 3;
}

type FeedGridItem =
  | {type: 'article'; article: InbriefArticle}
  | {type: 'ad'; key: string};

function buildFeedWithAds(
  groups: ReturnType<typeof groupArticlesByPeriod>,
  adSeed: number
) {
  let itemsSinceLastAd = 0;
  let adSlotIndex = 0;
  let nextAdGap = adSeed > 0 ? pickRandomAdInterval(adSeed, adSlotIndex) : 3;

  const result: Array<(typeof groups)[number] & {items: FeedGridItem[]}> = [];

  for (const group of groups) {
    const items: FeedGridItem[] = [];

    for (const article of group.articles) {
      items.push({type: 'article', article});
      itemsSinceLastAd += 1;

      if (adSeed > 0 && itemsSinceLastAd >= nextAdGap) {
        items.push({
          type: 'ad',
          key: `inbrief-ad-${group.key}-${adSlotIndex}`,
        });
        itemsSinceLastAd = 0;
        adSlotIndex += 1;
        nextAdGap = pickRandomAdInterval(adSeed, adSlotIndex);
      }
    }

    result.push({
      ...group,
      items,
    });
  }

  return result;
}

export default function NewsFeed({
  categorySlug = null,
  langCode = null,
}: NewsFeedProps) {
  const router = useRouter();
  const {theme} = useTheme();
  const activeLang = getLanguageInfo(langCode);
  const resolvedLangCode = activeLang?.code ?? null;
  const textDir = activeLang?.dir ?? 'ltr';

  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const adSeed = useSyncExternalStore(emptySubscribe, getClientAdSeed, () => 0);

  const subscribeForLang = useCallback(
    (listener: () => void) => subscribeArticleStore(listener, resolvedLangCode),
    [resolvedLangCode]
  );
  const getSnapshotForLang = useCallback(
    () => getArticleStoreSnapshot(resolvedLangCode),
    [resolvedLangCode]
  );

  const store = useSyncExternalStore(
    subscribeForLang,
    getSnapshotForLang,
    getArticleStoreServerSnapshot
  );

  const {articles, loadingInitial, loadingMore, error, hasMoreGlobal, categoryProgress} =
    store;

  const routeScopeKey = `${resolvedLangCode ?? 'en'}::${categorySlug ?? ''}`;
  const [categoryOverride, setCategoryOverride] = useState<{
    scopeKey: string;
    slug: string | null;
  } | null>(null);
  const selectedCategorySlug =
    categoryOverride?.scopeKey === routeScopeKey
      ? categoryOverride.slug
      : categorySlug;
  const setSelectedCategorySlug = useCallback(
    (nextSlug: string | null) => {
      setCategoryOverride({scopeKey: routeScopeKey, slug: nextSlug});
    },
    [routeScopeKey]
  );

  const [timeGrouping, setTimeGrouping] = useState<TimeGrouping>('daily');
  const [searchQuery, setSearchQuery] = useState('');
  const [sharingArticleId, setSharingArticleId] = useState<number | null>(null);
  const [shareModal, setShareModal] = useState<ShareModalState | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = resolvedLangCode ?? 'en';
  }, [resolvedLangCode]);

  const handleSelectCategory = useCallback(
    (nextSlug: string | null) => {
      setSelectedCategorySlug(nextSlug);

      if (typeof window !== 'undefined') {
        const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
        const routePath = nextSlug
          ? buildLocalizedCategoryPath(nextSlug, resolvedLangCode)
          : buildLocalizedHomePath(resolvedLangCode);
        const nextPath = `${basePath}${routePath}`;
        if (window.location.pathname !== nextPath) {
          window.history.pushState(
            {categorySlug: nextSlug, langCode: resolvedLangCode},
            '',
            nextPath
          );
        }
      }
    },
    [resolvedLangCode, setSelectedCategorySlug]
  );

  // Keep selected category synced with browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocalizedPathname(window.location.pathname);
      setSelectedCategorySlug(parsed.categorySlug);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [setSelectedCategorySlug]);

  // Resolve deep-linked ?article= param once initial cache/articles are ready
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const articleIdParam = params.get('article');
    if (!articleIdParam) return;

    ensureInitialArticles(false, resolvedLangCode).then(() => {
      const targetId = Number(articleIdParam);
      const current = getArticleStoreSnapshot(resolvedLangCode).articles;
      const match = current.find((a) => a.id === targetId);
      if (match) {
        router.replace(
          buildStoryHref(
            match.id,
            match.original_title || match.title,
            null,
            resolvedLangCode
          )
        );
      } else {
        const prefix = resolvedLangCode ? `/${resolvedLangCode}` : '';
        router.replace(`${prefix}/story/${encodeURIComponent(articleIdParam)}`);
      }
    });
  }, [router, resolvedLangCode]);

  // Keyboard shortcut "/" to focus search
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Derive full ordered list of categories from live articles + defaults
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];

    for (const cat of DEFAULT_CATEGORIES) {
      seen.add(cat);
      ordered.push(cat);
    }

    for (const article of articles) {
      const cat = article.category?.trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        ordered.push(cat);
      }
    }

    return ordered;
  }, [articles]);

  const activeCategoryName = useMemo(() => {
    if (!selectedCategorySlug) return null;
    return (
      findCategoryBySlug(categories, selectedCategorySlug) ??
      deslugifyFallback(selectedCategorySlug)
    );
  }, [categories, selectedCategorySlug]);

  // Fetch all of today's articles in the background on visit or revisit (Home or Category)
  useEffect(() => {
    syncTodaysArticlesInBackground(
      activeCategoryName,
      {force: true},
      resolvedLangCode
    );

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncTodaysArticlesInBackground(
          activeCategoryName,
          undefined,
          resolvedLangCode
        );
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      syncTodaysArticlesInBackground(
        activeCategoryName,
        {force: event.persisted},
        resolvedLangCode
      );
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [activeCategoryName, resolvedLangCode]);

  // Exclude articles without a valid image URL from both home and category feeds
  const feedArticlesWithImage = useMemo(() => {
    return articles.filter((article) => Boolean(getSafeExternalUrl(article.image_url)));
  }, [articles]);

  // Filter by selected category first, then instant search
  const categoryArticles = useMemo(() => {
    if (!selectedCategorySlug) return feedArticlesWithImage;
    return feedArticlesWithImage.filter((article) => {
      const cat = article.category?.trim() || 'General';
      return slugifyCategory(cat) === selectedCategorySlug.toLowerCase();
    });
  }, [feedArticlesWithImage, selectedCategorySlug]);

  const canLoadMore = useMemo(() => {
    if (searchQuery.trim()) return false;
    if (activeCategoryName) {
      const progress = categoryProgress[activeCategoryName];
      return progress ? progress.hasMore : true;
    }
    return hasMoreGlobal;
  }, [searchQuery, activeCategoryName, categoryProgress, hasMoreGlobal]);

  // Background fetch next 10 articles when scrolling to the bottom of the feed
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || !canLoadMore || loadingInitial) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fetchNextArticlesBatch(activeCategoryName, resolvedLangCode);
        }
      },
      {rootMargin: '240px'}
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [canLoadMore, loadingInitial, activeCategoryName, resolvedLangCode]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categoryArticles;
    const terms = q.split(/\s+/).filter(Boolean);
    return categoryArticles.filter((article) => {
      const haystack = [
        article.title,
        article.original_title ?? '',
        article.body,
        article.category ?? '',
        formatPublisherName(article.publisher_name, article.source_url),
        article.publisher_name ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [categoryArticles, searchQuery]);

  const groupedArticles = useMemo(() => {
    return groupArticlesByPeriod(filteredArticles, timeGrouping);
  }, [filteredArticles, timeGrouping]);

  const groupedFeedWithAds = useMemo(() => {
    return buildFeedWithAds(groupedArticles, adSeed);
  }, [groupedArticles, adSeed]);

  // Counts per category for subtle index clarity
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const article of feedArticlesWithImage) {
      const cat = article.category?.trim();
      if (cat) {
        counts[cat] = (counts[cat] || 0) + 1;
      }
    }
    return counts;
  }, [feedArticlesWithImage]);

  const handleShare = useCallback(
    async (article: InbriefArticle) => {
      setSharingArticleId(article.id);
      try {
        const outcome = await triggerArticleShare(article, theme, resolvedLangCode);
        if (outcome.method === 'fallback-modal') {
          setShareModal((prev) => {
            if (prev?.assets.dataUrl) {
              URL.revokeObjectURL(prev.assets.dataUrl);
            }
            return {
              article,
              shareUrl: outcome.shareUrl,
              assets: outcome.assets,
            };
          });
        } else {
          URL.revokeObjectURL(outcome.assets.dataUrl);
        }
      } finally {
        setSharingArticleId(null);
      }
    },
    [theme, resolvedLangCode]
  );

  const closeShareModal = useCallback(() => {
    setShareModal((prev) => {
      if (prev?.assets.dataUrl) {
        URL.revokeObjectURL(prev.assets.dataUrl);
      }
      return null;
    });
  }, []);

  const todayFormatted = useMemo(() => {
    if (!mounted) return '';
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date());
  }, [mounted]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <Header
          activeCategory={activeCategoryName}
          langCode={resolvedLangCode}
          onSelectCategory={handleSelectCategory}
        />

        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pt-8 pb-16 sm:px-6 lg:px-8">
          {/* Editorial Masthead + Top Instant Search Bar */}
          <section
            aria-label="Edition header and search"
            className="border-b border-[#E6E1D6] pb-6 dark:border-[#2B2925]"
          >
            <div className="mb-5">
              <LanguageBar
                activeLangCode={resolvedLangCode}
                categorySlug={selectedCategorySlug}
              />
            </div>

            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-[#5C574F] dark:text-[#A59F95]">
                  {todayFormatted && (
                    <>
                      <span>{todayFormatted}</span>
                      <span aria-hidden="true" className="mx-2">
                        ·
                      </span>
                    </>
                  )}
                  {activeLang && (
                    <>
                      <span dir={textDir} className="font-semibold text-[#B43B1B] dark:text-[#E05A36]">
                        {activeLang.nativeName}
                      </span>
                      <span aria-hidden="true" className="mx-1.5">
                        ({activeLang.name})
                      </span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                    </>
                  )}
                  <span>
                    {activeCategoryName
                      ? `${activeCategoryName} Edition`
                      : 'All Editions'}
                  </span>
                </p>

                <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#181613] [text-wrap:balance] sm:text-4xl dark:text-[#F3F0EA]">
                  {activeCategoryName ?? "Today's Briefing"}
                </h1>

                <p className="mt-2 text-sm leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                  {activeLang
                    ? activeCategoryName
                      ? `Concise news summaries in ${activeLang.name} filed under ${activeCategoryName}.`
                      : `Short, curated news summaries translated into ${activeLang.name} across every desk.`
                    : activeCategoryName
                      ? `Concise, verified summaries filed under ${activeCategoryName}.`
                      : 'Short, curated news summaries across every desk—built for fast, focused reading.'}
                </p>
              </div>

              {/* Instant Top Search Bar */}
              <div className="w-full lg:max-w-md">
                <label htmlFor="topic-search" className="sr-only">
                  Search news topics, headlines, or sources
                </label>
                <div className="relative flex items-center">
                  <Search
                    className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#756F65] dark:text-[#8E887E]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    id="topic-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search topics, headlines, or sources..."
                    className="h-11 w-full rounded-xl border border-[#DFD8CA] bg-white pr-20 pl-10 text-sm text-[#181613] placeholder-[#8A8378] transition-colors focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="absolute right-2.5 inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-[#5C574F] hover:bg-[#F2EFE8] hover:text-[#181613] dark:text-[#A59F95] dark:hover:bg-[#2B2925] dark:hover:text-[#F3F0EA]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 hidden rounded border border-[#E6E1D6] px-1.5 py-0.5 text-[11px] font-medium text-[#8A8378] sm:inline-block dark:border-[#2B2925] dark:text-[#7A746B]"
                    >
                      /
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Responsive Category Navigation Bar (instant feed filter + URL sub-route sync) */}
            <nav
              aria-label="Category editions"
              className="no-scrollbar mt-6 flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap"
            >
              <Link
                href={buildLocalizedHomePath(resolvedLangCode)}
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectCategory(null);
                }}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] ${
                  !selectedCategorySlug
                    ? 'border-[#181613] bg-[#181613] text-[#F8F6F1] dark:border-[#F3F0EA] dark:bg-[#F3F0EA] dark:text-[#111110]'
                    : 'border-[#E6E1D6] bg-white text-[#5C574F] hover:border-[#CFC8B8] hover:text-[#181613] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:text-[#F3F0EA]'
                }`}
              >
                <span>All</span>
                {articles.length > 0 && (
                  <span className="tabular-nums opacity-75">{articles.length}</span>
                )}
              </Link>

              {categories.map((cat) => {
                const slug = slugifyCategory(cat);
                const isActive = selectedCategorySlug?.toLowerCase() === slug;
                const count = categoryCounts[cat] ?? 0;

                return (
                  <Link
                    key={cat}
                    href={buildLocalizedCategoryPath(slug, resolvedLangCode)}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelectCategory(slug);
                    }}
                    className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] ${
                      isActive
                        ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                        : 'border-[#E6E1D6] bg-white text-[#5C574F] hover:border-[#CFC8B8] hover:text-[#181613] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:text-[#F3F0EA]'
                    }`}
                  >
                    <span>{cat}</span>
                    {count > 0 && (
                      <span className="tabular-nums opacity-75">{count}</span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </section>

          {/* Instant Result Count & Chronological Grouping Controls */}
          {!loadingInitial && !error && (
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C574F] dark:text-[#A59F95]">
                <p className="tabular-nums">
                  {searchQuery.trim()
                    ? `${filteredArticles.length} ${
                        filteredArticles.length === 1 ? 'result' : 'results'
                      } for "${searchQuery.trim()}"`
                    : `Showing ${filteredArticles.length} ${
                        filteredArticles.length === 1 ? 'summary' : 'summaries'
                      } · Latest first`}
                </p>

                {selectedCategorySlug && (
                  <Link
                    href={buildLocalizedHomePath(resolvedLangCode)}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelectCategory(null);
                    }}
                    className="font-medium text-[#B43B1B] hover:underline dark:text-[#E05A36]"
                  >
                    View all categories
                  </Link>
                )}
              </div>

              <div
                role="group"
                aria-label="Organize stories by time period"
                className="inline-flex w-fit items-center gap-1 rounded-lg border border-[#E6E1D6] bg-[#EFECE4] p-1 dark:border-[#2B2925] dark:bg-[#1E1C19]"
              >
                {TIME_GROUPING_OPTIONS.map((option) => {
                  const isSelected = timeGrouping === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setTimeGrouping(option.value)}
                      aria-pressed={isSelected}
                      className={`inline-flex min-h-[34px] items-center rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#B43B1B] ${
                        isSelected
                          ? 'bg-white text-[#181613] shadow-xs dark:bg-[#111110] dark:text-[#F3F0EA]'
                          : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Error State */}
          {error && articles.length === 0 && (
            <div
              role="alert"
              className="mt-8 flex flex-col items-start justify-between gap-4 rounded-xl border border-[#E6CFCB] bg-white p-6 sm:flex-row sm:items-center dark:border-[#4A2B26] dark:bg-[#1A1917]"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#B43B1B] dark:text-[#E05A36]"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="font-serif text-base font-semibold text-[#181613] dark:text-[#F3F0EA]">
                    Could not load summaries
                  </h2>
                  <p className="mt-1 text-sm text-[#5C574F] dark:text-[#A59F95]">
                    {error}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  syncTodaysArticlesInBackground(
                    activeCategoryName,
                    {force: true},
                    resolvedLangCode
                  )
                }
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-4 py-2 text-xs font-medium text-[#F8F6F1] whitespace-nowrap transition-colors hover:bg-[#322E28] dark:bg-[#F3F0EA] dark:text-[#111110]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Loading Skeletons */}
          {loadingInitial && articles.length === 0 && (
            <div
              aria-label="Loading news summaries"
              className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            >
              {Array.from({length: 6}).map((_, idx) => (
                <div
                  key={idx}
                  className="flex flex-col overflow-hidden rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]"
                >
                  <div className="aspect-[16/10] w-full animate-pulse bg-[#EAE4D8] dark:bg-[#25221E]" />
                  <div className="space-y-3 p-5">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-[#EAE4D8] dark:bg-[#25221E]" />
                    <div className="h-6 w-5/6 animate-pulse rounded bg-[#EAE4D8] dark:bg-[#25221E]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!loadingInitial &&
            !loadingMore &&
            !error &&
            filteredArticles.length === 0 && (
              <div className="mt-10 rounded-xl border border-[#E6E1D6] bg-white px-6 py-14 text-center dark:border-[#2B2925] dark:bg-[#1A1917]">
                <h2 className="font-serif text-xl font-semibold text-[#181613] dark:text-[#F3F0EA]">
                  No matching stories found
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-[#5C574F] dark:text-[#A59F95]">
                  {searchQuery.trim()
                    ? `No articles matched "${searchQuery.trim()}" in ${
                        activeCategoryName ?? 'this feed'
                      }.`
                    : `There are currently no articles filed under ${
                        activeCategoryName ?? 'this section'
                      }.`}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="inline-flex min-h-[40px] items-center rounded-lg bg-[#181613] px-4 py-2 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#322E28] dark:bg-[#F3F0EA] dark:text-[#111110]"
                    >
                      Clear Search
                    </button>
                  )}
                  {selectedCategorySlug && (
                    <Link
                      href={buildLocalizedHomePath(resolvedLangCode)}
                      onClick={(e) => {
                        e.preventDefault();
                        handleSelectCategory(null);
                      }}
                      className="inline-flex min-h-[40px] items-center rounded-lg border border-[#E6E1D6] bg-[#F8F6F1] px-4 py-2 text-xs font-medium text-[#181613] transition-colors hover:bg-[#ECE7DD] dark:border-[#2B2925] dark:bg-[#23211E] dark:text-[#F3F0EA]"
                    >
                      Browse All Categories
                    </Link>
                  )}
                </div>
              </div>
            )}

          {/* Chronologically Grouped Editorial Feed (Latest First) */}
          {groupedFeedWithAds.length > 0 && (
            <>
              <motion.div
                key={`${selectedCategorySlug ?? 'all'}-${timeGrouping}`}
                initial={{opacity: 0.94, y: 4}}
                animate={{opacity: 1, y: 0}}
                transition={{duration: 0.14, ease: [0.16, 1, 0.3, 1]}}
                className="mt-6 space-y-10"
              >
                {groupedFeedWithAds.map((group) => (
                  <section
                    key={group.key}
                    aria-labelledby={`group-heading-${group.key}`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[#E6E1D6] pb-2.5 dark:border-[#2B2925]">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <h2
                          id={`group-heading-${group.key}`}
                          className="font-serif text-xl font-semibold tracking-tight text-[#181613] dark:text-[#F3F0EA]"
                        >
                          {group.label}
                        </h2>
                        {group.sublabel && (
                          <span className="text-xs font-medium text-[#5C574F] tabular-nums dark:text-[#A59F95]">
                            {group.sublabel}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-medium text-[#5C574F] tabular-nums dark:text-[#A59F95]">
                        {group.articles.length}{' '}
                        {group.articles.length === 1 ? 'story' : 'stories'}
                      </span>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                      {group.items.map((item) =>
                        item.type === 'article' ? (
                          <ArticleCard
                            key={item.article.id}
                            article={item.article}
                            activeCategorySlug={selectedCategorySlug}
                            langCode={resolvedLangCode}
                            onSelectCategory={handleSelectCategory}
                            onShare={handleShare}
                            isSharing={sharingArticleId === item.article.id}
                          />
                        ) : (
                          <SponsoredAdSlot
                            key={item.key}
                            placement="feed_card"
                            variant="card"
                            adClient="ca-pub-0175657744917151"
                            adSlot="8597992858"
                            adFormat="auto"
                            ariaLabel="Inbrief advertisement"
                          />
                        )
                      )}
                    </div>
                  </section>
                ))}
              </motion.div>

              {/* Background Pagination Sentinel / Subtle Load More */}
              {canLoadMore && (
                <div
                  ref={loadMoreSentinelRef}
                  className="mt-10 flex items-center justify-center"
                >
                  <button
                    type="button"
                    onClick={() =>
                      fetchNextArticlesBatch(activeCategoryName, resolvedLangCode)
                    }
                    disabled={loadingMore}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E6E1D6] bg-white px-4 text-xs font-medium text-[#5C574F] transition-colors hover:border-[#CFC8B8] hover:text-[#181613] disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:text-[#F3F0EA]"
                  >
                    {loadingMore && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>{loadingMore ? 'Loading more...' : 'Load more'}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </main>

        {/* Quiet Editorial Footer */}
        <footer className="border-t border-[#E6E1D6] bg-[#F3EFE6]/60 py-8 dark:border-[#2B2925] dark:bg-[#141312]">
          <div className="mx-auto max-w-[1240px] px-4 text-xs text-[#5C574F] sm:px-6 lg:px-8 dark:text-[#A59F95]">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5">
                <img
                  src={getPublicAssetPath(SITE_LOGO_PATH)}
                  alt="inbrief logo"
                  className="h-5 w-5 rounded-[4px] object-cover shrink-0"
                />
                <span className="font-serif text-base font-bold text-[#181613] dark:text-[#F3F0EA]">
                  inbrief
                </span>
                <span aria-hidden="true">·</span>
                <span>Short, verified news summaries with original source links.</span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  href={buildLocalizedHomePath(resolvedLangCode)}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSelectCategory(null);
                  }}
                  className="hover:text-[#181613] dark:hover:text-[#F3F0EA]"
                >
                  All Stories
                </Link>
                <Link
                  href={buildLocalizedCategoryPath('national-india', resolvedLangCode)}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSelectCategory('national-india');
                  }}
                  className="hover:text-[#181613] dark:hover:text-[#F3F0EA]"
                >
                  National
                </Link>
                <Link
                  href={buildLocalizedCategoryPath('markets-and-finance', resolvedLangCode)}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSelectCategory('markets-and-finance');
                  }}
                  className="hover:text-[#181613] dark:hover:text-[#F3F0EA]"
                >
                  Markets
                </Link>
                <Link
                  href={buildLocalizedCategoryPath('health-and-wellness', resolvedLangCode)}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSelectCategory('health-and-wellness');
                  }}
                  className="hover:text-[#181613] dark:hover:text-[#F3F0EA]"
                >
                  Health
                </Link>
              </div>
            </div>

            <nav
              aria-label="News in all available languages"
              className="mt-7 border-t border-[#E6E1D6] pt-6 dark:border-[#2B2925]"
            >
              <h2 className="mb-3.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#857E73] dark:text-[#8E887E]">
                News by language
              </h2>
              <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
                <li>
                  <Link
                    href={buildLocalizedHomePath(null)}
                    className={`inline-flex items-baseline gap-1.5 transition-colors hover:text-[#181613] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:hover:text-[#F3F0EA] ${
                      !resolvedLangCode
                        ? 'font-semibold text-[#B43B1B] dark:text-[#E05A36]'
                        : ''
                    }`}
                  >
                    <span>English News</span>
                  </Link>
                </li>
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const isActive = resolvedLangCode === lang.code;
                  return (
                    <li key={lang.code}>
                      <Link
                        href={buildLocalizedHomePath(lang.code)}
                        hrefLang={lang.code}
                        className={`inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 transition-colors hover:text-[#181613] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:hover:text-[#F3F0EA] ${
                          isActive
                            ? 'font-semibold text-[#B43B1B] dark:text-[#E05A36]'
                            : ''
                        }`}
                      >
                        <span>{lang.name} News</span>
                        <span
                          dir={lang.dir}
                          className="text-[11px] opacity-75"
                        >
                          ({lang.nativeName})
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>
        </footer>

        {/* Fallback Share Preview Modal (when native share sheet isn't available) */}
        {shareModal && (
          <ShareModal
            article={shareModal.article}
            shareUrl={shareModal.shareUrl}
            assets={shareModal.assets}
            onClose={closeShareModal}
          />
        )}
      </div>
    </MotionConfig>
  );
}
