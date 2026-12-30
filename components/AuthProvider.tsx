'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {Session, User} from '@supabase/supabase-js';
import {getSupabaseBrowserClient} from '@/lib/supabase-client';
import {
  InbriefProfile,
  InbriefUserLanguageRow,
  MAX_PARTICIPATING_LANGUAGES,
  UserRole,
  formatEditorialError,
  isMissingSchemaError,
} from '@/lib/editorial';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: InbriefProfile | null;
  role: UserRole;
  participatingLanguages: string[];
  moderatedLanguages: string[];
  loading: boolean;
  schemaReady: boolean;
  schemaNotice: string | null;
  signIn: (email: string, password: string) => Promise<{error: string | null}>;
  signUp: (
    email: string,
    password: string,
    displayName: string,
    referralCode?: string
  ) => Promise<{
    error: string | null;
    needsConfirmation: boolean;
    referralNotice?: string | null;
  }>;
  signOut: () => Promise<void>;
  updateProfile: (params: {
    displayName: string;
    bio: string;
  }) => Promise<{error: string | null}>;
  updatePassword: (newPassword: string) => Promise<{error: string | null}>;
  saveParticipatingLanguages: (
    languages: string[]
  ) => Promise<{error: string | null}>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeParticipatingList(codes: string[]): string[] {
  const unique = new Set<string>(['en']);
  for (const raw of codes) {
    const clean = raw.trim().toLowerCase();
    if (clean && clean !== 'en' && unique.size < MAX_PARTICIPATING_LANGUAGES) {
      unique.add(clean);
    }
  }
  return Array.from(unique);
}

export function AuthProvider({children}: {children: React.ReactNode}) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<InbriefProfile | null>(null);
  const [languageRows, setLanguageRows] = useState<InbriefUserLanguageRow[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [schemaNotice, setSchemaNotice] = useState<string | null>(null);

  const loadAccountData = useCallback(async (activeUser: User | null) => {
    if (!activeUser) {
      setProfile(null);
      setLanguageRows([]);
      setSchemaReady(true);
      setSchemaNotice(null);
      return;
    }

    const client = getSupabaseBrowserClient();
    let profileRes = await client
      .from('inbrief_profiles')
      .select(
        'id,email,display_name,bio,role,referral_code,referred_by,referral_count,referral_disabled,created_at,updated_at'
      )
      .eq('id', activeUser.id)
      .maybeSingle();

    if (profileRes.error && isMissingSchemaError(profileRes.error)) {
      profileRes = (await client
        .from('inbrief_profiles')
        .select('id,email,display_name,bio,role,created_at,updated_at')
        .eq('id', activeUser.id)
        .maybeSingle()) as typeof profileRes;
    }

    const langsRes = await client
      .from('inbrief_user_languages')
      .select('language_code,is_default,can_moderate')
      .eq('user_id', activeUser.id)
      .order('is_default', {ascending: false})
      .order('language_code', {ascending: true});

    if (
      (profileRes.error && isMissingSchemaError(profileRes.error)) ||
      (langsRes.error && isMissingSchemaError(langsRes.error))
    ) {
      setSchemaReady(false);
      setSchemaNotice(formatEditorialError(profileRes.error || langsRes.error));
      setProfile({
        id: activeUser.id,
        email: activeUser.email ?? null,
        display_name:
          (activeUser.user_metadata?.display_name as string) ||
          activeUser.email?.split('@')[0] ||
          'Contributor',
        bio: '',
        role: 'user',
        created_at: activeUser.created_at,
        updated_at: activeUser.created_at,
      });
      setLanguageRows([
        {language_code: 'en', is_default: true, can_moderate: false},
      ]);
      return;
    }

    setSchemaReady(true);
    setSchemaNotice(null);

    if (profileRes.data) {
      setProfile(profileRes.data as InbriefProfile);
    } else {
      setProfile({
        id: activeUser.id,
        email: activeUser.email ?? null,
        display_name:
          (activeUser.user_metadata?.display_name as string) ||
          activeUser.email?.split('@')[0] ||
          'Contributor',
        bio: '',
        role: 'user',
        created_at: activeUser.created_at,
        updated_at: activeUser.created_at,
      });
    }

    const rows = (langsRes.data as InbriefUserLanguageRow[]) || [];
    if (rows.length > 0) {
      setLanguageRows(rows);
    } else {
      setLanguageRows([
        {language_code: 'en', is_default: true, can_moderate: false},
      ]);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const client = getSupabaseBrowserClient();

    const bootstrap = async () => {
      try {
        const {data} = await client.auth.getSession();
        if (!mounted) return;
        setSession(data.session ?? null);
        await loadAccountData(data.session?.user ?? null);
      } catch {
        // Keep optional auth silent for public readers
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void bootstrap();

    const {data: authListener} = client.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession ?? null);
        void loadAccountData(nextSession?.user ?? null);
      }
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadAccountData]);

  const refreshAccount = useCallback(async () => {
    await loadAccountData(session?.user ?? null);
  }, [loadAccountData, session]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseBrowserClient();
    const {error} = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return {error: error.message};
    }
    return {error: null};
  }, []);

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      referralCode?: string
    ) => {
      const client = getSupabaseBrowserClient();
      const cleanRef = (referralCode || '').trim().toUpperCase();
      const {data, error} = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim() || email.trim().split('@')[0],
            ...(cleanRef ? {referral_code: cleanRef} : {}),
          },
        },
      });
      if (error) {
        return {error: error.message, needsConfirmation: false};
      }
      let referralNotice: string | null = null;
      if (data.session && cleanRef) {
        try {
          const {data: refResult} = await client.rpc('inbrief_claim_referral', {
            p_referral_code: cleanRef,
          });
          const res = refResult as {claimed?: boolean; reason?: string} | null;
          if (res?.claimed) {
            referralNotice = 'Invite code applied. Your referrer received ₹1.00.';
          } else if (res?.reason === 'limit_reached') {
            referralNotice = 'This invite link has reached its 1,000-user limit.';
          }
        } catch {
          // Non-fatal if wallet SQL isn't applied yet
        }
      }
      return {
        error: null,
        needsConfirmation: !data.session,
        referralNotice,
      };
    },
    []
  );

  const signOut = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    await client.auth.signOut();
    setSession(null);
    setProfile(null);
    setLanguageRows([]);
  }, []);

  const updateProfile = useCallback(
    async (params: {displayName: string; bio: string}) => {
      const activeUser = session?.user;
      if (!activeUser) return {error: 'Please sign in first.'};
      if (!schemaReady) {
        return {error: schemaNotice || 'Database setup is pending.'};
      }
      const client = getSupabaseBrowserClient();
      const cleanName = params.displayName.trim();
      if (!cleanName) {
        return {error: 'Display name is required.'};
      }
      const {data, error} = await client
        .from('inbrief_profiles')
        .update({
          display_name: cleanName,
          bio: params.bio.trim(),
        })
        .eq('id', activeUser.id)
        .select('id,email,display_name,bio,role,created_at,updated_at')
        .single();

      if (error) {
        return {error: formatEditorialError(error)};
      }
      setProfile((prev) => ({
        ...(prev || ({} as InbriefProfile)),
        ...(data as InbriefProfile),
      }));
      return {error: null};
    },
    [schemaNotice, schemaReady, session]
  );

  const updatePassword = useCallback(
    async (newPassword: string) => {
      if (!session?.user) return {error: 'Please sign in first.'};
      if (newPassword.length < 8) {
        return {error: 'Use a password with at least 8 characters.'};
      }
      const client = getSupabaseBrowserClient();
      const {error} = await client.auth.updateUser({password: newPassword});
      if (error) {
        return {error: error.message};
      }
      return {error: null};
    },
    [session]
  );

  const saveParticipatingLanguages = useCallback(
    async (languages: string[]) => {
      if (!session?.user) return {error: 'Please sign in first.'};
      if (!schemaReady) {
        return {error: schemaNotice || 'Database setup is pending.'};
      }
      const normalized = normalizeParticipatingList(languages);
      if (normalized.length > MAX_PARTICIPATING_LANGUAGES) {
        return {
          error: `You can participate in at most ${MAX_PARTICIPATING_LANGUAGES} languages including English.`,
        };
      }
      const client = getSupabaseBrowserClient();
      const {data, error} = await client.rpc('inbrief_set_my_languages', {
        p_languages: normalized,
      });
      if (error) {
        return {error: formatEditorialError(error)};
      }
      if (Array.isArray(data)) {
        setLanguageRows(data as InbriefUserLanguageRow[]);
      } else {
        await loadAccountData(session.user);
      }
      return {error: null};
    },
    [loadAccountData, schemaNotice, schemaReady, session]
  );

  const participatingLanguages = useMemo(() => {
    const base = languageRows
      .filter((r) => !r.can_moderate || r.is_default || r.language_code === 'en')
      .map((r) => r.language_code);
    return normalizeParticipatingList(base.length > 0 ? base : languageRows.map((r) => r.language_code));
  }, [languageRows]);

  const moderatedLanguages = useMemo(() => {
    return languageRows
      .filter((r) => r.can_moderate)
      .map((r) => r.language_code);
  }, [languageRows]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      role: profile?.role ?? 'user',
      participatingLanguages,
      moderatedLanguages,
      loading,
      schemaReady,
      schemaNotice,
      signIn,
      signUp,
      signOut,
      updateProfile,
      updatePassword,
      saveParticipatingLanguages,
      refreshAccount,
    }),
    [
      session,
      profile,
      participatingLanguages,
      moderatedLanguages,
      loading,
      schemaReady,
      schemaNotice,
      signIn,
      signUp,
      signOut,
      updateProfile,
      updatePassword,
      saveParticipatingLanguages,
      refreshAccount,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
