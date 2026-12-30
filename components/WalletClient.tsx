'use client';

import React, {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Megaphone,
  Settings,
  Users,
} from 'lucide-react';
import Header from './Header';
import LowBalanceNotificationBanner from './LowBalanceNotificationBanner';
import {useAuth} from './AuthProvider';
import {
  MAX_REFERRALS_PER_USER,
  REFERRAL_REWARD_PAISE,
  TOPUP_PRESETS_RUPEES,
  TRANSLATION_REWARD_PAISE,
  ReferralRow,
  WalletRecord,
  WalletTopupRow,
  WalletTransactionRow,
  buildReferralUrl,
  createPrepaidTopupOrder,
  fetchMyWalletBundle,
  formatInrFromPaise,
  formatWalletAdError,
} from '@/lib/wallet-ads';

const TX_LABELS: Record<WalletTransactionRow['tx_type'], string> = {
  translation_reward: 'Translation reward',
  referral_reward: 'Referral bonus',
  topup_credit: 'Prepaid top-up',
  ad_spend: 'Ad spend',
  admin_adjustment: 'Adjustment',
  refund: 'Refund',
};

export default function WalletClient() {
  const {user, profile, loading, refreshAccount} = useAuth();

  const [wallet, setWallet] = useState<WalletRecord | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionRow[]>([]);
  const [topups, setTopups] = useState<WalletTopupRow[]>([]);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [schemaReady, setSchemaReady] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Prepaid top-up form
  const [selectedPreset, setSelectedPreset] = useState<number | 'custom'>(1000);
  const [customRupees, setCustomRupees] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'upi_prepaid' | 'bank_transfer'>('upi_prepaid');
  const [paymentReference, setPaymentReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadWallet = useCallback(async (userId: string) => {
    setFetching(true);
    setFetchError(null);
    try {
      const bundle = await fetchMyWalletBundle(userId);
      setSchemaReady(bundle.schemaReady);
      setWallet(bundle.wallet);
      setTransactions(bundle.transactions);
      setTopups(bundle.topups);
      setReferrals(bundle.referrals);
    } catch (err) {
      setFetchError(formatWalletAdError(err));
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchMyWalletBundle(user.id)
      .then((bundle) => {
        if (!active) return;
        setSchemaReady(bundle.schemaReady);
        setWallet(bundle.wallet);
        setTransactions(bundle.transactions);
        setTopups(bundle.topups);
        setReferrals(bundle.referrals);
        setFetchError(null);
      })
      .catch((err) => {
        if (!active) return;
        setFetchError(formatWalletAdError(err));
      });
    return () => {
      active = false;
    };
  }, [user]);

  const effectiveAmountRupees =
    selectedPreset === 'custom'
      ? Number(customRupees || 0)
      : selectedPreset;

  const referralCode = profile?.referral_code || '';
  const referralCount = profile?.referral_count ?? referrals.length;
  const referralDisabled =
    Boolean(profile?.referral_disabled) || referralCount >= MAX_REFERRALS_PER_USER;
  const referralUrl = buildReferralUrl(referralCode);
  const referralProgressPct = Math.min(
    100,
    Math.round((referralCount / MAX_REFERRALS_PER_USER) * 100)
  );

  const handleCopy = async (text: string, which: 'url' | 'code') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const handleCreateTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setNotice(null);

    if (!Number.isFinite(effectiveAmountRupees) || effectiveAmountRupees < 10) {
      setNotice({
        type: 'error',
        text: 'Enter a prepaid top-up amount of at least ₹10.',
      });
      return;
    }
    if (effectiveAmountRupees > 1000000) {
      setNotice({
        type: 'error',
        text: 'Maximum single top-up request is ₹10,00,000.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const order = await createPrepaidTopupOrder({
        amountRupees: effectiveAmountRupees,
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        note: note.trim() || undefined,
      });
      setTopups((prev) => [order, ...prev]);
      setPaymentReference('');
      setNote('');
      setNotice({
        type: 'success',
        text: `Top-up request #${order.id} for ${formatInrFromPaise(order.amount_paise)} created. Balance is credited once an administrator verifies payment.`,
      });
      void refreshAccount();
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F6F1] text-[#181613] dark:bg-[#111110] dark:text-[#F3F0EA]">
      <Header activeCategory={null} />

      <main className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
            <div className="h-9 w-56 animate-pulse rounded bg-[#ECE7DD] dark:bg-[#23211E]" />
            <div className="mt-6 h-72 animate-pulse rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]" />
          </div>
        ) : !user ? (
          <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
            <p className="text-xs font-medium text-[#B43B1B] dark:text-[#E05A36]">
              Wallet &amp; Incentives
            </p>
            <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight [text-wrap:balance]">
              Sign in to view your wallet and invite link
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
              Earn {formatInrFromPaise(TRANSLATION_REWARD_PAISE)} for each
              approved translation, {formatInrFromPaise(REFERRAL_REWARD_PAISE)}{' '}
              per invited member (up to 1,000), or add prepaid funds to run
              portrait ads on inbrief.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/account"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
              >
                Sign in or create account
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-[42px] items-center rounded-lg border border-[#E6E1D6] bg-white px-5 py-2.5 text-xs font-medium text-[#181613] hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
              >
                Back to news
              </Link>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
            {/* Header */}
            <div className="flex flex-col gap-4 border-b border-[#E6E1D6] pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-[#2B2925]">
              <div className="min-w-0">
                <h1 className="font-serif text-3xl font-semibold tracking-tight">
                  Wallet &amp; Referrals
                </h1>
                <p className="mt-1.5 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  Approved translation reward:{' '}
                  <span className="font-medium text-[#181613] tabular-nums dark:text-[#F3F0EA]">
                    {formatInrFromPaise(TRANSLATION_REWARD_PAISE)}
                  </span>{' '}
                  · Referral onboarding reward:{' '}
                  <span className="font-medium text-[#181613] tabular-nums dark:text-[#F3F0EA]">
                    {formatInrFromPaise(REFERRAL_REWARD_PAISE)}
                  </span>{' '}
                  · Spendable on inbrief ads (₹1.00 / 10 impressions &amp; ₹5.00 / valid click · min ₹100 to create, stops below ₹10)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href="/advertising"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#B43B1B] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
                >
                  <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Advertising Dashboard
                </Link>
                <Link
                  href="/account"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  Account
                </Link>
              </div>
            </div>

            {schemaReady && (
              <LowBalanceNotificationBanner
                userId={user.id}
                balancePaise={wallet?.balance_paise}
                hasAds={Boolean(wallet && wallet.total_spent_paise > 0)}
                hideTopupLink
                className="mt-5"
              />
            )}

            {!schemaReady && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Wallet and referral tables are not created in Supabase yet.
                  Run <code className="font-mono">supabase/inbrief_wallet_and_ads.sql</code>{' '}
                  after <code className="font-mono">supabase/inbrief_auth_and_moderation.sql</code>{' '}
                  in your Supabase SQL Editor.
                </span>
              </div>
            )}

            {fetchError && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{fetchError}</span>
              </div>
            )}

            {/* Flat 4-column overview strip */}
            <div className="mt-6 grid grid-cols-2 divide-y divide-[#E6E1D6] border-b border-[#E6E1D6] pb-6 lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-[#2B2925] dark:border-[#2B2925]">
              <div className="py-2 lg:py-0 lg:pr-6">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Available balance
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-[#181613] dark:text-[#F3F0EA]">
                  {formatInrFromPaise(wallet?.balance_paise)}
                </p>
              </div>
              <div className="py-2 pl-4 lg:px-6 lg:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Earned (translations &amp; referrals)
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatInrFromPaise(wallet?.total_earned_paise)}
                </p>
              </div>
              <div className="py-2 lg:px-6 lg:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Prepaid top-ups
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {formatInrFromPaise(wallet?.total_topup_paise)}
                </p>
              </div>
              <div className="py-2 pl-4 lg:py-0 lg:pl-6">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Total ad spend
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {formatInrFromPaise(wallet?.total_spent_paise)}
                </p>
              </div>
            </div>

            {/* Two-column workspace: Prepaid Top-Up + Referral Invite */}
            <div className="mt-8 grid gap-6 lg:grid-cols-12">
              {/* Prepaid Top-Up Form */}
              <section className="rounded-xl border border-[#E6E1D6] bg-white p-6 lg:col-span-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                <h2 className="font-serif text-xl font-semibold">
                  Prepaid Wallet Top-Up
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                  Select a preset or enter a custom amount to fund advertising
                  on inbrief. Orders are submitted as pending and credited to
                  your wallet after an administrator verifies payment.
                </p>

                <form onSubmit={handleCreateTopup} className="mt-5 space-y-4">
                  <div>
                    <span className="block text-xs font-medium">
                      Top-up amount (INR)
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {TOPUP_PRESETS_RUPEES.map((amount) => {
                        const active = selectedPreset === amount;
                        return (
                          <button
                            key={amount}
                            type="button"
                            onClick={() => setSelectedPreset(amount)}
                            className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-medium tabular-nums transition-colors ${
                              active
                                ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                                : 'border-[#DFD8CA] bg-[#FAF8F4] text-[#181613] hover:border-[#CFC8B8] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA]'
                            }`}
                          >
                            ₹{amount.toLocaleString('en-IN')}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setSelectedPreset('custom')}
                        className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          selectedPreset === 'custom'
                            ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                            : 'border-[#DFD8CA] bg-[#FAF8F4] text-[#181613] hover:border-[#CFC8B8] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA]'
                        }`}
                      >
                        Custom
                      </button>
                    </div>
                  </div>

                  {selectedPreset === 'custom' && (
                    <div>
                      <label
                        htmlFor="wallet-custom-amount"
                        className="block text-xs font-medium"
                      >
                        Custom amount (₹10 – ₹10,00,000)
                      </label>
                      <input
                        id="wallet-custom-amount"
                        type="number"
                        min={10}
                        max={1000000}
                        step="1"
                        required
                        value={customRupees}
                        onChange={(e) => setCustomRupees(e.target.value)}
                        placeholder="e.g. 2500"
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm tabular-nums focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:focus:border-[#E05A36]"
                      />
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="wallet-payment-method"
                        className="block text-xs font-medium"
                      >
                        Payment method
                      </label>
                      <select
                        id="wallet-payment-method"
                        value={paymentMethod}
                        onChange={(e) =>
                          setPaymentMethod(
                            e.target.value as 'upi_prepaid' | 'bank_transfer'
                          )
                        }
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      >
                        <option value="upi_prepaid">UPI Transfer</option>
                        <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="wallet-payment-ref"
                        className="block text-xs font-medium"
                      >
                        UTR / reference (optional)
                      </label>
                      <input
                        id="wallet-payment-ref"
                        type="text"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="e.g. 432198765432"
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="wallet-topup-note"
                      className="block text-xs font-medium"
                    >
                      Note for admin review (optional)
                    </label>
                    <input
                      id="wallet-topup-note"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Business name or invoice note"
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                    />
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

                  <div className="flex items-center justify-between gap-4 border-t border-[#E6E1D6] pt-4 dark:border-[#2B2925]">
                    <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                      Est. impressions:{' '}
                      <span className="font-medium text-[#181613] tabular-nums dark:text-[#F3F0EA]">
                        {Math.max(0, Math.floor(effectiveAmountRupees * 10)).toLocaleString('en-IN')}
                      </span>
                    </p>
                    <button
                      type="submit"
                      disabled={submitting || !schemaReady}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-5 py-2 text-xs font-medium text-[#F8F6F1] whitespace-nowrap transition-colors hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110]"
                    >
                      {submitting && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Submit top-up request
                    </button>
                  </div>
                </form>
              </section>

              {/* Referral Invite Program */}
              <section className="flex flex-col justify-between rounded-xl border border-[#E6E1D6] bg-white p-6 lg:col-span-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-serif text-xl font-semibold">
                        Referral Invite Program
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                        Share your unique invite link with friends and family.
                        Earn {formatInrFromPaise(REFERRAL_REWARD_PAISE)} when
                        someone registers using your link, usable for ads on
                        inbrief.
                      </p>
                    </div>
                    <Users
                      className="h-5 w-5 shrink-0 text-[#B43B1B] dark:text-[#E05A36]"
                      aria-hidden="true"
                    />
                  </div>

                  {/* Quota bar */}
                  <div className="mt-5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#5C574F] dark:text-[#A59F95]">
                        Invites used
                      </span>
                      <span className="font-medium tabular-nums">
                        {referralCount.toLocaleString('en-IN')} /{' '}
                        {MAX_REFERRALS_PER_USER.toLocaleString('en-IN')}
                        {referralDisabled ? ' · Limit reached (disabled)' : ''}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#ECE7DD] dark:bg-[#2B2925]">
                      <div
                        className={`h-full transition-all ${
                          referralDisabled
                            ? 'bg-amber-600'
                            : 'bg-[#B43B1B] dark:bg-[#E05A36]'
                        }`}
                        style={{width: `${referralProgressPct}%`}}
                      />
                    </div>
                  </div>

                  {/* Code & URL */}
                  <div className="mt-5 space-y-3">
                    <div>
                      <span className="block text-[11px] font-medium text-[#5C574F] dark:text-[#A59F95]">
                        Unique referral code
                      </span>
                      <div className="mt-1 flex items-center gap-2">
                        <code className="flex h-10 flex-1 items-center rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 font-mono text-sm font-medium tracking-wider dark:border-[#2B2925] dark:bg-[#111110]">
                          {referralCode || (schemaReady ? 'Generating…' : 'Pending SQL setup')}
                        </code>
                        <button
                          type="button"
                          disabled={!referralCode || referralDisabled}
                          onClick={() => void handleCopy(referralCode, 'code')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DFD8CA] bg-white px-3 text-xs font-medium hover:bg-[#ECE7DD] disabled:opacity-50 dark:border-[#2B2925] dark:bg-[#111110]"
                        >
                          {copiedCode ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedCode ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-[#5C574F] dark:text-[#A59F95]">
                        Shareable invite URL
                      </span>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={
                            referralDisabled
                              ? 'Invite link disabled (1,000-user limit reached)'
                              : referralUrl || ''
                          }
                          aria-label="Shareable invite URL"
                          className="h-10 flex-1 truncate rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs text-[#5C574F] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#A59F95]"
                        />
                        <button
                          type="button"
                          disabled={!referralUrl || referralDisabled}
                          onClick={() => void handleCopy(referralUrl, 'url')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#B43B1B] px-3.5 text-xs font-medium text-white whitespace-nowrap hover:bg-[#993115] disabled:opacity-50 dark:bg-[#E05A36] dark:text-[#111110]"
                        >
                          {copiedUrl ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedUrl ? 'Copied' : 'Copy link'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Incentive note */}
                <div className="mt-6 flex flex-col gap-2 border-t border-[#E6E1D6] pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#2B2925]">
                  <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                    Want to earn more? Approved translations credit{' '}
                    <span className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                      ₹0.50
                    </span>{' '}
                    each.
                  </p>
                  <Link
                    href="/dashboard?mode=translation"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#B43B1B] underline-offset-4 hover:underline whitespace-nowrap dark:text-[#E05A36]"
                  >
                    Translate news
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </section>
            </div>

            {/* Top-up Orders History */}
            <section className="mt-8 rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]">
              <div className="flex items-center justify-between border-b border-[#E6E1D6] px-5 py-4 dark:border-[#2B2925]">
                <h2 className="font-serif text-lg font-semibold">
                  Top-Up Requests
                </h2>
                <button
                  type="button"
                  onClick={() => user && void loadWallet(user.id)}
                  disabled={fetching}
                  className="text-xs font-medium text-[#5C574F] hover:text-[#181613] disabled:opacity-50 dark:text-[#A59F95] dark:hover:text-[#F3F0EA]"
                >
                  {fetching ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              {topups.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  No prepaid top-up requests yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="border-b border-[#E6E1D6] text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Order</th>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Method / Ref</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-5 py-3 text-right font-medium">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E1D6] dark:divide-[#2B2925]">
                      {topups.map((t) => (
                        <tr key={t.id}>
                          <td className="px-5 py-3 tabular-nums font-medium">
                            #{t.id}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[#5C574F] dark:text-[#A59F95]">
                            {new Date(t.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            <span className="capitalize">
                              {t.payment_method.replace(/_/g, ' ')}
                            </span>
                            {t.payment_reference ? (
                              <span className="ml-1.5 font-mono text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                · {t.payment_reference}
                              </span>
                            ) : null}
                            {t.review_note && (
                              <p className="mt-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                Admin note: {t.review_note}
                              </p>
                            )}
                          </td>
                          <td
                            className={`px-4 py-3 font-medium capitalize ${
                              t.status === 'confirmed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : t.status === 'rejected'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {t.status}
                          </td>
                          <td className="px-5 py-3 text-right font-medium tabular-nums">
                            {formatInrFromPaise(t.amount_paise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Wallet Ledger */}
            <section className="mt-8 rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]">
              <div className="border-b border-[#E6E1D6] px-5 py-4 dark:border-[#2B2925]">
                <h2 className="font-serif text-lg font-semibold">
                  Wallet Ledger
                </h2>
              </div>
              {transactions.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  No wallet transactions recorded yet. Approved translations,
                  referrals, confirmed top-ups, and daily ad impression/click charges
                  appear here.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="border-b border-[#E6E1D6] text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium">Description</th>
                        <th className="px-4 py-3 text-right font-medium">Amount</th>
                        <th className="px-5 py-3 text-right font-medium">
                          Balance after
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E1D6] dark:divide-[#2B2925]">
                      {transactions.map((tx) => {
                        const isCredit = tx.amount_paise >= 0;
                        return (
                          <tr key={tx.id}>
                            <td className="px-5 py-3 tabular-nums text-[#5C574F] dark:text-[#A59F95]">
                              {new Date(tx.created_at).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 font-medium whitespace-nowrap">
                              {TX_LABELS[tx.tx_type] || tx.tx_type}
                            </td>
                            <td className="px-4 py-3 text-[#5C574F] dark:text-[#A59F95]">
                              {tx.description}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap ${
                                isCredit
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {isCredit ? '+' : ''}
                              {formatInrFromPaise(tx.amount_paise)}
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              {formatInrFromPaise(tx.balance_after_paise)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Recent Referrals */}
            <section className="mt-8 rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]">
              <div className="border-b border-[#E6E1D6] px-5 py-4 dark:border-[#2B2925]">
                <h2 className="font-serif text-lg font-semibold">
                  Recent Referrals
                </h2>
              </div>
              {referrals.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  No signups have used your invite link yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-xs">
                    <thead className="border-b border-[#E6E1D6] text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                      <tr>
                        <th className="px-5 py-3 font-medium">Joined</th>
                        <th className="px-4 py-3 font-medium">Code</th>
                        <th className="px-5 py-3 text-right font-medium">Reward</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E1D6] dark:divide-[#2B2925]">
                      {referrals.map((r) => (
                        <tr key={r.id}>
                          <td className="px-5 py-3 tabular-nums text-[#5C574F] dark:text-[#A59F95]">
                            {new Date(r.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3 font-mono">{r.referral_code}</td>
                          <td className="px-5 py-3 text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                            +{formatInrFromPaise(r.reward_paise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
