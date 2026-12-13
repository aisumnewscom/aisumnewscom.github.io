import {
  ARTICLES_PAGE_SIZE,
  InbriefArticle,
  fetchArticleById,
  fetchArticlesPage,
} from './supabase';

const STORAGE_KEY = 'inbrief_articles_store_v1';
const BACKGROUND_REFRESH_TTL_MS = 2 * 60 * 1000; // 2 minutes

interface CategoryProgress {
  offset: number;
  hasMore: boolean;
}

interface PersistedArticleState {
  articles: InbriefArticle[];
  globalOffset: number;
  hasMoreGlobal: boolean;
  categoryProgress: Record<string, CategoryProgress>;
  lastSyncedAt: number;
}

export interface ArticleStoreSnapshot {
  articles: InbriefArticle[];
  loadingInitial: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMoreGlobal: boolean;
  categoryProgress: Record<string, CategoryProgress>;
}

const SERVER_SNAPSHOT: ArticleStoreSnapshot = {
  articles: [],
  loadingInitial: true,
  loadingMore: false,
  error: null,
  hasMoreGlobal: true,
  categoryProgress: {},
};

let persistedState: PersistedArticleState = {
  articles: [],
  globalOffset: 0,
  hasMoreGlobal: true,
  categoryProgress: {},
  lastSyncedAt: 0,
};

let currentSnapshot: ArticleStoreSnapshot = {
  articles: [],
  loadingInitial: true,
  loadingMore: false,
  error: null,
  hasMoreGlobal: true,
  categoryProgress: {},
};

let storageHydrated = false;
let inFlightInitial: Promise<void> | null = null;
let inFlightMore: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function getArticleTimestamp(article: InbriefArticle): number {
  const raw = article.published_at || article.created_at;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function sortAndDedupeArticles(
  existing: InbriefArticle[],
  incoming: InbriefArticle[]
): InbriefArticle[] {
  const byId = new Map<number, InbriefArticle>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const tA = getArticleTimestamp(a);
    const tB = getArticleTimestamp(b);
    if (tA !== tB) return tB - tA;
    return b.id - a.id;
  });
}

function saveToLocalStorage(state: PersistedArticleState) {
  if (typeof window === 'undefined') return;
  try {
    // Keep up to 200 most recent articles in localStorage to respect storage quotas
    const trimmed: PersistedArticleState = {
      ...state,
      articles: state.articles.slice(0, 200),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function hydrateFromLocalStorage() {
  if (storageHydrated || typeof window === 'undefined') return;
  storageHydrated = true;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedArticleState>;
    if (Array.isArray(parsed.articles) && parsed.articles.length > 0) {
      persistedState = {
        articles: parsed.articles,
        globalOffset:
          typeof parsed.globalOffset === 'number'
            ? parsed.globalOffset
            : parsed.articles.length,
        hasMoreGlobal:
          typeof parsed.hasMoreGlobal === 'boolean' ? parsed.hasMoreGlobal : true,
        categoryProgress: parsed.categoryProgress ?? {},
        lastSyncedAt:
          typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : 0,
      };
      currentSnapshot = {
        ...currentSnapshot,
        articles: persistedState.articles,
        loadingInitial: false,
        hasMoreGlobal: persistedState.hasMoreGlobal,
        categoryProgress: persistedState.categoryProgress,
      };
    }
  } catch {
    // Ignore corrupted storage entry
  }
}

function updateSnapshot(patch: Partial<ArticleStoreSnapshot>) {
  currentSnapshot = {
    ...currentSnapshot,
    ...patch,
  };
  emit();
}

export function subscribeArticleStore(listener: () => void): () => void {
  hydrateFromLocalStorage();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getArticleStoreSnapshot(): ArticleStoreSnapshot {
  hydrateFromLocalStorage();
  return currentSnapshot;
}

export function getArticleStoreServerSnapshot(): ArticleStoreSnapshot {
  return SERVER_SNAPSHOT;
}

export async function ensureInitialArticles(force = false): Promise<void> {
  hydrateFromLocalStorage();

  const hasCached = persistedState.articles.length > 0;
  const isFresh =
    hasCached &&
    Date.now() - persistedState.lastSyncedAt < BACKGROUND_REFRESH_TTL_MS;

  if (!force && isFresh) {
    if (currentSnapshot.loadingInitial) {
      updateSnapshot({loadingInitial: false});
    }
    return;
  }

  if (inFlightInitial) {
    return inFlightInitial;
  }

  if (!hasCached) {
    updateSnapshot({loadingInitial: true, error: null});
  }

  inFlightInitial = (async () => {
    try {
      const batch = await fetchArticlesPage(0, ARTICLES_PAGE_SIZE);
      const merged = sortAndDedupeArticles(persistedState.articles, batch);
      const nextOffset = Math.max(persistedState.globalOffset, batch.length);
      const nextHasMore =
        persistedState.globalOffset <= ARTICLES_PAGE_SIZE
          ? batch.length === ARTICLES_PAGE_SIZE
          : persistedState.hasMoreGlobal;

      persistedState = {
        ...persistedState,
        articles: merged,
        globalOffset: nextOffset,
        hasMoreGlobal: nextHasMore,
        lastSyncedAt: Date.now(),
      };
      saveToLocalStorage(persistedState);

      updateSnapshot({
        articles: persistedState.articles,
        loadingInitial: false,
        error: null,
        hasMoreGlobal: persistedState.hasMoreGlobal,
        categoryProgress: persistedState.categoryProgress,
      });
    } catch (err) {
      if (persistedState.articles.length === 0) {
        updateSnapshot({
          loadingInitial: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to reach the news feed right now.',
        });
      } else {
        updateSnapshot({loadingInitial: false});
      }
    } finally {
      inFlightInitial = null;
    }
  })();

  return inFlightInitial;
}

export async function fetchNextArticlesBatch(
  categoryName?: string | null
): Promise<void> {
  hydrateFromLocalStorage();

  if (inFlightMore) {
    return inFlightMore;
  }

  if (categoryName) {
    const progress = persistedState.categoryProgress[categoryName] ?? {
      offset: 0,
      hasMore: true,
    };
    if (!progress.hasMore) return;

    updateSnapshot({loadingMore: true});
    inFlightMore = (async () => {
      try {
        const batch = await fetchArticlesPage(
          progress.offset,
          ARTICLES_PAGE_SIZE,
          categoryName
        );
        const merged = sortAndDedupeArticles(persistedState.articles, batch);
        const nextCategoryProgress = {
          ...persistedState.categoryProgress,
          [categoryName]: {
            offset: progress.offset + batch.length,
            hasMore: batch.length === ARTICLES_PAGE_SIZE,
          },
        };

        persistedState = {
          ...persistedState,
          articles: merged,
          categoryProgress: nextCategoryProgress,
        };
        saveToLocalStorage(persistedState);

        updateSnapshot({
          articles: persistedState.articles,
          loadingMore: false,
          categoryProgress: persistedState.categoryProgress,
        });
      } catch {
        updateSnapshot({loadingMore: false});
      } finally {
        inFlightMore = null;
      }
    })();

    return inFlightMore;
  }

  if (!persistedState.hasMoreGlobal) return;

  updateSnapshot({loadingMore: true});
  inFlightMore = (async () => {
    try {
      const batch = await fetchArticlesPage(
        persistedState.globalOffset,
        ARTICLES_PAGE_SIZE
      );
      const merged = sortAndDedupeArticles(persistedState.articles, batch);

      persistedState = {
        ...persistedState,
        articles: merged,
        globalOffset: persistedState.globalOffset + batch.length,
        hasMoreGlobal: batch.length === ARTICLES_PAGE_SIZE,
      };
      saveToLocalStorage(persistedState);

      updateSnapshot({
        articles: persistedState.articles,
        loadingMore: false,
        hasMoreGlobal: persistedState.hasMoreGlobal,
      });
    } catch {
      updateSnapshot({loadingMore: false});
    } finally {
      inFlightMore = null;
    }
  })();

  return inFlightMore;
}

export async function ensureArticlePresent(id: number): Promise<void> {
  hydrateFromLocalStorage();
  if (persistedState.articles.some((a) => a.id === id)) {
    return;
  }

  try {
    const single = await fetchArticleById(id);
    if (!single) return;
    const merged = sortAndDedupeArticles(persistedState.articles, [single]);
    persistedState = {
      ...persistedState,
      articles: merged,
    };
    saveToLocalStorage(persistedState);
    updateSnapshot({
      articles: persistedState.articles,
      loadingInitial: false,
    });
  } catch {
    // Ignore single fetch error
  }
}
