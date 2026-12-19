export const SUPPORTED_LANGUAGES = [
  {code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', dir: 'ltr', bcp47: 'as-IN'},
  {code: 'bn', name: 'Bengali', nativeName: 'বাংলা', dir: 'ltr', bcp47: 'bn-IN'},
  {code: 'brx', name: 'Bodo', nativeName: 'बड़ो', dir: 'ltr', bcp47: 'brx-IN'},
  {code: 'doi', name: 'Dogri', nativeName: 'डोगरी', dir: 'ltr', bcp47: 'doi-IN'},
  {code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', dir: 'ltr', bcp47: 'gu-IN'},
  {code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr', bcp47: 'hi-IN'},
  {code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', dir: 'ltr', bcp47: 'kn-IN'},
  {code: 'ks', name: 'Kashmiri', nativeName: 'کٲشُر', dir: 'rtl', bcp47: 'ks-IN'},
  {code: 'gom', name: 'Konkani', nativeName: 'कोंकणी', dir: 'ltr', bcp47: 'gom-IN'},
  {code: 'mai', name: 'Maithili', nativeName: 'मैथिली', dir: 'ltr', bcp47: 'mai-IN'},
  {code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', dir: 'ltr', bcp47: 'ml-IN'},
  {code: 'mni', name: 'Manipuri', nativeName: 'মৈতৈলোন্', dir: 'ltr', bcp47: 'mni-IN'},
  {code: 'mr', name: 'Marathi', nativeName: 'मराठी', dir: 'ltr', bcp47: 'mr-IN'},
  {code: 'ne', name: 'Nepali', nativeName: 'नेपाली', dir: 'ltr', bcp47: 'ne-IN'},
  {code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', dir: 'ltr', bcp47: 'or-IN'},
  {code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', dir: 'ltr', bcp47: 'pa-IN'},
  {code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्', dir: 'ltr', bcp47: 'sa-IN'},
  {code: 'sat', name: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', dir: 'ltr', bcp47: 'sat-IN'},
  {code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', dir: 'rtl', bcp47: 'sd-IN'},
  {code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', dir: 'ltr', bcp47: 'ta-IN'},
  {code: 'te', name: 'Telugu', nativeName: 'తెలుగు', dir: 'ltr', bcp47: 'te-IN'},
  {code: 'ur', name: 'Urdu', nativeName: 'اردو', dir: 'rtl', bcp47: 'ur-IN'},
] as const;

export type LanguageInfo = (typeof SUPPORTED_LANGUAGES)[number];
export type LanguageCode = LanguageInfo['code'];

export const DEFAULT_SELECTED_LANGUAGES: LanguageCode[] = ['hi', 'brx'];
export const MIN_SELECTED_LANGUAGES = 2;

export const LANGUAGE_MAP: Record<LanguageCode, LanguageInfo> =
  Object.fromEntries(
    SUPPORTED_LANGUAGES.map((lang) => [lang.code, lang])
  ) as Record<LanguageCode, LanguageInfo>;

export function isSupportedLanguage(
  value: string | null | undefined
): value is LanguageCode {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(LANGUAGE_MAP, normalized);
}

export function normalizeLanguageCode(
  value: string | null | undefined
): LanguageCode | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return isSupportedLanguage(normalized) ? normalized : null;
}

export function getLanguageInfo(
  value: string | null | undefined
): LanguageInfo | null {
  const code = normalizeLanguageCode(value);
  return code ? LANGUAGE_MAP[code] : null;
}

export function getLanguagePrefix(langCode?: string | null): string {
  const code = normalizeLanguageCode(langCode);
  return code ? `/${code}` : '';
}

export function buildLocalizedHomePath(langCode?: string | null): string {
  const prefix = getLanguagePrefix(langCode);
  return prefix || '/';
}

export function buildLocalizedCategoryPath(
  categorySlug: string,
  langCode?: string | null
): string {
  const prefix = getLanguagePrefix(langCode);
  return `${prefix}/category/${encodeURIComponent(categorySlug)}`;
}

export interface ParsedAppRoute {
  langCode: LanguageCode | null;
  categorySlug: string | null;
  storyId: number | null;
  storySlug: string | null;
  isStoryIndex: boolean;
}

export function parseLocalizedPathname(pathname: string): ParsedAppRoute {
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
  const stripped =
    basePath && pathname.startsWith(basePath)
      ? pathname.slice(basePath.length)
      : pathname;
  const clean = stripped.replace(/\/+$/, '') || '/';
  const segments = clean.split('/').filter(Boolean);

  if (segments.length === 0) {
    return {
      langCode: null,
      categorySlug: null,
      storyId: null,
      storySlug: null,
      isStoryIndex: false,
    };
  }

  let langCode: LanguageCode | null = null;
  let rest = segments;

  if (isSupportedLanguage(segments[0])) {
    langCode = segments[0].toLowerCase() as LanguageCode;
    rest = segments.slice(1);
  }

  if (rest.length === 0) {
    return {
      langCode,
      categorySlug: null,
      storyId: null,
      storySlug: null,
      isStoryIndex: false,
    };
  }

  if (rest[0] === 'category' && rest[1]) {
    return {
      langCode,
      categorySlug: decodeURIComponent(rest[1]),
      storyId: null,
      storySlug: null,
      isStoryIndex: false,
    };
  }

  if (rest[0] === 'story') {
    if (rest.length === 1) {
      return {
        langCode,
        categorySlug: null,
        storyId: null,
        storySlug: null,
        isStoryIndex: true,
      };
    }
    const id = Number(rest[1]);
    return {
      langCode,
      categorySlug: null,
      storyId: Number.isFinite(id) ? id : null,
      storySlug: rest[2] ? decodeURIComponent(rest[2]) : null,
      isStoryIndex: false,
    };
  }

  return {
    langCode: null,
    categorySlug: null,
    storyId: null,
    storySlug: null,
    isStoryIndex: false,
  };
}
