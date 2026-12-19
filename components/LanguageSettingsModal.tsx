'use client';

import React, {useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {Check, Globe, Search, X} from 'lucide-react';
import {
  LanguageCode,
  MIN_SELECTED_LANGUAGES,
  SUPPORTED_LANGUAGES,
} from '@/lib/languages';
import {
  getSelectedLanguagesServerSnapshot,
  getSelectedLanguagesSnapshot,
  saveSelectedLanguages,
  subscribeSelectedLanguages,
} from '@/lib/language-preferences';

interface LanguageSettingsModalProps {
  onClose: () => void;
  onSaved?: (languages: LanguageCode[]) => void;
}

export default function LanguageSettingsModal({
  onClose,
  onSaved,
}: LanguageSettingsModalProps) {
  const savedLanguages = useSyncExternalStore(
    subscribeSelectedLanguages,
    getSelectedLanguagesSnapshot,
    getSelectedLanguagesServerSnapshot
  );

  const [draft, setDraft] = useState<LanguageCode[]>(() => [...savedLanguages]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filteredLanguages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [query]);

  const toggleLanguage = (code: LanguageCode) => {
    setDraft((prev) =>
      prev.includes(code)
        ? prev.filter((item) => item !== code)
        : [...prev, code]
    );
  };

  const canSave = draft.length >= MIN_SELECTED_LANGUAGES;
  const remainingNeeded = Math.max(0, MIN_SELECTED_LANGUAGES - draft.length);

  const handleSave = () => {
    if (!canSave) return;
    if (saveSelectedLanguages(draft)) {
      onSaved?.(draft);
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="language-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E6E1D6] bg-[#F8F6F1] text-[#181613] shadow-xl dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E6E1D6] px-5 py-4 sm:px-6 dark:border-[#2B2925]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Globe
                className="h-4 w-4 shrink-0 text-[#B43B1B] dark:text-[#E05A36]"
                aria-hidden="true"
              />
              <h2
                id="language-settings-title"
                className="font-serif text-lg font-semibold"
              >
                Reading languages
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
              English is always included. Select at least {MIN_SELECTED_LANGUAGES}{' '}
              additional languages to show in your quick switcher and read translated news.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close language settings"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#5C574F] transition-colors hover:bg-[#ECE7DD] hover:text-[#181613] focus-visible:outline-2 focus-visible:outline-[#B43B1B] dark:text-[#A59F95] dark:hover:bg-[#2B2925] dark:hover:text-[#F3F0EA]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Default English Note */}
        <div className="border-b border-[#E6E1D6] px-5 py-3.5 sm:px-6 dark:border-[#2B2925]">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[#756F65] dark:text-[#8E887E]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search languages by name or code (e.g. Hindi, as, Tamil)..."
              aria-label="Search languages"
              className="h-10 w-full rounded-lg border border-[#DFD8CA] bg-white pr-9 pl-9 text-sm text-[#181613] placeholder-[#8A8378] transition-colors focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear language search"
                className="absolute right-2 inline-flex h-7 w-7 items-center justify-center rounded text-[#5C574F] hover:bg-[#F2EFE8] dark:text-[#A59F95] dark:hover:bg-[#2B2925]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mt-2.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
            Default edition: <strong className="font-semibold text-[#181613] dark:text-[#F3F0EA]">English</strong> (always available at <span className="font-mono">/</span>)
          </p>
        </div>

        {/* Language Grid */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {filteredLanguages.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#5C574F] dark:text-[#A59F95]">
              No languages matched &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
              {filteredLanguages.map((lang) => {
                const selected = draft.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleLanguage(lang.code)}
                    className={`flex min-h-[56px] items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] ${
                      selected
                        ? 'border-[#B43B1B] bg-[#B43B1B]/[0.07] text-[#181613] dark:border-[#E05A36] dark:bg-[#E05A36]/[0.14] dark:text-[#F3F0EA]'
                        : 'border-[#E6E1D6] bg-white text-[#181613] hover:border-[#CFC8B8] hover:bg-[#FAF8F3] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34] dark:hover:bg-[#201E1B]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium leading-tight">
                        <span dir={lang.dir}>{lang.nativeName}</span>
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                        {lang.name}{' '}
                        <span className="font-mono uppercase opacity-75">
                          ({lang.code})
                        </span>
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        selected
                          ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                          : 'border-[#D4CEC2] bg-transparent dark:border-[#3E3A34]'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3 stroke-[2.5]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-[#E6E1D6] bg-[#F3EFE6]/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-[#2B2925] dark:bg-[#141312]">
          <p
            aria-live="polite"
            className={`text-xs font-medium ${
              canSave
                ? 'text-[#5C574F] dark:text-[#A59F95]'
                : 'text-[#B43B1B] dark:text-[#E05A36]'
            }`}
          >
            {canSave
              ? `${draft.length} languages selected`
              : `Select ${remainingNeeded} more ${
                  remainingNeeded === 1 ? 'language' : 'languages'
                } (minimum ${MIN_SELECTED_LANGUAGES})`}
          </p>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[#E6E1D6] bg-white px-4 py-2 text-xs font-medium text-[#181613] transition-colors hover:bg-[#ECE7DD] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:bg-[#2B2925]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canSave}
              className="inline-flex min-h-[40px] items-center rounded-lg bg-[#B43B1B] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#993115] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#E05A36] dark:text-[#111110] dark:hover:bg-[#EE6C48]"
            >
              Save languages
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
