import type {InbriefArticle} from './supabase';

export type TimeGrouping = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface ArticleTimeGroup {
  key: string;
  label: string;
  sublabel?: string;
  sortTimestamp: number;
  articles: InbriefArticle[];
}

export const TIME_GROUPING_OPTIONS: Array<{
  value: TimeGrouping;
  label: string;
}> = [
  {value: 'daily', label: 'Daily'},
  {value: 'weekly', label: 'Weekly'},
  {value: 'monthly', label: 'Monthly'},
  {value: 'yearly', label: 'Yearly'},
];

export function getArticleTimestamp(article: InbriefArticle): number {
  const raw = article.published_at || article.created_at;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getArticleDate(article: InbriefArticle): Date | null {
  const ts = getArticleTimestamp(article);
  if (ts <= 0) return null;
  const date = new Date(ts);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfLocalWeek(date: Date): Date {
  // Sunday as start of week for calendar week grouping
  const dayStart = startOfLocalDay(date);
  const diff = dayStart.getDay();
  dayStart.setDate(dayStart.getDate() - diff);
  return dayStart;
}

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatWeekRange(weekStart: Date): string {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const sameMonth =
    weekStart.getMonth() === weekEnd.getMonth() &&
    weekStart.getFullYear() === weekEnd.getFullYear();
  const sameYear = weekStart.getFullYear() === weekEnd.getFullYear();

  if (sameMonth) {
    const monthName = new Intl.DateTimeFormat('en-US', {month: 'short'}).format(
      weekStart
    );
    return `${monthName} ${weekStart.getDate()} – ${weekEnd.getDate()}, ${weekEnd.getFullYear()}`;
  }

  if (sameYear) {
    const startFmt = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
    }).format(weekStart);
    const endFmt = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(weekEnd);
    return `${startFmt} – ${endFmt}`;
  }

  return `${formatShortDate(weekStart)} – ${formatShortDate(weekEnd)}`;
}

export function groupArticlesByPeriod(
  articles: InbriefArticle[],
  grouping: TimeGrouping,
  now: Date = new Date()
): ArticleTimeGroup[] {
  const sorted = [...articles].sort((a, b) => {
    const tA = getArticleTimestamp(a);
    const tB = getArticleTimestamp(b);
    if (tA !== tB) return tB - tA;
    return b.id - a.id;
  });

  const todayStart = startOfLocalDay(now);
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  const todayKey = formatDayKey(todayStart);
  const yesterdayKey = formatDayKey(yesterdayStart);

  const thisWeekStart = startOfLocalWeek(now);
  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);

  const thisWeekKey = formatDayKey(thisWeekStart);
  const lastWeekKey = formatDayKey(lastWeekStart);

  const groupsMap = new Map<string, ArticleTimeGroup>();

  for (const article of sorted) {
    const date = getArticleDate(article);

    if (!date) {
      const existing = groupsMap.get('undated');
      if (existing) {
        existing.articles.push(article);
      } else {
        groupsMap.set('undated', {
          key: 'undated',
          label: 'Earlier',
          sortTimestamp: -1,
          articles: [article],
        });
      }
      continue;
    }

    let key = '';
    let label = '';
    let sublabel: string | undefined;
    let sortTimestamp = 0;

    if (grouping === 'daily') {
      const dayStart = startOfLocalDay(date);
      key = formatDayKey(dayStart);
      sortTimestamp = dayStart.getTime();
      if (key === todayKey) {
        label = 'Today';
        sublabel = formatShortDate(dayStart);
      } else if (key === yesterdayKey) {
        label = 'Yesterday';
        sublabel = formatShortDate(dayStart);
      } else {
        label = new Intl.DateTimeFormat('en-US', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }).format(dayStart);
      }
    } else if (grouping === 'weekly') {
      const weekStart = startOfLocalWeek(date);
      key = formatDayKey(weekStart);
      sortTimestamp = weekStart.getTime();
      const range = formatWeekRange(weekStart);

      if (key === thisWeekKey) {
        label = 'This Week';
        sublabel = range;
      } else if (key === lastWeekKey) {
        label = 'Last Week';
        sublabel = range;
      } else {
        label = `Week of ${new Intl.DateTimeFormat('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }).format(weekStart)}`;
        sublabel = range;
      }
    } else if (grouping === 'monthly') {
      const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      sortTimestamp = monthStart.getTime();
      label = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
      }).format(monthStart);
    } else {
      const yearStart = new Date(date.getFullYear(), 0, 1);
      key = String(date.getFullYear());
      sortTimestamp = yearStart.getTime();
      label = key;
    }

    const existing = groupsMap.get(key);
    if (existing) {
      existing.articles.push(article);
    } else {
      groupsMap.set(key, {
        key,
        label,
        sublabel,
        sortTimestamp,
        articles: [article],
      });
    }
  }

  return Array.from(groupsMap.values()).sort(
    (a, b) => b.sortTimestamp - a.sortTimestamp
  );
}
