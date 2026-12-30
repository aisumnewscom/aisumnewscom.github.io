'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {Globe, LayoutDashboard, Moon, Sun, UserRound} from 'lucide-react';
import {useTheme} from './ThemeProvider';
import {useAuth} from './AuthProvider';
import {slugifyCategory} from '@/lib/categories';
import {
  buildLocalizedCategoryPath,
  buildLocalizedHomePath,
  getLanguageInfo,
} from '@/lib/languages';
import LanguageSettingsModal from './LanguageSettingsModal';
import {SITE_LOGO_PATH, getPublicAssetPath} from '@/lib/assets';

interface HeaderProps {
  activeCategory: string | null;
  langCode?: string | null;
  onSelectCategory?: (slug: string | null) => void;
}

const TOP_NAV_CATEGORIES = [
  {label: 'All', category: null},
  {label: 'National', category: 'National / India'},
  {label: 'Markets', category: 'Markets & Finance'},
  {label: 'Crime & Law', category: 'Crime & Law'},
  {label: 'Health', category: 'Health & Wellness'},
];

export default function Header({
  activeCategory,
  langCode = null,
  onSelectCategory,
}: HeaderProps) {
  const {theme, toggleTheme, mounted} = useTheme();
  const {user, profile, loading: authLoading} = useAuth();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const activeLang = getLanguageInfo(langCode);
  const homeHref = buildLocalizedHomePath(langCode);

  const displayName =
    profile?.display_name?.trim() ||
    user?.email?.split('@')[0] ||
    'Account';
  const shortName = displayName.split(/\s+/)[0] || 'Account';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#E6E1D6] bg-[#F8F6F1]/95 backdrop-blur-sm transition-colors duration-200 dark:border-[#2B2925] dark:bg-[#111110]/95">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Logo & Wordmark */}
          <Link
            href={homeHref}
            onClick={(e) => {
              if (onSelectCategory) {
                e.preventDefault();
                onSelectCategory(null);
              }
            }}
            className="inline-flex items-center gap-2 font-serif text-2xl font-bold tracking-tight text-[#181613] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B43B1B] dark:text-[#F3F0EA]"
          >
            <img
              src={getPublicAssetPath(SITE_LOGO_PATH)}
              alt="inbrief logo"
              className="h-7 w-7 rounded-md object-cover shrink-0"
            />
            <span>inbrief</span>
            {activeLang && (
              <span className="font-sans text-[11px] font-semibold uppercase tracking-wider text-[#B43B1B] dark:text-[#E05A36]">
                {activeLang.code}
              </span>
            )}
          </Link>

          {/* Zone 2: Concise single-line category navigation links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {TOP_NAV_CATEGORIES.map((item) => {
              const slug = item.category ? slugifyCategory(item.category) : null;
              const href = slug
                ? buildLocalizedCategoryPath(slug, langCode)
                : homeHref;
              const isActive =
                item.category === null
                  ? activeCategory === null
                  : activeCategory?.toLowerCase() === item.category.toLowerCase();

              return (
                <Link
                  key={item.label}
                  href={href}
                  onClick={(e) => {
                    if (onSelectCategory) {
                      e.preventDefault();
                      onSelectCategory(slug);
                    }
                  }}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B43B1B] ${
                    isActive
                      ? 'text-[#B43B1B] dark:text-[#E05A36]'
                      : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#B43B1B] dark:bg-[#E05A36]"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Optional Account / Dashboard (all settings live in Account Settings when signed in) */}
          <div className="flex items-center gap-2 shrink-0">
            {!authLoading && user ? (
              <>
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3 py-2 text-xs font-medium text-[#181613] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#CFC8B8] hover:bg-[#F3EFE6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E]"
                >
                  <LayoutDashboard
                    className="h-3.5 w-3.5 text-[#B43B1B] dark:text-[#E05A36]"
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Dashboard</span>
                </Link>
                <Link
                  href="/account"
                  aria-label="Account settings"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#181613] px-3 py-2 text-xs font-medium text-[#F8F6F1] whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-[#322E28] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:bg-[#F3F0EA] dark:text-[#111110] dark:hover:bg-[#DDD8CE]"
                >
                  <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden max-w-[96px] truncate sm:inline">
                    {shortName}
                  </span>
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Language settings"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3 py-2 text-xs font-medium text-[#181613] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#CFC8B8] hover:bg-[#F3EFE6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E]"
                >
                  <Globe
                    className="h-3.5 w-3.5 text-[#B43B1B] dark:text-[#E05A36]"
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">
                    {activeLang ? activeLang.name : 'Languages'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={
                    mounted && theme === 'dark'
                      ? 'Switch to light mode'
                      : 'Switch to dark mode'
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3 py-2 text-xs font-medium text-[#181613] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#CFC8B8] hover:bg-[#F3EFE6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E]"
                >
                  {mounted && theme === 'dark' ? (
                    <Sun className="h-3.5 w-3.5 text-[#E05A36]" aria-hidden="true" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-[#B43B1B]" aria-hidden="true" />
                  )}
                </button>

                <Link
                  href="/account"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#B43B1B] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-[#993115] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:bg-[#E05A36] dark:text-[#111110] dark:hover:bg-[#EE6C48]"
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {settingsOpen && (
        <LanguageSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </>
  );
}
