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
import {useRouter, useSearchParams} from 'next/navigation';
import {AnimatePresence, MotionConfig, motion} from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  PenSquare,
  RefreshCw,
  Share2,
} from 'lucide-react';
import Header from './Header';
import ShareModal from './ShareModal';
import SponsoredAdSlot from './SponsoredAdSlot';
import {useTheme} from './ThemeProvider';
import {useAuth} from './AuthProvider';
import {getArticleEditEligibility} from '@/lib/editorial';
import {
  InbriefArticle,
  estimateReadSeconds,
  formatPublishedDate,
  formatPublisherName,
  getSafeExternalUrl,
} from '@/lib/supabase';
import {
  ensureArticlePresent,
  ensureInitialArticles,
  fetchNextArticlesBatch,
  getArticleStoreServerSnapshot,
  getArticleStoreSnapshot,
  subscribeArticleStore,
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
  buildLocalizedCategoryPath,
  buildLocalizedHomePath,
  getLanguageInfo,
} from '@/lib/languages';
import {getClientAdSeed, pickRandomAdInterval} from '@/lib/ad-interval';
import {
  DEFAULT_ARTICLE_IMAGE_PATH,
  SITE_LOGO_PATH,
  getPublicAssetPath,
} from '@/lib/assets';

interface ShareModalState {
  article: InbriefArticle;
  shareUrl: string;
  assets: GeneratedShareAssets;
}

interface StoryViewerProps {
  initialArticleId?: number | null;
  langCode?: string | null;
}

type StoryDeckItem =
  | {type: 'story'; key: string; article: InbriefArticle; storyNumber: number}
  | {type: 'ad'; key: string; slotIndex: number};

const emptySubscribe = () => () => {};
const DRAG_THRESHOLD_PX = 64;

function buildStoryDeckWithAds(
  articles: InbriefArticle[],
  adSeed: number
): StoryDeckItem[] {
  const result: StoryDeckItem[] = [];
  let storiesSinceLastAd = 0;
  let adSlotIndex = 0;
  let nextAdGap = adSeed > 0 ? pickRandomAdInterval(adSeed, adSlotIndex) : 3;

  articles.forEach((article, idx) => {
    result.push({
      type: 'story',
      key: `story-${article.id}`,
      article,
      storyNumber: idx + 1,
    });
    storiesSinceLastAd += 1;

    if (adSeed > 0 && storiesSinceLastAd >= nextAdGap) {
      result.push({
        type: 'ad',
        key: `story-ad-${adSlotIndex}`,
        slotIndex: adSlotIndex,
      });
      storiesSinceLastAd = 0;
      adSlotIndex += 1;
      nextAdGap = pickRandomAdInterval(adSeed, adSlotIndex);
    }
  });

  return result;
}

export default function StoryViewer({
  initialArticleId = null,
  langCode = null,
}: StoryViewerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {theme} = useTheme();
  const {user, role} = useAuth();

  const activeLang = getLanguageInfo(langCode);
  const resolvedLangCode = activeLang?.code ?? null;
  const textDir = activeLang?.dir ?? 'ltr';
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

  const queryIdParam = searchParams.get('id');
  const categorySlugParam = searchParams.get('category');

  const resolvedInitialId = useMemo(() => {
    if (initialArticleId !== null && Number.isFinite(initialArticleId)) {
      return initialArticleId;
    }
    const parsed = queryIdParam ? Number(queryIdParam) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  }, [initialArticleId, queryIdParam]);

  const routeKey = `${resolvedLangCode ?? 'en'}::${categorySlugParam ?? ''}::${resolvedInitialId ?? ''}`;
  const [activeSelection, setActiveSelection] = useState<{
    routeKey: string;
    itemKey: string;
  } | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Record<number, boolean>>({});
  const [sharing, setSharing] = useState(false);
  const [shareModal, setShareModal] = useState<ShareModalState | null>(null);

  const pointerStartRef = useRef<{pointerId: number; y: number; x: number} | null>(
    null
  );
  const lastWheelNavRef = useRef<number>(0);

  const buildBrowserStoryUrl = useCallback(
    (article: InbriefArticle) => {
      const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
      const relativeStory = buildStoryHref(
        article.id,
        article.original_title || article.title,
        categorySlugParam,
        resolvedLangCode
      );
      return `${basePath}${relativeStory}`;
    },
    [categorySlugParam, resolvedLangCode]
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = resolvedLangCode ?? 'en';
  }, [resolvedLangCode]);

  // Hydrate initial 10 articles (or serve from localStorage) & ensure deep-linked ID exists
  useEffect(() => {
    ensureInitialArticles(false, resolvedLangCode);
    if (resolvedInitialId !== null) {
      ensureArticlePresent(resolvedInitialId, resolvedLangCode);
    }
  }, [resolvedInitialId, resolvedLangCode]);

  const deckArticles = useMemo(() => {
    if (!categorySlugParam) return articles;
    const filtered = articles.filter((a) => {
      const cat = a.category?.trim() || 'General';
      return slugifyCategory(cat) === categorySlugParam.toLowerCase();
    });
    return filtered.length > 0 ? filtered : articles;
  }, [articles, categorySlugParam]);

  const deckItems = useMemo(() => {
    return buildStoryDeckWithAds(deckArticles, adSeed);
  }, [deckArticles, adSeed]);

  const currentIndex = useMemo(() => {
    if (deckItems.length === 0) return -1;
    if (activeSelection && activeSelection.routeKey === routeKey) {
      const idx = deckItems.findIndex((item) => item.key === activeSelection.itemKey);
      if (idx !== -1) return idx;
    }
    if (resolvedInitialId !== null) {
      const idx = deckItems.findIndex(
        (item) => item.type === 'story' && item.article.id === resolvedInitialId
      );
      if (idx !== -1) return idx;
    }
    return 0;
  }, [deckItems, activeSelection, routeKey, resolvedInitialId]);

  const currentItem = currentIndex >= 0 ? deckItems[currentIndex] : null;
  const currentArticle =
    currentItem?.type === 'story' ? currentItem.article : null;

  // Keep browser URL, document title, and OpenGraph / Twitter meta tags synced to the active story
  useEffect(() => {
    if (!currentArticle || typeof window === 'undefined') return;
    const canonicalPath = buildBrowserStoryUrl(currentArticle);
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== canonicalPath) {
      window.history.replaceState(null, '', canonicalPath);
    }

    const articleTitle = currentArticle.title.trim();
    const cleanedBody = (currentArticle.body || '').replace(/\s+/g, ' ').trim();
    const metaDesc =
      cleanedBody.length > 200
        ? `${cleanedBody.slice(0, 197).trimEnd()}...`
        : cleanedBody || 'Concise news summary on inbrief.';
    const safeImg = getSafeExternalUrl(currentArticle.image_url);
    const defaultOgImg = `${window.location.origin}${getPublicAssetPath(DEFAULT_ARTICLE_IMAGE_PATH)}`;
    const resolvedOgImg = safeImg || defaultOgImg;
    const canonicalFullUrl = `${window.location.origin}${canonicalPath}`;

    const titleSuffix = activeLang ? `inbrief (${activeLang.name})` : 'inbrief';
    document.title = `${articleTitle} — ${titleSuffix}`;

    const upsertMeta = (
      attr: 'name' | 'property',
      key: string,
      value: string | null
    ) => {
      const selector = `meta[${attr}="${key}"]`;
      const matches = Array.from(
        document.head.querySelectorAll<HTMLMetaElement>(selector)
      );
      if (!value) {
        matches.forEach((node) => node.remove());
        return;
      }
      let el = matches[0];
      if (matches.length > 1) {
        matches.slice(1).forEach((node) => node.remove());
      }
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };

    const canonicalLink =
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]') ||
      (() => {
        const link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
        return link;
      })();
    canonicalLink.setAttribute('href', canonicalFullUrl);

    upsertMeta('name', 'description', metaDesc);
    upsertMeta('property', 'og:type', 'article');
    upsertMeta('property', 'og:site_name', 'inbrief');
    upsertMeta('property', 'og:title', articleTitle);
    upsertMeta('property', 'og:description', metaDesc);
    upsertMeta('property', 'og:url', canonicalFullUrl);
    upsertMeta('property', 'og:image', resolvedOgImg);
    upsertMeta(
      'property',
      'og:image:secure_url',
      resolvedOgImg.startsWith('https://') ? resolvedOgImg : null
    );
    upsertMeta('property', 'og:image:width', safeImg ? null : '1376');
    upsertMeta('property', 'og:image:height', safeImg ? null : '768');
    upsertMeta('property', 'og:image:type', safeImg ? null : 'image/jpeg');
    upsertMeta('property', 'og:image:alt', articleTitle);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', articleTitle);
    upsertMeta('name', 'twitter:description', metaDesc);
    upsertMeta('name', 'twitter:image', resolvedOgImg);
    upsertMeta('name', 'twitter:image:alt', articleTitle);
  }, [currentArticle, buildBrowserStoryUrl, activeLang]);

  const backHref = categorySlugParam
    ? buildLocalizedCategoryPath(categorySlugParam, resolvedLangCode)
    : buildLocalizedHomePath(resolvedLangCode);

  const activeCategoryName = useMemo(() => {
    if (!categorySlugParam) {
      return currentArticle?.category?.trim() || null;
    }
    const known = Array.from(
      new Set([
        ...DEFAULT_CATEGORIES,
        ...articles
          .map((a) => a.category?.trim())
          .filter((c): c is string => Boolean(c)),
      ])
    );
    return findCategoryBySlug(known, categorySlugParam) ?? deslugifyFallback(categorySlugParam);
  }, [categorySlugParam, articles, currentArticle]);

  const categoryFilterForBatch = categorySlugParam ? activeCategoryName : null;

  const canFetchMore = useMemo(() => {
    if (categoryFilterForBatch) {
      const progress = categoryProgress[categoryFilterForBatch];
      return progress ? progress.hasMore : true;
    }
    return hasMoreGlobal;
  }, [categoryFilterForBatch, categoryProgress, hasMoreGlobal]);

  // Background-fetch next 10 articles when reaching the end of currently loaded stories
  useEffect(() => {
    if (loadingInitial || loadingMore || !canFetchMore || deckItems.length === 0) {
      return;
    }
    if (currentIndex >= deckItems.length - 2) {
      fetchNextArticlesBatch(categoryFilterForBatch, resolvedLangCode);
    }
  }, [
    currentIndex,
    deckItems.length,
    canFetchMore,
    loadingInitial,
    loadingMore,
    categoryFilterForBatch,
    resolvedLangCode,
  ]);

  const backLabel = categorySlugParam
    ? activeCategoryName ?? 'Category'
    : 'All Stories';

  const navigateToIndex = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= deckItems.length) return;
      const target = deckItems[nextIndex];
      setDirection(nextIndex >= currentIndex ? 1 : -1);
      setActiveSelection({routeKey, itemKey: target.key});

      if (target.type === 'story' && typeof window !== 'undefined') {
        window.history.replaceState(null, '', buildBrowserStoryUrl(target.article));
      }
    },
    [deckItems, currentIndex, routeKey, buildBrowserStoryUrl]
  );

  const goPrev = useCallback(() => {
    if (currentIndex > 0) {
      navigateToIndex(currentIndex - 1);
    }
  }, [currentIndex, navigateToIndex]);

  const goNext = useCallback(() => {
    if (currentIndex >= 0 && currentIndex < deckItems.length - 1) {
      navigateToIndex(currentIndex + 1);
    }
  }, [currentIndex, deckItems.length, navigateToIndex]);

  // Keyboard navigation (ArrowUp / ArrowDown / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shareModal) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Escape') {
        router.push(backHref);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, router, backHref, shareModal]);

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < deckItems.length - 1;

  // Vertical click-and-drag (mouse & touch) on the story card
  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('a, button, input, textarea')) {
      return;
    }
    pointerStartRef.current = {
      pointerId: e.pointerId,
      y: e.clientY,
      x: e.clientX,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!pointerStartRef.current || pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    const rawDy = e.clientY - pointerStartRef.current.y;

    if ((rawDy > 0 && !hasPrev) || (rawDy < 0 && !hasNext)) {
      setDragOffsetY(rawDy * 0.25);
    } else {
      setDragOffsetY(Math.max(-160, Math.min(160, rawDy * 0.85)));
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!pointerStartRef.current || pointerStartRef.current.pointerId !== e.pointerId) {
      return;
    }
    const dy = e.clientY - pointerStartRef.current.y;
    pointerStartRef.current = null;
    setIsDragging(false);
    setDragOffsetY(0);

    if (dy <= -DRAG_THRESHOLD_PX && hasNext) {
      goNext();
    } else if (dy >= DRAG_THRESHOLD_PX && hasPrev) {
      goPrev();
    }
  };

  // Trackpad / wheel vertical snap navigation
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (shareModal || loadingInitial) return;
    const now = Date.now();
    if (now - lastWheelNavRef.current < 480) return;

    if (e.deltaY > 38 && hasNext) {
      lastWheelNavRef.current = now;
      goNext();
    } else if (e.deltaY < -38 && hasPrev) {
      lastWheelNavRef.current = now;
      goPrev();
    }
  };

  const handleShare = useCallback(
    async (article: InbriefArticle) => {
      setSharing(true);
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
        setSharing(false);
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

  const dragHint =
    dragOffsetY <= -DRAG_THRESHOLD_PX && hasNext
      ? 'Release for next story'
      : dragOffsetY >= DRAG_THRESHOLD_PX && hasPrev
        ? 'Release for previous story'
        : null;

  return (
    <MotionConfig reducedMotion="user">
      <div
        onWheel={handleWheel}
        className="flex min-h-[100dvh] w-full flex-col bg-[#F8F6F1] text-[#181613] transition-colors duration-200 dark:bg-[#111110] dark:text-[#F3F0EA]"
      >
        {/* Desktop-only Header & Sub-bar (hidden on mobile and tablet for full-screen story view) */}
        <div className="hidden lg:block">
          <Header
            activeCategory={categorySlugParam ? activeCategoryName : null}
            langCode={resolvedLangCode}
          />

          <div className="shrink-0 border-b border-[#E6E1D6] bg-[#F8F6F1] dark:border-[#2B2925] dark:bg-[#111110]">
            <div className="mx-auto flex h-11 max-w-[780px] items-center justify-between gap-4 px-6">
              <Link
                href={backHref}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[#5C574F] transition-colors hover:text-[#181613] focus-visible:outline-2 focus-visible:outline-[#B43B1B] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Back to {backLabel}</span>
              </Link>

              <div className="flex items-center gap-2 text-xs text-[#5C574F] dark:text-[#A59F95]">
                <span>Drag or click up/down</span>
                {currentItem?.type === 'story' && deckArticles.length > 0 ? (
                  <span className="px-1 font-medium text-[#181613] tabular-nums dark:text-[#F3F0EA]">
                    {currentItem.storyNumber} / {deckArticles.length}
                  </span>
                ) : currentItem?.type === 'ad' ? (
                  <span className="px-1 font-medium text-[#B43B1B] dark:text-[#E05A36]">
                    Sponsored
                  </span>
                ) : null}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={!hasPrev}
                    aria-label="Previous story"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E6E1D6] bg-white text-[#181613] transition-colors hover:bg-[#EFEBE2] disabled:opacity-35 dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
                  >
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    disabled={!hasNext}
                    aria-label="Next story"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E6E1D6] bg-white text-[#181613] transition-colors hover:bg-[#EFEBE2] disabled:opacity-35 dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
                  >
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Centered Single-Card Stage with Desktop Side-by-Side Vertical Ad Rails */}
        <main className="mx-auto flex w-full flex-1 items-stretch justify-center p-0 lg:max-w-[1280px] lg:items-center lg:gap-6 lg:px-6 lg:py-6 xl:max-w-[1360px] xl:gap-8">
          {/* Desktop Left Vertical Ad Rail */}
          <div className="hidden lg:flex lg:w-[150px] xl:w-[220px] shrink-0 items-center justify-center self-center">
            <SponsoredAdSlot
              placement="sidebar"
              variant="sidebar"
              slotIndex={0}
              ariaLabel="Left sidebar advertisement"
            />
          </div>

          <div className="relative flex w-full min-w-0 flex-1 flex-col lg:max-w-[760px]">
            {/* Drag Release Cue */}
            {dragHint && (
              <div className="pointer-events-none absolute top-14 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#E6E1D6] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#181613] shadow-sm lg:top-3 dark:border-[#2B2925] dark:bg-[#1A1917]/95 dark:text-[#F3F0EA]">
                {dragHint}
              </div>
            )}

            {/* Loading State */}
            {loadingInitial && articles.length === 0 && (
              <div className="flex min-h-[100dvh] flex-col bg-white lg:min-h-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-[#E6E1D6] dark:bg-[#1A1917] dark:lg:border-[#2B2925]">
                <div className="h-56 w-full animate-pulse bg-[#EAE4D8] sm:h-72 lg:h-60 dark:bg-[#25221E]" />
                <div className="space-y-4 p-6">
                  <div className="h-3 w-1/4 animate-pulse rounded bg-[#EAE4D8] dark:bg-[#25221E]" />
                  <div className="h-7 w-5/6 animate-pulse rounded bg-[#EAE4D8] dark:bg-[#25221E]" />
                  <div className="h-4 w-full animate-pulse rounded bg-[#EAE4D8] dark:bg-[#25221E]" />
                  <div className="h-4 w-4/5 animate-pulse rounded bg-[#EAE4D8] dark:bg-[#25221E]" />
                </div>
              </div>
            )}

            {/* Error State */}
            {!loadingInitial && error && articles.length === 0 && (
              <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-white px-6 py-16 text-center lg:min-h-0 lg:rounded-xl lg:border lg:border-[#E6E1D6] dark:bg-[#1A1917] dark:lg:border-[#2B2925]">
                <AlertCircle
                  className="h-8 w-8 text-[#B43B1B] dark:text-[#E05A36]"
                  aria-hidden="true"
                />
                <h1 className="mt-3 font-serif text-xl font-semibold">
                  Unable to load story
                </h1>
                <p className="mt-2 text-sm text-[#5C574F] dark:text-[#A59F95]">
                  {error}
                </p>
                <div className="mt-5 flex items-center gap-3">
                  <Link
                    href={backHref}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E6E1D6] px-4 py-2 text-xs font-medium dark:border-[#2B2925]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => ensureInitialArticles(true, resolvedLangCode)}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-4 py-2 text-xs font-medium text-[#F8F6F1] dark:bg-[#F3F0EA] dark:text-[#111110]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                </div>
              </div>
            )}

            {/* Active In-Stream Story Ad Card */}
            {currentItem?.type === 'ad' && (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={currentItem.key}
                  initial={{opacity: 0.72, y: direction * 24}}
                  animate={{
                    opacity: 1,
                    y: dragOffsetY,
                  }}
                  exit={{opacity: 0.72, y: direction * -24}}
                  transition={
                    isDragging
                      ? {duration: 0}
                      : {duration: 0.18, ease: [0.16, 1, 0.3, 1]}
                  }
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishPointerDrag}
                  onPointerCancel={finishPointerDrag}
                  className="relative flex min-h-[100dvh] cursor-grab touch-pan-x flex-col bg-white select-none active:cursor-grabbing lg:min-h-[580px] lg:overflow-hidden lg:rounded-xl lg:border lg:border-[#E6E1D6] dark:bg-[#1A1917] dark:lg:border-[#2B2925]"
                >
                  {/* Mobile & Tablet Floating Back Button */}
                  <Link
                    href={backHref}
                    aria-label={`Back to ${backLabel}`}
                    className="absolute top-3 left-3 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-white lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </Link>

                  {/* Mobile & Tablet Floating Up/Down Story Navigation */}
                  <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 lg:hidden">
                    <button
                      type="button"
                      onClick={goPrev}
                      disabled={!hasPrev}
                      aria-label="Previous story"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      disabled={!hasNext}
                      aria-label="Next story"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <SponsoredAdSlot
                    placement="feed_card"
                    variant="story"
                    slotIndex={currentItem.slotIndex}
                    adClient="ca-pub-0175657744917151"
                    adSlot="8597992858"
                    adFormat="auto"
                    ariaLabel="Sponsored story card"
                  />

                  <footer className="mt-auto shrink-0 border-t border-[#ECE7DD] bg-[#F8F6F1]/80 px-5 py-3 sm:px-8 dark:border-[#2B2925] dark:bg-[#141312]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                        Sponsored · Swipe or continue to next story
                      </span>
                      {hasNext && (
                        <button
                          type="button"
                          onClick={goNext}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E1D6] bg-white px-3 py-1 text-xs font-medium text-[#181613] transition-colors hover:border-[#CFC8B8] hover:bg-[#EFEBE2] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
                        >
                          <span>Next story</span>
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </footer>
                </motion.div>
              </AnimatePresence>
            )}

            {/* Active Story Card */}
            {currentItem?.type === 'story' && currentArticle && (
              <AnimatePresence mode="wait" initial={false}>
                <motion.article
                  key={currentArticle.id}
                  initial={{opacity: 0.72, y: direction * 24}}
                  animate={{
                    opacity: 1,
                    y: dragOffsetY,
                  }}
                  exit={{opacity: 0.72, y: direction * -24}}
                  transition={
                    isDragging
                      ? {duration: 0}
                      : {duration: 0.18, ease: [0.16, 1, 0.3, 1]}
                  }
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishPointerDrag}
                  onPointerCancel={finishPointerDrag}
                  className="flex min-h-[100dvh] cursor-grab touch-pan-x flex-col bg-white select-none active:cursor-grabbing lg:min-h-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-[#E6E1D6] dark:bg-[#1A1917] dark:lg:border-[#2B2925]"
                >
                  {/* Upper Half on Mobile & Tablet (50dvh: Image + Title + Floating Controls + Middle-Right inbrief Stamp) */}
                  <div className="relative h-[50dvh] w-full shrink-0 bg-[#1B1916] lg:h-64 dark:bg-[#23211E]">
                    <img
                      src={
                        currentArticle.image_url && !failedImageIds[currentArticle.id]
                          ? currentArticle.image_url
                          : getPublicAssetPath(DEFAULT_ARTICLE_IMAGE_PATH)
                      }
                      alt={currentArticle.title}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      onError={() => {
                        if (
                          currentArticle.image_url &&
                          !failedImageIds[currentArticle.id]
                        ) {
                          setFailedImageIds((prev) => ({
                            ...prev,
                            [currentArticle.id]: true,
                          }));
                        }
                      }}
                      className="h-full w-full object-cover"
                    />

                    {/* Subtle top gradient scrim on mobile/tablet for overlaid navigation controls */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/55 to-transparent lg:hidden"
                    />

                    {/* Bottom contrast scrim & Title inside upper 50dvh on mobile/tablet */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/60 to-transparent lg:hidden"
                    />

                    <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-7 sm:px-8 sm:pb-8 lg:hidden">
                      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/85">
                        <Link
                          href={buildLocalizedCategoryPath(
                            slugifyCategory(currentArticle.category?.trim() || 'General'),
                            resolvedLangCode
                          )}
                          className="font-medium text-[#FF8C69] hover:underline"
                        >
                          {currentArticle.category || 'General'}
                        </Link>
                        {formatPublishedDate(currentArticle.published_at) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <time
                              dateTime={currentArticle.published_at ?? undefined}
                              className="tabular-nums"
                            >
                              {formatPublishedDate(currentArticle.published_at)}
                            </time>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {estimateReadSeconds(currentArticle.body)}
                        </span>
                      </div>

                      <h1
                        dir={textDir}
                        lang={resolvedLangCode ?? undefined}
                        className={`w-full font-serif font-semibold leading-[1.24] tracking-[-0.01em] text-white [text-wrap:pretty] ${
                          currentArticle.title.length > 95
                            ? 'text-[17px] sm:text-xl'
                            : currentArticle.title.length > 65
                              ? 'text-lg sm:text-[22px]'
                              : 'text-xl sm:text-2xl'
                        }`}
                      >
                        {currentArticle.title}
                      </h1>
                    </div>

                    {/* Mobile & Tablet Floating Back Button */}
                    <Link
                      href={backHref}
                      aria-label={`Back to ${backLabel}`}
                      className="absolute top-3 left-3 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-white lg:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </Link>

                    {/* Mobile & Tablet Floating Up/Down Story Navigation */}
                    <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 lg:hidden">
                      <button
                        type="button"
                        onClick={goPrev}
                        disabled={!hasPrev}
                        aria-label="Previous story"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs transition-colors hover:bg-black/65 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-white"
                      >
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={goNext}
                        disabled={!hasNext}
                        aria-label="Next story"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs transition-colors hover:bg-black/65 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-white"
                      >
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Middle-Right Seam: inbrief logo & text */}
                    <div
                      aria-label="inbrief edition stamp"
                      className="pointer-events-none absolute right-5 -bottom-3.5 z-10 inline-flex items-center gap-1.5 rounded-md border border-[#E6E1D6] bg-white px-2.5 py-1 shadow-xs dark:border-[#2B2925] dark:bg-[#1A1917]"
                    >
                      <img
                        src={getPublicAssetPath(SITE_LOGO_PATH)}
                        alt=""
                        aria-hidden="true"
                        className="h-4 w-4 rounded-[3px] object-cover"
                      />
                      <span className="font-serif text-xs font-bold tracking-tight text-[#181613] dark:text-[#F3F0EA]">
                        inbrief
                      </span>
                    </div>
                  </div>

                  {/* Lower Half on Mobile & Tablet (50dvh: Body Text + Footer); Desktop shows Title + Body */}
                  <div className="flex flex-1 flex-col justify-between px-5 pt-6 pb-4 sm:px-8 sm:pt-7 sm:pb-5 lg:block lg:pb-6">
                    <div>
                      {/* Desktop-only Metadata & Title (on mobile/tablet these live in the upper 50dvh half) */}
                      <div className="hidden lg:block">
                        <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                          <Link
                            href={buildLocalizedCategoryPath(
                              slugifyCategory(currentArticle.category?.trim() || 'General'),
                              resolvedLangCode
                            )}
                            className="font-medium text-[#B43B1B] hover:underline dark:text-[#E05A36]"
                          >
                            {currentArticle.category || 'General'}
                          </Link>
                          {formatPublishedDate(currentArticle.published_at) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <time
                                dateTime={currentArticle.published_at ?? undefined}
                                className="tabular-nums"
                              >
                                {formatPublishedDate(currentArticle.published_at)}
                              </time>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {estimateReadSeconds(currentArticle.body)}
                          </span>
                        </div>

                        <h1
                          dir={textDir}
                          lang={resolvedLangCode ?? undefined}
                          className={`mb-3.5 w-full font-serif font-semibold leading-[1.28] tracking-[-0.01em] text-[#181613] [text-wrap:pretty] dark:text-[#F3F0EA] ${
                            currentArticle.title.length > 90
                              ? 'text-xl'
                              : 'text-2xl'
                          }`}
                        >
                          {currentArticle.title}
                        </h1>
                      </div>

                      <p
                        dir={textDir}
                        lang={resolvedLangCode ?? undefined}
                        className={`text-[#3F3B36] dark:text-[#D1CBC0] ${
                          currentArticle.body.length > 420
                            ? 'text-[14px] leading-[1.58] sm:text-[15px] sm:leading-[1.64]'
                            : 'text-[15px] leading-[1.66] sm:text-base sm:leading-[1.68]'
                        }`}
                      >
                        {currentArticle.body}
                      </p>
                    </div>
                  </div>

                  {/* Bottom Card Footer: Original Source and Subtle Read / Share Controls */}
                  <footer className="mt-auto shrink-0 border-t border-[#ECE7DD] bg-[#F8F6F1]/75 px-5 py-3 sm:px-8 dark:border-[#2B2925] dark:bg-[#141312]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-medium text-[#857E73] dark:text-[#8E887E]">
                          Original source
                        </p>
                        <p
                          title={formatPublisherName(
                            currentArticle.publisher_name,
                            currentArticle.source_url
                          )}
                          className="truncate text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
                        >
                          {formatPublisherName(
                            currentArticle.publisher_name,
                            currentArticle.source_url
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {user &&
                          getArticleEditEligibility(
                            role,
                            currentArticle.published_at,
                            currentArticle.created_at
                          ).canEdit && (
                            <Link
                              href={`/dashboard?article=${currentArticle.id}&mode=${resolvedLangCode ? 'translation' : 'english'}${resolvedLangCode ? `&lang=${encodeURIComponent(resolvedLangCode)}` : ''}`}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E1D6] bg-transparent px-2.5 py-1 text-[11px] font-medium text-[#5C574F] whitespace-nowrap transition-colors hover:border-[#CFC8B8] hover:bg-[#F3EFE6] hover:text-[#181613] dark:border-[#2B2925] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E] dark:hover:text-[#F3F0EA]"
                            >
                              <PenSquare className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </Link>
                          )}

                        {getSafeExternalUrl(currentArticle.source_url) && (
                          <a
                            href={getSafeExternalUrl(currentArticle.source_url)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E1D6] bg-transparent px-2.5 py-1 text-[11px] font-medium text-[#5C574F] whitespace-nowrap transition-colors hover:border-[#CFC8B8] hover:bg-[#F3EFE6] hover:text-[#181613] dark:border-[#2B2925] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E] dark:hover:text-[#F3F0EA]"
                          >
                            <span>Read</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => handleShare(currentArticle)}
                          disabled={sharing}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E1D6] bg-[#F4F0E8] px-2.5 py-1 text-[11px] font-medium text-[#181613] whitespace-nowrap transition-colors hover:border-[#CFC8B8] hover:bg-[#EAE4D8] disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#23211E] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#2D2A26]"
                        >
                          {sharing ? (
                            <Loader2
                              className="h-3 w-3 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Share2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{sharing ? 'Preparing' : 'Share'}</span>
                        </button>
                      </div>
                    </div>
                  </footer>
                </motion.article>
              </AnimatePresence>
            )}
          </div>

          {/* Desktop Right Vertical Ad Rail */}
          <div className="hidden lg:flex lg:w-[150px] xl:w-[220px] shrink-0 items-center justify-center self-center">
            <SponsoredAdSlot
              placement="sidebar"
              variant="sidebar"
              slotIndex={1}
              ariaLabel="Right sidebar advertisement"
            />
          </div>
        </main>

        {/* Share Preview Modal Fallback */}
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
