'use client';

import React from 'react';
import Link from 'next/link';
import {Moon, Sun} from 'lucide-react';
import {useTheme} from './ThemeProvider';
import {slugifyCategory} from '@/lib/categories';

interface HeaderProps {
  activeCategory: string | null;
  onSelectCategory?: (slug: string | null) => void;
}

const TOP_NAV_CATEGORIES = [
  {label: 'All', category: null},
  {label: 'National', category: 'National / India'},
  {label: 'Markets', category: 'Markets & Finance'},
  {label: 'Crime & Law', category: 'Crime & Law'},
  {label: 'Health', category: 'Health & Wellness'},
];

export default function Header({activeCategory, onSelectCategory}: HeaderProps) {
  const {theme, toggleTheme, mounted} = useTheme();

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6E1D6] bg-[#F8F6F1]/95 backdrop-blur-sm transition-colors duration-200 dark:border-[#2B2925] dark:bg-[#111110]/95">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          href="/"
          onClick={(e) => {
            if (onSelectCategory) {
              e.preventDefault();
              onSelectCategory(null);
            }
          }}
          className="font-serif text-2xl font-bold tracking-tight text-[#181613] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B43B1B] dark:text-[#F3F0EA]"
        >
          inbrief
        </Link>

        {/* Zone 2: Concise single-line category navigation links */}
        <nav
          aria-label="Primary sections"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {TOP_NAV_CATEGORIES.map((item) => {
            const slug = item.category ? slugifyCategory(item.category) : null;
            const href = slug ? `/category/${slug}` : '/';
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

        {/* Zone 3: Single primary header action (Theme toggle) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              mounted && theme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#CFC8B8] hover:bg-[#F3EFE6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E]"
          >
            {mounted && theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#E05A36]" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#B43B1B]" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
