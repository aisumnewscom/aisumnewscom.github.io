import {getSupabaseBrowserClient} from './supabase-client';
import {isMissingSchemaError} from './editorial';

export const TRANSLATION_REWARD_PAISE = 50; // ₹0.50
export const REFERRAL_REWARD_PAISE = 100; // ₹1.00
export const MAX_REFERRALS_PER_USER = 1000;
export const AD_COST_PER_IMPRESSION_PAISE = 10; // ₹1.00 for 10 impressions
export const AD_COST_PER_CLICK_PAISE = 500; // ₹5.00 per valid click
export const MIN_AD_CREATE_BALANCE_PAISE = 10000; // ₹100.00 required to create an ad
export const MIN_AD_DISPLAY_BALANCE_PAISE = 1000; // ₹10.00 minimum to keep ads displaying
export const TOPUP_PRESETS_RUPEES = [100, 1000, 10000] as const;

export type AdFormat =
  | 'portrait_mixed'
  | 'portrait_image_fullscreen'
  | 'text_only';
export type AdStatus =
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'paused'
  | 'revoked';
export type BusinessVerificationStatus =
  | 'unsubmitted'
  | 'pending'
  | 'verified'
  | 'rejected';

export interface WalletRecord {
  user_id: string;
  balance_paise: number;
  total_earned_paise: number;
  total_topup_paise: number;
  total_spent_paise: number;
  updated_at: string;
}

export interface WalletTransactionRow {
  id: number;
  user_id: string;
  tx_type:
    | 'translation_reward'
    | 'referral_reward'
    | 'topup_credit'
    | 'ad_spend'
    | 'admin_adjustment'
    | 'refund';
  amount_paise: number;
  balance_after_paise: number;
  reference_type: string | null;
  reference_id: string | null;
  description: string;
  created_at: string;
}

export interface WalletTopupRow {
  id: number;
  user_id: string;
  amount_paise: number;
  payment_method: string;
  payment_reference: string | null;
  note: string | null;
  status: 'pending' | 'confirmed' | 'rejected';
  reviewed_by: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  user?: {display_name: string; email: string | null} | null;
}

export interface ReferralRow {
  id: number;
  referrer_id: string;
  referred_user_id: string;
  referral_code: string;
  reward_paise: number;
  created_at: string;
}

export interface BusinessProfileRow {
  user_id: string;
  business_name: string;
  business_type:
    | 'individual'
    | 'proprietorship'
    | 'company'
    | 'llp'
    | 'ngo'
    | 'agency'
    | 'other';
  gst_number: string | null;
  pan_number: string | null;
  registration_number: string | null;
  website_url: string | null;
  contact_phone: string | null;
  business_address: string | null;
  document_urls: string[];
  verification_status: BusinessVerificationStatus;
  rejection_reason: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
  owner?: {display_name: string; email: string | null} | null;
}

export interface InbriefAdRow {
  id: number;
  owner_id: string;
  format: AdFormat;
  title: string;
  body: string | null;
  cta_text: string | null;
  target_url: string | null;
  image_url: string | null;
  business_name: string | null;
  placements: string[];
  status: AdStatus;
  auto_approved: boolean;
  policy_accepted: boolean;
  budget_paise: number | null;
  spent_paise: number;
  impressions_total: number;
  impressions_mobile: number;
  impressions_desktop: number;
  clicks_total: number;
  clicks_mobile: number;
  clicks_desktop: number;
  clicks_invalid?: number;
  review_note: string | null;
  revoke_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
  owner?: {display_name: string; email: string | null} | null;
}

export interface PublicAdCreative {
  id: number;
  format: AdFormat;
  title: string;
  body: string | null;
  cta_text: string | null;
  target_url: string | null;
  image_url: string | null;
  business_name: string | null;
}

export interface AdDailyAnalyticsRow {
  date: string;
  mobile: number;
  desktop: number;
  total: number;
  clicks: number;
  invalidClicks: number;
  spendPaise: number;
}

export interface InbriefNotificationRow {
  id: number;
  user_id: string;
  notification_type:
    | 'low_balance_ads_stopped'
    | 'topup_confirmed'
    | 'ad_status'
    | 'general';
  title: string;
  message: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

export const AD_GUIDELINES_SUMMARY = [
  'Comply with applicable Indian laws including the Consumer Protection Act 2019, IT Act 2000 & IT Rules, Drugs and Magic Remedies Act, and ASCI Advertising Code.',
  'No tobacco, nicotine, illegal substances, real-money gambling, counterfeit goods, hate speech, harassment, or sexually explicit content.',
  'Financial, health, and educational claims must be truthful, verifiable, and free from misleading guaranteed-return promises.',
  'Image creatives must be in portrait orientation (vertical aspect ratio), and all portrait or text-only cards must be clearly distinguishable as Sponsored content.',
  'Verified businesses with valid uploaded documents qualify for auto-approval; administrators may reject or revoke any ad that violates policy or law.',
] as const;

export function getAdFormatLabel(format: AdFormat): string {
  if (format === 'portrait_image_fullscreen') return 'Portrait Full-Screen';
  if (format === 'text_only') return 'Text-Only';
  return 'Portrait Image + Text';
}

export function extractDisplayDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }
}

export function formatInrFromPaise(paise: number | null | undefined): string {
  const safe = Number(paise ?? 0);
  if (!Number.isFinite(safe)) return '₹0.00';
  const rupees = safe / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatWalletAdError(error: unknown): string {
  if (isMissingSchemaError(error)) {
    return 'Wallet and advertising tables are not set up in Supabase yet. Run supabase/inbrief_wallet_and_ads.sql in the Supabase SQL Editor (after inbrief_auth_and_moderation.sql).';
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as {message: unknown}).message || 'Request failed.');
  }
  return 'Request failed.';
}

export function buildReferralUrl(code: string | null | undefined): string {
  if (!code) return '';
  if (typeof window === 'undefined') return `/account?ref=${encodeURIComponent(code)}`;
  return `${window.location.origin}/account?ref=${encodeURIComponent(code)}`;
}

export function detectDeviceType(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth < 1024 ? 'mobile' : 'desktop';
}

export async function fetchMyWalletBundle(userId: string): Promise<{
  wallet: WalletRecord | null;
  transactions: WalletTransactionRow[];
  topups: WalletTopupRow[];
  referrals: ReferralRow[];
  schemaReady: boolean;
}> {
  const client = getSupabaseBrowserClient();
  const [walletRes, txRes, topupRes, refRes] = await Promise.all([
    client
      .from('inbrief_wallets')
      .select('user_id,balance_paise,total_earned_paise,total_topup_paise,total_spent_paise,updated_at')
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('inbrief_wallet_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', {ascending: false})
      .limit(60),
    client
      .from('inbrief_wallet_topups')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', {ascending: false})
      .limit(30),
    client
      .from('inbrief_referrals')
      .select('*')
      .eq('referrer_id', userId)
      .order('created_at', {ascending: false})
      .limit(50),
  ]);

  if (
    isMissingSchemaError(walletRes.error) ||
    isMissingSchemaError(txRes.error) ||
    isMissingSchemaError(topupRes.error) ||
    isMissingSchemaError(refRes.error)
  ) {
    return {
      wallet: null,
      transactions: [],
      topups: [],
      referrals: [],
      schemaReady: false,
    };
  }

  if (walletRes.error) throw walletRes.error;
  if (txRes.error) throw txRes.error;
  if (topupRes.error) throw topupRes.error;
  if (refRes.error) throw refRes.error;

  return {
    wallet: (walletRes.data as WalletRecord | null) ?? {
      user_id: userId,
      balance_paise: 0,
      total_earned_paise: 0,
      total_topup_paise: 0,
      total_spent_paise: 0,
      updated_at: new Date().toISOString(),
    },
    transactions: (txRes.data as WalletTransactionRow[]) || [],
    topups: (topupRes.data as WalletTopupRow[]) || [],
    referrals: (refRes.data as ReferralRow[]) || [],
    schemaReady: true,
  };
}

export async function claimReferralCode(code: string): Promise<{
  claimed: boolean;
  reason?: string;
  reward_paise?: number;
}> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_claim_referral', {
    p_referral_code: code.trim().toUpperCase(),
  });
  if (error) throw error;
  return (data as {claimed: boolean; reason?: string; reward_paise?: number}) || {
    claimed: false,
  };
}

export async function createPrepaidTopupOrder(params: {
  amountRupees: number;
  paymentMethod: string;
  paymentReference?: string;
  note?: string;
}): Promise<WalletTopupRow> {
  const amountPaise = Math.round(params.amountRupees * 100);
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_create_topup_order', {
    p_amount_paise: amountPaise,
    p_payment_method: params.paymentMethod,
    p_payment_reference: params.paymentReference || null,
    p_note: params.note || null,
  });
  if (error) throw error;
  return data as WalletTopupRow;
}

export async function fetchMyAdvertisingBundle(userId: string): Promise<{
  wallet: WalletRecord | null;
  businessProfile: BusinessProfileRow | null;
  ads: InbriefAdRow[];
  schemaReady: boolean;
}> {
  const client = getSupabaseBrowserClient();
  const [walletRes, bizRes, adsRes] = await Promise.all([
    client
      .from('inbrief_wallets')
      .select('user_id,balance_paise,total_earned_paise,total_topup_paise,total_spent_paise,updated_at')
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('inbrief_business_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('inbrief_ads')
      .select('*')
      .eq('owner_id', userId)
      .order('created_at', {ascending: false})
      .limit(100),
  ]);

  if (
    isMissingSchemaError(walletRes.error) ||
    isMissingSchemaError(bizRes.error) ||
    isMissingSchemaError(adsRes.error)
  ) {
    return {
      wallet: null,
      businessProfile: null,
      ads: [],
      schemaReady: false,
    };
  }

  if (walletRes.error) throw walletRes.error;
  if (bizRes.error) throw bizRes.error;
  if (adsRes.error) throw adsRes.error;

  return {
    wallet: (walletRes.data as WalletRecord | null) ?? null,
    businessProfile: (bizRes.data as BusinessProfileRow | null) ?? null,
    ads: (adsRes.data as InbriefAdRow[]) || [],
    schemaReady: true,
  };
}

export async function uploadAdCreativeImage(
  userId: string,
  file: File
): Promise<string> {
  const client = getSupabaseBrowserClient();
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext || 'jpg'}`;
  const {error} = await client.storage
    .from('inbrief-ads')
    .upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'image/jpeg',
    });
  if (error) throw error;
  const {data} = client.storage.from('inbrief-ads').getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadBusinessDocument(
  userId: string,
  file: File
): Promise<string> {
  const client = getSupabaseBrowserClient();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${userId}/${Date.now()}-${safeName}`;
  const {error} = await client.storage
    .from('inbrief-business-docs')
    .upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'application/pdf',
    });
  if (error) throw error;
  return `storage://inbrief-business-docs/${path}`;
}

export async function upsertBusinessProfile(params: {
  businessName: string;
  businessType: BusinessProfileRow['business_type'];
  gstNumber?: string;
  panNumber?: string;
  registrationNumber?: string;
  websiteUrl?: string;
  contactPhone?: string;
  businessAddress?: string;
  documentUrls: string[];
}): Promise<BusinessProfileRow> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_upsert_business_profile', {
    p_business_name: params.businessName,
    p_business_type: params.businessType,
    p_gst_number: params.gstNumber || null,
    p_pan_number: params.panNumber || null,
    p_registration_number: params.registrationNumber || null,
    p_website_url: params.websiteUrl || null,
    p_contact_phone: params.contactPhone || null,
    p_business_address: params.businessAddress || null,
    p_document_urls: params.documentUrls,
  });
  if (error) throw error;
  return data as BusinessProfileRow;
}

export async function createAdCard(params: {
  format: AdFormat;
  title: string;
  imageUrl?: string | null;
  body?: string;
  ctaText?: string;
  targetUrl?: string;
  budgetRupees?: number | null;
  placements: string[];
  policyAccepted: boolean;
}): Promise<InbriefAdRow> {
  const client = getSupabaseBrowserClient();
  const budgetPaise =
    params.budgetRupees && params.budgetRupees > 0
      ? Math.round(params.budgetRupees * 100)
      : null;
  const isTextOnly = params.format === 'text_only';

  const {data, error} = await client.rpc('inbrief_create_ad', {
    p_format: params.format,
    p_title: params.title,
    p_image_url: isTextOnly ? null : params.imageUrl || null,
    p_body: params.body || null,
    p_cta_text: params.ctaText || (isTextOnly ? 'Visit Site' : 'Learn More'),
    p_target_url: params.targetUrl || null,
    p_budget_paise: budgetPaise,
    p_placements: params.placements,
    p_policy_accepted: params.policyAccepted,
  });
  if (error) throw error;
  invalidatePublicAdCache();
  return data as InbriefAdRow;
}

export async function setMyAdPaused(
  adId: number,
  paused: boolean
): Promise<InbriefAdRow> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_set_my_ad_paused', {
    p_ad_id: adId,
    p_paused: paused,
  });
  if (error) throw error;
  invalidatePublicAdCache();
  return data as InbriefAdRow;
}

export async function fetchAdDailyAnalytics(
  adId: number
): Promise<AdDailyAnalyticsRow[]> {
  const client = getSupabaseBrowserClient();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const impPromise = client
    .from('inbrief_ad_impressions')
    .select('device_type,cost_paise,created_at')
    .eq('ad_id', adId)
    .gte('created_at', since)
    .order('created_at', {ascending: false})
    .limit(5000);

  let clkRes = await client
    .from('inbrief_ad_clicks')
    .select('device_type,is_valid,cost_paise,created_at')
    .eq('ad_id', adId)
    .gte('created_at', since)
    .order('created_at', {ascending: false})
    .limit(2000);

  if (clkRes.error && clkRes.error.message?.includes('is_valid')) {
    clkRes = (await client
      .from('inbrief_ad_clicks')
      .select('device_type,created_at')
      .eq('ad_id', adId)
      .gte('created_at', since)
      .order('created_at', {ascending: false})
      .limit(2000)) as typeof clkRes;
  }

  const impRes = await impPromise;

  if (impRes.error) throw impRes.error;
  if (clkRes.error) throw clkRes.error;

  const map = new Map<string, AdDailyAnalyticsRow>();
  const ensure = (date: string) => {
    const existing = map.get(date);
    if (existing) return existing;
    const row: AdDailyAnalyticsRow = {
      date,
      mobile: 0,
      desktop: 0,
      total: 0,
      clicks: 0,
      invalidClicks: 0,
      spendPaise: 0,
    };
    map.set(date, row);
    return row;
  };

  for (const row of (impRes.data || []) as Array<{
    device_type: string;
    cost_paise: number;
    created_at: string;
  }>) {
    const day = row.created_at.slice(0, 10);
    const bucket = ensure(day);
    if (row.device_type === 'mobile') bucket.mobile += 1;
    else bucket.desktop += 1;
    bucket.total += 1;
    bucket.spendPaise += Number(row.cost_paise || 10);
  }

  for (const row of (clkRes.data || []) as Array<{
    created_at: string;
    is_valid?: boolean | null;
    cost_paise?: number | null;
  }>) {
    const day = row.created_at.slice(0, 10);
    const bucket = ensure(day);
    if (row.is_valid === false) {
      bucket.invalidClicks += 1;
    } else {
      bucket.clicks += 1;
      bucket.spendPaise += Number(row.cost_paise || 0);
    }
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

// Admin / Staff loaders & actions
export async function fetchAdminAdsAndFinance(): Promise<{
  ads: InbriefAdRow[];
  businesses: BusinessProfileRow[];
  topups: WalletTopupRow[];
}> {
  const client = getSupabaseBrowserClient();
  const [adsRes, bizRes, topupRes] = await Promise.all([
    client
      .from('inbrief_ads')
      .select('*,owner:inbrief_profiles!inbrief_ads_owner_id_fkey(display_name,email)')
      .order('created_at', {ascending: false})
      .limit(100),
    client
      .from('inbrief_business_profiles')
      .select('*,owner:inbrief_profiles!inbrief_business_profiles_user_id_fkey(display_name,email)')
      .order('updated_at', {ascending: false})
      .limit(100),
    client
      .from('inbrief_wallet_topups')
      .select('*,user:inbrief_profiles!inbrief_wallet_topups_user_id_fkey(display_name,email)')
      .order('created_at', {ascending: false})
      .limit(100),
  ]);

  if (adsRes.error) throw adsRes.error;
  if (bizRes.error) throw bizRes.error;
  if (topupRes.error) throw topupRes.error;

  return {
    ads: (adsRes.data as unknown as InbriefAdRow[]) || [],
    businesses: (bizRes.data as unknown as BusinessProfileRow[]) || [],
    topups: (topupRes.data as unknown as WalletTopupRow[]) || [],
  };
}

export async function adminReviewAd(params: {
  adId: number;
  decision: 'approved' | 'rejected' | 'revoked';
  note?: string;
}): Promise<InbriefAdRow> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_admin_review_ad', {
    p_ad_id: params.adId,
    p_decision: params.decision,
    p_note: params.note || null,
  });
  if (error) throw error;
  invalidatePublicAdCache();
  return data as InbriefAdRow;
}

export async function adminReviewBusiness(params: {
  targetUserId: string;
  decision: 'verified' | 'rejected';
  note?: string;
}): Promise<BusinessProfileRow> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_admin_review_business', {
    p_target_user_id: params.targetUserId,
    p_decision: params.decision,
    p_note: params.note || null,
  });
  if (error) throw error;
  return data as BusinessProfileRow;
}

export async function adminReviewTopup(params: {
  topupId: number;
  decision: 'confirmed' | 'rejected';
  note?: string;
}): Promise<WalletTopupRow> {
  const client = getSupabaseBrowserClient();
  const {data, error} = await client.rpc('inbrief_admin_review_topup', {
    p_topup_id: params.topupId,
    p_decision: params.decision,
    p_review_note: params.note || null,
  });
  if (error) throw error;
  invalidatePublicAdCache();
  return data as WalletTopupRow;
}

// Public delivery & impression tracking
let adsSchemaAvailable: 'unknown' | 'yes' | 'no' = 'unknown';

const adPoolCache: Partial<
  Record<'feed_card' | 'sidebar', {ts: number; items: PublicAdCreative[]}>
> = {};
const adPoolInflight: Partial<
  Record<'feed_card' | 'sidebar', Promise<PublicAdCreative[]>>
> = {};
const POPULATED_CACHE_TTL_MS = 15_000;
const EMPTY_CACHE_TTL_MS = 3_000;

export function invalidatePublicAdCache(): void {
  delete adPoolCache.feed_card;
  delete adPoolCache.sidebar;
  delete adPoolInflight.feed_card;
  delete adPoolInflight.sidebar;
}

export async function fetchActivePublicAds(
  placement: 'feed_card' | 'sidebar',
  limit = 10
): Promise<PublicAdCreative[]> {
  if (adsSchemaAvailable === 'no') return [];
  try {
    const client = getSupabaseBrowserClient();
    const {data, error} = await client.rpc('inbrief_get_active_ads', {
      p_placement: placement,
      p_limit: limit,
    });
    if (error) {
      if (isMissingSchemaError(error)) {
        adsSchemaAvailable = 'no';
      }
      return [];
    }
    adsSchemaAvailable = 'yes';
    return (data as PublicAdCreative[]) || [];
  } catch {
    return [];
  }
}

export async function getCachedPublicAdsPool(
  placement: 'feed_card' | 'sidebar',
  limit = 10
): Promise<PublicAdCreative[]> {
  const now = Date.now();
  const cached = adPoolCache[placement];
  if (cached) {
    const ttl = cached.items.length > 0 ? POPULATED_CACHE_TTL_MS : EMPTY_CACHE_TTL_MS;
    if (now - cached.ts < ttl) {
      return cached.items;
    }
  }

  const existingInflight = adPoolInflight[placement];
  if (existingInflight) {
    return existingInflight;
  }

  const promise = fetchActivePublicAds(placement, limit)
    .then((items) => {
      adPoolCache[placement] = {ts: Date.now(), items};
      return items;
    })
    .finally(() => {
      if (adPoolInflight[placement] === promise) {
        delete adPoolInflight[placement];
      }
    });

  adPoolInflight[placement] = promise;
  return promise;
}

export async function recordPublicAdImpression(params: {
  adId: number;
  placement: 'feed_card' | 'sidebar';
  sessionKey: string;
}): Promise<void> {
  if (adsSchemaAvailable === 'no') return;
  try {
    const client = getSupabaseBrowserClient();
    await client.rpc('inbrief_record_ad_impression', {
      p_ad_id: params.adId,
      p_device_type: detectDeviceType(),
      p_placement: params.placement,
      p_session_key: params.sessionKey,
    });
  } catch {
    // Non-fatal analytics/billing failure on public view
  }
}

const AD_VISITOR_STORAGE_KEY = 'inbrief-ad-vid';

function getOrCreateAdVisitorId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(AD_VISITOR_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(AD_VISITOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return '';
  }
}

export async function recordPublicAdClick(params: {
  adId: number;
  placement: 'feed_card' | 'sidebar';
  sessionKey: string;
  dwellMs?: number;
  isTrusted?: boolean;
}): Promise<void> {
  if (adsSchemaAvailable === 'no') return;
  try {
    let accessToken: string | null = null;
    try {
      const client = getSupabaseBrowserClient();
      const {data} = await client.auth.getSession();
      accessToken = data.session?.access_token ?? null;
    } catch {
      accessToken = null;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await fetch('/api/ads/click', {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({
        adId: params.adId,
        placement: params.placement,
        deviceType: detectDeviceType(),
        sessionKey: params.sessionKey,
        clientVisitorId: getOrCreateAdVisitorId(),
        dwellMs: params.dwellMs,
        isTrusted: params.isTrusted ?? true,
      }),
    });

    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        result?: {low_balance_stopped?: boolean; reason?: string | null} | null;
      } | null;
      if (
        json?.result?.low_balance_stopped ||
        json?.result?.reason === 'low_balance'
      ) {
        invalidatePublicAdCache();
      }
    }
  } catch {
    // Non-fatal
  }
}

export async function fetchMyNotifications(
  userId: string,
  unreadOnly = true
): Promise<InbriefNotificationRow[]> {
  try {
    const client = getSupabaseBrowserClient();
    let query = client
      .from('inbrief_notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', {ascending: false})
      .limit(20);
    if (unreadOnly) {
      query = query.eq('is_read', false);
    }
    const {data, error} = await query;
    if (error) return [];
    return (data as InbriefNotificationRow[]) || [];
  } catch {
    return [];
  }
}

export async function markNotificationRead(
  notificationId: number
): Promise<void> {
  const client = getSupabaseBrowserClient();
  const {error} = await client.rpc('inbrief_mark_notification_read', {
    p_notification_id: notificationId,
  });
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const client = getSupabaseBrowserClient();
  const {error} = await client.rpc('inbrief_mark_all_notifications_read');
  if (error) throw error;
}

export async function enforceMyAdBalance(): Promise<number> {
  try {
    const client = getSupabaseBrowserClient();
    const {data, error} = await client.rpc('inbrief_enforce_my_ad_balance');
    if (error) return 0;
    return Number(data || 0);
  } catch {
    return 0;
  }
}
