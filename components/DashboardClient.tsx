'use client';

import React, {useEffect, useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Megaphone,
  Settings,
  Wallet,
} from 'lucide-react';
import Header from './Header';
import LowBalanceNotificationBanner from './LowBalanceNotificationBanner';
import {useAuth} from './AuthProvider';
import ContributePanel, {ContributeMode} from './dashboard/ContributePanel';
import SubmissionsPanel from './dashboard/SubmissionsPanel';
import AdminControlsPanel from './dashboard/AdminControlsPanel';
import {
  MAX_PARTICIPATING_LANGUAGES,
  fetchSubmissionsBundle,
  getEditWindowLabel,
  getParticipatingLanguageInfo,
  getRoleLabel,
} from '@/lib/editorial';

type DashboardTab = 'contribute' | 'submissions' | 'queue' | 'ads' | 'admin';

export default function DashboardClient() {
  const searchParams = useSearchParams();
  const {
    user,
    profile,
    role,
    participatingLanguages,
    moderatedLanguages,
    loading,
    schemaReady,
    schemaNotice,
  } = useAuth();

  const rawArticle = searchParams.get('article');
  const parsedArticleId = rawArticle && Number(rawArticle) > 0 ? Number(rawArticle) : null;
  const rawMode = searchParams.get('mode');
  const initialMode: ContributeMode =
    rawMode === 'english' || rawMode === 'translation' || rawMode === 'category'
      ? rawMode
      : searchParams.get('lang') && searchParams.get('lang') !== 'en'
        ? 'translation'
        : 'category';
  const initialLang = searchParams.get('lang');

  const [tab, setTab] = useState<DashboardTab>('contribute');
  const [refreshKey, setRefreshKey] = useState(0);
  const [counts, setCounts] = useState<{
    myPending: number;
    myApproved: number;
    queuePending: number;
  }>({myPending: 0, myApproved: 0, queuePending: 0});

  const isModerator = role === 'moderator' || role === 'super_admin';
  const isSuperAdmin = role === 'super_admin';

  useEffect(() => {
    if (!user || !schemaReady) return;
    let active = true;
    const run = async () => {
      try {
        const mine = await fetchSubmissionsBundle({
          scope: 'mine',
          userId: user.id,
          statusFilter: 'all',
        });
        const allMine = [
          ...mine.categoryEdits,
          ...mine.articleEdits,
          ...mine.translationEdits,
        ];
        let queuePending = 0;
        if (isModerator) {
          const q = await fetchSubmissionsBundle({
            scope: 'queue',
            userId: user.id,
            statusFilter: 'pending',
          });
          queuePending =
            q.categoryEdits.length +
            q.articleEdits.length +
            q.translationEdits.length;
        }
        if (active) {
          setCounts({
            myPending: allMine.filter((x) => x.status === 'pending').length,
            myApproved: allMine.filter((x) => x.status === 'approved').length,
            queuePending,
          });
        }
      } catch {
        // Non-fatal summary count
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [isModerator, refreshKey, schemaReady, user]);

  const handleDataChanged = () => {
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F6F1] text-[#181613] dark:bg-[#111110] dark:text-[#F3F0EA]">
      <Header activeCategory={null} />

      <main className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:px-8">
            <div className="h-9 w-64 animate-pulse rounded bg-[#ECE7DD] dark:bg-[#23211E]" />
            <div className="mt-6 h-80 animate-pulse rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]" />
          </div>
        ) : !user ? (
          <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
            <p className="text-xs font-medium text-[#B43B1B] dark:text-[#E05A36]">
              Contributor Dashboard
            </p>
            <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#181613] [text-wrap:balance] dark:text-[#F3F0EA]">
              Sign in to participate in editing
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
              Browsing news is always open without an account. Sign in or
              register to categorize stories, refine English summaries, or
              translate news in up to 5 languages.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/account"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
              >
                Sign in or create account
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-[42px] items-center rounded-lg border border-[#E6E1D6] bg-white px-5 py-2.5 text-xs font-medium text-[#181613] hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
              >
                Back to news feed
              </Link>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
            {/* Header & Context */}
            <div className="flex flex-col gap-4 border-b border-[#E6E1D6] pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-[#2B2925]">
              <div className="min-w-0">
                <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#181613] dark:text-[#F3F0EA]">
                  Editorial Dashboard
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  <span className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                    {profile?.display_name || user.email}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{getRoleLabel(role)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Edit window: {getEditWindowLabel(role)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {participatingLanguages
                      .map((c) => getParticipatingLanguageInfo(c).name)
                      .join(', ')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href="/wallet"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  Wallet
                </Link>
                <Link
                  href="/advertising"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                >
                  <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Advertising
                </Link>
                <Link
                  href="/account"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  Account Settings
                </Link>
              </div>
            </div>

            {schemaReady && (
              <LowBalanceNotificationBanner
                userId={user.id}
                className="mt-5"
              />
            )}

            {!schemaReady && schemaNotice && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{schemaNotice}</span>
              </div>
            )}

            {/* Flat hairline overview strip */}
            <div className="mt-6 grid grid-cols-2 divide-y divide-[#E6E1D6] border-b border-[#E6E1D6] pb-6 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#2B2925] dark:border-[#2B2925]">
              <div className="py-2 sm:pr-6 sm:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Edit window
                </p>
                <p className="mt-1 font-serif text-lg font-semibold">
                  {role === 'super_admin'
                    ? 'Any age'
                    : role === 'moderator'
                      ? '30 days'
                      : '7 days'}
                </p>
              </div>
              <div className="py-2 sm:px-6 sm:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Participating languages
                </p>
                <p className="mt-1 font-serif text-lg font-semibold tabular-nums">
                  {participatingLanguages.length} / {MAX_PARTICIPATING_LANGUAGES}
                </p>
              </div>
              <div className="py-2 sm:px-6 sm:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  My pending / approved
                </p>
                <p className="mt-1 font-serif text-lg font-semibold tabular-nums">
                  {counts.myPending} / {counts.myApproved}
                </p>
              </div>
              <div className="py-2 sm:pl-6 sm:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  {isModerator ? 'Awaiting review' : 'Account role'}
                </p>
                <p className="mt-1 font-serif text-lg font-semibold tabular-nums">
                  {isModerator ? counts.queuePending : getRoleLabel(role)}
                </p>
              </div>
            </div>

            {/* Primary dashboard tabs */}
            <div
              role="tablist"
              aria-label="Dashboard sections"
              className="mt-6 flex gap-1 overflow-x-auto border-b border-[#E6E1D6] pb-3 dark:border-[#2B2925]"
            >
              {(
                [
                  {id: 'contribute', label: 'Contribute', show: true},
                  {id: 'submissions', label: 'My Submissions', show: true},
                  {
                    id: 'queue',
                    label: `Moderation Queue${counts.queuePending > 0 ? ` (${counts.queuePending})` : ''}`,
                    show: isModerator,
                  },
                  {
                    id: 'ads',
                    label: 'Ads & Businesses',
                    show: isModerator && !isSuperAdmin,
                  },
                  {id: 'admin', label: 'Admin Controls', show: isSuperAdmin},
                ] as const
              )
                .filter((item) => item.show)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={`min-h-[38px] rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      tab === item.id
                        ? 'bg-[#181613] text-[#F8F6F1] dark:bg-[#F3F0EA] dark:text-[#111110]'
                        : 'text-[#5C574F] hover:bg-[#ECE7DD] hover:text-[#181613] dark:text-[#A59F95] dark:hover:bg-[#23211E] dark:hover:text-[#F3F0EA]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
            </div>

            <div className="mt-6">
              {tab === 'contribute' && (
                <ContributePanel
                  role={role}
                  participatingLanguages={participatingLanguages}
                  moderatedLanguages={moderatedLanguages}
                  schemaReady={schemaReady}
                  initialArticleId={parsedArticleId}
                  initialMode={initialMode}
                  initialLanguage={initialLang}
                  onSubmitted={handleDataChanged}
                />
              )}

              {tab === 'submissions' && (
                <SubmissionsPanel
                  scope="mine"
                  userId={user.id}
                  role={role}
                  schemaReady={schemaReady}
                  refreshKey={refreshKey}
                />
              )}

              {tab === 'queue' && isModerator && (
                <SubmissionsPanel
                  scope="queue"
                  userId={user.id}
                  role={role}
                  schemaReady={schemaReady}
                  refreshKey={refreshKey}
                  onReviewed={handleDataChanged}
                />
              )}

              {tab === 'ads' && isModerator && !isSuperAdmin && (
                <AdminControlsPanel
                  schemaReady={schemaReady}
                  isSuperAdmin={false}
                />
              )}

              {tab === 'admin' && isSuperAdmin && (
                <AdminControlsPanel
                  schemaReady={schemaReady}
                  isSuperAdmin={true}
                />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
