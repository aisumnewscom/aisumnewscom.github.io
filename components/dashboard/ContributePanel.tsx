'use client';

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Search,
} from 'lucide-react';
import {DEFAULT_CATEGORIES} from '@/lib/categories';
import {
  ArticleTranslationRow,
  EditorialArticle,
  UserRole,
  directSaveArticle,
  directSaveTranslation,
  fetchArticleTranslationForEdit,
  fetchDashboardArticleById,
  fetchDashboardArticles,
  formatEditorialError,
  formatRelativeAge,
  getArticleEditEligibility,
  getParticipatingLanguageInfo,
  submitArticleEdit,
  submitCategoryEdit,
  submitTranslationEdit,
} from '@/lib/editorial';
import {formatPublishedDate} from '@/lib/supabase';

export type ContributeMode = 'category' | 'english' | 'translation';

interface ContributePanelProps {
  role: UserRole;
  participatingLanguages: string[];
  moderatedLanguages: string[];
  schemaReady: boolean;
  initialArticleId?: number | null;
  initialMode?: ContributeMode;
  initialLanguage?: string | null;
  onSubmitted?: () => void;
}

export default function ContributePanel({
  role,
  participatingLanguages,
  moderatedLanguages,
  schemaReady,
  initialArticleId = null,
  initialMode = 'category',
  initialLanguage = null,
  onSubmitted,
}: ContributePanelProps) {
  const [articles, setArticles] = useState<EditorialArticle[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [selectedId, setSelectedId] = useState<number | null>(initialArticleId);
  const [selectedArticle, setSelectedArticle] =
    useState<EditorialArticle | null>(null);
  const [loadingSelected, setLoadingSelected] = useState(false);

  const [mode, setMode] = useState<ContributeMode>(initialMode);

  // Category form
  const [proposedCategory, setProposedCategory] = useState('');
  const [categoryReason, setCategoryReason] = useState('');

  // English edit form
  const [engTitle, setEngTitle] = useState('');
  const [engBody, setEngBody] = useState('');
  const [engCategory, setEngCategory] = useState('');
  const [engNote, setEngNote] = useState('');

  // Translation edit form
  const nonEnglishOptions = useMemo(() => {
    const merged = new Set<string>();
    for (const code of participatingLanguages) {
      if (code && code !== 'en') merged.add(code);
    }
    if (role === 'moderator' || role === 'super_admin') {
      for (const code of moderatedLanguages) {
        if (code && code !== 'en') merged.add(code);
      }
    }
    return Array.from(merged);
  }, [moderatedLanguages, participatingLanguages, role]);

  const [selectedTargetLang, setTargetLang] = useState<string>(
    initialLanguage && initialLanguage !== 'en' ? initialLanguage : ''
  );
  const targetLang = selectedTargetLang || nonEnglishOptions[0] || '';
  const [existingTranslation, setExistingTranslation] =
    useState<ArticleTranslationRow | null>(null);
  const [loadingTranslation, setLoadingTranslation] = useState(false);
  const [trTitle, setTrTitle] = useState('');
  const [trBody, setTrBody] = useState('');
  const [trNote, setTrNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadArticles = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetchDashboardArticles({
        search,
        category: categoryFilter,
        limit: 40,
      });
      setArticles(res.articles);
      if (!selectedId && !initialArticleId && res.articles.length > 0) {
        setSelectedId(res.articles[0].id);
      }
    } catch (err) {
      setListError(formatEditorialError(err));
    } finally {
      setLoadingList(false);
    }
  }, [categoryFilter, initialArticleId, search, selectedId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadArticles();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadArticles]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    let active = true;
    const loadDetail = async () => {
      setLoadingSelected(true);
      setFeedback(null);
      try {
        const res = await fetchDashboardArticleById(selectedId);
        if (!active) return;
        setSelectedArticle(res.article);
        if (res.article) {
          setProposedCategory(res.article.category || DEFAULT_CATEGORIES[0]);
          setEngTitle(res.article.title || '');
          setEngBody(res.article.body || '');
          setEngCategory(res.article.category || DEFAULT_CATEGORIES[0]);
          setCategoryReason('');
          setEngNote('');
        }
      } catch (err) {
        if (!active) return;
        setFeedback({type: 'error', text: formatEditorialError(err)});
      } finally {
        if (active) setLoadingSelected(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    if (mode !== 'translation' || !selectedArticle || !targetLang) {
      return;
    }
    let active = true;
    const loadTr = async () => {
      setLoadingTranslation(true);
      try {
        const tr = await fetchArticleTranslationForEdit(
          selectedArticle.id,
          targetLang
        );
        if (!active) return;
        setExistingTranslation(tr);
        setTrTitle(tr?.title || '');
        setTrBody(tr?.body || '');
        setTrNote('');
      } catch {
        if (!active) return;
        setExistingTranslation(null);
      } finally {
        if (active) setLoadingTranslation(false);
      }
    };
    void loadTr();
    return () => {
      active = false;
    };
  }, [mode, selectedArticle, targetLang]);

  const eligibility = selectedArticle
    ? getArticleEditEligibility(
        role,
        selectedArticle.published_at,
        selectedArticle.created_at
      )
    : null;

  const isPrivileged = role === 'moderator' || role === 'super_admin';
  const targetLangInfo = targetLang
    ? getParticipatingLanguageInfo(targetLang)
    : null;

  const canDirectSaveTranslation =
    role === 'super_admin' ||
    (role === 'moderator' &&
      (moderatedLanguages.length === 0 ||
        moderatedLanguages.includes(targetLang)));

  const handleSubmitCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedArticle || !eligibility?.canEdit) return;
    setFeedback(null);
    setSaving(true);
    try {
      await submitCategoryEdit({
        articleId: selectedArticle.id,
        proposedCategory,
        reason: categoryReason,
      });
      setCategoryReason('');
      setFeedback({
        type: 'success',
        text: 'Category suggestion submitted for moderator review.',
      });
      onSubmitted?.();
    } catch (err) {
      setFeedback({type: 'error', text: formatEditorialError(err)});
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEnglish = async (direct: boolean) => {
    if (!selectedArticle || !eligibility?.canEdit) return;
    if (!engTitle.trim() || !engBody.trim()) {
      setFeedback({
        type: 'error',
        text: 'Headline and summary body are required.',
      });
      return;
    }
    setFeedback(null);
    setSaving(true);
    try {
      if (direct && isPrivileged) {
        await directSaveArticle({
          articleId: selectedArticle.id,
          title: engTitle,
          body: engBody,
          category: engCategory || selectedArticle.category,
          note: engNote,
        });
        setSelectedArticle({
          ...selectedArticle,
          title: engTitle.trim(),
          body: engBody.trim(),
          category: engCategory || selectedArticle.category,
        });
        setFeedback({
          type: 'success',
          text: 'English article updated and live.',
        });
      } else {
        await submitArticleEdit({
          articleId: selectedArticle.id,
          proposedTitle: engTitle,
          proposedBody: engBody,
          proposedCategory: engCategory || null,
          editNote: engNote,
        });
        setFeedback({
          type: 'success',
          text: 'English edit sent to moderators for review before publishing.',
        });
      }
      setEngNote('');
      onSubmitted?.();
      void loadArticles();
    } catch (err) {
      setFeedback({type: 'error', text: formatEditorialError(err)});
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTranslation = async (direct: boolean) => {
    if (!selectedArticle || !eligibility?.canEdit || !targetLangInfo) return;
    if (!trTitle.trim() || !trBody.trim()) {
      setFeedback({
        type: 'error',
        text: 'Translated headline and summary body are required.',
      });
      return;
    }
    setFeedback(null);
    setSaving(true);
    try {
      if (direct && canDirectSaveTranslation) {
        const updated = await directSaveTranslation({
          articleId: selectedArticle.id,
          languageCode: targetLangInfo.code,
          languageName: targetLangInfo.name,
          title: trTitle,
          body: trBody,
          note: trNote,
        });
        if (updated) {
          setExistingTranslation(updated as ArticleTranslationRow);
        }
        setFeedback({
          type: 'success',
          text: `${targetLangInfo.name} translation saved and live.`,
        });
      } else {
        await submitTranslationEdit({
          articleId: selectedArticle.id,
          languageCode: targetLangInfo.code,
          languageName: targetLangInfo.name,
          proposedTitle: trTitle,
          proposedBody: trBody,
          editNote: trNote,
        });
        setFeedback({
          type: 'success',
          text: `${targetLangInfo.name} translation sent to the language moderator for review.`,
        });
      }
      setTrNote('');
      onSubmitted?.();
    } catch (err) {
      setFeedback({type: 'error', text: formatEditorialError(err)});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left column: Article queue */}
      <div className="lg:col-span-5">
        <div className="rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]">
          <div className="space-y-2.5 border-b border-[#E6E1D6] p-4 dark:border-[#2B2925]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#756F65] dark:text-[#8E887E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search headline or article ID..."
                className="h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] pl-9 pr-3 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter articles by category"
              className="h-9 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs text-[#181613] focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA]"
            >
              <option value="all">All categories</option>
              {DEFAULT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-[620px] divide-y divide-[#E6E1D6] overflow-y-auto dark:divide-[#2B2925]">
            {loadingList ? (
              <div className="space-y-3 p-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-14 animate-pulse rounded bg-[#F3EFE6] dark:bg-[#23211E]"
                  />
                ))}
              </div>
            ) : listError ? (
              <p className="p-5 text-xs text-red-700 dark:text-red-400">
                {listError}
              </p>
            ) : articles.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#5C574F] dark:text-[#A59F95]">
                No articles match your search.
              </p>
            ) : (
              articles.map((article) => {
                const status = getArticleEditEligibility(
                  role,
                  article.published_at,
                  article.created_at
                );
                const selected = article.id === selectedId;
                return (
                  <button
                    key={article.id}
                    type="button"
                    onClick={() => setSelectedId(article.id)}
                    className={`block w-full px-4 py-3.5 text-left transition-colors ${
                      selected
                        ? 'bg-[#B43B1B]/[0.08] dark:bg-[#E05A36]/[0.14]'
                        : 'hover:bg-[#FAF8F4] dark:hover:bg-[#23211E]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                      <span className="truncate">
                        #{article.id} · {article.category || 'Uncategorized'}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                        {!status.canEdit && (
                          <Lock className="h-3 w-3 text-[#8A8378]" aria-hidden="true" />
                        )}
                        {formatRelativeAge(status.ageDays)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-[#181613] dark:text-[#F3F0EA]">
                      {article.title}
                    </p>
                    {article.is_published === false && (
                      <p className="mt-1 text-[11px] font-medium text-red-700 dark:text-red-400">
                        Unpublished
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right column: Editor */}
      <div className="lg:col-span-7">
        <div className="rounded-xl border border-[#E6E1D6] bg-white p-5 sm:p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
          {loadingSelected ? (
            <div className="space-y-4">
              <div className="h-6 w-2/3 animate-pulse rounded bg-[#F3EFE6] dark:bg-[#23211E]" />
              <div className="h-40 animate-pulse rounded bg-[#F3EFE6] dark:bg-[#23211E]" />
            </div>
          ) : !selectedArticle ? (
            <div className="py-16 text-center">
              <p className="font-serif text-lg font-medium">
                Select an article to begin
              </p>
              <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                Pick any story on the left to fix its category, refine the
                English summary, or submit a translation.
              </p>
            </div>
          ) : (
            <>
              <div className="border-b border-[#E6E1D6] pb-4 dark:border-[#2B2925]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  <span className="tabular-nums">Article #{selectedArticle.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatPublishedDate(
                      selectedArticle.published_at || selectedArticle.created_at
                    )}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {eligibility ? formatRelativeAge(eligibility.ageDays) : ''}
                  </span>
                  {selectedArticle.is_published === false && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-red-700 dark:text-red-400">
                        Unpublished
                      </span>
                    </>
                  )}
                </div>
                <h2 className="mt-2 font-serif text-xl font-semibold leading-snug text-[#181613] dark:text-[#F3F0EA]">
                  {selectedArticle.title}
                </h2>
              </div>

              {eligibility && !eligibility.canEdit && (
                <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{eligibility.reason}</span>
                </div>
              )}

              {/* Task switcher */}
              <div
                role="tablist"
                aria-label="Contribution type"
                className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-[#F3EFE6] p-1 dark:bg-[#111110]"
              >
                {(
                  [
                    {id: 'category', label: 'Categorize'},
                    {id: 'english', label: 'Edit English'},
                    {id: 'translation', label: 'Translate'},
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={mode === item.id}
                    onClick={() => {
                      setMode(item.id);
                      setFeedback(null);
                    }}
                    className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      mode === item.id
                        ? 'bg-white text-[#181613] shadow-xs dark:bg-[#23211E] dark:text-[#F3F0EA]'
                        : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {mode === 'category' && (
                <form onSubmit={handleSubmitCategory} className="mt-5 space-y-4">
                  <p className="text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                    Current category:{' '}
                    <strong className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                      {selectedArticle.category || 'Uncategorized'}
                    </strong>
                    . Corrections go to a moderator before updating the live feed.
                  </p>

                  <div>
                    <label
                      htmlFor="cat-proposed"
                      className="block text-xs font-medium"
                    >
                      Proposed category
                    </label>
                    <select
                      id="cat-proposed"
                      disabled={!eligibility?.canEdit || !schemaReady}
                      value={proposedCategory}
                      onChange={(e) => setProposedCategory(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                    >
                      {DEFAULT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cat-reason"
                      className="block text-xs font-medium"
                    >
                      Reason (optional)
                    </label>
                    <textarea
                      id="cat-reason"
                      rows={2}
                      disabled={!eligibility?.canEdit || !schemaReady}
                      value={categoryReason}
                      onChange={(e) => setCategoryReason(e.target.value)}
                      placeholder="Briefly explain why this category fits better"
                      className="mt-1.5 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-2 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!eligibility?.canEdit || saving || !schemaReady}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#993115] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#E05A36] dark:text-[#111110]"
                    >
                      {saving && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Submit category edit
                    </button>
                  </div>
                </form>
              )}

              {mode === 'english' && (
                <div className="mt-5 space-y-4">
                  <p className="text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                    {isPrivileged
                      ? 'Submit for review or save directly to update the live English summary.'
                      : 'Your English edit will be sent to a moderator for review before appearing live.'}
                  </p>

                  <div>
                    <label
                      htmlFor="eng-title"
                      className="block text-xs font-medium"
                    >
                      Headline
                    </label>
                    <input
                      id="eng-title"
                      type="text"
                      disabled={!eligibility?.canEdit || !schemaReady}
                      value={engTitle}
                      onChange={(e) => setEngTitle(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="eng-body"
                      className="block text-xs font-medium"
                    >
                      Generated summary
                    </label>
                    <textarea
                      id="eng-body"
                      rows={6}
                      disabled={!eligibility?.canEdit || !schemaReady}
                      value={engBody}
                      onChange={(e) => setEngBody(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-2 text-sm leading-relaxed disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="eng-category"
                        className="block text-xs font-medium"
                      >
                        Category
                      </label>
                      <select
                        id="eng-category"
                        disabled={!eligibility?.canEdit || !schemaReady}
                        value={engCategory}
                        onChange={(e) => setEngCategory(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                      >
                        {DEFAULT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="eng-note"
                        className="block text-xs font-medium"
                      >
                        Edit note (optional)
                      </label>
                      <input
                        id="eng-note"
                        type="text"
                        disabled={!eligibility?.canEdit || !schemaReady}
                        value={engNote}
                        onChange={(e) => setEngNote(e.target.value)}
                        placeholder="What did you fix or clarify?"
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2">
                    {isPrivileged && (
                      <button
                        type="button"
                        disabled={!eligibility?.canEdit || saving || !schemaReady}
                        onClick={() => void handleSaveEnglish(true)}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E6E1D6] bg-white px-4 py-2 text-xs font-medium text-[#181613] hover:bg-[#F3EFE6] disabled:opacity-50 dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                      >
                        Save directly
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!eligibility?.canEdit || saving || !schemaReady}
                      onClick={() => void handleSaveEnglish(false)}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#993115] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#E05A36] dark:text-[#111110]"
                    >
                      {saving && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Send for review
                    </button>
                  </div>
                </div>
              )}

              {mode === 'translation' && (
                <div className="mt-5 space-y-4">
                  {nonEnglishOptions.length === 0 ? (
                    <div className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-5 text-xs leading-relaxed text-[#5C574F] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#A59F95]">
                      You only have English selected in your participating
                      languages. Add up to 4 additional languages in{' '}
                      <Link
                        href="/account"
                        className="font-medium text-[#B43B1B] underline underline-offset-2 dark:text-[#E05A36]"
                      >
                        Account Settings
                      </Link>{' '}
                      to translate articles.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                        <div className="w-full sm:w-64">
                          <label
                            htmlFor="tr-lang"
                            className="block text-xs font-medium"
                          >
                            Target language
                          </label>
                          <select
                            id="tr-lang"
                            value={targetLang}
                            onChange={(e) => setTargetLang(e.target.value)}
                            className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm dark:border-[#2B2925] dark:bg-[#111110]"
                          >
                            {nonEnglishOptions.map((code) => {
                              const info = getParticipatingLanguageInfo(code);
                              return (
                                <option key={code} value={code}>
                                  {info.name} ({info.nativeName})
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                          {existingTranslation
                            ? 'Editing existing translation'
                            : 'No translation yet — propose one'}
                        </p>
                      </div>

                      {/* English Reference */}
                      <div className="border-y border-[#E6E1D6] py-3 text-xs text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                        <p className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                          English reference
                        </p>
                        <p className="mt-1 font-medium">{selectedArticle.title}</p>
                        <p className="mt-1 leading-relaxed">{selectedArticle.body}</p>
                      </div>

                      {loadingTranslation ? (
                        <div className="h-32 animate-pulse rounded bg-[#F3EFE6] dark:bg-[#23211E]" />
                      ) : (
                        <>
                          <div>
                            <label
                              htmlFor="tr-title"
                              className="block text-xs font-medium"
                            >
                              {targetLangInfo?.name} headline
                            </label>
                            <input
                              id="tr-title"
                              type="text"
                              dir={targetLangInfo?.dir || 'ltr'}
                              disabled={!eligibility?.canEdit || !schemaReady}
                              value={trTitle}
                              onChange={(e) => setTrTitle(e.target.value)}
                              className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="tr-body"
                              className="block text-xs font-medium"
                            >
                              {targetLangInfo?.name} summary
                            </label>
                            <textarea
                              id="tr-body"
                              rows={6}
                              dir={targetLangInfo?.dir || 'ltr'}
                              disabled={!eligibility?.canEdit || !schemaReady}
                              value={trBody}
                              onChange={(e) => setTrBody(e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-2 text-sm leading-relaxed disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="tr-note"
                              className="block text-xs font-medium"
                            >
                              Translator note (optional)
                            </label>
                            <input
                              id="tr-note"
                              type="text"
                              disabled={!eligibility?.canEdit || !schemaReady}
                              value={trNote}
                              onChange={(e) => setTrNote(e.target.value)}
                              placeholder="Clarify phrasing or terminology"
                              className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm disabled:opacity-60 dark:border-[#2B2925] dark:bg-[#111110]"
                            />
                          </div>

                          <div className="flex flex-wrap justify-end gap-2">
                            {isPrivileged && canDirectSaveTranslation && (
                              <button
                                type="button"
                                disabled={!eligibility?.canEdit || saving || !schemaReady}
                                onClick={() => void handleSaveTranslation(true)}
                                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E6E1D6] bg-white px-4 py-2 text-xs font-medium text-[#181613] hover:bg-[#F3EFE6] disabled:opacity-50 dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                              >
                                Save directly
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!eligibility?.canEdit || saving || !schemaReady}
                              onClick={() => void handleSaveTranslation(false)}
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#993115] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#E05A36] dark:text-[#111110]"
                            >
                              {saving && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              )}
                              Send translation for review
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}

              {feedback && (
                <div
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`mt-5 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                    feedback.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
