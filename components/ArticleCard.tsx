'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  Loader2,
  Newspaper,
  Share2,
} from 'lucide-react';
import {
  InbriefArticle,
  estimateReadSeconds,
  formatPublishedDate,
  formatPublisherName,
  getSafeExternalUrl,
} from '@/lib/supabase';
import {buildStoryHref, slugifyCategory} from '@/lib/categories';
import {buildLocalizedCategoryPath, getLanguageInfo} from '@/lib/languages';

interface ArticleCardProps {
  article: InbriefArticle;
  activeCategorySlug?: string | null;
  langCode?: string | null;
  onSelectCategory?: (slug: string | null) => void;
  onShare: (article: InbriefArticle) => Promise<void>;
  isSharing?: boolean;
}

export default function ArticleCard({
  article,
  activeCategorySlug = null,
  langCode = null,
  onSelectCategory,
  onShare,
  isSharing = false,
}: ArticleCardProps) {
  const [imageError, setImageError] = useState(false);

  const safeUrl = getSafeExternalUrl(article.source_url);
  const publisher = formatPublisherName(article.publisher_name, article.source_url);
  const dateLabel = formatPublishedDate(article.published_at);
  const readLabel = estimateReadSeconds(article.body);
  const categoryName = article.category?.trim() || 'General';
  const categorySlug = slugifyCategory(categoryName);
  const activeLang = getLanguageInfo(langCode ?? article.language_code);
  const resolvedLangCode = activeLang?.code ?? null;
  const textDir = activeLang?.dir ?? 'ltr';
  const categoryHref = buildLocalizedCategoryPath(categorySlug, resolvedLangCode);
  const storyHref = buildStoryHref(
    article.id,
    article.original_title || article.title,
    activeCategorySlug,
    resolvedLangCode
  );
  const hasImage = Boolean(article.image_url && !imageError);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#E6E1D6] bg-white transition-colors duration-200 hover:border-[#CFC8B8] dark:border-[#2B2925] dark:bg-[#1A1917] dark:hover:border-[#3E3A34]">
      {/* Upper Media Frame + Middle-Right inbrief Mark */}
      <div className="relative">
        <Link
          href={storyHref}
          aria-label={`Open story: ${article.title}`}
          className="block w-full overflow-hidden bg-[#EDE8DD] text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#B43B1B] dark:bg-[#23211E]"
        >
          <div className="relative aspect-[16/10] w-full overflow-hidden">
            {hasImage ? (
              <img
                src={article.image_url!}
                alt={article.title}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setImageError(true)}
                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
            ) : (
              <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#EFECE4] to-[#E3DDD0] p-5 dark:from-[#23211E] dark:to-[#171614]">
                <div className="flex items-center justify-between">
                  <Newspaper
                    className="h-5 w-5 text-[#B43B1B] dark:text-[#E05A36]"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium text-[#5C574F] dark:text-[#A59F95]">
                    {publisher}
                  </span>
                </div>
                <p className="font-serif text-base font-medium leading-snug text-[#181613]/80 line-clamp-2 dark:text-[#F3F0EA]/80">
                  {categoryName}
                </p>
              </div>
            )}
          </div>
        </Link>

        {/* Middle-Right Seam: inbrief logo and text */}
        <div
          aria-label="inbrief edition stamp"
          className="pointer-events-none absolute right-4 -bottom-3.5 z-10 inline-flex items-center gap-1.5 rounded-md border border-[#E6E1D6] bg-white px-2.5 py-1 shadow-xs dark:border-[#2B2925] dark:bg-[#1A1917]"
        >
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] bg-[#B43B1B] text-white dark:bg-[#E05A36]">
            <Newspaper className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          <span className="font-serif text-xs font-bold tracking-tight text-[#181613] dark:text-[#F3F0EA]">
            inbrief
          </span>
        </div>
      </div>

      {/* Editorial Title & Metadata (no body text on feed cards) */}
      <div className="flex flex-1 flex-col px-5 pt-6 pb-5">
        <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
          <Link
            href={categoryHref}
            onClick={(e) => {
              if (onSelectCategory) {
                e.preventDefault();
                onSelectCategory(categorySlug);
              }
            }}
            className="font-medium text-[#B43B1B] transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:text-[#E05A36]"
          >
            {categoryName}
          </Link>
          {dateLabel && (
            <>
              <span aria-hidden="true">·</span>
              <time dateTime={article.published_at ?? undefined} className="tabular-nums">
                {dateLabel}
              </time>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{readLabel}</span>
        </div>

        <h2
          dir={textDir}
          lang={resolvedLangCode ?? undefined}
          className="font-serif text-xl font-semibold leading-[1.3] tracking-[-0.01em] text-[#181613] [text-wrap:balance] dark:text-[#F3F0EA] dark:tracking-[0.005em]"
        >
          <Link
            href={storyHref}
            className="block text-left transition-colors hover:text-[#B43B1B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:hover:text-[#E05A36]"
          >
            {article.title}
          </Link>
        </h2>
      </div>

      {/* Bottom Footer: Original Source, Link, and Share Button */}
      <footer className="mt-auto flex items-center justify-between gap-2 border-t border-[#ECE7DD] px-5 py-3 dark:border-[#2B2925]">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium text-[#857E73] dark:text-[#8E887E]">
            Original source
          </p>
          <p
            title={publisher}
            className="truncate text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
          >
            {publisher}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Read original article on ${publisher}`}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E1D6] bg-transparent px-2.5 py-1 text-[11px] font-medium text-[#5C574F] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#CFC8B8] hover:bg-[#F3EFE6] hover:text-[#181613] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:bg-[#23211E] dark:hover:text-[#F3F0EA]"
            >
              <span>Read</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            onClick={() => onShare(article)}
            disabled={isSharing}
            aria-label={`Share ${article.title}`}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E1D6] bg-[#F4F0E8] px-2.5 py-1 text-[11px] font-medium text-[#181613] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#CFC8B8] hover:bg-[#EAE4D8] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#23211E] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#2D2A26]"
          >
            {isSharing ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Share2 className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{isSharing ? 'Preparing' : 'Share'}</span>
          </button>
        </div>
      </footer>
    </article>
  );
}
