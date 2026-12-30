'use client';

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  ArticleEditRow,
  CategoryEditRow,
  EditStatus,
  TranslationEditRow,
  UserRole,
  fetchSubmissionsBundle,
  formatEditorialError,
  getArticleEditEligibility,
  getParticipatingLanguageInfo,
  reviewArticleEdit,
  reviewCategoryEdit,
  reviewTranslationEdit,
} from '@/lib/editorial';
import {formatPublishedDate} from '@/lib/supabase';

interface SubmissionsPanelProps {
  scope: 'mine' | 'queue';
  userId: string;
  role: UserRole;
  schemaReady: boolean;
  refreshKey: number;
  onReviewed?: () => void;
}

type KindFilter = 'all' | 'category' | 'english' | 'translation';

type UnifiedItem =
  | {kind: 'category'; created_at: string; status: EditStatus; row: CategoryEditRow}
  | {kind: 'english'; created_at: string; status: EditStatus; row: ArticleEditRow}
  | {kind: 'translation'; created_at: string; status: EditStatus; row: TranslationEditRow};

export default function SubmissionsPanel({
  scope,
  userId,
  role,
  schemaReady,
  refreshKey,
  onReviewed,
}: SubmissionsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<EditStatus | 'all'>(
    scope === 'queue' ? 'pending' : 'all'
  );
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewingKey, setReviewingKey] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const [bundle, setBundle] = useState<{
    categoryEdits: CategoryEditRow[];
    articleEdits: ArticleEditRow[];
    translationEdits: TranslationEditRow[];
  }>({categoryEdits: [], articleEdits: [], translationEdits: []});

  const load = useCallback(async () => {
    if (!schemaReady) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSubmissionsBundle({
        scope,
        userId,
        statusFilter,
      });
      setBundle(data);
    } catch (err) {
      setError(formatEditorialError(err));
    } finally {
      setLoading(false);
    }
  }, [schemaReady, scope, statusFilter, userId]);

  useEffect(() => {
    if (!schemaReady) {
      return;
    }
    let active = true;
    fetchSubmissionsBundle({
      scope,
      userId,
      statusFilter,
    })
      .then((data) => {
        if (!active) return;
        setBundle(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(formatEditorialError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, schemaReady, scope, statusFilter, userId]);

  const items = useMemo<UnifiedItem[]>(() => {
    const list: UnifiedItem[] = [];
    if (kindFilter === 'all' || kindFilter === 'category') {
      for (const row of bundle.categoryEdits) {
        list.push({kind: 'category', created_at: row.created_at, status: row.status, row});
      }
    }
    if (kindFilter === 'all' || kindFilter === 'english') {
      for (const row of bundle.articleEdits) {
        list.push({kind: 'english', created_at: row.created_at, status: row.status, row});
      }
    }
    if (kindFilter === 'all' || kindFilter === 'translation') {
      for (const row of bundle.translationEdits) {
        list.push({kind: 'translation', created_at: row.created_at, status: row.status, row});
      }
    }
    return list.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [bundle, kindFilter]);

  const handleDecision = async (
    item: UnifiedItem,
    decision: 'approved' | 'rejected'
  ) => {
    const key = `${item.kind}-${item.row.id}`;
    setActionError(null);
    setReviewingKey(key);
    try {
      const reviewNote = notes[key] || '';
      if (item.kind === 'category') {
        await reviewCategoryEdit({editId: item.row.id, decision, reviewNote});
      } else if (item.kind === 'english') {
        await reviewArticleEdit({editId: item.row.id, decision, reviewNote});
      } else {
        await reviewTranslationEdit({editId: item.row.id, decision, reviewNote});
      }
      await load();
      onReviewed?.();
    } catch (err) {
      setActionError(formatEditorialError(err));
    } finally {
      setReviewingKey(null);
    }
  };

  const renderStatusText = (status: EditStatus) => {
    if (status === 'approved') {
      return (
        <span className="font-medium text-emerald-700 dark:text-emerald-400">
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="font-medium text-red-700 dark:text-red-400">
          Rejected
        </span>
      );
    }
    return (
      <span className="font-medium text-amber-700 dark:text-amber-400">
        Pending review
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#ECE7DD]/70 p-1 dark:bg-[#1A1917]">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                statusFilter === status
                  ? 'bg-white text-[#181613] shadow-xs dark:bg-[#2B2925] dark:text-[#F3F0EA]'
                  : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            aria-label="Filter by edit type"
            className="h-9 rounded-lg border border-[#DFD8CA] bg-white px-3 text-xs dark:border-[#2B2925] dark:bg-[#1A1917]"
          >
            <option value="all">All edit types</option>
            <option value="category">Category fixes</option>
            <option value="english">English edits</option>
            <option value="translation">Translations</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            aria-label="Refresh list"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DFD8CA] bg-white text-[#5C574F] hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#A59F95] dark:hover:bg-[#23211E]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 animate-pulse rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]"
            />
          ))}
        </div>
      ) : error ? (
        <p className="rounded-xl border border-[#E6E1D6] bg-white p-6 text-xs text-red-700 dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-red-400">
          {error}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#E6E1D6] bg-white px-6 py-12 text-center dark:border-[#2B2925] dark:bg-[#1A1917]">
          <p className="font-serif text-lg font-medium">
            {scope === 'queue'
              ? 'Moderation queue is clear'
              : 'No submissions yet'}
          </p>
          <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
            {scope === 'queue'
              ? 'No edits match the current filter right now.'
              : 'Category corrections, English edits, and translations you submit will appear here.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#E6E1D6] rounded-xl border border-[#E6E1D6] bg-white dark:divide-[#2B2925] dark:border-[#2B2925] dark:bg-[#1A1917]">
          {items.map((item) => {
            const key = `${item.kind}-${item.row.id}`;
            const eligibility = getArticleEditEligibility(
              role,
              item.row.article?.published_at,
              item.row.article?.created_at
            );
            const busy = reviewingKey === key;

            return (
              <div key={key} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                      {item.kind === 'category'
                        ? 'Category fix'
                        : item.kind === 'english'
                          ? 'English edit'
                          : `${getParticipatingLanguageInfo(item.row.language_code).name} translation`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Article #{item.row.article_id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatPublishedDate(item.created_at)}</span>
                    {scope === 'queue' && item.row.submitter?.display_name && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>By {item.row.submitter.display_name}</span>
                      </>
                    )}
                  </div>
                  {renderStatusText(item.status)}
                </div>

                {item.kind === 'category' && (
                  <div className="mt-3 text-sm">
                    <p className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                      {item.row.article?.title || `Article #${item.row.article_id}`}
                    </p>
                    <p className="mt-1.5 text-xs text-[#5C574F] dark:text-[#A59F95]">
                      {item.row.current_category || 'Uncategorized'} →{' '}
                      <strong className="font-semibold text-[#B43B1B] dark:text-[#E05A36]">
                        {item.row.proposed_category}
                      </strong>
                    </p>
                    {item.row.reason && (
                      <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                        Note: {item.row.reason}
                      </p>
                    )}
                  </div>
                )}

                {item.kind === 'english' && (
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <div className="border-t border-[#E6E1D6] pt-2.5 text-xs dark:border-[#2B2925]">
                      <p className="font-medium text-[#5C574F] dark:text-[#A59F95]">
                        Current English
                      </p>
                      <p className="mt-1 font-medium text-[#181613] dark:text-[#F3F0EA]">
                        {item.row.original_title}
                      </p>
                      <p className="mt-1 leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                        {item.row.original_body}
                      </p>
                    </div>
                    <div className="border-t border-[#B43B1B]/40 pt-2.5 text-xs dark:border-[#E05A36]/50">
                      <p className="font-medium text-[#B43B1B] dark:text-[#E05A36]">
                        Proposed English
                      </p>
                      <p className="mt-1 font-medium text-[#181613] dark:text-[#F3F0EA]">
                        {item.row.proposed_title}
                      </p>
                      <p className="mt-1 leading-relaxed text-[#181613] dark:text-[#F3F0EA]">
                        {item.row.proposed_body}
                      </p>
                      {item.row.proposed_category && (
                        <p className="mt-1 text-[#5C574F] dark:text-[#A59F95]">
                          Category: {item.row.proposed_category}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {item.kind === 'translation' && (
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <div className="border-t border-[#E6E1D6] pt-2.5 text-xs dark:border-[#2B2925]">
                      <p className="font-medium text-[#5C574F] dark:text-[#A59F95]">
                        {item.row.original_title
                          ? 'Current translation'
                          : 'English source'}
                      </p>
                      <p
                        dir={
                          item.row.original_title
                            ? getParticipatingLanguageInfo(item.row.language_code).dir
                            : 'ltr'
                        }
                        className="mt-1 font-medium text-[#181613] dark:text-[#F3F0EA]"
                      >
                        {item.row.original_title || item.row.article?.title}
                      </p>
                      <p
                        dir={
                          item.row.original_body
                            ? getParticipatingLanguageInfo(item.row.language_code).dir
                            : 'ltr'
                        }
                        className="mt-1 leading-relaxed text-[#5C574F] dark:text-[#A59F95]"
                      >
                        {item.row.original_body || item.row.article?.body}
                      </p>
                    </div>
                    <div className="border-t border-[#B43B1B]/40 pt-2.5 text-xs dark:border-[#E05A36]/50">
                      <p className="font-medium text-[#B43B1B] dark:text-[#E05A36]">
                        Proposed{' '}
                        {getParticipatingLanguageInfo(item.row.language_code).name}
                      </p>
                      <p
                        dir={
                          getParticipatingLanguageInfo(item.row.language_code).dir
                        }
                        className="mt-1 font-medium text-[#181613] dark:text-[#F3F0EA]"
                      >
                        {item.row.proposed_title}
                      </p>
                      <p
                        dir={
                          getParticipatingLanguageInfo(item.row.language_code).dir
                        }
                        className="mt-1 leading-relaxed text-[#181613] dark:text-[#F3F0EA]"
                      >
                        {item.row.proposed_body}
                      </p>
                    </div>
                  </div>
                )}

                {item.row.review_note && (
                  <p className="mt-3 text-xs text-[#5C574F] dark:text-[#A59F95]">
                    Reviewer note: {item.row.review_note}
                  </p>
                )}

                {scope === 'queue' && item.status === 'pending' && (
                  <div className="mt-4 flex flex-col gap-2.5 border-t border-[#E6E1D6] pt-3.5 sm:flex-row sm:items-center dark:border-[#2B2925]">
                    {!eligibility.canEdit ? (
                      <p className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {eligibility.reason}
                      </p>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={notes[key] || ''}
                          onChange={(e) =>
                            setNotes((prev) => ({...prev, [key]: e.target.value}))
                          }
                          placeholder="Optional review note..."
                          className="h-9 flex-1 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDecision(item, 'rejected')}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDecision(item, 'approved')}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#181613] px-3.5 py-1.5 text-xs font-medium text-[#F8F6F1] hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110]"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            Approve &amp; publish
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
