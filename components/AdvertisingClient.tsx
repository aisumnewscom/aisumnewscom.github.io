'use client';

import React, {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Globe,
  Loader2,
  Monitor,
  Pause,
  Play,
  ShieldCheck,
  Smartphone,
  Upload,
  Wallet,
} from 'lucide-react';
import Header from './Header';
import LowBalanceNotificationBanner from './LowBalanceNotificationBanner';
import {useAuth} from './AuthProvider';
import {getSafeExternalUrl} from '@/lib/supabase';
import {
  AD_GUIDELINES_SUMMARY,
  AdDailyAnalyticsRow,
  AdFormat,
  BusinessProfileRow,
  InbriefAdRow,
  MIN_AD_CREATE_BALANCE_PAISE,
  MIN_AD_DISPLAY_BALANCE_PAISE,
  WalletRecord,
  createAdCard,
  enforceMyAdBalance,
  extractDisplayDomain,
  fetchAdDailyAnalytics,
  fetchMyAdvertisingBundle,
  formatInrFromPaise,
  formatWalletAdError,
  getAdFormatLabel,
  setMyAdPaused,
  uploadAdCreativeImage,
  uploadBusinessDocument,
  upsertBusinessProfile,
} from '@/lib/wallet-ads';

type AdTab = 'cards' | 'create' | 'verification';

const STATUS_LABEL: Record<InbriefAdRow['status'], string> = {
  pending_review: 'Pending review',
  approved: 'Live / Approved',
  rejected: 'Rejected',
  paused: 'Paused',
  revoked: 'Revoked by admin',
};

const STATUS_COLOR: Record<InbriefAdRow['status'], string> = {
  pending_review: 'text-amber-700 dark:text-amber-400',
  approved: 'text-emerald-700 dark:text-emerald-400',
  rejected: 'text-red-700 dark:text-red-400',
  paused: 'text-[#5C574F] dark:text-[#A59F95]',
  revoked: 'text-red-800 dark:text-red-300',
};

export default function AdvertisingClient() {
  const {user, loading} = useAuth();

  const [tab, setTab] = useState<AdTab>('cards');
  const [schemaReady, setSchemaReady] = useState(true);
  const [wallet, setWallet] = useState<WalletRecord | null>(null);
  const [business, setBusiness] = useState<BusinessProfileRow | null>(null);
  const [ads, setAds] = useState<InbriefAdRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Selected ad analytics
  const [selectedAdId, setSelectedAdId] = useState<number | null>(null);
  const [dailyRows, setDailyRows] = useState<AdDailyAnalyticsRow[]>([]);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [busyAdId, setBusyAdId] = useState<number | null>(null);

  // Create portrait ad form
  const [format, setFormat] = useState<AdFormat>('portrait_mixed');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [ctaText, setCtaText] = useState('Learn More');
  const [targetUrl, setTargetUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingCreative, setUploadingCreative] = useState(false);
  const [budgetRupees, setBudgetRupees] = useState('');
  const [placements, setPlacements] = useState<string[]>(['feed_card', 'sidebar']);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [creatingAd, setCreatingAd] = useState(false);

  // Business verification draft state (null draft falls back to loaded record)
  const [bizNameDraft, setBizNameDraft] = useState<string | null>(null);
  const [bizTypeDraft, setBizTypeDraft] = useState<BusinessProfileRow['business_type'] | null>(null);
  const [gstDraft, setGstDraft] = useState<string | null>(null);
  const [panDraft, setPanDraft] = useState<string | null>(null);
  const [regDraft, setRegDraft] = useState<string | null>(null);
  const [websiteDraft, setWebsiteDraft] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState<string | null>(null);
  const [docsDraft, setDocsDraft] = useState<string[] | null>(null);
  const [manualDocRef, setManualDocRef] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [savingBiz, setSavingBiz] = useState(false);

  const bizName = bizNameDraft ?? business?.business_name ?? '';
  const bizType = bizTypeDraft ?? business?.business_type ?? 'company';
  const gst = gstDraft ?? business?.gst_number ?? '';
  const pan = panDraft ?? business?.pan_number ?? '';
  const regNo = regDraft ?? business?.registration_number ?? '';
  const website = websiteDraft ?? business?.website_url ?? '';
  const phone = phoneDraft ?? business?.contact_phone ?? '';
  const address = addressDraft ?? business?.business_address ?? '';
  const docs = docsDraft ?? (Array.isArray(business?.document_urls) ? business.document_urls : []);

  const canAutoApprove =
    business?.verification_status === 'verified' &&
    Array.isArray(business.document_urls) &&
    business.document_urls.length > 0;

  const walletBalancePaise = wallet?.balance_paise ?? 0;
  const canCreateAd = walletBalancePaise >= MIN_AD_CREATE_BALANCE_PAISE;
  const canResumeAds = walletBalancePaise >= MIN_AD_DISPLAY_BALANCE_PAISE;

  const refreshBundle = useCallback(async (userId: string) => {
    try {
      const bundle = await fetchMyAdvertisingBundle(userId);
      setSchemaReady(bundle.schemaReady);
      setWallet(bundle.wallet);
      setBusiness(bundle.businessProfile);
      setAds(bundle.ads);
      setLoadError(null);
    } catch (err) {
      setLoadError(formatWalletAdError(err));
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchMyAdvertisingBundle(user.id)
      .then(async (bundle) => {
        if (!active) return;
        let finalBundle = bundle;
        const balance = bundle.wallet?.balance_paise ?? 0;
        const hasLiveAd = bundle.ads.some((a) => a.status === 'approved');
        if (bundle.schemaReady && balance < MIN_AD_DISPLAY_BALANCE_PAISE && hasLiveAd) {
          const stopped = await enforceMyAdBalance();
          if (stopped > 0 && active) {
            finalBundle = await fetchMyAdvertisingBundle(user.id);
          }
        }
        if (!active) return;
        setSchemaReady(finalBundle.schemaReady);
        setWallet(finalBundle.wallet);
        setBusiness(finalBundle.businessProfile);
        setAds(finalBundle.ads);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(formatWalletAdError(err));
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!selectedAdId || !schemaReady) return;
    let active = true;
    fetchAdDailyAnalytics(selectedAdId)
      .then((rows) => {
        if (active) setDailyRows(rows);
      })
      .catch(() => {
        if (active) setDailyRows([]);
      })
      .finally(() => {
        if (active) setLoadingAnalytics(false);
      });
    return () => {
      active = false;
    };
  }, [selectedAdId, schemaReady]);

  const selectAdForAnalytics = (adId: number) => {
    if (selectedAdId === adId) {
      setSelectedAdId(null);
      setDailyRows([]);
      return;
    }
    setLoadingAnalytics(true);
    setDailyRows([]);
    setSelectedAdId(adId);
  };

  const togglePlacement = (slot: string) => {
    setPlacements((prev) =>
      prev.includes(slot) ? prev.filter((p) => p !== slot) : [...prev, slot]
    );
  };

  const handleUploadCreative = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setNotice(null);
    if (!file.type.startsWith('image/')) {
      setNotice({type: 'error', text: 'Please select an image file (JPG, PNG, or WebP).'});
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setNotice({type: 'error', text: 'Creative image must be 5 MB or smaller.'});
      return;
    }
    setUploadingCreative(true);
    try {
      const publicUrl = await uploadAdCreativeImage(user.id, file);
      setImageUrl(publicUrl);
      setNotice({type: 'success', text: 'Portrait image uploaded.'});
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setUploadingCreative(false);
      e.target.value = '';
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setNotice(null);

    if (!title.trim()) {
      setNotice({type: 'error', text: 'Enter a headline for your ad card.'});
      return;
    }
    if (
      format !== 'text_only' &&
      (!imageUrl.trim() || !/^https?:\/\//i.test(imageUrl.trim()))
    ) {
      setNotice({
        type: 'error',
        text: 'Upload a portrait image or enter a valid https:// image URL.',
      });
      return;
    }
    if (!canCreateAd) {
      setNotice({
        type: 'error',
        text: `A minimum wallet balance of ${formatInrFromPaise(MIN_AD_CREATE_BALANCE_PAISE)} is required to create an advertisement. Please top up your wallet first.`,
      });
      return;
    }
    if ((format === 'portrait_mixed' || format === 'text_only') && !body.trim()) {
      setNotice({
        type: 'error',
        text:
          format === 'text_only'
            ? 'Add short description text for a text-only advertisement card.'
            : 'Add short description text for an image + text portrait card.',
      });
      return;
    }
    if (targetUrl.trim() && !/^https?:\/\//i.test(targetUrl.trim())) {
      setNotice({
        type: 'error',
        text: 'Destination URL must start with https:// or http://.',
      });
      return;
    }
    if (placements.length === 0) {
      setNotice({type: 'error', text: 'Select at least one placement (Feed or Sidebar).'});
      return;
    }
    if (!policyAccepted) {
      setNotice({
        type: 'error',
        text: 'Please confirm compliance with Advertising Guidelines and Indian Law.',
      });
      return;
    }

    const parsedBudget = budgetRupees.trim() ? Number(budgetRupees) : null;
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 1)) {
      setNotice({
        type: 'error',
        text: 'Campaign budget must be at least ₹1 (10 impressions) or left blank.',
      });
      return;
    }

    setCreatingAd(true);
    try {
      const created = await createAdCard({
        format,
        title: title.trim(),
        imageUrl: format === 'text_only' ? null : imageUrl.trim(),
        body:
          format === 'portrait_mixed' || format === 'text_only'
            ? body.trim()
            : undefined,
        ctaText:
          ctaText.trim() || (format === 'text_only' ? 'Visit Site' : 'Learn More'),
        targetUrl: targetUrl.trim() || undefined,
        budgetRupees: parsedBudget,
        placements,
        policyAccepted,
      });
      setAds((prev) => [created, ...prev]);
      setTitle('');
      setBody('');
      setTargetUrl('');
      setImageUrl('');
      setBudgetRupees('');
      setPolicyAccepted(false);
      setTab('cards');
      setNotice({
        type: 'success',
        text: created.auto_approved
          ? `Ad card #${created.id} auto-approved (verified business) and eligible to serve live.`
          : `Ad card #${created.id} submitted for administrator/staff review.`,
      });
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setCreatingAd(false);
    }
  };

  const handleTogglePause = async (ad: InbriefAdRow) => {
    setNotice(null);
    const shouldPause = ad.status === 'approved';
    if (!shouldPause && !canResumeAds) {
      setNotice({
        type: 'error',
        text: `Your wallet balance (${formatInrFromPaise(walletBalancePaise)}) is below ${formatInrFromPaise(MIN_AD_DISPLAY_BALANCE_PAISE)}. Please top up your wallet before resuming this advertisement.`,
      });
      return;
    }
    setBusyAdId(ad.id);
    try {
      const updated = await setMyAdPaused(ad.id, shouldPause);
      setAds((prev) => prev.map((a) => (a.id === ad.id ? updated : a)));
      setNotice({
        type: 'success',
        text: shouldPause ? `Ad #${ad.id} paused.` : `Ad #${ad.id} resumed.`,
      });
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setBusyAdId(null);
    }
  };

  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setNotice(null);
    if (file.size > 10 * 1024 * 1024) {
      setNotice({type: 'error', text: 'Document must be 10 MB or smaller.'});
      return;
    }
    setUploadingDoc(true);
    try {
      const ref = await uploadBusinessDocument(user.id, file);
      setDocsDraft([...docs, ref]);
      setNotice({
        type: 'success',
        text: 'Document uploaded securely. Click Save verification details to submit.',
      });
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleAddDocUrl = () => {
    const clean = manualDocRef.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean)) {
      setNotice({type: 'error', text: 'Document link must start with https:// or http://.'});
      return;
    }
    setDocsDraft([...docs, clean]);
    setManualDocRef('');
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setNotice(null);
    if (!bizName.trim()) {
      setNotice({type: 'error', text: 'Business name is required.'});
      return;
    }
    setSavingBiz(true);
    try {
      const updated = await upsertBusinessProfile({
        businessName: bizName.trim(),
        businessType: bizType,
        gstNumber: gst.trim() || undefined,
        panNumber: pan.trim() || undefined,
        registrationNumber: regNo.trim() || undefined,
        websiteUrl: website.trim() || undefined,
        contactPhone: phone.trim() || undefined,
        businessAddress: address.trim() || undefined,
        documentUrls: docs,
      });
      setBusiness(updated);
      setBizNameDraft(null);
      setBizTypeDraft(null);
      setGstDraft(null);
      setPanDraft(null);
      setRegDraft(null);
      setWebsiteDraft(null);
      setPhoneDraft(null);
      setAddressDraft(null);
      setDocsDraft(null);
      setNotice({
        type: 'success',
        text:
          updated.verification_status === 'verified'
            ? 'Business profile updated (verified status retained).'
            : updated.verification_status === 'pending'
              ? 'Business profile submitted for admin/staff verification.'
              : 'Business profile saved. Upload documents to qualify for auto-approval.',
      });
    } catch (err) {
      setNotice({type: 'error', text: formatWalletAdError(err)});
    } finally {
      setSavingBiz(false);
    }
  };

  const totalImpressions = ads.reduce((s, a) => s + Number(a.impressions_total || 0), 0);
  const totalClicks = ads.reduce((s, a) => s + Number(a.clicks_total || 0), 0);
  const totalSpentPaise = ads.reduce((s, a) => s + Number(a.spent_paise || 0), 0);
  const selectedAd = ads.find((a) => a.id === selectedAdId) || null;
  const safePreviewHref = getSafeExternalUrl(targetUrl);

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
              inbrief Business Advertising
            </p>
            <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight [text-wrap:balance]">
              Run portrait &amp; text ads across mobile and desktop
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
              Create portrait image + text, full-screen portrait, or clean
              text-only ad cards for ₹1.00 per 10 impressions and ₹5.00 per
              valid link click (invalid &amp; repeat clicks are filtered at ₹0).
              Track live mobile and desktop impressions for each card and pay
              using your wallet balance or rewards.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/account"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
              >
                Sign in to start advertising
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
          <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
            {/* Header */}
            <div className="flex flex-col gap-4 border-b border-[#E6E1D6] pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-[#2B2925]">
              <div className="min-w-0">
                <h1 className="font-serif text-3xl font-semibold tracking-tight">
                  Advertising Dashboard
                </h1>
                <p className="mt-1.5 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  Rate:{' '}
                  <span className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                    ₹1.00 / 10 impressions · ₹5.00 / valid click
                  </span>{' '}
                  · False &amp; repeat clicks filtered (₹0) · Min ₹100.00 to create, stops below ₹10.00
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href="/wallet"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="tabular-nums">
                    Balance: {formatInrFromPaise(wallet?.balance_paise)}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setTab('create');
                    setNotice(null);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#B43B1B] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
                >
                  Create Ad
                </button>
              </div>
            </div>

            {schemaReady && (
              <LowBalanceNotificationBanner
                userId={user.id}
                balancePaise={wallet?.balance_paise}
                hasAds={ads.length > 0}
                className="mt-5"
              />
            )}

            {!schemaReady && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Advertising tables are not set up in Supabase yet. Run{' '}
                  <code className="font-mono">supabase/inbrief_wallet_and_ads.sql</code>{' '}
                  in your Supabase SQL Editor.
                </span>
              </div>
            )}

            {loadError && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{loadError}</span>
              </div>
            )}

            {notice && (
              <div
                role={notice.type === 'error' ? 'alert' : 'status'}
                className={`mt-5 flex items-start gap-2 rounded-lg border px-4 py-3 text-xs ${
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

            {/* Flat 4-column summary */}
            <div className="mt-6 grid grid-cols-2 divide-y divide-[#E6E1D6] border-b border-[#E6E1D6] pb-6 lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-[#2B2925] dark:border-[#2B2925]">
              <div className="py-2 lg:py-0 lg:pr-6">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Ad cards
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {ads.length}
                </p>
              </div>
              <div className="py-2 pl-4 lg:px-6 lg:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Total impressions
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {totalImpressions.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="py-2 lg:px-6 lg:py-0">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Total clicks
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {totalClicks.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="py-2 pl-4 lg:py-0 lg:pl-6">
                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                  Total spent
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
                  {formatInrFromPaise(totalSpentPaise)}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div
              role="tablist"
              aria-label="Advertising sections"
              className="mt-6 flex gap-1 overflow-x-auto border-b border-[#E6E1D6] pb-3 dark:border-[#2B2925]"
            >
              {(
                [
                  {id: 'cards', label: `My Ad Cards (${ads.length})`},
                  {id: 'create', label: 'Create Ad'},
                  {
                    id: 'verification',
                    label: `Business Verification${canAutoApprove ? ' (Verified)' : ''}`,
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => {
                    setTab(item.id);
                    setNotice(null);
                  }}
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

            {/* Tab 1: My Ad Cards & Analytics */}
            {tab === 'cards' && (
              <div className="mt-6 space-y-6">
                {ads.length === 0 ? (
                  <div className="rounded-xl border border-[#E6E1D6] bg-white px-6 py-12 text-center dark:border-[#2B2925] dark:bg-[#1A1917]">
                    <p className="font-serif text-xl font-semibold">
                      No advertisement cards yet
                    </p>
                    <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                      Create a portrait image + text card, full-screen portrait
                      creative, or clean text-only card. Approved ads run across
                      mobile and desktop feeds at ₹1.00 per 10 impressions and
                      ₹5.00 per verified link click.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('create')}
                      className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2 text-xs font-medium text-white hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
                    >
                      Create your first ad
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-5 lg:grid-cols-12">
                    <div className="space-y-4 lg:col-span-7">
                      {ads.map((ad) => {
                        const isSelected = selectedAdId === ad.id;
                        const canToggle = ad.status === 'approved' || ad.status === 'paused';
                        const busy = busyAdId === ad.id;
                        const ctr =
                          ad.impressions_total > 0
                            ? ((ad.clicks_total / ad.impressions_total) * 100).toFixed(2)
                            : '0.00';

                        return (
                          <article
                            key={ad.id}
                            className={`rounded-xl border bg-white p-4 transition-colors dark:bg-[#1A1917] ${
                              isSelected
                                ? 'border-[#B43B1B] dark:border-[#E05A36]'
                                : 'border-[#E6E1D6] dark:border-[#2B2925]'
                            }`}
                          >
                            <div className="flex gap-4">
                              {ad.format === 'text_only' || !ad.image_url ? (
                                <div className="flex h-28 w-20 shrink-0 flex-col items-center justify-center rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-2 text-center dark:border-[#2B2925] dark:bg-[#111110]">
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
                                  className="h-28 w-20 shrink-0 rounded-lg border border-[#E6E1D6] object-cover dark:border-[#2B2925]"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  <span className="tabular-nums">#{ad.id}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{getAdFormatLabel(ad.format)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className={`font-medium ${STATUS_COLOR[ad.status]}`}>
                                    {STATUS_LABEL[ad.status]}
                                  </span>
                                  {ad.auto_approved && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>Auto-approved</span>
                                    </>
                                  )}
                                </div>

                                <h3 className="mt-1 truncate font-serif text-base font-semibold">
                                  {ad.title}
                                </h3>
                                {ad.body && (
                                  <p className="mt-0.5 line-clamp-2 text-xs text-[#5C574F] dark:text-[#A59F95]">
                                    {ad.body}
                                  </p>
                                )}

                                {(ad.revoke_reason || ad.review_note) && (
                                  <p className="mt-1.5 text-[11px] text-red-700 dark:text-red-400">
                                    Note: {ad.revoke_reason || ad.review_note}
                                  </p>
                                )}

                                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                                  <span>
                                    <strong>{ad.impressions_total.toLocaleString('en-IN')}</strong>{' '}
                                    <span className="text-[#5C574F] dark:text-[#A59F95]">impr.</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[#5C574F] dark:text-[#A59F95]">
                                    <Smartphone className="h-3 w-3" aria-hidden="true" />
                                    {ad.impressions_mobile}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[#5C574F] dark:text-[#A59F95]">
                                    <Monitor className="h-3 w-3" aria-hidden="true" />
                                    {ad.impressions_desktop}
                                  </span>
                                  <span>
                                    <strong>{ad.clicks_total}</strong>{' '}
                                    <span className="text-[#5C574F] dark:text-[#A59F95]">
                                      valid clicks ({ctr}%)
                                    </span>
                                  </span>
                                  {Number(ad.clicks_invalid || 0) > 0 && (
                                    <span className="text-[#5C574F] dark:text-[#A59F95]">
                                      <strong>{ad.clicks_invalid}</strong> filtered (₹0)
                                    </span>
                                  )}
                                  <span>
                                    <strong>{formatInrFromPaise(ad.spent_paise)}</strong>
                                    {ad.budget_paise
                                      ? ` / ${formatInrFromPaise(ad.budget_paise)}`
                                      : ''}
                                  </span>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => selectAdForAnalytics(ad.id)}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium hover:bg-[#ECE7DD] dark:border-[#2B2925] dark:bg-[#111110]"
                                  >
                                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                                    {isSelected ? 'Hide analytics' : 'Analytics'}
                                  </button>
                                  {canToggle && (
                                    <button
                                      type="button"
                                      disabled={
                                        busy ||
                                        (ad.status === 'paused' && !canResumeAds)
                                      }
                                      title={
                                        ad.status === 'paused' && !canResumeAds
                                          ? 'Top up wallet to at least ₹10.00 to resume'
                                          : undefined
                                      }
                                      onClick={() => void handleTogglePause(ad)}
                                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#DFD8CA] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#ECE7DD] disabled:opacity-50 dark:border-[#2B2925] dark:bg-[#1A1917]"
                                    >
                                      {busy ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                      ) : ad.status === 'approved' ? (
                                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                                      ) : (
                                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                      )}
                                      {ad.status === 'approved'
                                        ? 'Pause'
                                        : canResumeAds
                                          ? 'Resume'
                                          : 'Top up to resume'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    {/* Per-Card Analytics Panel */}
                    <aside className="lg:col-span-5">
                      <div className="sticky top-20 rounded-xl border border-[#E6E1D6] bg-white p-5 dark:border-[#2B2925] dark:bg-[#1A1917]">
                        {!selectedAd ? (
                          <div className="py-10 text-center">
                            <BarChart3
                              className="mx-auto h-6 w-6 text-[#8A8378]"
                              aria-hidden="true"
                            />
                            <p className="mt-2 font-serif text-lg font-semibold">
                              Card Analytics
                            </p>
                            <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                              Select Analytics on any ad card to inspect mobile vs
                              desktop impressions, clicks, spend, and daily trend.
                            </p>
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-start justify-between gap-2 border-b border-[#E6E1D6] pb-3 dark:border-[#2B2925]">
                              <div className="min-w-0">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Card #{selectedAd.id} Analytics
                                </p>
                                <h3 className="truncate font-serif text-lg font-semibold">
                                  {selectedAd.title}
                                </h3>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  user && void refreshBundle(user.id)
                                }
                                className="text-xs font-medium text-[#B43B1B] hover:underline shrink-0 dark:text-[#E05A36]"
                              >
                                Refresh
                              </button>
                            </div>

                            <div className="mt-4 grid grid-cols-2 gap-3">
                              <div className="rounded-lg bg-[#FAF8F4] p-3 dark:bg-[#111110]">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Mobile impressions
                                </p>
                                <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums">
                                  {selectedAd.impressions_mobile.toLocaleString('en-IN')}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[#FAF8F4] p-3 dark:bg-[#111110]">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Desktop impressions
                                </p>
                                <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums">
                                  {selectedAd.impressions_desktop.toLocaleString('en-IN')}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[#FAF8F4] p-3 dark:bg-[#111110]">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Valid clicks (₹5/click)
                                </p>
                                <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums">
                                  {selectedAd.clicks_total.toLocaleString('en-IN')}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[#FAF8F4] p-3 dark:bg-[#111110]">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Invalid clicks blocked (₹0)
                                </p>
                                <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {Number(selectedAd.clicks_invalid || 0).toLocaleString('en-IN')}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[#FAF8F4] p-3 dark:bg-[#111110]">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Spend
                                </p>
                                <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums">
                                  {formatInrFromPaise(selectedAd.spent_paise)}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[#FAF8F4] p-3 dark:bg-[#111110]">
                                <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  Remaining budget
                                </p>
                                <p className="mt-0.5 font-serif text-xl font-semibold tabular-nums">
                                  {selectedAd.budget_paise
                                    ? formatInrFromPaise(
                                        Math.max(
                                          0,
                                          selectedAd.budget_paise -
                                            selectedAd.spent_paise
                                        )
                                      )
                                    : 'Wallet limit'}
                                </p>
                              </div>
                            </div>

                            <p className="mt-3 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-3 py-2 text-[11px] leading-relaxed text-[#5C574F] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#A59F95]">
                              Click protection active: self-clicks, bots, rapid
                              accidental taps, duplicate clicks, and 24h repeats
                              are automatically filtered and never billed.
                            </p>

                            <h4 className="mt-5 text-xs font-semibold">
                              Last 30 days breakdown
                            </h4>
                            {loadingAnalytics ? (
                              <p className="mt-2 text-xs text-[#5C574F]">
                                Loading daily breakdown…
                              </p>
                            ) : dailyRows.length === 0 ? (
                              <p className="mt-2 text-xs text-[#5C574F] dark:text-[#A59F95]">
                                No impressions or clicks recorded for this card yet.
                              </p>
                            ) : (
                              <div className="mt-2 max-h-64 overflow-y-auto overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead className="border-b border-[#E6E1D6] text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                                    <tr>
                                      <th className="py-2 font-medium">Date</th>
                                      <th className="py-2 text-right font-medium">Mob</th>
                                      <th className="py-2 text-right font-medium">Desk</th>
                                      <th className="py-2 text-right font-medium">Clk</th>
                                      <th className="py-2 text-right font-medium">Filt</th>
                                      <th className="py-2 text-right font-medium">Spend</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#E6E1D6] tabular-nums dark:divide-[#2B2925]">
                                    {dailyRows.map((r) => (
                                      <tr key={r.date}>
                                        <td className="py-2">{r.date}</td>
                                        <td className="py-2 text-right">{r.mobile}</td>
                                        <td className="py-2 text-right">{r.desktop}</td>
                                        <td className="py-2 text-right">{r.clicks}</td>
                                        <td className="py-2 text-right text-[#5C574F] dark:text-[#A59F95]">
                                          {r.invalidClicks}
                                        </td>
                                        <td className="py-2 text-right">
                                          {formatInrFromPaise(r.spendPaise)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </aside>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Create Portrait Ad Card */}
            {tab === 'create' && (
              <div className="mt-6 grid gap-8 lg:grid-cols-12 lg:items-start">
                <form
                  onSubmit={handleCreateAd}
                  className="space-y-5 rounded-xl border border-[#E6E1D6] bg-white p-6 lg:col-span-7 dark:border-[#2B2925] dark:bg-[#1A1917]"
                >
                  {!canCreateAd && (
                    <div
                      role="alert"
                      className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Your wallet balance is{' '}
                          <strong className="tabular-nums">
                            {formatInrFromPaise(walletBalancePaise)}
                          </strong>
                          . You need at least{' '}
                          <strong className="tabular-nums">₹100.00</strong> to
                          create a new advertisement.
                        </span>
                      </div>
                      <Link
                        href="/wallet"
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#B43B1B] px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
                      >
                        <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                        Top up wallet
                      </Link>
                    </div>
                  )}

                  <div
                    className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
                      canAutoApprove
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200'
                    }`}
                  >
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {canAutoApprove
                        ? 'Your business is verified with valid documents — compliant ads are auto-approved (subject to admin revocation).'
                        : 'Your ad will be reviewed by an administrator or staff member before displaying. Verify your business with documents to enable auto-approval.'}
                    </span>
                  </div>

                  {/* Format selector */}
                  <div>
                    <span className="block text-xs font-medium">
                      Ad Card Format
                    </span>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFormat('portrait_mixed');
                          if (ctaText === 'Visit Site') setCtaText('Learn More');
                        }}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          format === 'portrait_mixed'
                            ? 'border-[#B43B1B] bg-[#B43B1B]/[0.07] dark:border-[#E05A36] dark:bg-[#E05A36]/[0.14]'
                            : 'border-[#DFD8CA] bg-[#FAF8F4] dark:border-[#2B2925] dark:bg-[#111110]'
                        }`}
                      >
                        <p className="text-xs font-semibold">
                          Image + Text Portrait
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                          Portrait visual on top with headline, copy, and CTA.
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormat('portrait_image_fullscreen');
                          if (ctaText === 'Visit Site') setCtaText('Learn More');
                        }}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          format === 'portrait_image_fullscreen'
                            ? 'border-[#B43B1B] bg-[#B43B1B]/[0.07] dark:border-[#E05A36] dark:bg-[#E05A36]/[0.14]'
                            : 'border-[#DFD8CA] bg-[#FAF8F4] dark:border-[#2B2925] dark:bg-[#111110]'
                        }`}
                      >
                        <p className="text-xs font-semibold">
                          Full-Screen Portrait
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                          Edge-to-edge 9:16 portrait graphic card.
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormat('text_only');
                          if (ctaText === 'Learn More') setCtaText('Visit Site');
                        }}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          format === 'text_only'
                            ? 'border-[#B43B1B] bg-[#B43B1B]/[0.07] dark:border-[#E05A36] dark:bg-[#E05A36]/[0.14]'
                            : 'border-[#DFD8CA] bg-[#FAF8F4] dark:border-[#2B2925] dark:bg-[#111110]'
                        }`}
                      >
                        <p className="text-xs font-semibold">
                          Text-Only Card
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                          Clean editorial card with headline, domain, copy, and link.
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Image upload + URL (only for portrait image formats) */}
                  {format !== 'text_only' && (
                    <div>
                      <label
                        htmlFor="ad-image-url"
                        className="block text-xs font-medium"
                      >
                        Portrait creative image (recommended 3:4 or 9:16)
                      </label>
                      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                        <input
                          id="ad-image-url"
                          type="url"
                          required
                          value={imageUrl}
                          onChange={(e) => setImageUrl(e.target.value)}
                          placeholder="https://... or upload below"
                          className="h-10 flex-1 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                        />
                        <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#DFD8CA] bg-white px-4 text-xs font-medium hover:bg-[#ECE7DD] whitespace-nowrap dark:border-[#2B2925] dark:bg-[#111110]">
                          {uploadingCreative ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {uploadingCreative ? 'Uploading…' : 'Upload image'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => void handleUploadCreative(e)}
                            className="sr-only"
                            disabled={uploadingCreative || !schemaReady}
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="ad-title" className="block text-xs font-medium">
                      {format === 'text_only'
                        ? 'Headline / Site Name'
                        : 'Headline / Campaign Name'}
                    </label>
                    <input
                      id="ad-title"
                      type="text"
                      required
                      maxLength={100}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        format === 'text_only'
                          ? 'e.g. Echo AI Search Engine or alayaran.com'
                          : 'Concise, clear headline'
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                  </div>

                  {(format === 'portrait_mixed' || format === 'text_only') && (
                    <div>
                      <label htmlFor="ad-body" className="block text-xs font-medium">
                        Ad description
                      </label>
                      <textarea
                        id="ad-body"
                        rows={3}
                        required
                        maxLength={240}
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        placeholder={
                          format === 'text_only'
                            ? 'Short factual tagline explaining what visitors will find on your site'
                            : 'Short factual summary of your product or service'
                        }
                        className="mt-1.5 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-2 text-sm focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ad-cta" className="block text-xs font-medium">
                        Button label
                      </label>
                      <input
                        id="ad-cta"
                        type="text"
                        maxLength={32}
                        value={ctaText}
                        onChange={(e) => setCtaText(e.target.value)}
                        placeholder="Learn More"
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                    <div>
                      <label htmlFor="ad-budget" className="block text-xs font-medium">
                        Campaign budget cap in ₹ (optional)
                      </label>
                      <input
                        id="ad-budget"
                        type="number"
                        min={1}
                        step="1"
                        value={budgetRupees}
                        onChange={(e) => setBudgetRupees(e.target.value)}
                        placeholder="e.g. 500 (5,000 impressions)"
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs tabular-nums focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ad-target-url" className="block text-xs font-medium">
                      Destination URL (https://)
                    </label>
                    <input
                      id="ad-target-url"
                      type="url"
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                      placeholder="https://yourbusiness.in"
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium">Placements</span>
                    <div className="mt-2 flex flex-wrap gap-3 text-xs">
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={placements.includes('feed_card')}
                          onChange={() => togglePlacement('feed_card')}
                          className="h-4 w-4 accent-[#B43B1B]"
                        />
                        Home Feed, Category Feeds &amp; Stories (Mobile &amp; Desktop)
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={placements.includes('sidebar')}
                          onChange={() => togglePlacement('sidebar')}
                          className="h-4 w-4 accent-[#B43B1B]"
                        />
                        Story Side Rails (Desktop)
                      </label>
                    </div>
                  </div>

                  {/* Guidelines & Indian Law confirmation */}
                  <div className="rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-4 dark:border-[#2B2925] dark:bg-[#111110]">
                    <p className="text-xs font-semibold">
                      Advertising Guidelines &amp; Indian Law Compliance
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                      {AD_GUIDELINES_SUMMARY.map((rule) => (
                        <li key={rule}>{rule}</li>
                      ))}
                    </ul>
                    <label className="mt-3 flex items-start gap-2 text-xs">
                      <input
                        type="checkbox"
                        required
                        checked={policyAccepted}
                        onChange={(e) => setPolicyAccepted(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#B43B1B]"
                      />
                      <span>
                        I confirm this advertisement complies with inbrief
                        guidelines, ASCI code, and applicable Indian laws.
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                      Minimum balance to create: ₹100.00 · Ads stop automatically below ₹10.00.
                    </p>
                    <button
                      type="submit"
                      disabled={creatingAd || !schemaReady || !canCreateAd}
                      className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#993115] disabled:opacity-50 dark:bg-[#E05A36] dark:text-[#111110]"
                    >
                      {creatingAd && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      {canAutoApprove ? 'Publish ad card' : 'Submit for review'}
                    </button>
                  </div>
                </form>

                {/* Live Preview */}
                <div className="lg:col-span-5">
                  <p className="text-xs font-medium text-[#5C574F] dark:text-[#A59F95]">
                    {format === 'text_only'
                      ? 'Live text-only ad preview'
                      : 'Live portrait preview'}
                  </p>
                  <div className="mx-auto mt-3 w-full max-w-[300px]">
                    {format === 'text_only' ? (
                      (() => {
                        const previewTitle =
                          title.trim() || 'Your headline or site name';
                        const domain = extractDisplayDomain(
                          safePreviewHref || targetUrl
                        );
                        const subtitle =
                          domain &&
                          domain.toLowerCase() !== previewTitle.toLowerCase()
                            ? domain
                            : business?.business_name &&
                                business.business_name.trim().toLowerCase() !==
                                  previewTitle.toLowerCase()
                              ? business.business_name
                              : null;

                        return (
                          <div className="flex min-h-[300px] w-full flex-col justify-between rounded-xl border border-[#E6E1D6] bg-white p-5 text-left shadow-sm dark:border-[#2B2925] dark:bg-[#1A1917]">
                            <div>
                              <div className="flex items-center justify-between border-b border-[#ECE7DD] pb-3 dark:border-[#2B2925]">
                                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#857E73] dark:text-[#8E887E]">
                                  Sponsored
                                </span>
                                <Globe
                                  className="h-4 w-4 text-[#B43B1B] dark:text-[#E05A36]"
                                  aria-hidden="true"
                                />
                              </div>

                              <div className="mt-7 border-t-2 border-[#B43B1B] pt-5 dark:border-[#E05A36]">
                                <p className="font-serif text-xl font-semibold leading-snug tracking-tight text-[#181613] break-words dark:text-[#F3F0EA]">
                                  {previewTitle}
                                </p>
                                {subtitle && (
                                  <p className="mt-1.5 text-[11px] font-medium text-[#857E73] dark:text-[#8E887E]">
                                    {subtitle}
                                  </p>
                                )}
                                <p className="mt-3 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                                  {body.trim() ||
                                    'Add a concise factual description of your product, tool, or website.'}
                                </p>
                              </div>
                            </div>

                            <div className="mt-6 border-t border-[#ECE7DD] pt-4 dark:border-[#2B2925]">
                              <span className="inline-flex w-full items-center justify-between rounded-lg bg-[#181613] px-3.5 py-2.5 text-xs font-medium text-[#F8F6F1] dark:bg-[#F3F0EA] dark:text-[#111110]">
                                <span>{ctaText.trim() || 'Visit Site'}</span>
                                <ExternalLink
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                              </span>
                            </div>
                          </div>
                        );
                      })()
                    ) : format === 'portrait_image_fullscreen' ? (
                      <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-[#E6E1D6] bg-[#181613] shadow-sm dark:border-[#2B2925]">
                        {imageUrl ? (
                          <img
                            src={imageUrl}
                            alt={title || 'Portrait ad preview'}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center p-6 text-center text-xs text-[#A59F95]">
                            Upload or paste a 9:16 portrait image to preview
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-white">
                          <span>Sponsored</span>
                          <span>{business?.business_name || 'Advertiser'}</span>
                        </div>
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 text-white">
                          <p className="font-serif text-base font-semibold leading-snug">
                            {title || 'Your portrait headline'}
                          </p>
                          {safePreviewHref && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-[11px] font-medium text-[#181613]">
                              {ctaText || 'Learn More'}
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-[#E6E1D6] bg-white shadow-sm dark:border-[#2B2925] dark:bg-[#1A1917]">
                        <div className="relative aspect-[3/4] w-full bg-[#ECE7DD] dark:bg-[#25221E]">
                          {imageUrl ? (
                            <img
                              src={imageUrl}
                              alt={title || 'Portrait ad preview'}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-6 text-center text-xs text-[#5C574F] dark:text-[#A59F95]">
                              Portrait image (3:4 recommended)
                            </div>
                          )}
                        </div>
                        <div className="p-4">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#857E73] dark:text-[#8E887E]">
                            Sponsored · {business?.business_name || 'Advertiser'}
                          </p>
                          <h3 className="mt-1.5 font-serif text-base font-semibold leading-snug">
                            {title || 'Your headline appears here'}
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                            {body ||
                              'Add a concise factual description of your offer or service.'}
                          </p>
                          <div className="mt-3 flex w-full items-center justify-between rounded-lg bg-[#181613] px-3.5 py-2 text-xs font-medium text-[#F8F6F1] dark:bg-[#F3F0EA] dark:text-[#111110]">
                            <span>{ctaText || 'Learn More'}</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Business Verification & Guidelines */}
            {tab === 'verification' && (
              <div className="mt-6 grid gap-8 lg:grid-cols-12">
                <form
                  onSubmit={handleSaveBusiness}
                  className="space-y-4 rounded-xl border border-[#E6E1D6] bg-white p-6 lg:col-span-8 dark:border-[#2B2925] dark:bg-[#1A1917]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E1D6] pb-3 dark:border-[#2B2925]">
                    <div>
                      <h2 className="font-serif text-xl font-semibold">
                        Business Profile &amp; Verification
                      </h2>
                      <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                        Submit valid business documents so compliant portrait and
                        text-only ads can be auto-approved.
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        business?.verification_status === 'verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : business?.verification_status === 'rejected'
                            ? 'text-red-700 dark:text-red-400'
                            : business?.verification_status === 'pending'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#5C574F] dark:text-[#A59F95]'
                      }`}
                    >
                      Status: {business?.verification_status || 'unsubmitted'}
                    </span>
                  </div>

                  {business?.rejection_reason && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
                      Rejection reason: {business.rejection_reason}
                    </p>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="biz-name" className="block text-xs font-medium">
                        Legal / Brand Name
                      </label>
                      <input
                        id="biz-name"
                        type="text"
                        required
                        value={bizName}
                        onChange={(e) => setBizNameDraft(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                    <div>
                      <label htmlFor="biz-type" className="block text-xs font-medium">
                        Entity Type
                      </label>
                      <select
                        id="biz-type"
                        value={bizType}
                        onChange={(e) =>
                          setBizTypeDraft(
                            e.target.value as BusinessProfileRow['business_type']
                          )
                        }
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs focus:border-[#B43B1B] focus:outline-none dark:border-[#2B2925] dark:bg-[#111110]"
                      >
                        <option value="company">Private / Public Company</option>
                        <option value="proprietorship">Proprietorship</option>
                        <option value="llp">LLP / Partnership</option>
                        <option value="individual">Individual Advertiser</option>
                        <option value="ngo">NGO / Trust</option>
                        <option value="agency">Ad Agency</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="biz-gst" className="block text-xs font-medium">
                        GSTIN (optional)
                      </label>
                      <input
                        id="biz-gst"
                        type="text"
                        value={gst}
                        onChange={(e) => setGstDraft(e.target.value.toUpperCase())}
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 font-mono text-xs uppercase dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                    <div>
                      <label htmlFor="biz-pan" className="block text-xs font-medium">
                        PAN (optional)
                      </label>
                      <input
                        id="biz-pan"
                        type="text"
                        value={pan}
                        onChange={(e) => setPanDraft(e.target.value.toUpperCase())}
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 font-mono text-xs uppercase dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                    <div>
                      <label htmlFor="biz-reg" className="block text-xs font-medium">
                        CIN / Udyam No.
                      </label>
                      <input
                        id="biz-reg"
                        type="text"
                        value={regNo}
                        onChange={(e) => setRegDraft(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="biz-website" className="block text-xs font-medium">
                        Website
                      </label>
                      <input
                        id="biz-website"
                        type="url"
                        value={website}
                        onChange={(e) => setWebsiteDraft(e.target.value)}
                        placeholder="https://example.in"
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                    <div>
                      <label htmlFor="biz-phone" className="block text-xs font-medium">
                        Contact phone
                      </label>
                      <input
                        id="biz-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder="+91 ..."
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="biz-address" className="block text-xs font-medium">
                      Registered address
                    </label>
                    <textarea
                      id="biz-address"
                      rows={2}
                      value={address}
                      onChange={(e) => setAddressDraft(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-2 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                    />
                  </div>

                  {/* Documents */}
                  <div className="border-t border-[#E6E1D6] pt-4 dark:border-[#2B2925]">
                    <p className="text-xs font-medium">
                      Verification documents (GST cert, Incorporation cert, Udyam, or PAN)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                      Uploaded files are stored privately and visible only to you
                      and reviewers.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-4 text-xs font-medium hover:bg-[#ECE7DD] whitespace-nowrap dark:border-[#2B2925] dark:bg-[#111110]">
                        {uploadingDoc ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {uploadingDoc ? 'Uploading…' : 'Upload PDF / image'}
                        <input
                          type="file"
                          accept=".pdf,image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleUploadDocument(e)}
                          className="sr-only"
                          disabled={uploadingDoc || !schemaReady}
                        />
                      </label>
                      <input
                        type="url"
                        value={manualDocRef}
                        onChange={(e) => setManualDocRef(e.target.value)}
                        placeholder="Or paste https:// document link"
                        className="h-10 flex-1 rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-xs dark:border-[#2B2925] dark:bg-[#111110]"
                      />
                      <button
                        type="button"
                        onClick={handleAddDocUrl}
                        className="h-10 rounded-lg border border-[#DFD8CA] bg-white px-3 text-xs font-medium hover:bg-[#ECE7DD] dark:border-[#2B2925] dark:bg-[#1A1917]"
                      >
                        Add link
                      </button>
                    </div>

                    {docs.length > 0 && (
                      <ul className="mt-3 space-y-1.5 text-xs">
                        {docs.map((doc, idx) => (
                          <li
                            key={`${doc}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#FAF8F4] px-3 py-2 dark:bg-[#111110]"
                          >
                            <span className="flex min-w-0 items-center gap-2 truncate">
                              <FileCheck2
                                className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                                aria-hidden="true"
                              />
                              <span className="truncate font-mono text-[11px]">
                                {doc}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDocsDraft(docs.filter((_, i) => i !== idx))
                              }
                              className="text-[11px] text-red-700 hover:underline shrink-0 dark:text-red-400"
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={savingBiz || !schemaReady}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-5 py-2 text-xs font-medium text-[#F8F6F1] hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110]"
                    >
                      {savingBiz && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      Save verification details
                    </button>
                  </div>
                </form>

                <aside className="rounded-xl border border-[#E6E1D6] bg-white p-6 lg:col-span-4 dark:border-[#2B2925] dark:bg-[#1A1917]">
                  <h3 className="font-serif text-lg font-semibold">
                    Policy &amp; Indian Law Guidelines
                  </h3>
                  <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                    {AD_GUIDELINES_SUMMARY.map((rule) => (
                      <li key={rule}>{rule}</li>
                    ))}
                  </ul>
                  <p className="mt-5 border-t border-[#E6E1D6] pt-4 text-[11px] leading-relaxed text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
                    Administrators may revoke any advertisement immediately if
                    it violates policy or legal standards.
                  </p>
                </aside>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
