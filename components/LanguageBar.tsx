'use client';

import React, {useMemo, useState, useSyncExternalStore} from 'react';
import Link from 'next/link';
import {Globe, Settings2} from 'lucide-react';
import {
  LanguageCode,
  buildLocalizedCategoryPath,
  buildLocalizedHomePath,
  getLanguageInfo,
  normalizeLanguageCode,
} from '@/lib/languages';
import {
  getSelectedLanguagesServerSnapshot,
  getSelectedLanguagesSnapshot,
  subscribeSelectedLanguages,
} from '@/lib/language-preferences';
import LanguageSettingsModal from './LanguageSettingsModal';

interface LanguageBarProps {
  activeLangCode?: string | null;
  categorySlug?: string | null;
}

export default function LanguageBar({
  activeLangCode = null,
  categorySlug = null,
}: LanguageBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const selectedLanguages = useSyncExternalStore(
    subscribeSelectedLanguages,
    getSelectedLanguagesSnapshot,
    getSelectedLanguagesServerSnapshot
  );

  const normalizedActive = normalizeLanguageCode(activeLangCode);

  const displayedCodes = useMemo(() => {
    const list: LanguageCode[] = [...selectedLanguages];
    if (normalizedActive && !list.includes(normalizedActive)) {
      list.unshift(normalizedActive);
    }
    return list;
  }, [selectedLanguages, normalizedActive]);

  const buildHref = (targetLang: LanguageCode | null) => {
    if (categorySlug) {
      return buildLocalizedCategoryPath(categorySlug, targetLang);
    }
    return buildLocalizedHomePath(targetLang);
  };

  return (
    <>
      <div
        aria-label="Edition language switcher"
        className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 pr-1 text-xs font-medium text-[#5C574F] dark:text-[#A59F95]">
          <Globe className="h-3.5 w-3.5 text-[#B43B1B] dark:text-[#E05A36]" aria-hidden="true" />
          <span className="whitespace-nowrap">Language:</span>
        </span>

        <Link
          href={buildHref(null)}
          className={`inline-flex min-h-[34px] items-center rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] ${
            !normalizedActive
              ? 'border-[#181613] bg-[#181613] text-[#F8F6F1] dark:border-[#F3F0EA] dark:bg-[#F3F0EA] dark:text-[#111110]'
              : 'border-[#E6E1D6] bg-white text-[#5C574F] hover:border-[#CFC8B8] hover:text-[#181613] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:text-[#F3F0EA]'
          }`}
        >
          English
        </Link>

        {displayedCodes.map((code) => {
          const info = getLanguageInfo(code);
          if (!info) return null;
          const isActive = normalizedActive === code;

          return (
            <Link
              key={code}
              href={buildHref(code)}
              hrefLang={code}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] ${
                isActive
                  ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                  : 'border-[#E6E1D6] bg-white text-[#5C574F] hover:border-[#CFC8B8] hover:text-[#181613] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#A59F95] dark:hover:border-[#3E3A34] dark:hover:text-[#F3F0EA]'
              }`}
            >
              <span dir={info.dir}>{info.nativeName}</span>
              <span className="text-[10px] opacity-75">{info.name}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open language settings"
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-dashed border-[#CFC8B8] bg-transparent px-2.5 py-1 text-xs font-medium text-[#5C574F] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[#B43B1B] hover:text-[#181613] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#3E3A34] dark:text-[#A59F95] dark:hover:border-[#E05A36] dark:hover:text-[#F3F0EA]"
        >
          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Settings</span>
        </button>
      </div>

      {settingsOpen && (
        <LanguageSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </>
  );
}
