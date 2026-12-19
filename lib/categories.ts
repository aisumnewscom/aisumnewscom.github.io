import {getLanguagePrefix} from './languages';

export const DEFAULT_CATEGORIES = [
  'National / India',
  'Markets & Finance',
  'Crime & Law',
  'Health & Wellness',
  'Climate & Environment',
  'Education & Careers',
  'Arts & Culture',
  'Auto & Mobility',
] as const;

export function slugifyCategory(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function slugifyTitle(title: string): string {
  const cleaned = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleaned) return 'story';
  if (cleaned.length <= 80) return cleaned;
  const sliced = cleaned.slice(0, 80);
  const lastDash = sliced.lastIndexOf('-');
  return lastDash > 24 ? sliced.slice(0, lastDash) : sliced;
}

export function buildStoryHref(
  id: number,
  title: string,
  categorySlug?: string | null,
  langCode?: string | null
): string {
  const prefix = getLanguagePrefix(langCode);
  const base = `${prefix}/story/${id}/${slugifyTitle(title)}`;
  if (categorySlug) {
    return `${base}?category=${encodeURIComponent(categorySlug)}`;
  }
  return base;
}

export function deslugifyFallback(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => (part === 'and' ? '&' : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

export function findCategoryBySlug(categories: string[], slug: string): string | null {
  const normalizedSlug = slug.trim().toLowerCase();
  const match = categories.find((cat) => slugifyCategory(cat) === normalizedSlug);
  return match ?? null;
}

export function getCompactCategoryLabel(category: string): string {
  const map: Record<string, string> = {
    'National / India': 'National',
    'Markets & Finance': 'Markets',
    'Crime & Law': 'Crime & Law',
    'Health & Wellness': 'Health',
    'Climate & Environment': 'Climate',
    'Education & Careers': 'Education',
    'Arts & Culture': 'Culture',
    'Auto & Mobility': 'Mobility',
  };
  return map[category] ?? category;
}
