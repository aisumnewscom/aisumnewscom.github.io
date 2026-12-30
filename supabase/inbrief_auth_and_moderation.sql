-- ============================================================================
-- inbrief Authentication, Roles, Participation & Moderation Schema (Supabase)
-- All new tables use the `inbrief_` prefix.
-- Run this script once in the Supabase SQL Editor (safe to re-run).
-- ============================================================================

-- 1. Extend existing `inbrief_articles` with publish/audit fields (non-destructive)
ALTER TABLE public.inbrief_articles
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS unpublished_at timestamptz,
  ADD COLUMN IF NOT EXISTS unpublished_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS unpublish_reason text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_inbrief_articles_published_date
  ON public.inbrief_articles (is_published, published_at DESC NULLS LAST, created_at DESC);

-- 2. User profiles (mirrors auth.users with RBAC role)
CREATE TABLE IF NOT EXISTS public.inbrief_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  display_name text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'super_admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. User participating languages (max 5 total INCLUDING 'en' default)
CREATE TABLE IF NOT EXISTS public.inbrief_user_languages (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  language_code text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  can_moderate boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, language_code)
);

CREATE INDEX IF NOT EXISTS idx_inbrief_user_languages_user
  ON public.inbrief_user_languages (user_id);

-- 4. Category correction suggestions
CREATE TABLE IF NOT EXISTS public.inbrief_category_edits (
  id bigserial PRIMARY KEY,
  article_id bigint NOT NULL REFERENCES public.inbrief_articles(id) ON DELETE CASCADE,
  current_category text,
  proposed_category text NOT NULL,
  reason text,
  submitted_by uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_category_edits_status
  ON public.inbrief_category_edits (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_category_edits_user
  ON public.inbrief_category_edits (submitted_by, created_at DESC);

-- 5. English generated news edit suggestions
CREATE TABLE IF NOT EXISTS public.inbrief_article_edits (
  id bigserial PRIMARY KEY,
  article_id bigint NOT NULL REFERENCES public.inbrief_articles(id) ON DELETE CASCADE,
  original_title text NOT NULL,
  original_body text NOT NULL,
  proposed_title text NOT NULL,
  proposed_body text NOT NULL,
  proposed_category text,
  edit_note text,
  submitted_by uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_article_edits_status
  ON public.inbrief_article_edits (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_article_edits_user
  ON public.inbrief_article_edits (submitted_by, created_at DESC);

-- 6. Translated news edit suggestions (per language)
CREATE TABLE IF NOT EXISTS public.inbrief_translation_edits (
  id bigserial PRIMARY KEY,
  article_id bigint NOT NULL REFERENCES public.inbrief_articles(id) ON DELETE CASCADE,
  translated_id bigint REFERENCES public.inbrief_translated(id) ON DELETE SET NULL,
  language_code text NOT NULL,
  language_name text,
  original_title text,
  original_body text,
  proposed_title text NOT NULL,
  proposed_body text NOT NULL,
  edit_note text,
  submitted_by uuid NOT NULL REFERENCES public.inbrief_profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_translation_edits_status_lang
  ON public.inbrief_translation_edits (status, language_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inbrief_translation_edits_user
  ON public.inbrief_translation_edits (submitted_by, created_at DESC);

-- 7. Moderation & audit trail
CREATE TABLE IF NOT EXISTS public.inbrief_moderation_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES public.inbrief_profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  language_code text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbrief_moderation_logs_created
  ON public.inbrief_moderation_logs (created_at DESC);

-- ============================================================================
-- Helper Functions (SECURITY DEFINER with strict search_path)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.inbrief_current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT role FROM public.inbrief_profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.inbrief_is_moderator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT coalesce((
    SELECT role IN ('moderator', 'super_admin')
    FROM public.inbrief_profiles
    WHERE id = auth.uid()
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.inbrief_is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT coalesce((
    SELECT role = 'super_admin'
    FROM public.inbrief_profiles
    WHERE id = auth.uid()
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.inbrief_can_moderate_language(p_lang text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_role text;
  v_has_scoped boolean;
BEGIN
  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = auth.uid();
  IF v_role IS NULL THEN
    RETURN false;
  END IF;
  IF v_role = 'super_admin' THEN
    RETURN true;
  END IF;
  IF v_role <> 'moderator' THEN
    RETURN false;
  END IF;

  -- If the super admin assigned specific moderated languages, restrict to those.
  SELECT EXISTS (
    SELECT 1 FROM public.inbrief_user_languages
    WHERE user_id = auth.uid() AND can_moderate = true
  ) INTO v_has_scoped;

  IF NOT v_has_scoped THEN
    -- Otherwise allow moderating languages the moderator participates in (including 'en').
    RETURN EXISTS (
      SELECT 1 FROM public.inbrief_user_languages
      WHERE user_id = auth.uid() AND language_code = lower(trim(p_lang))
    ) OR lower(trim(p_lang)) = 'en';
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.inbrief_user_languages
    WHERE user_id = auth.uid()
      AND language_code = lower(trim(p_lang))
      AND can_moderate = true
  );
END;
$$;

-- Age window check:
--   user        -> strictly less than 7 days old (cannot edit >= 1 week old)
--   moderator   -> strictly less than 30 days old (up to 1 month)
--   super_admin -> any age
CREATE OR REPLACE FUNCTION public.inbrief_assert_article_editable(
  p_article_id bigint,
  p_role text
)
RETURNS public.inbrief_articles
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_article public.inbrief_articles;
  v_ref_time timestamptz;
BEGIN
  SELECT * INTO v_article FROM public.inbrief_articles WHERE id = p_article_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Article not found';
  END IF;

  IF p_role = 'super_admin' THEN
    RETURN v_article;
  END IF;

  v_ref_time := coalesce(v_article.published_at, v_article.created_at, now());

  IF p_role = 'moderator' THEN
    IF v_ref_time <= now() - interval '30 days' THEN
      RAISE EXCEPTION 'Moderators can only edit or review articles less than 30 days old.';
    END IF;
    RETURN v_article;
  END IF;

  IF p_role = 'user' THEN
    IF v_ref_time <= now() - interval '7 days' THEN
      RAISE EXCEPTION 'Contributors cannot edit articles that are 1 week old or older.';
    END IF;
    RETURN v_article;
  END IF;

  RAISE EXCEPTION 'Unauthorized role';
END;
$$;

-- Trigger: prevent non-super-admins from escalating their own role
CREATE OR REPLACE FUNCTION public.inbrief_protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF auth.uid() IS NOT NULL AND NOT public.inbrief_is_super_admin() THEN
      RAISE EXCEPTION 'Only a super admin can change account roles.';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inbrief_protect_profile_role ON public.inbrief_profiles;
CREATE TRIGGER trg_inbrief_protect_profile_role
  BEFORE UPDATE ON public.inbrief_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.inbrief_protect_profile_role();

-- Trigger: enforce max 5 languages per user (when not super_admin-assigned moderation scope)
CREATE OR REPLACE FUNCTION public.inbrief_enforce_user_language_limit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_count integer;
BEGIN
  NEW.language_code := lower(trim(NEW.language_code));
  IF NEW.language_code = '' THEN
    RAISE EXCEPTION 'Language code cannot be empty';
  END IF;

  IF NEW.can_moderate = false THEN
    SELECT count(*) INTO v_count
    FROM public.inbrief_user_languages
    WHERE user_id = NEW.user_id
      AND can_moderate = false
      AND language_code <> NEW.language_code;

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'You can participate in at most 5 languages including English.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inbrief_enforce_user_language_limit ON public.inbrief_user_languages;
CREATE TRIGGER trg_inbrief_enforce_user_language_limit
  BEFORE INSERT OR UPDATE ON public.inbrief_user_languages
  FOR EACH ROW
  EXECUTE FUNCTION public.inbrief_enforce_user_language_limit();

-- Trigger: automatically create profile & default English language on signup
CREATE OR REPLACE FUNCTION public.inbrief_handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_name text;
BEGIN
  v_name := coalesce(
    nullif(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(NEW.email, ''), '@', 1),
    'Reader'
  );

  INSERT INTO public.inbrief_profiles (id, email, display_name, role)
  VALUES (NEW.id, NEW.email, v_name, 'user')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.inbrief_user_languages (user_id, language_code, is_default, can_moderate)
  VALUES (NEW.id, 'en', true, false)
  ON CONFLICT (user_id, language_code) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_inbrief ON auth.users;
CREATE TRIGGER on_auth_user_created_inbrief
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.inbrief_handle_new_user();

-- Backfill profiles for any already-registered auth.users
INSERT INTO public.inbrief_profiles (id, email, display_name, role)
SELECT
  u.id,
  u.email,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    split_part(coalesce(u.email, ''), '@', 1),
    'Reader'
  ),
  'user'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.inbrief_user_languages (user_id, language_code, is_default, can_moderate)
SELECT p.id, 'en', true, false
FROM public.inbrief_profiles p
ON CONFLICT (user_id, language_code) DO NOTHING;

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================

ALTER TABLE public.inbrief_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_user_languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_category_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_article_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_translation_edits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbrief_moderation_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS inbrief_profiles_select ON public.inbrief_profiles;
CREATE POLICY inbrief_profiles_select ON public.inbrief_profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.inbrief_is_moderator());

DROP POLICY IF EXISTS inbrief_profiles_update_own ON public.inbrief_profiles;
CREATE POLICY inbrief_profiles_update_own ON public.inbrief_profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- User languages
DROP POLICY IF EXISTS inbrief_user_languages_select ON public.inbrief_user_languages;
CREATE POLICY inbrief_user_languages_select ON public.inbrief_user_languages
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.inbrief_is_moderator());

-- Category edits
DROP POLICY IF EXISTS inbrief_category_edits_select ON public.inbrief_category_edits;
CREATE POLICY inbrief_category_edits_select ON public.inbrief_category_edits
  FOR SELECT TO authenticated
  USING (submitted_by = auth.uid() OR public.inbrief_is_moderator());

-- Article edits
DROP POLICY IF EXISTS inbrief_article_edits_select ON public.inbrief_article_edits;
CREATE POLICY inbrief_article_edits_select ON public.inbrief_article_edits
  FOR SELECT TO authenticated
  USING (submitted_by = auth.uid() OR public.inbrief_is_moderator());

-- Translation edits
DROP POLICY IF EXISTS inbrief_translation_edits_select ON public.inbrief_translation_edits;
CREATE POLICY inbrief_translation_edits_select ON public.inbrief_translation_edits
  FOR SELECT TO authenticated
  USING (
    submitted_by = auth.uid()
    OR public.inbrief_is_super_admin()
    OR (public.inbrief_is_moderator() AND public.inbrief_can_moderate_language(language_code))
  );

-- Moderation logs (visible only to moderators and super admins)
DROP POLICY IF EXISTS inbrief_moderation_logs_select ON public.inbrief_moderation_logs;
CREATE POLICY inbrief_moderation_logs_select ON public.inbrief_moderation_logs
  FOR SELECT TO authenticated
  USING (public.inbrief_is_moderator());

-- ============================================================================
-- RPC Functions (All mutations go through these validated RPCs)
-- ============================================================================

-- Set participating languages (max 5 total including English default)
CREATE OR REPLACE FUNCTION public.inbrief_set_my_languages(p_languages text[])
RETURNS TABLE (language_code text, is_default boolean, can_moderate boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_clean text[];
  v_lang text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT array_agg(DISTINCT code)
  INTO v_clean
  FROM (
    SELECT 'en'::text AS code
    UNION ALL
    SELECT lower(trim(x)) AS code
    FROM unnest(coalesce(p_languages, ARRAY[]::text[])) AS x
    WHERE trim(x) <> ''
  ) t;

  IF array_length(v_clean, 1) > 5 THEN
    RAISE EXCEPTION 'You can participate in at most 5 languages including English.';
  END IF;

  -- Preserve existing can_moderate=true flags for moderators/super_admins
  DELETE FROM public.inbrief_user_languages ul
  WHERE ul.user_id = v_uid
    AND ul.can_moderate = false
    AND NOT (ul.language_code = ANY(v_clean));

  FOREACH v_lang IN ARRAY v_clean LOOP
    INSERT INTO public.inbrief_user_languages (user_id, language_code, is_default, can_moderate)
    VALUES (v_uid, v_lang, (v_lang = 'en'), false)
    ON CONFLICT (user_id, language_code)
    DO UPDATE SET is_default = (v_lang = 'en');
  END LOOP;

  RETURN QUERY
    SELECT ul.language_code, ul.is_default, ul.can_moderate
    FROM public.inbrief_user_languages ul
    WHERE ul.user_id = v_uid
    ORDER BY ul.is_default DESC, ul.language_code ASC;
END;
$$;

-- Submit category correction suggestion
CREATE OR REPLACE FUNCTION public.inbrief_submit_category_edit(
  p_article_id bigint,
  p_proposed_category text,
  p_reason text DEFAULT NULL
)
RETURNS public.inbrief_category_edits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_article public.inbrief_articles;
  v_row public.inbrief_category_edits;
  v_cat text := trim(coalesce(p_proposed_category, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF v_cat = '' THEN
    RAISE EXCEPTION 'Category cannot be empty';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  v_article := public.inbrief_assert_article_editable(p_article_id, coalesce(v_role, 'user'));

  INSERT INTO public.inbrief_category_edits (
    article_id, current_category, proposed_category, reason, submitted_by, status
  )
  VALUES (
    p_article_id, v_article.category, v_cat, nullif(trim(coalesce(p_reason, '')), ''), v_uid, 'pending'
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Submit English generated news edit suggestion
CREATE OR REPLACE FUNCTION public.inbrief_submit_article_edit(
  p_article_id bigint,
  p_proposed_title text,
  p_proposed_body text,
  p_proposed_category text DEFAULT NULL,
  p_edit_note text DEFAULT NULL
)
RETURNS public.inbrief_article_edits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_article public.inbrief_articles;
  v_row public.inbrief_article_edits;
  v_title text := trim(coalesce(p_proposed_title, ''));
  v_body text := trim(coalesce(p_proposed_body, ''));
  v_cat text := nullif(trim(coalesce(p_proposed_category, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF v_title = '' OR v_body = '' THEN
    RAISE EXCEPTION 'Headline and summary body are required.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  v_article := public.inbrief_assert_article_editable(p_article_id, coalesce(v_role, 'user'));

  INSERT INTO public.inbrief_article_edits (
    article_id, original_title, original_body, proposed_title, proposed_body,
    proposed_category, edit_note, submitted_by, status
  )
  VALUES (
    p_article_id, v_article.title, v_article.body, v_title, v_body,
    v_cat, nullif(trim(coalesce(p_edit_note, '')), ''), v_uid, 'pending'
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Submit translated news edit suggestion (for a specific participating language)
CREATE OR REPLACE FUNCTION public.inbrief_submit_translation_edit(
  p_article_id bigint,
  p_language_code text,
  p_language_name text,
  p_proposed_title text,
  p_proposed_body text,
  p_edit_note text DEFAULT NULL
)
RETURNS public.inbrief_translation_edits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_lang text := lower(trim(coalesce(p_language_code, '')));
  v_title text := trim(coalesce(p_proposed_title, ''));
  v_body text := trim(coalesce(p_proposed_body, ''));
  v_existing public.inbrief_translated;
  v_row public.inbrief_translation_edits;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF v_lang = '' OR v_lang = 'en' THEN
    RAISE EXCEPTION 'Select a valid non-English language for translation edits.';
  END IF;
  IF v_title = '' OR v_body = '' THEN
    RAISE EXCEPTION 'Translated headline and summary body are required.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  PERFORM public.inbrief_assert_article_editable(p_article_id, coalesce(v_role, 'user'));

  IF v_role = 'user' AND NOT EXISTS (
    SELECT 1 FROM public.inbrief_user_languages
    WHERE user_id = v_uid AND language_code = v_lang
  ) THEN
    RAISE EXCEPTION 'Add this language in Account Settings before submitting translations.';
  END IF;

  SELECT * INTO v_existing
  FROM public.inbrief_translated
  WHERE article_id = p_article_id AND lower(language_code) = v_lang
  LIMIT 1;

  INSERT INTO public.inbrief_translation_edits (
    article_id, translated_id, language_code, language_name,
    original_title, original_body, proposed_title, proposed_body,
    edit_note, submitted_by, status
  )
  VALUES (
    p_article_id,
    v_existing.id,
    v_lang,
    coalesce(nullif(trim(coalesce(p_language_name, '')), ''), v_existing.language_name, v_lang),
    v_existing.title,
    v_existing.body,
    v_title,
    v_body,
    nullif(trim(coalesce(p_edit_note, '')), ''),
    v_uid,
    'pending'
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Review category edit (moderator < 30 days, super_admin any age)
CREATE OR REPLACE FUNCTION public.inbrief_review_category_edit(
  p_edit_id bigint,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS public.inbrief_category_edits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_edit public.inbrief_category_edits;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Moderator or super admin access required.';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  SELECT * INTO v_edit FROM public.inbrief_category_edits WHERE id = p_edit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission not found.';
  END IF;
  IF v_edit.status <> 'pending' THEN
    RAISE EXCEPTION 'This submission has already been reviewed.';
  END IF;

  PERFORM public.inbrief_assert_article_editable(v_edit.article_id, v_role);

  IF p_decision = 'approved' THEN
    UPDATE public.inbrief_articles
    SET category = v_edit.proposed_category,
        updated_at = now(),
        updated_by = v_uid
    WHERE id = v_edit.article_id;
  END IF;

  UPDATE public.inbrief_category_edits
  SET status = p_decision,
      reviewed_by = v_uid,
      review_note = nullif(trim(coalesce(p_review_note, '')), ''),
      reviewed_at = now()
  WHERE id = p_edit_id
  RETURNING * INTO v_edit;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_decision = 'approved' THEN 'approve_category' ELSE 'reject_category' END,
    'category_edit',
    p_edit_id::text,
    jsonb_build_object(
      'article_id', v_edit.article_id,
      'proposed_category', v_edit.proposed_category,
      'note', v_edit.review_note
    )
  );

  RETURN v_edit;
END;
$$;

-- Review English article edit (moderator < 30 days, super_admin any age)
CREATE OR REPLACE FUNCTION public.inbrief_review_article_edit(
  p_edit_id bigint,
  p_decision text,
  p_review_note text DEFAULT NULL
)
RETURNS public.inbrief_article_edits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_edit public.inbrief_article_edits;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Moderator or super admin access required.';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  SELECT * INTO v_edit FROM public.inbrief_article_edits WHERE id = p_edit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission not found.';
  END IF;
  IF v_edit.status <> 'pending' THEN
    RAISE EXCEPTION 'This submission has already been reviewed.';
  END IF;

  PERFORM public.inbrief_assert_article_editable(v_edit.article_id, v_role);

  IF p_decision = 'approved' THEN
    UPDATE public.inbrief_articles
    SET title = v_edit.proposed_title,
        body = v_edit.proposed_body,
        category = coalesce(v_edit.proposed_category, category),
        updated_at = now(),
        updated_by = v_uid
    WHERE id = v_edit.article_id;
  END IF;

  UPDATE public.inbrief_article_edits
  SET status = p_decision,
      reviewed_by = v_uid,
      review_note = nullif(trim(coalesce(p_review_note, '')), ''),
      reviewed_at = now()
  WHERE id = p_edit_id
  RETURNING * INTO v_edit;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, language_code, details)
  VALUES (
    v_uid,
    CASE WHEN p_decision = 'approved' THEN 'approve_article_edit' ELSE 'reject_article_edit' END,
    'article_edit',
    p_edit_id::text,
    'en',
    jsonb_build_object(
      'article_id', v_edit.article_id,
      'note', v_edit.review_note
    )
  );

  RETURN v_edit;
END;
$$;

-- Review translated edit (moderator with language permission < 30 days, super_admin any age)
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
      'note', v_edit.review_note
    )
  );

  RETURN v_edit;
END;
$$;

-- Direct save for moderator (< 30 days) or super_admin (any age)
CREATE OR REPLACE FUNCTION public.inbrief_direct_save_article(
  p_article_id bigint,
  p_title text,
  p_body text,
  p_category text,
  p_note text DEFAULT NULL
)
RETURNS public.inbrief_articles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_article public.inbrief_articles;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Moderator or super admin access required.';
  END IF;
  IF trim(coalesce(p_title, '')) = '' OR trim(coalesce(p_body, '')) = '' THEN
    RAISE EXCEPTION 'Headline and summary body are required.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  PERFORM public.inbrief_assert_article_editable(p_article_id, v_role);

  UPDATE public.inbrief_articles
  SET title = trim(p_title),
      body = trim(p_body),
      category = coalesce(nullif(trim(coalesce(p_category, '')), ''), category),
      updated_at = now(),
      updated_by = v_uid
  WHERE id = p_article_id
  RETURNING * INTO v_article;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, language_code, details)
  VALUES (
    v_uid,
    'update_article_direct',
    'article',
    p_article_id::text,
    'en',
    jsonb_build_object('note', nullif(trim(coalesce(p_note, '')), ''))
  );

  RETURN v_article;
END;
$$;

CREATE OR REPLACE FUNCTION public.inbrief_direct_save_translation(
  p_article_id bigint,
  p_language_code text,
  p_language_name text,
  p_title text,
  p_body text,
  p_note text DEFAULT NULL
)
RETURNS public.inbrief_translated
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_lang text := lower(trim(coalesce(p_language_code, '')));
  v_row public.inbrief_translated;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_moderator() THEN
    RAISE EXCEPTION 'Moderator or super admin access required.';
  END IF;
  IF v_lang = '' OR v_lang = 'en' THEN
    RAISE EXCEPTION 'Valid non-English language code is required.';
  END IF;
  IF NOT public.inbrief_can_moderate_language(v_lang) THEN
    RAISE EXCEPTION 'You are not assigned to moderate % translations.', v_lang;
  END IF;
  IF trim(coalesce(p_title, '')) = '' OR trim(coalesce(p_body, '')) = '' THEN
    RAISE EXCEPTION 'Translated headline and summary body are required.';
  END IF;

  SELECT role INTO v_role FROM public.inbrief_profiles WHERE id = v_uid;
  PERFORM public.inbrief_assert_article_editable(p_article_id, v_role);

  UPDATE public.inbrief_translated
  SET title = trim(p_title),
      body = trim(p_body),
      translated_at = now()
  WHERE article_id = p_article_id AND lower(language_code) = v_lang
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    INSERT INTO public.inbrief_translated (
      article_id, language_code, language_name, source_language, title, body, translated_at
    )
    VALUES (
      p_article_id, v_lang, coalesce(nullif(trim(coalesce(p_language_name, '')), ''), v_lang),
      'en', trim(p_title), trim(p_body), now()
    )
    RETURNING * INTO v_row;
  END IF;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, language_code, details)
  VALUES (
    v_uid,
    'update_translation_direct',
    'translation',
    v_row.id::text,
    v_lang,
    jsonb_build_object(
      'article_id', p_article_id,
      'note', nullif(trim(coalesce(p_note, '')), '')
    )
  );

  RETURN v_row;
END;
$$;

-- Unpublish / republish article (Super Admin ONLY)
CREATE OR REPLACE FUNCTION public.inbrief_set_article_published(
  p_article_id bigint,
  p_is_published boolean,
  p_reason text DEFAULT NULL
)
RETURNS public.inbrief_articles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_article public.inbrief_articles;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_super_admin() THEN
    RAISE EXCEPTION 'Only a super admin can publish or unpublish articles.';
  END IF;

  UPDATE public.inbrief_articles
  SET is_published = p_is_published,
      unpublished_at = CASE WHEN p_is_published THEN NULL ELSE now() END,
      unpublished_by = CASE WHEN p_is_published THEN NULL ELSE v_uid END,
      unpublish_reason = CASE WHEN p_is_published THEN NULL ELSE nullif(trim(coalesce(p_reason, '')), '') END,
      updated_at = now(),
      updated_by = v_uid
  WHERE id = p_article_id
  RETURNING * INTO v_article;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Article not found.';
  END IF;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_is_published THEN 'republish_article' ELSE 'unpublish_article' END,
    'article',
    p_article_id::text,
    jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), ''))
  );

  RETURN v_article;
END;
$$;

-- Admin role & moderated languages management (Super Admin ONLY)
CREATE OR REPLACE FUNCTION public.inbrief_admin_update_user_role(
  p_target_user_id uuid,
  p_role text,
  p_moderated_languages text[] DEFAULT NULL
)
RETURNS public.inbrief_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.inbrief_profiles;
  v_lang text;
BEGIN
  IF v_uid IS NULL OR NOT public.inbrief_is_super_admin() THEN
    RAISE EXCEPTION 'Only a super admin can update user roles.';
  END IF;
  IF p_role NOT IN ('user', 'moderator', 'super_admin') THEN
    RAISE EXCEPTION 'Invalid role.';
  END IF;

  UPDATE public.inbrief_profiles
  SET role = p_role,
      updated_at = now()
  WHERE id = p_target_user_id
  RETURNING * INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  IF p_moderated_languages IS NOT NULL THEN
    -- Clear existing moderation flags
    UPDATE public.inbrief_user_languages
    SET can_moderate = false
    WHERE user_id = p_target_user_id;

    IF p_role = 'moderator' THEN
      FOREACH v_lang IN ARRAY p_moderated_languages LOOP
        IF trim(v_lang) <> '' THEN
          INSERT INTO public.inbrief_user_languages (user_id, language_code, is_default, can_moderate)
          VALUES (p_target_user_id, lower(trim(v_lang)), lower(trim(v_lang)) = 'en', true)
          ON CONFLICT (user_id, language_code)
          DO UPDATE SET can_moderate = true;
        END IF;
      END LOOP;
    END IF;
  END IF;

  INSERT INTO public.inbrief_moderation_logs (actor_id, action, target_type, target_id, details)
  VALUES (
    v_uid,
    'update_role',
    'profile',
    p_target_user_id::text,
    jsonb_build_object(
      'role', p_role,
      'moderated_languages', coalesce(p_moderated_languages, ARRAY[]::text[])
    )
  );

  RETURN v_profile;
END;
$$;

-- Restrict RPC execution to authenticated users only
GRANT EXECUTE ON FUNCTION public.inbrief_set_my_languages(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_submit_category_edit(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_submit_article_edit(bigint, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_submit_translation_edit(bigint, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_review_category_edit(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_review_article_edit(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_review_translation_edit(bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_direct_save_article(bigint, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_direct_save_translation(bigint, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_set_article_published(bigint, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.inbrief_admin_update_user_role(uuid, text, text[]) TO authenticated;

-- ============================================================================
-- Optional first Super Admin promotion:
-- After registering your account in the app, run this once in SQL Editor:
--
--   UPDATE public.inbrief_profiles
--   SET role = 'super_admin'
--   WHERE email = 'san@cit.ac.in';
-- ============================================================================
