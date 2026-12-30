'use client';

import React, {useCallback, useEffect, useState} from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  AdminProfileRow,
  EditorialArticle,
  ModerationLogRow,
  UserRole,
  fetchAllProfilesForAdmin,
  fetchDashboardArticles,
  fetchModerationLogs,
  formatEditorialError,
  formatRelativeAge,
  getArticleAgeDays,
  setArticlePublished,
  updateUserRoleAdmin,
} from '@/lib/editorial';
import {
  BusinessProfileRow,
  InbriefAdRow,
  WalletTopupRow,
  adminReviewAd,
  adminReviewBusiness,
  adminReviewTopup,
  fetchAdminAdsAndFinance,
  formatInrFromPaise,
  formatWalletAdError,
  getAdFormatLabel,
} from '@/lib/wallet-ads';
import {SUPPORTED_LANGUAGES} from '@/lib/languages';
import {formatPublishedDate} from '@/lib/supabase';

interface AdminControlsPanelProps {
  schemaReady: boolean;
  isSuperAdmin?: boolean;
}

type AdminSection =
  | 'articles'
  | 'users'
  | 'ads'
  | 'businesses'
  | 'topups'
  | 'logs';

export default function AdminControlsPanel({
  schemaReady,
  isSuperAdmin = true,
}: AdminControlsPanelProps) {
  const [section, setSection] = useState<AdminSection>(
    isSuperAdmin ? 'articles' : 'ads'
  );

  // Article publish / unpublish
  const [articleSearch, setArticleSearch] = useState('');
  const [pubFilter, setPubFilter] = useState<'all' | 'published' | 'unpublished'>(
    'all'
  );
  const [articles, setArticles] = useState<EditorialArticle[]>([]);
  const [hasPublishCol, setHasPublishCol] = useState(true);
  const [loadingArticles, setLoadingArticles] = useState(true);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [busyArticleId, setBusyArticleId] = useState<number | null>(null);

  // User role management
  const [profiles, setProfiles] = useState<AdminProfileRow[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, UserRole>>({});
  const [modLangDrafts, setModLangDrafts] = useState<Record<string, string[]>>(
    {}
  );
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Ads, business verification & top-ups
  const [ads, setAds] = useState<InbriefAdRow[]>([]);
  const [businesses, setBusinesses] = useState<BusinessProfileRow[]>([]);
  const [topups, setTopups] = useState<WalletTopupRow[]>([]);
  const [loadingFinance, setLoadingFinance] = useState(false);
  const [adNotes, setAdNotes] = useState<Record<number, string>>({});
  const [bizNotes, setBizNotes] = useState<Record<string, string>>({});
  const [topupNotes, setTopupNotes] = useState<Record<number, string>>({});
  const [busyAdId, setBusyAdId] = useState<number | null>(null);
  const [busyBizId, setBusyBizId] = useState<string | null>(null);
  const [busyTopupId, setBusyTopupId] = useState<number | null>(null);

  // Audit logs
  const [logs, setLogs] = useState<ModerationLogRow[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadArticles = useCallback(async () => {
    setLoadingArticles(true);
    try {
      const res = await fetchDashboardArticles({
        search: articleSearch,
        publishedFilter: pubFilter,
        limit: 40,
      });
      setArticles(res.articles);
      setHasPublishCol(res.hasPublishColumn);
    } catch (err) {
      setNotice({type: 'error', text: formatEditorialError(err)});
    } finally {
      setLoadingArticles(false);
    }
  }, [articleSearch, pubFilter]);

  const loadProfiles = useCallback(async () => {
    if (!schemaReady) return;
    setLoadingProfiles(true);
    try {
      const list = await fetchAllProfilesForAdmin();
      setProfiles(list);
      const nextRoles: Record<string, UserRole> = {};
      const nextModLangs: Record<string, string[]> = {};
      for (const p of list) {
        nextRoles[p.id] = p.role;
        nextModLangs[p.id] = (p.languages || [])
          .filter((l) => l.can_moderate)
          .map((l) => l.language_code);
      }
      setRoleDrafts(nextRoles);
      setModLangDrafts(nextModLangs);
    } catch (err) {
      setNotice({type: 'error', text: formatEditorialError(err)});
    } finally {
      setLoadingProfiles(false);
    }
  }, [schemaReady]);

  const refreshFinance = useCallback(async () => {
    if (!schemaReady) return;
    setLoadingFinance(true);
    try {
      const data = await fetchAdminAdsAndFinance();
      setAds(data.ads);
      setBusinesses(data.businesses);
      setTopups(data.topups);
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setLoadingFinance(false);
    }
  }, [schemaReady]);

  useEffect(() => {
    if (section === 'articles') {
      const t = setTimeout(() => void loadArticles(), 200);
      return () => clearTimeout(t);
    }
    if (!schemaReady) return;
    let active = true;
    if (section === 'users') {
      fetchAllProfilesForAdmin()
        .then((list) => {
          if (!active) return;
          setProfiles(list);
          const nextRoles: Record<string, UserRole> = {};
          const nextModLangs: Record<string, string[]> = {};
          for (const p of list) {
            nextRoles[p.id] = p.role;
            nextModLangs[p.id] = (p.languages || [])
              .filter((l) => l.can_moderate)
              .map((l) => l.language_code);
          }
          setRoleDrafts(nextRoles);
          setModLangDrafts(nextModLangs);
        })
        .catch((err) => {
          if (!active) return;
          setNotice({type: 'error', text: formatEditorialError(err)});
        })
        .finally(() => {
          if (active) setLoadingProfiles(false);
        });
    }
    if (section === 'ads' || section === 'businesses' || section === 'topups') {
      fetchAdminAdsAndFinance()
        .then((data) => {
          if (!active) return;
          setAds(data.ads);
          setBusinesses(data.businesses);
          setTopups(data.topups);
        })
        .catch((err) => {
          if (!active) return;
          setNotice({type: 'error', text: formatWalletAdError(err)});
        })
        .finally(() => {
          if (active) setLoadingFinance(false);
        });
    }
    if (section === 'logs') {
      fetchModerationLogs(60)
        .then((data) => {
          if (active) setLogs(data);
        })
        .catch((err) => {
          if (active) setNotice({type: 'error', text: formatEditorialError(err)});
        })
        .finally(() => {
          if (active) setLoadingLogs(false);
        });
    }
    return () => {
      active = false;
    };
  }, [loadArticles, schemaReady, section]);

  const handleTogglePublish = async (article: EditorialArticle) => {
    setNotice(null);
    setBusyArticleId(article.id);
    const nextPublished = article.is_published === false;
    try {
      await setArticlePublished({
        articleId: article.id,
        isPublished: nextPublished,
        reason: reasons[article.id] || '',
      });
      setArticles((prev) =>
        prev.map((a) =>
          a.id === article.id
            ? {
                ...a,
                is_published: nextPublished,
                unpublish_reason: nextPublished
                  ? null
                  : reasons[article.id] || null,
              }
            : a
        )
      );
      setNotice({
        type: 'success',
        text: nextPublished
          ? `Article #${article.id} republished.`
          : `Article #${article.id} unpublished from public feeds.`,
      });
    } catch (err) {
      setNotice({type: 'error', text: formatEditorialError(err)});
    } finally {
      setBusyArticleId(null);
    }
  };

  const toggleModLang = (userId: string, code: string) => {
    setModLangDrafts((prev) => {
      const current = prev[userId] || [];
      return {
        ...prev,
        [userId]: current.includes(code)
          ? current.filter((c) => c !== code)
          : [...current, code],
      };
    });
  };

  const handleSaveRole = async (profile: AdminProfileRow) => {
    setNotice(null);
    setBusyUserId(profile.id);
    try {
      const role = roleDrafts[profile.id] || profile.role;
      await updateUserRoleAdmin({
        targetUserId: profile.id,
        role,
        moderatedLanguages:
          role === 'moderator' ? modLangDrafts[profile.id] || [] : [],
      });
      setNotice({
        type: 'success',
        text: `Updated role for ${profile.display_name || profile.email}.`,
      });
      await loadProfiles();
    } catch (err) {
      setNotice({type: 'error', text: formatEditorialError(err)});
    } finally {
      setBusyUserId(null);
    }
  };

  const handleReviewAd = async (
    ad: InbriefAdRow,
    decision: 'approved' | 'rejected' | 'revoked'
  ) => {
    setNotice(null);
    setBusyAdId(ad.id);
    try {
      await adminReviewAd({
        adId: ad.id,
        decision,
        note: adNotes[ad.id] || undefined,
      });
      setNotice({
        type: 'success',
        text: `Advertisement #${ad.id} marked as ${decision}.`,
      });
      await refreshFinance();
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setBusyAdId(null);
    }
  };

  const handleReviewBusiness = async (
    biz: BusinessProfileRow,
    decision: 'verified' | 'rejected'
  ) => {
    setNotice(null);
    setBusyBizId(biz.user_id);
    try {
      await adminReviewBusiness({
        targetUserId: biz.user_id,
        decision,
        note: bizNotes[biz.user_id] || undefined,
      });
      setNotice({
        type: 'success',
        text: `${biz.business_name} marked as ${decision}.`,
      });
      await refreshFinance();
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setBusyBizId(null);
    }
  };

  const handleReviewTopup = async (
    order: WalletTopupRow,
    decision: 'confirmed' | 'rejected'
  ) => {
    setNotice(null);
    setBusyTopupId(order.id);
    try {
      await adminReviewTopup({
        topupId: order.id,
        decision,
        note: topupNotes[order.id] || undefined,
      });
      setNotice({
        type: 'success',
        text:
          decision === 'confirmed'
            ? `Top-up #${order.id} (${formatInrFromPaise(order.amount_paise)}) confirmed and credited.`
            : `Top-up #${order.id} rejected.`,
      });
      await refreshFinance();
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setBusyTopupId(null);
    }
  };

  const sections: Array<{id: AdminSection; label: string; show: boolean}> = [
    {id: 'articles', label: 'Publish & Unpublish', show: isSuperAdmin},
    {id: 'users', label: 'Roles & Moderators', show: isSuperAdmin},
    {id: 'ads', label: 'Ad Approvals & Revoke', show: true},
    {id: 'businesses', label: 'Business Verification', show: true},
    {id: 'topups', label: 'Top-up Approvals', show: isSuperAdmin},
    {id: 'logs', label: 'Activity Log', show: isSuperAdmin},
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#ECE7DD]/70 p-1 dark:bg-[#1A1917] w-fit">
        {sections
          .filter((item) => item.show)
          .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setNotice(null);
              }}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                section === item.id
                  ? 'bg-white text-[#181613] shadow-xs dark:bg-[#2B2925] dark:text-[#F3F0EA]'
                  : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
              }`}
            >
              {item.label}
            </button>
          ))}
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {section === 'articles' && isSuperAdmin && (
        <div className="rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]">
          <div className="flex flex-col gap-3 border-b border-[#E6E1D6] p-4 sm:flex-row dark:border-[#2B2925]">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#756F65]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={articleSearch}
                onChange={(e) => setArticleSearch(e.target.value)}
                placeholder="Search any article (any date) by title or ID..."
                className="h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] pl-9 pr-3 text-sm dark:border-[#2B2925] dark:bg-[#111110]"
              />
            </div>
            <select
              value={pubFilter}
              onChange={(e) =>
                setPubFilter(
                  e.target.value as 'all' | 'published' | 'unpublished'
                )
              }
              disabled={!hasPublishCol}
              className="h-10 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs disabled:opacity-50 dark:border-[#2B2925] dark:bg-[#111110]"
            >
              <option value="all">All statuses</option>
              <option value="published">Published only</option>
              <option value="unpublished">Unpublished only</option>
            </select>
          </div>

          {!hasPublishCol && (
            <p className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              Run supabase/inbrief_auth_and_moderation.sql to add the{' '}
              <code className="font-mono">is_published</code> column for
              unpublishing articles.
            </p>
          )}

          <div className="divide-y divide-[#E6E1D6] dark:divide-[#2B2925]">
            {loadingArticles ? (
              <div className="p-6 text-xs text-[#5C574F]">Loading articles...</div>
            ) : articles.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5C574F]">
                No matching articles.
              </div>
            ) : (
              articles.map((article) => {
                const isUnpublished = article.is_published === false;
                const busy = busyArticleId === article.id;
                return (
                  <div
                    key={article.id}
                    className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                        <span className="tabular-nums">#{article.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{article.category || 'Uncategorized'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatRelativeAge(
                            getArticleAgeDays(
                              article.published_at,
                              article.created_at
                            )
                          )}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            isUnpublished
                              ? 'font-medium text-red-700 dark:text-red-400'
                              : 'font-medium text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {isUnpublished ? 'Unpublished' : 'Published'}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-[#181613] dark:text-[#F3F0EA]">
                        {article.title}
                      </p>
                      {article.unpublish_reason && isUnpublished && (
                        <p className="mt-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                          Reason: {article.unpublish_reason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
                      {!isUnpublished && (
                        <input
                          type="text"
                          value={reasons[article.id] || ''}
                          onChange={(e) =>
                            setReasons((prev) => ({
                              ...prev,
                              [article.id]: e.target.value,
                            }))
                          }
                          placeholder="Unpublish reason (optional)"
                          className="h-9 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs sm:w-52 dark:border-[#2B2925] dark:bg-[#111110]"
                        />
                      )}
                      <button
                        type="button"
                        disabled={!hasPublishCol || busy}
                        onClick={() => void handleTogglePublish(article)}
                        className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                          isUnpublished
                            ? 'bg-[#181613] text-[#F8F6F1] hover:bg-[#322E28] dark:bg-[#F3F0EA] dark:text-[#111110]'
                            : 'border border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                        }`}
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : isUnpublished ? (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {isUnpublished ? 'Republish' : 'Unpublish'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {section === 'users' && isSuperAdmin && (
        <div className="divide-y divide-[#E6E1D6] rounded-xl border border-[#E6E1D6] bg-white dark:divide-[#2B2925] dark:border-[#2B2925] dark:bg-[#1A1917]">
          {loadingProfiles ? (
            <div className="p-6 text-xs text-[#5C574F]">Loading accounts...</div>
          ) : profiles.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C574F]">
              No registered user profiles yet.
            </div>
          ) : (
            profiles.map((p) => {
              const draftRole = roleDrafts[p.id] || p.role;
              const draftMods = modLangDrafts[p.id] || [];
              const busy = busyUserId === p.id;
              return (
                <div key={p.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#181613] dark:text-[#F3F0EA]">
                        {p.display_name || 'Reader'}
                      </p>
                      <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                        {p.email} · Joined {formatPublishedDate(p.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={draftRole}
                        onChange={(e) =>
                          setRoleDrafts((prev) => ({
                            ...prev,
                            [p.id]: e.target.value as UserRole,
                          }))
                        }
                        aria-label={`Role for ${p.display_name || p.email}`}
                        className="h-9 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      >
                        <option value="user">Contributor (user)</option>
                        <option value="moderator">Moderator</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveRole(p)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#181613] px-3.5 py-1.5 text-xs font-medium text-[#F8F6F1] hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110]"
                      >
                        {busy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        Save
                      </button>
                    </div>
                  </div>

                  {draftRole === 'moderator' && (
                    <div className="border-t border-[#E6E1D6] pt-3 dark:border-[#2B2925]">
                      <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                        Assign moderated languages (leave empty to allow the
                        moderator&apos;s participating languages + English):
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {['en', ...SUPPORTED_LANGUAGES.map((l) => l.code)].map(
                          (code) => {
                            const active = draftMods.includes(code);
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => toggleModLang(p.id, code)}
                                className={`rounded border px-2 py-1 text-[11px] font-medium uppercase transition-colors ${
                                  active
                                    ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                                    : 'border-[#E6E1D6] bg-[#FAF8F4] text-[#5C574F] hover:border-[#CFC8B8] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#A59F95]'
                                }`}
                              >
                                {code}
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'ads' && (
        <div className="divide-y divide-[#E6E1D6] rounded-xl border border-[#E6E1D6] bg-white dark:divide-[#2B2925] dark:border-[#2B2925] dark:bg-[#1A1917]">
          {loadingFinance ? (
            <div className="p-6 text-xs text-[#5C574F]">Loading advertisements…</div>
          ) : ads.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C574F]">
              No advertisement cards submitted yet.
            </div>
          ) : (
            ads.map((ad) => {
              const busy = busyAdId === ad.id;
              return (
                <div key={ad.id} className="flex flex-col gap-4 p-4 sm:flex-row">
                  {ad.format === 'text_only' || !ad.image_url ? (
                    <div className="flex h-32 w-24 shrink-0 flex-col items-center justify-center rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-2 text-center dark:border-[#2B2925] dark:bg-[#111110]">
                      <Globe
                        className="h-5 w-5 text-[#B43B1B] dark:text-[#E05A36]"
                        aria-hidden="true"
                      />
                      <span className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-[#857E73] dark:text-[#8E887E]">
                        Text
                      </span>
                    </div>
                  ) : (
                    <img
                      src={ad.image_url}
                      alt={ad.title}
                      referrerPolicy="no-referrer"
                      className="h-32 w-24 shrink-0 rounded-lg border border-[#E6E1D6] object-cover dark:border-[#2B2925]"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                      <span className="tabular-nums">#{ad.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getAdFormatLabel(ad.format)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#181613] capitalize dark:text-[#F3F0EA]">
                        {ad.status.replace(/_/g, ' ')}
                      </span>
                      {ad.auto_approved && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Auto-approved
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {ad.impressions_total} impr. ({ad.impressions_mobile} mob / {ad.impressions_desktop} desk)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {ad.clicks_total} clicks
                        {Number(ad.clicks_invalid || 0) > 0
                          ? ` (${ad.clicks_invalid} filtered)`
                          : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatInrFromPaise(ad.spent_paise)}
                      </span>
                    </div>
                    <p className="font-serif text-base font-semibold">
                      {ad.title}
                    </p>
                    {ad.body && (
                      <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                        {ad.body}
                      </p>
                    )}
                    <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                      Advertiser: {ad.business_name || ad.owner?.display_name || ad.owner?.email || ad.owner_id}
                      {ad.target_url ? ` · Target: ${ad.target_url}` : ''}
                    </p>
                    {(ad.revoke_reason || ad.review_note) && (
                      <p className="text-[11px] text-red-700 dark:text-red-400">
                        Previous note: {ad.revoke_reason || ad.review_note}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={adNotes[ad.id] || ''}
                        onChange={(e) =>
                          setAdNotes((prev) => ({
                            ...prev,
                            [ad.id]: e.target.value,
                          }))
                        }
                        placeholder="Review / revoke reason (optional)"
                        className="h-9 min-w-[200px] flex-1 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                      {ad.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewAd(ad, 'approved')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </button>
                      )}
                      {ad.status === 'pending_review' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewAd(ad, 'rejected')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </button>
                      )}
                      {ad.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewAd(ad, 'revoked')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-400 bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'businesses' && (
        <div className="divide-y divide-[#E6E1D6] rounded-xl border border-[#E6E1D6] bg-white dark:divide-[#2B2925] dark:border-[#2B2925] dark:bg-[#1A1917]">
          {loadingFinance ? (
            <div className="p-6 text-xs text-[#5C574F]">Loading businesses…</div>
          ) : businesses.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C574F]">
              No business verification profiles submitted yet.
            </div>
          ) : (
            businesses.map((biz) => {
              const busy = busyBizId === biz.user_id;
              const docs = Array.isArray(biz.document_urls)
                ? biz.document_urls
                : [];
              return (
                <div key={biz.user_id} className="space-y-2.5 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-serif text-base font-semibold">
                        {biz.business_name}
                      </p>
                      <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                        {biz.owner?.display_name || biz.owner?.email || biz.user_id} ·{' '}
                        <span className="capitalize">{biz.business_type}</span> ·{' '}
                        {biz.gst_number ? `GST: ${biz.gst_number} · ` : ''}
                        {biz.pan_number ? `PAN: ${biz.pan_number} · ` : ''}
                        <span className="font-semibold capitalize text-[#181613] dark:text-[#F3F0EA]">
                          {biz.verification_status}
                        </span>
                      </p>
                    </div>
                  </div>
                  {docs.length > 0 && (
                    <ul className="space-y-1 text-[11px] font-mono text-[#5C574F] dark:text-[#A59F95]">
                      {docs.map((d, idx) => (
                        <li key={`${d}-${idx}`} className="truncate">
                          Doc {idx + 1}: {d}
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={bizNotes[biz.user_id] || ''}
                      onChange={(e) =>
                        setBizNotes((prev) => ({
                          ...prev,
                          [biz.user_id]: e.target.value,
                        }))
                      }
                      placeholder="Verification note / rejection reason"
                      className="h-9 min-w-[200px] flex-1 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                    <button
                      type="button"
                      disabled={busy || docs.length === 0}
                      onClick={() => void handleReviewBusiness(biz, 'verified')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Verify
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewBusiness(biz, 'rejected')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'topups' && isSuperAdmin && (
        <div className="divide-y divide-[#E6E1D6] rounded-xl border border-[#E6E1D6] bg-white dark:divide-[#2B2925] dark:border-[#2B2925] dark:bg-[#1A1917]">
          {loadingFinance ? (
            <div className="p-6 text-xs text-[#5C574F]">Loading top-ups…</div>
          ) : topups.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C574F]">
              No prepaid top-up requests yet.
            </div>
          ) : (
            topups.map((t) => {
              const busy = busyTopupId === t.id;
              return (
                <div
                  key={t.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold tabular-nums">
                      #{t.id} · {formatInrFromPaise(t.amount_paise)}{' '}
                      <span
                        className={`ml-1 text-xs font-medium capitalize ${
                          t.status === 'confirmed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : t.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        ({t.status})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#5C574F] dark:text-[#A59F95]">
                      {t.user?.display_name || t.user?.email || t.user_id} ·{' '}
                      <span className="capitalize">
                        {t.payment_method.replace(/_/g, ' ')}
                      </span>
                      {t.payment_reference ? ` · Ref: ${t.payment_reference}` : ''}
                      {t.note ? ` · ${t.note}` : ''}
                    </p>
                  </div>
                  {t.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        type="text"
                        value={topupNotes[t.id] || ''}
                        onChange={(e) =>
                          setTopupNotes((prev) => ({
                            ...prev,
                            [t.id]: e.target.value,
                          }))
                        }
                        placeholder="Verification note"
                        className="h-9 w-44 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewTopup(t, 'confirmed')}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {busy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        Confirm &amp; Credit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewTopup(t, 'rejected')}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'logs' && isSuperAdmin && (
        <div className="overflow-x-auto rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]">
          {loadingLogs ? (
            <div className="p-6 text-xs text-[#5C574F]">Loading log...</div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C574F]">
              No moderation actions recorded yet.
            </div>
          ) : (
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-[#E6E1D6] text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">Lang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E1D6] dark:divide-[#2B2925]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 tabular-nums text-[#5C574F] dark:text-[#A59F95]">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">
                      {log.actor?.display_name || log.actor?.email || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-medium">
                      {log.action.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {log.target_type} #{log.target_id}
                    </td>
                    <td className="px-4 py-2.5 uppercase text-[#5C574F] dark:text-[#A59F95]">
                      {log.language_code || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
