import {
  ARTICLES_PAGE_SIZE,
  InbriefArticle,
  fetchArticleById,
  fetchArticlesPage,
  fetchTodaysArticles,
} from './supabase';
import {normalizeLanguageCode} from './languages';

const BASE_STORAGE_KEY = 'inbrief_articles_store_v1';
const BACKGROUND_REFRESH_TTL_MS = 2 * 60 * 1000; // 2 minutes
const TODAY_RESYNC_COOLDOWN_MS = 15 * 1000; // 15 seconds for tab focus/visibility revisits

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

interface LanguageStoreEntry {
  key: string;
  langCode: string | null;
  storageKey: string;
  persistedState: PersistedArticleState;
  currentSnapshot: ArticleStoreSnapshot;
  storageHydrated: boolean;
  inFlightInitial: Promise<void> | null;
  inFlightMore: Promise<void> | null;
  inFlightTodayByScope: Map<string, Promise<void>>;
  lastTodaySyncByScope: Map<string, number>;
  listeners: Set<() => void>;
}

const storeEntries = new Map<string, LanguageStoreEntry>();

function resolveStoreKey(langCode?: string | null): {
  key: string;
  normalized: string | null;
} {
  const normalized = normalizeLanguageCode(langCode);
  return {
    key: normalized ?? 'en',
    normalized,
  };
}

function getEntry(langCode?: string | null): LanguageStoreEntry {
  const {key, normalized} = resolveStoreKey(langCode);
  let entry = storeEntries.get(key);
  if (!entry) {
    entry = {
      key,
      langCode: normalized,
      storageKey: normalized ? `${BASE_STORAGE_KEY}_${normalized}` : BASE_STORAGE_KEY,
      persistedState: {
        articles: [],
        globalOffset: 0,
        hasMoreGlobal: true,
        categoryProgress: {},
        lastSyncedAt: 0,
      },
      currentSnapshot: {
        articles: [],
        loadingInitial: true,
        loadingMore: false,
        error: null,
        hasMoreGlobal: true,
        categoryProgress: {},
      },
      storageHydrated: false,
      inFlightInitial: null,
      inFlightMore: null,
      inFlightTodayByScope: new Map(),
      lastTodaySyncByScope: new Map(),
      listeners: new Set(),
    };
    storeEntries.set(key, entry);
  }
  return entry;
}

function emit(entry: LanguageStoreEntry) {
  for (const listener of entry.listeners) {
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

function saveToLocalStorage(storageKey: string, state: PersistedArticleState) {
  if (typeof window === 'undefined') return;
  const limits = [500, 300, 150, 50];
  for (const limit of limits) {
    try {
      const trimmed: PersistedArticleState = {
        ...state,
        articles: state.articles.slice(0, limit),
      };
      window.localStorage.setItem(storageKey, JSON.stringify(trimmed));
      return;
    } catch {
      // Try smaller cache size if storage quota is tight
    }
  }
}

function hydrateFromLocalStorage(entry: LanguageStoreEntry) {
  if (entry.storageHydrated || typeof window === 'undefined') return;
  entry.storageHydrated = true;

  try {
    const raw = window.localStorage.getItem(entry.storageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedArticleState>;
    if (Array.isArray(parsed.articles) && parsed.articles.length > 0) {
      entry.persistedState = {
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
      entry.currentSnapshot = {
        ...entry.currentSnapshot,
        articles: entry.persistedState.articles,
        loadingInitial: false,
        hasMoreGlobal: entry.persistedState.hasMoreGlobal,
        categoryProgress: entry.persistedState.categoryProgress,
      };
    }
  } catch {
    // Ignore corrupted storage entry
  }
}

function updateSnapshot(
  entry: LanguageStoreEntry,
  patch: Partial<ArticleStoreSnapshot>
) {
  entry.currentSnapshot = {
    ...entry.currentSnapshot,
    ...patch,
  };
  emit(entry);
}

export function subscribeArticleStore(
  listener: () => void,
  langCode?: string | null
): () => void {
  const entry = getEntry(langCode);
  hydrateFromLocalStorage(entry);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
}

export function getArticleStoreSnapshot(
  langCode?: string | null
): ArticleStoreSnapshot {
  const entry = getEntry(langCode);
  hydrateFromLocalStorage(entry);
  return entry.currentSnapshot;
}

export function getArticleStoreServerSnapshot(): ArticleStoreSnapshot {
  return SERVER_SNAPSHOT;
}

export async function ensureInitialArticles(
  force = false,
  langCode?: string | null
): Promise<void> {
  const entry = getEntry(langCode);
  hydrateFromLocalStorage(entry);

  const hasCached = entry.persistedState.articles.length > 0;
  const isFresh =
    hasCached &&
    Date.now() - entry.persistedState.lastSyncedAt < BACKGROUND_REFRESH_TTL_MS;

  if (!force && isFresh) {
    if (entry.currentSnapshot.loadingInitial) {
      updateSnapshot(entry, {loadingInitial: false});
    }
    return;
  }

  if (entry.inFlightInitial) {
    return entry.inFlightInitial;
  }

  if (!hasCached) {
    updateSnapshot(entry, {loadingInitial: true, error: null});
  }

  entry.inFlightInitial = (async () => {
    try {
      const batch = await fetchArticlesPage(0, ARTICLES_PAGE_SIZE, null, entry.langCode);
      const merged = sortAndDedupeArticles(entry.persistedState.articles, batch);
      const nextOffset = Math.max(entry.persistedState.globalOffset, batch.length);
      const nextHasMore =
        entry.persistedState.globalOffset <= ARTICLES_PAGE_SIZE
          ? batch.length === ARTICLES_PAGE_SIZE
          : entry.persistedState.hasMoreGlobal;

      entry.persistedState = {
        ...entry.persistedState,
        articles: merged,
        globalOffset: nextOffset,
        hasMoreGlobal: nextHasMore,
        lastSyncedAt: Date.now(),
      };
      saveToLocalStorage(entry.storageKey, entry.persistedState);

      updateSnapshot(entry, {
        articles: entry.persistedState.articles,
        loadingInitial: false,
        error: null,
        hasMoreGlobal: entry.persistedState.hasMoreGlobal,
        categoryProgress: entry.persistedState.categoryProgress,
      });
    } catch (err) {
      if (entry.persistedState.articles.length === 0) {
        updateSnapshot(entry, {
          loadingInitial: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to reach the news feed right now.',
        });
      } else {
        updateSnapshot(entry, {loadingInitial: false});
      }
    } finally {
      entry.inFlightInitial = null;
    }
  })();

  return entry.inFlightInitial;
}

function getLocalStartOfTodayIso(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).toISOString();
}

export async function syncTodaysArticlesInBackground(
  categoryName?: string | null,
  options?: {force?: boolean},
  langCode?: string | null
): Promise<void> {
  const entry = getEntry(langCode);
  hydrateFromLocalStorage(entry);

  const scopeKey = categoryName?.trim() || '__all__';
  const existingPromise = entry.inFlightTodayByScope.get(scopeKey);
  if (existingPromise) {
    return existingPromise;
  }

  const force = options?.force ?? false;
  const lastSync = entry.lastTodaySyncByScope.get(scopeKey) ?? 0;
  if (!force && Date.now() - lastSync < TODAY_RESYNC_COOLDOWN_MS) {
    if (entry.persistedState.articles.length > 0 && entry.currentSnapshot.loadingInitial) {
      updateSnapshot(entry, {loadingInitial: false});
    }
    return;
  }

  const hasCached = entry.persistedState.articles.length > 0;
  if (!hasCached) {
    updateSnapshot(entry, {loadingInitial: true, error: null});
  } else if (entry.currentSnapshot.loadingInitial) {
    updateSnapshot(entry, {loadingInitial: false});
  }

  const task = (async () => {
    try {
      const todayStartIso = getLocalStartOfTodayIso();
      const todaysArticles = await fetchTodaysArticles(
        todayStartIso,
        categoryName,
        entry.langCode
      );
      const afterToday = sortAndDedupeArticles(
        entry.persistedState.articles,
        todaysArticles
      );

      // Ensure at least one 10-article page exists if today has < 10 articles
      let fallbackBatch: InbriefArticle[] = [];
      const scopeCountAfterToday = categoryName
        ? afterToday.filter(
            (a) =>
              (a.category?.trim() || 'General').toLowerCase() ===
              categoryName.toLowerCase()
          ).length
        : afterToday.length;

      if (scopeCountAfterToday < ARTICLES_PAGE_SIZE) {
        fallbackBatch = await fetchArticlesPage(
          0,
          ARTICLES_PAGE_SIZE,
          categoryName,
          entry.langCode
        );
      }

      const merged = sortAndDedupeArticles(afterToday, fallbackBatch);

      const nextCategoryProgress = {...entry.persistedState.categoryProgress};
      let nextGlobalOffset = entry.persistedState.globalOffset;
      let nextHasMoreGlobal = entry.persistedState.hasMoreGlobal;

      if (categoryName) {
        const prevProgress = nextCategoryProgress[categoryName] ?? {
          offset: 0,
          hasMore: true,
        };
        const minLoadedForCat = Math.max(todaysArticles.length, fallbackBatch.length);
        nextCategoryProgress[categoryName] = {
          offset: Math.max(prevProgress.offset, minLoadedForCat),
          hasMore:
            fallbackBatch.length > 0
              ? fallbackBatch.length === ARTICLES_PAGE_SIZE
              : entry.langCode
                ? false
                : prevProgress.hasMore,
        };
      } else {
        const minLoadedGlobal = Math.max(todaysArticles.length, fallbackBatch.length);
        nextGlobalOffset = Math.max(entry.persistedState.globalOffset, minLoadedGlobal);
        if (fallbackBatch.length > 0 && entry.persistedState.globalOffset <= ARTICLES_PAGE_SIZE) {
          nextHasMoreGlobal = fallbackBatch.length === ARTICLES_PAGE_SIZE;
        } else if (entry.langCode && todaysArticles.length === 0 && fallbackBatch.length === 0) {
          nextHasMoreGlobal = false;
        }
      }

      entry.persistedState = {
        ...entry.persistedState,
        articles: merged,
        globalOffset: nextGlobalOffset,
        hasMoreGlobal: nextHasMoreGlobal,
        categoryProgress: nextCategoryProgress,
        lastSyncedAt: Date.now(),
      };
      entry.lastTodaySyncByScope.set(scopeKey, Date.now());
      saveToLocalStorage(entry.storageKey, entry.persistedState);

      updateSnapshot(entry, {
        articles: entry.persistedState.articles,
        loadingInitial: false,
        error: null,
        hasMoreGlobal: entry.persistedState.hasMoreGlobal,
        categoryProgress: entry.persistedState.categoryProgress,
      });
    } catch (err) {
      if (entry.persistedState.articles.length === 0) {
        updateSnapshot(entry, {
          loadingInitial: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to reach the news feed right now.',
        });
      } else {
        updateSnapshot(entry, {loadingInitial: false});
      }
    } finally {
      entry.inFlightTodayByScope.delete(scopeKey);
    }
  })();

  entry.inFlightTodayByScope.set(scopeKey, task);
  return task;
}

export async function fetchNextArticlesBatch(
  categoryName?: string | null,
  langCode?: string | null
): Promise<void> {
  const entry = getEntry(langCode);
  hydrateFromLocalStorage(entry);

  if (entry.inFlightMore) {
    return entry.inFlightMore;
  }

  if (categoryName) {
    const progress = entry.persistedState.categoryProgress[categoryName] ?? {
      offset: 0,
      hasMore: true,
    };
    if (!progress.hasMore) return;

    updateSnapshot(entry, {loadingMore: true});
    entry.inFlightMore = (async () => {
      try {
        const batch = await fetchArticlesPage(
          progress.offset,
          ARTICLES_PAGE_SIZE,
          categoryName,
          entry.langCode
        );
        const merged = sortAndDedupeArticles(entry.persistedState.articles, batch);
        const nextCategoryProgress = {
          ...entry.persistedState.categoryProgress,
          [categoryName]: {
            offset: progress.offset + batch.length,
            hasMore: batch.length === ARTICLES_PAGE_SIZE,
          },
        };

        entry.persistedState = {
          ...entry.persistedState,
          articles: merged,
          categoryProgress: nextCategoryProgress,
        };
        saveToLocalStorage(entry.storageKey, entry.persistedState);

        updateSnapshot(entry, {
          articles: entry.persistedState.articles,
          loadingMore: false,
          categoryProgress: entry.persistedState.categoryProgress,
        });
      } catch {
        updateSnapshot(entry, {loadingMore: false});
      } finally {
        entry.inFlightMore = null;
      }
    })();

    return entry.inFlightMore;
  }

  if (!entry.persistedState.hasMoreGlobal) return;

  updateSnapshot(entry, {loadingMore: true});
  entry.inFlightMore = (async () => {
    try {
      const batch = await fetchArticlesPage(
        entry.persistedState.globalOffset,
        ARTICLES_PAGE_SIZE,
        null,
        entry.langCode
      );
      const merged = sortAndDedupeArticles(entry.persistedState.articles, batch);

      entry.persistedState = {
        ...entry.persistedState,
        articles: merged,
        globalOffset: entry.persistedState.globalOffset + batch.length,
        hasMoreGlobal: batch.length === ARTICLES_PAGE_SIZE,
      };
      saveToLocalStorage(entry.storageKey, entry.persistedState);

      updateSnapshot(entry, {
        articles: entry.persistedState.articles,
        loadingMore: false,
        hasMoreGlobal: entry.persistedState.hasMoreGlobal,
      });
    } catch {
      updateSnapshot(entry, {loadingMore: false});
    } finally {
      entry.inFlightMore = null;
    }
  })();

  return entry.inFlightMore;
}

export async function ensureArticlePresent(
  id: number,
  langCode?: string | null
): Promise<void> {
  const entry = getEntry(langCode);
  hydrateFromLocalStorage(entry);
  if (entry.persistedState.articles.some((a) => a.id === id)) {
    return;
  }

  try {
    const single = await fetchArticleById(id, entry.langCode);
    if (!single) return;
    const merged = sortAndDedupeArticles(entry.persistedState.articles, [single]);
    entry.persistedState = {
      ...entry.persistedState,
      articles: merged,
    };
    saveToLocalStorage(entry.storageKey, entry.persistedState);
    updateSnapshot(entry, {
      articles: entry.persistedState.articles,
      loadingInitial: false,
    });
  } catch {
    // Ignore single fetch error
  }
}
