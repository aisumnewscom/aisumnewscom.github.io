import {
  DEFAULT_SELECTED_LANGUAGES,
  LanguageCode,
  MIN_SELECTED_LANGUAGES,
  isSupportedLanguage,
} from './languages';

const PREFS_STORAGE_KEY = 'inbrief-selected-languages';
const SERVER_LANGUAGES: LanguageCode[] = [...DEFAULT_SELECTED_LANGUAGES];

let cachedLanguages: LanguageCode[] = [...DEFAULT_SELECTED_LANGUAGES];
let hydrated = false;
const listeners = new Set<() => void>();

function sanitizeLanguages(input: unknown): LanguageCode[] {
  if (!Array.isArray(input)) {
    return [...DEFAULT_SELECTED_LANGUAGES];
  }
  const seen = new Set<LanguageCode>();
  for (const item of input) {
    if (typeof item === 'string' && isSupportedLanguage(item)) {
      seen.add(item.trim().toLowerCase() as LanguageCode);
    }
  }
  const result = Array.from(seen);
  if (result.length < MIN_SELECTED_LANGUAGES) {
    for (const fallback of DEFAULT_SELECTED_LANGUAGES) {
      if (!seen.has(fallback)) {
        seen.add(fallback);
        result.push(fallback);
      }
      if (result.length >= MIN_SELECTED_LANGUAGES) break;
    }
  }
  return result;
}

function hydratePreferences() {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;

  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return;
    cachedLanguages = sanitizeLanguages(JSON.parse(raw));
  } catch {
    cachedLanguages = [...DEFAULT_SELECTED_LANGUAGES];
  }
}

function emitPreferences() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeSelectedLanguages(listener: () => void): () => void {
  hydratePreferences();
  listeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== PREFS_STORAGE_KEY) return;
    try {
      cachedLanguages = sanitizeLanguages(
        event.newValue ? JSON.parse(event.newValue) : null
      );
      emitPreferences();
    } catch {
      // Ignore malformed cross-tab value
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export function getSelectedLanguagesSnapshot(): LanguageCode[] {
  hydratePreferences();
  return cachedLanguages;
}

export function getSelectedLanguagesServerSnapshot(): LanguageCode[] {
  return SERVER_LANGUAGES;
}

export function saveSelectedLanguages(next: LanguageCode[]): boolean {
  const unique = Array.from(
    new Set(
      next
        .map((c) => c.trim().toLowerCase())
        .filter((c): c is LanguageCode => isSupportedLanguage(c))
    )
  );
  if (unique.length < MIN_SELECTED_LANGUAGES) {
    return false;
  }

  cachedLanguages = unique;
  hydrated = true;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(unique));
    } catch {
      // Ignore storage quota errors
    }
  }

  emitPreferences();
  return true;
}
