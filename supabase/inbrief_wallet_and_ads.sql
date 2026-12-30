-- ============================================================================
-- inbrief Wallet, Incentives, Referrals & Portrait Advertising Schema
-- Run AFTER `supabase/inbrief_auth_and_moderation.sql` in Supabase SQL Editor.
-- Safe to re-run (idempotent). All monetary values are stored in integer PAISE
-- (100 paise = ₹1.00; 50 paise = ₹0.50; 10 paise = ₹0.10 per ad impression).
-- ============================================================================

-- 1. Add referral fields to existing `inbrief_profiles`
ALTER TABLE public.inbrief_profiles
  ADD COLUMN IF NOT EXISTS referral_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS referral_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_disabled boolean NOT NULL DEFAULT false;

-- Generate deterministic unique referral code helper
CREATE OR REPLACE FUNCTION public.inbrief_generate_referral_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_code text;
  v_exists boolean;
BEGIN
  LOOP
    v_code := 'INB' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 7));
    SELECT EXISTS (
      SELECT 1 FROM public.inbrief_profiles WHERE referral_code = v_code
    ) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;
  RETURN v_code;
END;
$$;

-- Trigger: assign referral code on new profile creation
CREATE OR REPLACE FUNCTION public.inbrief_assign_referral_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NEW.referral_code IS NULL OR trim(NEW.referral_code) = '' THEN
    NEW.referral_code := public.inbrief_generate_referral_code();
  ELSE
    NEW.referral_code := upper(trim(NEW.referral_code));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inbrief_assign_referral_code ON public.inbrief_profiles;
CREATE TRIGGER trg_inbrief_assign_referral_code
  BEFORE INSERT ON public.inbrief_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.inbrief_assign_referral_code();

-- Backfill referral codes for existing profiles
UPDATE public.inbrief_profiles
SET referral_code = public.inbrief_generate_referral_code()
WHERE referral_code IS NULL OR trim(referral_code) = '';

-- 2. User Wallets (integer paise — ₹1 = 100 paise)
CREATE TABLE IF NOT EXISTS public.inbrief_wallets (
  user_id uuid PRIMARY KEY REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  balance_paise bigint NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  total_earned_paise bigint NOT NULL DEFAULT 0 CHECK (total_earned_paise >= 0),
  total_topup_paise bigint NOT NULL DEFAULT 0 CHECK (total_topup_paise >= 0),
  total_spent_paise bigint NOT NULL DEFAULT 0 CHECK (total_spent_paise >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure every existing profile has a wallet row
INSERT INTO public.inbrief_wallets (user_id)
SELECT id FROM public.inbrief_profiles
ON CONFLICT (user_id) DO NOTHING;

-- Auto-create wallet on new profile insert
CREATE OR REPLACE FUNCTION public.inbrief_ensure_wallet_for_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  INSERT INTO public.inbrief_wallets (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inbrief_ensure_wallet_for_profile ON public.inbrief_profiles;
CREATE TRIGGER trg_inbrief_ensure_wallet_for_profile
  AFTER INSERT ON public.inbrief_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.inbrief_ensure_wallet_for_profile();

-- 3. Immutable Wallet Ledger
CREATE TABLE IF NOT EXISTS public.inbrief_wallet_transactions (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  tx_type text NOT NULL CHECK (tx_type IN (
    'translation_reward',
    'referral_reward',
    'topup_credit',
    'ad_spend',
    'admin_adjustment',
    'refund'
  )),
  amount_paise bigint NOT NULL, -- positive for credits, negative for debits
  balance_after_paise bigint NOT NULL,
  reference_type text,
  reference_id text,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_wallet_tx_user
  ON public.inbrief_wallet_transactions (user_id, created_at DESC);

-- Prevent double-crediting the same translation or referral event
CREATE UNIQUE INDEX IF NOT EXISTS idx_inbrief_wallet_tx_unique_reward
  ON public.inbrief_wallet_transactions (tx_type, reference_type, reference_id)
  WHERE tx_type IN ('translation_reward', 'referral_reward', 'topup_credit')
    AND reference_type IS NOT NULL
    AND reference_id IS NOT NULL;

-- Daily ad spend rollups share one ledger row per (user_id, ad_id, day)
CREATE UNIQUE INDEX IF NOT EXISTS idx_inbrief_wallet_tx_daily_ad_spend
  ON public.inbrief_wallet_transactions (user_id, tx_type, reference_type, reference_id)
  WHERE tx_type = 'ad_spend';

-- 4. Prepaid Wallet Top-Up Orders (₹100, ₹1000, ₹10000 or custom)
CREATE TABLE IF NOT EXISTS public.inbrief_wallet_topups (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  amount_paise bigint NOT NULL CHECK (amount_paise >= 1000 AND amount_paise <= 100000000),
  payment_method text NOT NULL DEFAULT 'upi_prepaid',
  payment_reference text,
  note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
  reviewed_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_wallet_topups_user
  ON public.inbrief_wallet_topups (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_wallet_topups_status
  ON public.inbrief_wallet_topups (status, created_at DESC);

-- 5. Referral Onboarding Records (max 1000 per referrer, ₹1 reward each)
CREATE TABLE IF NOT EXISTS public.inbrief_referrals (
  id bigserial PRIMARY KEY,
  referrer_id uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL UNIQUE REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  referral_code text NOT NULL,
  reward_paise bigint NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_referrals_referrer
  ON public.inbrief_referrals (referrer_id, created_at DESC);

-- 6. Business Profiles & Verification Documents
CREATE TABLE IF NOT EXISTS public.inbrief_business_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  business_name text NOT NULL,
  business_type text NOT NULL DEFAULT 'company' CHECK (business_type IN (
    'individual', 'proprietorship', 'company', 'llp', 'ngo', 'agency', 'other'
  )),
  gst_number text,
  pan_number text,
  registration_number text,
  website_url text,
  contact_phone text,
  business_address text,
  document_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  verification_status text NOT NULL DEFAULT 'unsubmitted' CHECK (verification_status IN (
    'unsubmitted', 'pending', 'verified', 'rejected'
  )),
  rejection_reason text,
  verified_at timestamptz,
  verified_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Portrait Advertisement Cards (₹1 for 10 impressions = 10 paise per impression)
CREATE TABLE IF NOT EXISTS public.inbrief_ads (
  id bigserial PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  format text NOT NULL CHECK (format IN ('portrait_mixed', 'portrait_image_fullscreen', 'text_only')),
  title text NOT NULL,
  body text,
  cta_text text DEFAULT 'Learn More',
  target_url text,
  image_url text,
  business_name text,
  placements jsonb NOT NULL DEFAULT '["feed_card","sidebar"]'::jsonb,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN (
    'pending_review', 'approved', 'rejected', 'paused', 'revoked'
  )),
  auto_approved boolean NOT NULL DEFAULT false,
  policy_accepted boolean NOT NULL DEFAULT false,
  policy_accepted_at timestamptz,
  budget_paise bigint CHECK (budget_paise IS NULL OR budget_paise >= 100),
  spent_paise bigint NOT NULL DEFAULT 0 CHECK (spent_paise >= 0),
  impressions_total bigint NOT NULL DEFAULT 0,
  impressions_mobile bigint NOT NULL DEFAULT 0,
  impressions_desktop bigint NOT NULL DEFAULT 0,
  clicks_total bigint NOT NULL DEFAULT 0,
  clicks_mobile bigint NOT NULL DEFAULT 0,
  clicks_desktop bigint NOT NULL DEFAULT 0,
  clicks_invalid bigint NOT NULL DEFAULT 0,
  review_note text,
  revoke_reason text,
  reviewed_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent migration for existing deployments to allow text_only ads
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'inbrief_ads'
      AND column_name = 'image_url' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.inbrief_ads ALTER COLUMN image_url DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'inbrief_ads_format_check'
      AND conrelid = 'public.inbrief_ads'::regclass
  ) THEN
    ALTER TABLE public.inbrief_ads DROP CONSTRAINT inbrief_ads_format_check;
  END IF;

  ALTER TABLE public.inbrief_ads
    ADD CONSTRAINT inbrief_ads_format_check
    CHECK (format IN ('portrait_mixed', 'portrait_image_fullscreen', 'text_only'));

  ALTER TABLE public.inbrief_ads
    ADD COLUMN IF NOT EXISTS clicks_invalid bigint NOT NULL DEFAULT 0;
END $$;

CREATE INDEX IF NOT EXISTS idx_inbrief_ads_active
  ON public.inbrief_ads (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_ads_owner
  ON public.inbrief_ads (owner_id, created_at DESC);

-- 8. Ad Impression & Click Event Tables (for per-card & device analytics)
CREATE TABLE IF NOT EXISTS public.inbrief_ad_impressions (
  id bigserial PRIMARY KEY,
  ad_id bigint NOT NULL REFERENCES public.inbrief_ads(id) ON DELETE CASCADE,
  device_type text NOT NULL CHECK (device_type IN ('mobile', 'desktop')),
  placement text NOT NULL DEFAULT 'feed_card',
  session_key text,
  cost_paise integer NOT NULL DEFAULT 10,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_ad_impressions_ad_date
  ON public.inbrief_ad_impressions (ad_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_ad_impressions_dedupe
  ON public.inbrief_ad_impressions (ad_id, session_key, created_at DESC);

CREATE TABLE IF NOT EXISTS public.inbrief_ad_clicks (
  id bigserial PRIMARY KEY,
  ad_id bigint NOT NULL REFERENCES public.inbrief_ads(id) ON DELETE CASCADE,
  device_type text NOT NULL CHECK (device_type IN ('mobile', 'desktop')),
  placement text NOT NULL DEFAULT 'feed_card',
  session_key text,
  is_valid boolean NOT NULL DEFAULT true,
  cost_paise integer NOT NULL DEFAULT 0,
  visitor_hash text,
  network_hash text,
  invalid_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent migration for existing deployments to add invalid-click & CPC audit columns
ALTER TABLE public.inbrief_ad_clicks
  ADD COLUMN IF NOT EXISTS is_valid boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS cost_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS visitor_hash text,
  ADD COLUMN IF NOT EXISTS network_hash text,
  ADD COLUMN IF NOT EXISTS invalid_reason text;

CREATE INDEX IF NOT EXISTS idx_inbrief_ad_clicks_ad_date
  ON public.inbrief_ad_clicks (ad_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_ad_clicks_visitor_window
  ON public.inbrief_ad_clicks (ad_id, visitor_hash, created_at DESC)
  WHERE is_valid = true AND visitor_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inbrief_ad_clicks_visitor_global
  ON public.inbrief_ad_clicks (visitor_hash, created_at DESC)
  WHERE is_valid = true AND visitor_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inbrief_ad_clicks_network_window
  ON public.inbrief_ad_clicks (ad_id, network_hash, created_at DESC)
  WHERE is_valid = true AND network_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inbrief_ad_clicks_session_window
  ON public.inbrief_ad_clicks (ad_id, session_key, created_at DESC)
  WHERE session_key IS NOT NULL;

-- ============================================================================
-- Storage Buckets for Ad Creatives (public) & Verification Docs (private)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('inbrief-ads', 'inbrief-ads', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('inbrief-business-docs', 'inbrief-business-docs', false)
ON CONFLICT (id) DO NOTHING;

-- Storage Policies (safe to re-run)
DROP POLICY IF EXISTS inbrief_ads_public_read ON storage.objects;
CREATE POLICY inbrief_ads_public_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'inbrief-ads');

DROP POLICY IF EXISTS inbrief_ads_auth_upload ON storage.objects;
CREATE POLICY inbrief_ads_auth_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'inbrief-ads'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS inbrief_business_docs_owner_insert ON storage.objects;
CREATE POLICY inbrief_business_docs_owner_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'inbrief-business-docs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS inbrief_business_docs_owner_or_admin_read ON storage.objects;
CREATE POLICY inbrief_business_docs_owner_or_admin_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'inbrief-business-docs'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.inbrief_is_super_admin()
      OR public.inbrief_is_moderator()
    )
  );

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
ALTER TABLE public.inbrief_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_wallet_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_ad_impressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_ad_clicks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inbrief_wallets_select ON public.inbrief_wallets;
CREATE POLICY inbrief_wallets_select ON public.inbrief_wallets
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.inbrief_is_super_admin());

DROP POLICY IF EXISTS inbrief_wallet_tx_select ON public.inbrief_wallet_transactions;
CREATE POLICY inbrief_wallet_tx_select ON public.inbrief_wallet_transactions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.inbrief_is_super_admin());

DROP POLICY IF EXISTS inbrief_wallet_topups_select ON public.inbrief_wallet_topups;
CREATE POLICY inbrief_wallet_topups_select ON public.inbrief_wallet_topups
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.inbrief_is_moderator());

DROP POLICY IF EXISTS inbrief_referrals_select ON public.inbrief_referrals;
CREATE POLICY inbrief_referrals_select ON public.inbrief_referrals
  FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referred_user_id = auth.uid() OR public.inbrief_is_super_admin());

DROP POLICY IF EXISTS inbrief_business_profiles_select ON public.inbrief_business_profiles;
CREATE POLICY inbrief_business_profiles_select ON public.inbrief_business_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.inbrief_is_moderator());

DROP POLICY IF EXISTS inbrief_ads_select ON public.inbrief_ads;
CREATE POLICY inbrief_ads_select ON public.inbrief_ads
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.inbrief_is_moderator() OR status = 'approved');

DROP POLICY IF EXISTS inbrief_ad_impressions_select ON public.inbrief_ad_impressions;
CREATE POLICY inbrief_ad_impressions_select ON public.inbrief_ad_impressions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.inbrief_ads a
      WHERE a.id = ad_id AND (a.owner_id = auth.uid() OR public.inbrief_is_moderator())
    )
  );

DROP POLICY IF EXISTS inbrief_ad_clicks_select ON public.inbrief_ad_clicks;
CREATE POLICY inbrief_ad_clicks_select ON public.inbrief_ad_clicks
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.inbrief_ads a
      WHERE a.id = ad_id AND (a.owner_id = auth.uid() OR public.inbrief_is_moderator())
    )
  );

-- ============================================================================
-- Internal Atomic Wallet Credit Helper (NOT granted to client roles)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.inbrief_internal_credit_wallet(
  p_user_id uuid,
  p_amount_paise bigint,
  p_tx_type text,
  p_reference_type text,
  p_reference_id text,
  p_description text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_new_balance bigint;
BEGIN
  IF p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Credit amount must be positive.';
  END IF;

  INSERT INTO public.inbrief_wallets (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Skip cleanly if this exact reward was already credited
  IF p_tx_type IN ('translation_reward', 'referral_reward', 'topup_credit')
     AND p_reference_type IS NOT NULL
     AND p_reference_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.inbrief_wallet_transactions
       WHERE tx_type = p_tx_type
         AND reference_type = p_reference_type
         AND reference_id = p_reference_id
     ) THEN
    SELECT balance_paise INTO v_new_balance
    FROM public.inbrief_wallets
    WHERE user_id = p_user_id;
    RETURN v_new_balance;
  END IF;

  UPDATE public.inbrief_wallets
  SET balance_paise = balance_paise + p_amount_paise,
      total_earned_paise = total_earned_paise + CASE WHEN p_tx_type IN ('translation_reward', 'referral_reward') THEN p_amount_paise ELSE 0 END,
      total_topup_paise = total_topup_paise + CASE WHEN p_tx_type = 'topup_credit' THEN p_amount_paise ELSE 0 END,
      updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance_paise INTO v_new_balance;

  INSERT INTO public.inbrief_wallet_transactions (
    user_id, tx_type, amount_paise, balance_after_paise,
    reference_type, reference_id, description
  )
  VALUES (
    p_user_id, p_tx_type, p_amount_paise, v_new_balance,
    p_reference_type, p_reference_id, p_description
  );

  RETURN v_new_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.inbrief_internal_credit_wallet(uuid, bigint, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- Update `inbrief_review_translation_edit` to reward ₹0.50 (50 paise) on approval
-- ============================================================================
CREATE OR REPLACE FUNCTION public.inbrief_review_translation_edit(
  p_edit_id bigint,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS public.inbrief_translation_edits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_edit public.inbrief_translation_edits;
  v_updated_id bigint;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Moderator or super admin access required.';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  SELECT * INTO v_edit FROM public.inbrief_translation_edits WHERE id = p_edit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission not found.';
  END IF;
  IF v_edit.status <> 'pending' THEN
    RAISE EXCEPTION 'This submission has already been reviewed.';
  END IF;

  IF NOT public.inbrief_can_moderate_language(v_edit.language_code) THEN
    RAISE EXCEPTION 'You are not assigned to moderate % translations.', v_edit.language_code;
  END IF;

  PERFORM public.inbrief_assert_article_editable(v_edit.article_id, v_role);

  IF p_decision = 'approved' THEN
    UPDATE public.inbrief_translated
    SET title = v_edit.proposed_title,
        body = v_edit.proposed_body,
        translated_at = now()
    WHERE article_id = v_edit.article_id
      AND lower(language_code) = lower(v_edit.language_code)
    RETURNING id INTO v_updated_id;

    IF v_updated_id IS NULL THEN
      INSERT INTO public.inbrief_translated (
        article_id, language_code, language_name, source_language, title, body, translated_at
      )
      VALUES (
        v_edit.article_id,
        lower(v_edit.language_code),
        coalesce(v_edit.language_name, v_edit.language_code),
        'en',
        v_edit.proposed_title,
        v_edit.proposed_body,
        now()
      )
      RETURNING id INTO v_updated_id;
    END IF;

    -- Credit ₹0.50 (50 paise) reward to the translator
    PERFORM public.inbrief_internal_credit_wallet(
      v_edit.submitted_by,
      50,
      'translation_reward',
      'translation_edit',
      p_edit_id::text,
      format('Approved %s translation for article #%s (₹0.50)', upper(v_edit.language_code), v_edit.article_id)
    );
  END IF;

  UPDATE public.inbrief_translation_edits
  SET status = p_decision,
      translated_id = coalesce(v_updated_id, translated_id),
      reviewed_by = v_uid,
      review_note = nullif(trim(coalesce(p_review_note, '')), ''),
      reviewed_at = now()
  WHERE id = p_edit_id
  RETURNING * INTO v_edit;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, language_code, details)
  VALUES (
    v_uid,
    CASE WHEN p_decision = 'approved' THEN 'approve_translation_edit' ELSE 'reject_translation_edit' END,
    'translation_edit',
    p_edit_id::text,
    v_edit.language_code,
    jsonb_build_object(
      'article_id', v_edit.article_id,
      'reward_paise', CASE WHEN p_decision = 'approved' THEN 50 ELSE 0 END,
      'note', v_edit.review_note
    )
  );

  RETURN v_edit;
END;
$$;

-- ============================================================================
-- Referral Claim RPC (₹1.00 = 100 paise, max 1000 invites per referrer)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.inbrief_claim_referral(p_referral_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_referral_code, '')));
  v_new_profile public.inbrief_profiles;
  v_referrer public.inbrief_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF v_code = '' THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'empty_code');
  END IF;

  SELECT * INTO v_new_profile FROM public.inbrief_profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;
  IF v_new_profile.referred_by IS NOT NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'already_claimed');
  END IF;

  SELECT * INTO v_referrer FROM public.inbrief_profiles WHERE upper(referral_code) = v_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'invalid_code');
  END IF;
  IF v_referrer.id = v_uid THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'self_referral');
  END IF;
  IF v_referrer.referral_disabled OR v_referrer.referral_count >= 1000 THEN
    UPDATE public.inbrief_profiles
    SET referral_disabled = true
    WHERE id = v_referrer.id;
    RETURN jsonb_build_object('claimed', false, 'reason', 'limit_reached');
  END IF;

  INSERT INTO public.inbrief_referrals (referrer_id, referred_user_id, referral_code, reward_paise)
  VALUES (v_referrer.id, v_uid, v_code, 100)
  ON CONFLICT (referred_user_id) DO NOTHING;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'already_claimed');
  END IF;

  UPDATE public.inbrief_profiles
  SET referred_by = v_referrer.id,
      updated_at = now()
  WHERE id = v_uid;

  UPDATE public.inbrief_profiles
  SET referral_count = referral_count + 1,
      referral_disabled = ((referral_count + 1) >= 1000),
      updated_at = now()
  WHERE id = v_referrer.id;

  PERFORM public.inbrief_internal_credit_wallet(
    v_referrer.id,
    100,
    'referral_reward',
    'referral',
    v_uid::text,
    'Referral onboarding bonus (₹1.00)'
  );

  RETURN jsonb_build_object('claimed', true, 'reward_paise', 100);
END;
$$;

-- ============================================================================
-- Prepaid Top-Up RPCs (User request -> Admin/Staff verification & credit)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.inbrief_create_topup_order(
  p_amount_paise bigint,
  p_payment_method text DEFAULT 'upi_prepaid',
  p_payment_reference text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS public.inbrief_wallet_topups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.inbrief_wallet_topups;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise < 1000 THEN
    RAISE EXCEPTION 'Minimum prepaid top-up amount is ₹10.';
  END IF;
  IF p_amount_paise > 100000000 THEN
    RAISE EXCEPTION 'Maximum single top-up amount is ₹10,00,000.';
  END IF;

  INSERT INTO public.inbrief_wallet_topups (
    user_id, amount_paise, payment_method, payment_reference, note, status
  )
  VALUES (
    v_uid,
    p_amount_paise,
    coalesce(nullif(trim(p_payment_method), ''), 'upi_prepaid'),
    nullif(trim(coalesce(p_payment_reference, '')), ''),
    nullif(trim(coalesce(p_note, '')), ''),
    'pending'
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.inbrief_admin_review_topup(
  p_topup_id bigint,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS public.inbrief_wallet_topups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.inbrief_wallet_topups;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_super_admin() THEN
    RAISE EXCEPTION 'Super admin access required to confirm top-ups.';
  END IF;
  IF p_decision NOT IN ('confirmed', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be confirmed or rejected.';
  END IF;

  SELECT * INTO v_row FROM public.inbrief_wallet_topups WHERE id = p_topup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Top-up order not found.';
  END IF;
  IF v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'Top-up order was already processed.';
  END IF;

  IF p_decision = 'confirmed' THEN
    PERFORM public.inbrief_internal_credit_wallet(
      v_row.user_id,
      v_row.amount_paise,
      'topup_credit',
      'topup',
      p_topup_id::text,
      format('Prepaid wallet top-up #%s confirmed', p_topup_id)
    );
  END IF;

  UPDATE public.inbrief_wallet_topups
  SET status = p_decision,
      reviewed_by = v_uid,
      review_note = nullif(trim(coalesce(p_review_note, '')), ''),
      reviewed_at = now()
  WHERE id = p_topup_id
  RETURNING * INTO v_row;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_decision = 'confirmed' THEN 'confirm_topup' ELSE 'reject_topup' END,
    'wallet_topup',
    p_topup_id::text,
    jsonb_build_object('amount_paise', v_row.amount_paise, 'user_id', v_row.user_id, 'note', v_row.review_note)
  );

  RETURN v_row;
END;
$$;

-- ============================================================================
-- Business Verification RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.inbrief_upsert_business_profile(
  p_business_name text,
  p_business_type text,
  p_gst_number text DEFAULT NULL,
  p_pan_number text DEFAULT NULL,
  p_registration_number text DEFAULT NULL,
  p_website_url text DEFAULT NULL,
  p_contact_phone text DEFAULT NULL,
  p_business_address text DEFAULT NULL,
  p_document_urls jsonb DEFAULT '[]'::jsonb
)
RETURNS public.inbrief_business_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := trim(coalesce(p_business_name, ''));
  v_docs jsonb := coalesce(p_document_urls, '[]'::jsonb);
  v_next_status text;
  v_row public.inbrief_business_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'Business name is required.';
  END IF;
  IF p_business_type NOT IN ('individual', 'proprietorship', 'company', 'llp', 'ngo', 'agency', 'other') THEN
    RAISE EXCEPTION 'Invalid business type.';
  END IF;

  v_next_status := CASE
    WHEN jsonb_typeof(v_docs) = 'array' AND jsonb_array_length(v_docs) > 0 THEN 'pending'
    ELSE 'unsubmitted'
  END;

  INSERT INTO public.inbrief_business_profiles (
    user_id, business_name, business_type, gst_number, pan_number,
    registration_number, website_url, contact_phone, business_address,
    document_urls, verification_status, rejection_reason, updated_at
  )
  VALUES (
    v_uid, v_name, p_business_type,
    nullif(trim(coalesce(p_gst_number, '')), ''),
    nullif(trim(coalesce(p_pan_number, '')), ''),
    nullif(trim(coalesce(p_registration_number, '')), ''),
    nullif(trim(coalesce(p_website_url, '')), ''),
    nullif(trim(coalesce(p_contact_phone, '')), ''),
    nullif(trim(coalesce(p_business_address, '')), ''),
    v_docs, v_next_status, NULL, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    business_name = EXCLUDED.business_name,
    business_type = EXCLUDED.business_type,
    gst_number = EXCLUDED.gst_number,
    pan_number = EXCLUDED.pan_number,
    registration_number = EXCLUDED.registration_number,
    website_url = EXCLUDED.website_url,
    contact_phone = EXCLUDED.contact_phone,
    business_address = EXCLUDED.business_address,
    document_urls = EXCLUDED.document_urls,
    verification_status = CASE
      WHEN inbrief_business_profiles.verification_status = 'verified'
           AND inbrief_business_profiles.document_urls = EXCLUDED.document_urls
        THEN 'verified'
      ELSE EXCLUDED.verification_status
    END,
    rejection_reason = NULL,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.inbrief_admin_review_business(
  p_target_user_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS public.inbrief_business_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.inbrief_business_profiles;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Administrator or staff access required.';
  END IF;
  IF p_decision NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be verified or rejected.';
  END IF;

  UPDATE public.inbrief_business_profiles
  SET verification_status = p_decision,
      rejection_reason = CASE WHEN p_decision = 'rejected' THEN nullif(trim(coalesce(p_note, '')), '') ELSE NULL END,
      verified_at = CASE WHEN p_decision = 'verified' THEN now() ELSE NULL END,
      verified_by = v_uid,
      updated_at = now()
  WHERE user_id = p_target_user_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business profile not found.';
  END IF;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_decision = 'verified' THEN 'verify_business' ELSE 'reject_business' END,
    'business_profile',
    p_target_user_id::text,
    jsonb_build_object('business_name', v_row.business_name, 'note', nullif(trim(coalesce(p_note, '')), ''))
  );

  RETURN v_row;
END;
$$;

-- ============================================================================
-- Notifications, Balance Thresholds (₹100 create / ₹10 active), Ad Lifecycle
-- ============================================================================
-- 9. User Notifications (e.g., ads stopped due to low wallet balance)
CREATE TABLE IF NOT EXISTS public.inbrief_notifications (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  notification_type text NOT NULL DEFAULT 'low_balance_ads_stopped' CHECK (
    notification_type IN ('low_balance_ads_stopped', 'topup_confirmed', 'ad_status', 'general')
  ),
  title text NOT NULL,
  message text NOT NULL,
  action_url text DEFAULT '/wallet',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_notifications_user_unread
  ON public.inbrief_notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.inbrief_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inbrief_notifications_select ON public.inbrief_notifications;
CREATE POLICY inbrief_notifications_select ON public.inbrief_notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.inbrief_is_super_admin());

-- Internal helper: pause all active ads and notify creator when balance < ₹10.00 (1000 paise)
CREATE OR REPLACE FUNCTION public.inbrief_internal_stop_ads_for_low_balance(
  p_user_id uuid,
  p_balance_paise bigint
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_stopped_count integer := 0;
  v_balance_inr numeric(12, 2) := round(coalesce(p_balance_paise, 0)::numeric / 100.0, 2);
BEGIN
  UPDATE public.inbrief_ads
  SET status = 'paused',
      review_note = format(
        'Stopped automatically: wallet balance (%s) dropped below ₹10.00. Please top up your wallet to resume displaying your ads.',
        '₹' || to_char(v_balance_inr, 'FM999999990.00')
      ),
      updated_at = now()
  WHERE owner_id = p_user_id
    AND status = 'approved';

  GET DIAGNOSTICS v_stopped_count = ROW_COUNT;

  IF v_stopped_count > 0 OR NOT EXISTS (
    SELECT 1
    FROM public.inbrief_notifications
    WHERE user_id = p_user_id
      AND notification_type = 'low_balance_ads_stopped'
      AND is_read = false
  ) THEN
    IF v_stopped_count > 0 OR EXISTS (
      SELECT 1 FROM public.inbrief_ads WHERE owner_id = p_user_id AND status IN ('approved', 'paused')
    ) THEN
      INSERT INTO public.inbrief_notifications (
        user_id, notification_type, title, message, action_url
      )
      VALUES (
        p_user_id,
        'low_balance_ads_stopped',
        'Your ads have stopped — low wallet balance',
        format(
          'Your advertisements have stopped displaying because your wallet balance is ₹%s (below the ₹10.00 minimum). Please top up your wallet to resume your ads.',
          to_char(v_balance_inr, 'FM999999990.00')
        ),
        '/wallet'
      );
    END IF;
  END IF;

  RETURN v_stopped_count;
END;
$$;

REVOKE ALL ON FUNCTION public.inbrief_internal_stop_ads_for_low_balance(uuid, bigint) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.inbrief_mark_notification_read(p_notification_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  UPDATE public.inbrief_notifications
  SET is_read = true
  WHERE id = p_notification_id
    AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.inbrief_mark_all_notifications_read()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  UPDATE public.inbrief_notifications
  SET is_read = true
  WHERE user_id = v_uid
    AND is_read = false;
END;
$$;

-- Owner-triggered sync to stop any still-approved ads if wallet balance < ₹10.00
CREATE OR REPLACE FUNCTION public.inbrief_enforce_my_ad_balance()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_balance bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  SELECT coalesce(balance_paise, 0) INTO v_balance
  FROM public.inbrief_wallets
  WHERE user_id = v_uid;

  IF coalesce(v_balance, 0) < 1000 THEN
    RETURN public.inbrief_internal_stop_ads_for_low_balance(v_uid, coalesce(v_balance, 0));
  END IF;
  RETURN 0;
END;
$$;

-- Enforce minimum ₹100.00 (10000 paise) balance to create an advertisement
CREATE OR REPLACE FUNCTION public.inbrief_create_ad(
  p_format text,
  p_title text,
  p_image_url text,
  p_body text DEFAULT NULL,
  p_cta_text text DEFAULT 'Learn More',
  p_target_url text DEFAULT NULL,
  p_budget_paise bigint DEFAULT NULL,
  p_placements jsonb DEFAULT '["feed_card","sidebar"]'::jsonb,
  p_policy_accepted boolean DEFAULT false
)
RETURNS public.inbrief_ads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_balance_paise bigint := 0;
  v_business public.inbrief_business_profiles;
  v_auto_approve boolean := false;
  v_status text := 'pending_review';
  v_ad public.inbrief_ads;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT coalesce(balance_paise, 0) INTO v_balance_paise
  FROM public.inbrief_wallets
  WHERE user_id = v_uid;

  IF coalesce(v_balance_paise, 0) < 10000 THEN
    RAISE EXCEPTION 'A minimum wallet balance of ₹100.00 is required to create an advertisement. Please top up your wallet first.';
  END IF;

  IF NOT coalesce(p_policy_accepted, false) THEN
    RAISE EXCEPTION 'You must confirm compliance with advertising guidelines and Indian law.';
  END IF;
  IF p_format NOT IN ('portrait_mixed', 'portrait_image_fullscreen', 'text_only') THEN
    RAISE EXCEPTION 'Advertisement card must be portrait image + text, full-screen portrait, or text-only.';
  END IF;
  IF trim(coalesce(p_title, '')) = '' THEN
    RAISE EXCEPTION 'Advertisement title is required.';
  END IF;
  IF p_format <> 'text_only' AND (trim(coalesce(p_image_url, '')) = '' OR p_image_url !~* '^https?://') THEN
    RAISE EXCEPTION 'A valid https:// or http:// portrait image URL is required.';
  END IF;
  IF p_target_url IS NOT NULL AND trim(p_target_url) <> '' AND p_target_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Destination URL must start with https:// or http://.';
  END IF;
  IF p_format IN ('portrait_mixed', 'text_only') AND trim(coalesce(p_body, '')) = '' THEN
    RAISE EXCEPTION 'Ad description text is required for this advertisement format.';
  END IF;
  IF p_budget_paise IS NOT NULL AND p_budget_paise < 100 THEN
    RAISE EXCEPTION 'Minimum campaign budget is ₹1 (10 impressions).';
  END IF;

  -- Check verified business with valid submitted documents for auto-approval
  SELECT * INTO v_business
  FROM public.inbrief_business_profiles
  WHERE user_id = v_uid;

  IF FOUND
     AND v_business.verification_status = 'verified'
     AND jsonb_typeof(v_business.document_urls) = 'array'
     AND jsonb_array_length(v_business.document_urls) > 0 THEN
    v_auto_approve := true;
    v_status := 'approved';
  END IF;

  INSERT INTO public.inbrief_ads (
    owner_id, format, title, body, cta_text, target_url, image_url,
    business_name, placements, status, auto_approved, policy_accepted,
    policy_accepted_at, budget_paise
  )
  VALUES (
    v_uid, p_format, trim(p_title),
    nullif(trim(coalesce(p_body, '')), ''),
    coalesce(
      nullif(trim(coalesce(p_cta_text, '')), ''),
      CASE WHEN p_format = 'text_only' THEN 'Visit Site' ELSE 'Learn More' END
    ),
    nullif(trim(coalesce(p_target_url, '')), ''),
    CASE WHEN p_format = 'text_only' THEN NULL ELSE trim(p_image_url) END,
    v_business.business_name,
    coalesce(p_placements, '["feed_card","sidebar"]'::jsonb),
    v_status, v_auto_approve, true, now(), p_budget_paise
  )
  RETURNING * INTO v_ad;

  IF v_auto_approve THEN
    INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
    VALUES (
      v_uid, 'auto_approve_ad', 'ad', v_ad.id::text,
      jsonb_build_object('business_name', v_business.business_name, 'title', v_ad.title)
    );
  END IF;

  RETURN v_ad;
END;
$$;

-- Owner pause / resume (only between approved <-> paused; requires >= ₹10.00 to resume)
CREATE OR REPLACE FUNCTION public.inbrief_set_my_ad_paused(
  p_ad_id bigint,
  p_paused boolean
)
RETURNS public.inbrief_ads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_balance_paise bigint := 0;
  v_ad public.inbrief_ads;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_ad FROM public.inbrief_ads WHERE id = p_ad_id FOR UPDATE;
  IF NOT FOUND OR v_ad.owner_id <> v_uid THEN
    RAISE EXCEPTION 'Advertisement not found.';
  END IF;

  IF p_paused AND v_ad.status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved ads can be paused.';
  END IF;
  IF NOT p_paused AND v_ad.status <> 'paused' THEN
    RAISE EXCEPTION 'Only paused ads can be resumed.';
  END IF;

  IF NOT p_paused THEN
    SELECT coalesce(balance_paise, 0) INTO v_balance_paise
    FROM public.inbrief_wallets
    WHERE user_id = v_uid;

    IF coalesce(v_balance_paise, 0) < 1000 THEN
      RAISE EXCEPTION 'Your wallet balance is below ₹10.00. Please top up your wallet before resuming this advertisement.';
    END IF;
  END IF;

  UPDATE public.inbrief_ads
  SET status = CASE WHEN p_paused THEN 'paused' ELSE 'approved' END,
      review_note = CASE WHEN p_paused THEN review_note ELSE NULL END,
      updated_at = now()
  WHERE id = p_ad_id
  RETURNING * INTO v_ad;

  RETURN v_ad;
END;
$$;

-- Admin / Staff review or revoke an advertisement
CREATE OR REPLACE FUNCTION public.inbrief_admin_review_ad(
  p_ad_id bigint,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS public.inbrief_ads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ad public.inbrief_ads;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Administrator or staff access required.';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RAISE EXCEPTION 'Decision must be approved, rejected, or revoked.';
  END IF;

  UPDATE public.inbrief_ads
  SET status = p_decision,
      review_note = nullif(trim(coalesce(p_note, '')), ''),
      revoke_reason = CASE WHEN p_decision = 'revoked' THEN nullif(trim(coalesce(p_note, '')), '') ELSE NULL END,
      reviewed_by = v_uid,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_ad_id
  RETURNING * INTO v_ad;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Advertisement not found.';
  END IF;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
  VALUES (
    v_uid,
    CASE p_decision
      WHEN 'approved' THEN 'approve_ad'
      WHEN 'rejected' THEN 'reject_ad'
      ELSE 'revoke_ad'
    END,
    'ad',
    p_ad_id::text,
    jsonb_build_object('title', v_ad.title, 'note', nullif(trim(coalesce(p_note, '')), ''))
  );

  RETURN v_ad;
END;
$$;

-- ============================================================================
-- Public Ad Delivery & Impression/Click Billing
-- - Cost: ₹1 for 10 impressions (10 paise per impression)
-- - Minimum active balance: ₹10.00 (1000 paise); below ₹10 all ads stop & notify owner
-- ============================================================================
CREATE OR REPLACE FUNCTION public.inbrief_get_active_ads(
  p_placement text DEFAULT 'feed_card',
  p_limit integer DEFAULT 3
)
RETURNS TABLE (
  id bigint,
  format text,
  title text,
  body text,
  cta_text text,
  target_url text,
  image_url text,
  business_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    a.id, a.format, a.title, a.body, a.cta_text,
    a.target_url, a.image_url, a.business_name
  FROM public.inbrief_ads a
  JOIN public.inbrief_wallets w ON w.user_id = a.owner_id
  WHERE a.status = 'approved'
    AND w.balance_paise >= 1000
    AND (a.budget_paise IS NULL OR a.spent_paise + 10 <= a.budget_paise)
    AND (a.starts_at IS NULL OR a.starts_at <= now())
    AND (a.ends_at IS NULL OR a.ends_at >= now())
    AND (a.placements ? p_placement)
  ORDER BY random()
  LIMIT greatest(1, least(coalesce(p_limit, 3), 10));
$$;

CREATE OR REPLACE FUNCTION public.inbrief_record_ad_impression(
  p_ad_id bigint,
  p_device_type text DEFAULT 'desktop',
  p_placement text DEFAULT 'feed_card',
  p_session_key text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_ad public.inbrief_ads;
  v_wallet public.inbrief_wallets;
  v_device text := CASE WHEN lower(p_device_type) = 'mobile' THEN 'mobile' ELSE 'desktop' END;
  v_new_balance bigint;
  v_day_key text := p_ad_id::text || ':' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
BEGIN
  SELECT * INTO v_ad FROM public.inbrief_ads WHERE id = p_ad_id FOR UPDATE;
  IF NOT FOUND OR v_ad.status <> 'approved' THEN
    RETURN false;
  END IF;
  IF v_ad.budget_paise IS NOT NULL AND v_ad.spent_paise + 10 > v_ad.budget_paise THEN
    RETURN false;
  END IF;

  -- Short deduplication window per session_key (avoids double billing on rerenders)
  IF p_session_key IS NOT NULL AND trim(p_session_key) <> '' THEN
    IF EXISTS (
      SELECT 1 FROM public.inbrief_ad_impressions
      WHERE ad_id = p_ad_id
        AND session_key = trim(p_session_key)
        AND created_at >= now() - interval '5 seconds'
    ) THEN
      RETURN false;
    END IF;
  END IF;

  SELECT * INTO v_wallet FROM public.inbrief_wallets WHERE user_id = v_ad.owner_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance_paise < 1000 THEN
    PERFORM public.inbrief_internal_stop_ads_for_low_balance(
      v_ad.owner_id,
      coalesce(v_wallet.balance_paise, 0)
    );
    RETURN false;
  END IF;

  UPDATE public.inbrief_wallets
  SET balance_paise = balance_paise - 10,
      total_spent_paise = total_spent_paise + 10,
      updated_at = now()
  WHERE user_id = v_ad.owner_id
  RETURNING balance_paise INTO v_new_balance;

  UPDATE public.inbrief_ads
  SET spent_paise = spent_paise + 10,
      impressions_total = impressions_total + 1,
      impressions_mobile = impressions_mobile + CASE WHEN v_device = 'mobile' THEN 1 ELSE 0 END,
      impressions_desktop = impressions_desktop + CASE WHEN v_device = 'desktop' THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE id = p_ad_id;

  INSERT INTO public.inbrief_ad_impressions (ad_id, device_type, placement, session_key, cost_paise)
  VALUES (p_ad_id, v_device, coalesce(p_placement, 'feed_card'), nullif(trim(coalesce(p_session_key, '')), ''), 10);

  INSERT INTO public.inbrief_wallet_transactions (
    user_id, tx_type, amount_paise, balance_after_paise,
    reference_type, reference_id, description
  )
  VALUES (
    v_ad.owner_id, 'ad_spend', -10, v_new_balance,
    'ad_daily', v_day_key,
    format('Ad #%s daily impressions (₹1 / 10 impressions)', p_ad_id)
  )
  ON CONFLICT (user_id, tx_type, reference_type, reference_id)
  WHERE tx_type = 'ad_spend'
  DO UPDATE SET
    amount_paise = inbrief_wallet_transactions.amount_paise - 10,
    balance_after_paise = v_new_balance,
    created_at = now();

  -- If this impression dropped the wallet below ₹10.00, stop all active ads & notify user
  IF v_new_balance < 1000 THEN
    PERFORM public.inbrief_internal_stop_ads_for_low_balance(v_ad.owner_id, v_new_balance);
  END IF;

  RETURN true;
END;
$$;

-- Fair CPC (₹5.00 = 500 paise) + Google-style Invalid Click Protection
DROP FUNCTION IF EXISTS public.inbrief_record_ad_click(bigint, text, text, text);
DROP FUNCTION IF EXISTS public.inbrief_record_ad_click(bigint, text, text, text, text, text, integer, boolean, text);

CREATE OR REPLACE FUNCTION public.inbrief_record_ad_click(
  p_ad_id bigint,
  p_device_type text DEFAULT 'desktop',
  p_placement text DEFAULT 'feed_card',
  p_session_key text DEFAULT NULL,
  p_visitor_hash text DEFAULT NULL,
  p_network_hash text DEFAULT NULL,
  p_dwell_ms integer DEFAULT NULL,
  p_client_valid boolean DEFAULT true,
  p_client_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ad public.inbrief_ads;
  v_wallet public.inbrief_wallets;
  v_device text := CASE WHEN lower(coalesce(p_device_type, '')) = 'mobile' THEN 'mobile' ELSE 'desktop' END;
  v_placement text := coalesce(nullif(trim(p_placement), ''), 'feed_card');
  v_session_key text := nullif(trim(coalesce(p_session_key, '')), '');
  v_headers jsonb := '{}'::jsonb;
  v_ua text := '';
  v_ip text := '';
  v_visitor_hash text := nullif(trim(coalesce(p_visitor_hash, '')), '');
  v_network_hash text := nullif(trim(coalesce(p_network_hash, '')), '');
  v_invalid_reason text := NULL;
  v_remaining_budget bigint;
  v_click_cost integer := 500; -- ₹5.00 per valid click
  v_new_balance bigint;
  v_day_key text := p_ad_id::text || ':' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
BEGIN
  SELECT * INTO v_ad FROM public.inbrief_ads WHERE id = p_ad_id FOR UPDATE;
  IF NOT FOUND OR v_ad.status <> 'approved' THEN
    RETURN jsonb_build_object('charged', false, 'valid', false, 'cost_paise', 0, 'reason', 'inactive_ad');
  END IF;

  IF nullif(trim(coalesce(v_ad.target_url, '')), '') IS NULL THEN
    RETURN jsonb_build_object('charged', false, 'valid', false, 'cost_paise', 0, 'reason', 'no_target_url');
  END IF;

  -- Extract server HTTP headers as fallback if client hashes are omitted
  BEGIN
    v_headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    v_headers := '{}'::jsonb;
  END;
  v_ua := coalesce(v_headers->>'user-agent', '');
  v_ip := coalesce(
    nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), ''),
    nullif(trim(coalesce(v_headers->>'cf-connecting-ip', '')), ''),
    nullif(trim(coalesce(v_headers->>'x-real-ip', '')), ''),
    ''
  );

  IF v_network_hash IS NULL AND (v_ip <> '' OR v_ua <> '') THEN
    v_network_hash := md5(v_ip || '|' || v_ua);
  END IF;
  IF v_visitor_hash IS NULL THEN
    v_visitor_hash := coalesce(v_network_hash, v_session_key);
  END IF;

  -- 1. Advertiser self-click protection
  IF v_uid IS NOT NULL AND v_uid = v_ad.owner_id THEN
    v_invalid_reason := 'self_click';
  -- 2. Upstream server pre-validation / untrusted synthetic click
  ELSIF NOT coalesce(p_client_valid, true) THEN
    v_invalid_reason := coalesce(nullif(trim(p_client_reason), ''), 'bot_suspected');
  -- 3. Known crawler / automated tool User-Agent
  ELSIF v_ua ~* '(bot|crawl|spider|slurp|headless|puppeteer|playwright|selenium|curl/|wget/|python-requests|httpclient|lighthouse|pagespeed|ahrefs|semrush|bingpreview|facebookexternalhit|whatsapp)' THEN
    v_invalid_reason := 'bot_suspected';
  -- 4. Ultra-fast accidental or automated tap (< 350ms after render)
  ELSIF p_dwell_ms IS NOT NULL AND p_dwell_ms < 350 THEN
    v_invalid_reason := 'too_fast';
  -- 5. Double-click / duplicate click in the same ad view session (24h window)
  ELSIF v_session_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.inbrief_ad_clicks
    WHERE ad_id = p_ad_id
      AND session_key = v_session_key
      AND created_at >= now() - interval '24 hours'
  ) THEN
    v_invalid_reason := 'duplicate_session';
  -- 6. Same visitor 24-hour cooldown per ad (no repeat charges for the same user)
  ELSIF v_visitor_hash IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.inbrief_ad_clicks
    WHERE ad_id = p_ad_id
      AND visitor_hash = v_visitor_hash
      AND is_valid = true
      AND created_at >= now() - interval '24 hours'
  ) THEN
    v_invalid_reason := 'cooldown_24h';
  -- 7. Network/IP + UA incognito-bypass shield (max 2 valid clicks per ad per hour from one IP+UA)
  ELSIF v_network_hash IS NOT NULL AND (
    SELECT count(*) FROM public.inbrief_ad_clicks
    WHERE ad_id = p_ad_id
      AND network_hash = v_network_hash
      AND is_valid = true
      AND created_at >= now() - interval '1 hour'
  ) >= 2 THEN
    v_invalid_reason := 'network_cooldown';
  -- 8. Cross-ad click-bombing velocity limit (max 5 valid ad clicks per hour per visitor)
  ELSIF v_visitor_hash IS NOT NULL AND (
    SELECT count(*) FROM public.inbrief_ad_clicks
    WHERE visitor_hash = v_visitor_hash
      AND is_valid = true
      AND created_at >= now() - interval '1 hour'
  ) >= 5 THEN
    v_invalid_reason := 'velocity_limit';
  -- 9. Campaign burst circuit breaker (max 30 valid clicks per minute per ad)
  ELSIF (
    SELECT count(*) FROM public.inbrief_ad_clicks
    WHERE ad_id = p_ad_id
      AND is_valid = true
      AND created_at >= now() - interval '1 minute'
  ) >= 30 THEN
    v_invalid_reason := 'burst_shield';
  END IF;

  -- Record invalid/false click at ₹0.00 cost so advertiser is never billed
  IF v_invalid_reason IS NOT NULL THEN
    UPDATE public.inbrief_ads
    SET clicks_invalid = clicks_invalid + 1,
        updated_at = now()
    WHERE id = p_ad_id;

    INSERT INTO public.inbrief_ad_clicks (
      ad_id, device_type, placement, session_key,
      is_valid, cost_paise, visitor_hash, network_hash, invalid_reason
    )
    VALUES (
      p_ad_id, v_device, v_placement, v_session_key,
      false, 0, v_visitor_hash, v_network_hash, v_invalid_reason
    );

    RETURN jsonb_build_object(
      'charged', false,
      'valid', false,
      'cost_paise', 0,
      'reason', v_invalid_reason
    );
  END IF;

  -- Respect campaign budget cap (never overspend)
  IF v_ad.budget_paise IS NOT NULL THEN
    v_remaining_budget := v_ad.budget_paise - v_ad.spent_paise;
    IF v_remaining_budget <= 0 THEN
      RETURN jsonb_build_object('charged', false, 'valid', false, 'cost_paise', 0, 'reason', 'budget_exhausted');
    END IF;
    v_click_cost := least(500, v_remaining_budget)::integer;
  END IF;

  -- Lock advertiser wallet & enforce ₹10.00 minimum balance rule
  SELECT * INTO v_wallet FROM public.inbrief_wallets WHERE user_id = v_ad.owner_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance_paise < 1000 THEN
    PERFORM public.inbrief_internal_stop_ads_for_low_balance(
      v_ad.owner_id,
      coalesce(v_wallet.balance_paise, 0)
    );
    RETURN jsonb_build_object('charged', false, 'valid', false, 'cost_paise', 0, 'reason', 'low_balance');
  END IF;

  UPDATE public.inbrief_wallets
  SET balance_paise = balance_paise - v_click_cost,
      total_spent_paise = total_spent_paise + v_click_cost,
      updated_at = now()
  WHERE user_id = v_ad.owner_id
  RETURNING balance_paise INTO v_new_balance;

  UPDATE public.inbrief_ads
  SET spent_paise = spent_paise + v_click_cost,
      clicks_total = clicks_total + 1,
      clicks_mobile = clicks_mobile + CASE WHEN v_device = 'mobile' THEN 1 ELSE 0 END,
      clicks_desktop = clicks_desktop + CASE WHEN v_device = 'desktop' THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE id = p_ad_id;

  INSERT INTO public.inbrief_ad_clicks (
    ad_id, device_type, placement, session_key,
    is_valid, cost_paise, visitor_hash, network_hash, invalid_reason
  )
  VALUES (
    p_ad_id, v_device, v_placement, v_session_key,
    true, v_click_cost, v_visitor_hash, v_network_hash, NULL
  );

  INSERT INTO public.inbrief_wallet_transactions (
    user_id, tx_type, amount_paise, balance_after_paise,
    reference_type, reference_id, description
  )
  VALUES (
    v_ad.owner_id, 'ad_spend', -v_click_cost, v_new_balance,
    'ad_clicks_daily', v_day_key,
    format('Ad #%s daily valid clicks (₹5.00 / valid click)', p_ad_id)
  )
  ON CONFLICT (user_id, tx_type, reference_type, reference_id)
  WHERE tx_type = 'ad_spend'
  DO UPDATE SET
    amount_paise = inbrief_wallet_transactions.amount_paise - v_click_cost,
    balance_after_paise = v_new_balance,
    created_at = now();

  -- If this click dropped the wallet below ₹10.00, stop all active ads & notify user
  IF v_new_balance < 1000 THEN
    PERFORM public.inbrief_internal_stop_ads_for_low_balance(v_ad.owner_id, v_new_balance);
  END IF;

  RETURN jsonb_build_object(
    'charged', true,
    'valid', true,
    'cost_paise', v_click_cost,
    'reason', NULL,
    'low_balance_stopped', (v_new_balance < 1000)
  );
END;
$$;

-- Grants
GRANT EXECUTE ON FUNCTION public.inbrief_review_translation_edit(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_claim_referral(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_create_topup_order(bigint, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_admin_review_topup(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_upsert_business_profile(text, text, text, text, text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_admin_review_business(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_create_ad(text, text, text, text, text, text, bigint, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_set_my_ad_paused(bigint, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_admin_review_ad(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_mark_notification_read(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_mark_all_notifications_read() TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_enforce_my_ad_balance() TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_get_active_ads(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_record_ad_impression(bigint, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_record_ad_click(bigint, text, text, text, text, text, integer, boolean, text) TO anon, authenticated;
