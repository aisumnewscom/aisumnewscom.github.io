'use client';

import React, {useMemo, useState, useSyncExternalStore} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Moon,
  Search,
  Sun,
  UserRound,
  Wallet,
} from 'lucide-react';
import Header from './Header';
import {useAuth} from './AuthProvider';
import {useTheme} from './ThemeProvider';
import {
  ALL_PARTICIPATING_LANGUAGES,
  MAX_PARTICIPATING_LANGUAGES,
  getEditWindowLabel,
  getParticipatingLanguageInfo,
  getRoleLabel,
} from '@/lib/editorial';
import {MAX_REFERRALS_PER_USER, buildReferralUrl} from '@/lib/wallet-ads';
import {
  LanguageCode,
  MIN_SELECTED_LANGUAGES,
  SUPPORTED_LANGUAGES,
} from '@/lib/languages';
import {
  getSelectedLanguagesServerSnapshot,
  getSelectedLanguagesSnapshot,
  saveSelectedLanguages,
  subscribeSelectedLanguages,
} from '@/lib/language-preferences';

type SettingsTab = 'profile' | 'participation' | 'preferences' | 'security';

function AuthForm({
  initialReferralCode = '',
  onSuccess,
}: {
  initialReferralCode?: string;
  onSuccess?: () => void;
}) {
  const {signIn, signUp} = useAuth();
  const cleanInitialRef = initialReferralCode.trim().toUpperCase();
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    cleanInitialRef ? 'register' : 'login'
  );
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState(cleanInitialRef);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    if (mode === 'register') {
      if (password.length < 8) {
        setError('Use a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (res.error) {
          setError(res.error);
        } else {
          onSuccess?.();
        }
      } else {
        const res = await signUp(email, password, displayName, referralCode);
        if (res.error) {
          setError(res.error);
        } else if (res.needsConfirmation) {
          setInfo(
            'Account created. Check your email inbox to confirm your address before signing in.'
          );
          setMode('login');
        } else {
          if (res.referralNotice) {
            setInfo(res.referralNotice);
          }
          onSuccess?.();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-[980px] gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-start lg:gap-14 lg:px-8 lg:py-16">
      <div className="lg:col-span-5">
        <p className="text-xs font-medium text-[#B43B1B] dark:text-[#E05A36]">
          Optional account
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#181613] sm:text-4xl [text-wrap:balance] dark:text-[#F3F0EA]">
          Help keep news concise and accurate
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
          Reading inbrief never requires an account. Create one when you want to
          suggest category fixes, refine English summaries, or edit translations
          in up to 5 languages.
        </p>

        <div className="mt-8 space-y-4 border-t border-[#E6E1D6] pt-6 text-sm text-[#5C574F] dark:border-[#2B2925] dark:text-[#A59F95]">
          <div>
            <p className="font-medium text-[#181613] dark:text-[#F3F0EA]">
              Contributors
            </p>
            <p className="mt-0.5 text-xs leading-relaxed">
              Submit category, English, and translation edits for stories less
              than 1 week old. Moderators review every edit before publishing.
            </p>
          </div>
          <div>
            <p className="font-medium text-[#181613] dark:text-[#F3F0EA]">
              Moderators
            </p>
            <p className="mt-0.5 text-xs leading-relaxed">
              Review pending submissions and edit articles up to 1 month old for
              assigned languages.
            </p>
          </div>
          <div>
            <p className="font-medium text-[#181613] dark:text-[#F3F0EA]">
              Super Admins
            </p>
            <p className="mt-0.5 text-xs leading-relaxed">
              Edit articles from any date, unpublish or republish stories, and
              manage team roles.
            </p>
          </div>
        </div>

        <Link
          href="/"
          className="mt-8 inline-flex items-center gap-1.5 text-xs font-medium text-[#181613] underline-offset-4 hover:underline dark:text-[#F3F0EA]"
        >
          Continue reading without signing in
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="lg:col-span-7">
        <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 sm:p-8 dark:border-[#2B2925] dark:bg-[#1A1917]">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 rounded-lg bg-[#F3EFE6] p-1 dark:bg-[#111110]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              className={`min-h-[40px] rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'login'
                  ? 'bg-white text-[#181613] shadow-xs dark:bg-[#23211E] dark:text-[#F3F0EA]'
                  : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
                setInfo(null);
              }}
              className={`min-h-[40px] rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'register'
                  ? 'bg-white text-[#181613] shadow-xs dark:bg-[#23211E] dark:text-[#F3F0EA]'
                  : 'text-[#5C574F] hover:text-[#181613] dark:text-[#A59F95] dark:hover:text-[#F3F0EA]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
                >
                  Display name
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How your name appears to reviewers"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3.5 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 h-11 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3.5 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'register'
                    ? 'At least 8 characters'
                    : 'Enter your password'
                }
                className="mt-1.5 h-11 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3.5 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
              />
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
                  >
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3.5 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-referral-code"
                    className="block text-xs font-medium text-[#181613] dark:text-[#F3F0EA]"
                  >
                    Invite / referral code{' '}
                    <span className="font-normal text-[#5C574F] dark:text-[#A59F95]">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="auth-referral-code"
                    type="text"
                    value={referralCode}
                    onChange={(e) =>
                      setReferralCode(e.target.value.toUpperCase())
                    }
                    placeholder="e.g. INB1A2B3C4"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3.5 font-mono text-sm uppercase tracking-wider text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                  />
                  {cleanInitialRef && (
                    <p className="mt-1 text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                      Joining with an invite link rewards the inviter ₹1.00 once
                      your account is created.
                    </p>
                  )}
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{info}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#B43B1B] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#993115] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#E05A36] dark:text-[#111110] dark:hover:bg-[#EE6C48]"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function AccountSettingsClient() {
  const searchParams = useSearchParams();
  const refFromUrl = searchParams.get('ref') || '';
  const {
    user,
    profile,
    role,
    participatingLanguages,
    moderatedLanguages,
    loading,
    schemaReady,
    schemaNotice,
    updateProfile,
    updatePassword,
    saveParticipatingLanguages,
    signOut,
  } = useAuth();
  const {theme, toggleTheme, mounted: themeMounted} = useTheme();
  const [copiedRef, setCopiedRef] = useState(false);

  const savedReadingLanguages = useSyncExternalStore(
    subscribeSelectedLanguages,
    getSelectedLanguagesSnapshot,
    getSelectedLanguagesServerSnapshot
  );

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // Profile form state (null draft means follow latest loaded profile)
  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [bioDraft, setBioDraft] = useState<string | null>(null);
  const displayName = displayNameDraft ?? profile?.display_name ?? '';
  const bio = bioDraft ?? profile?.bio ?? '';
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Participating languages state (max 5 total including 'en')
  const [partOverride, setPartOverride] = useState<string[] | null>(null);
  const partDraft = partOverride ?? participatingLanguages;
  const [partSearch, setPartSearch] = useState('');
  const [partSaving, setPartSaving] = useState(false);
  const [partMessage, setPartMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Reading languages preference state
  const [readingOverride, setReadingOverride] = useState<LanguageCode[] | null>(
    null
  );
  const readingDraft = readingOverride ?? savedReadingLanguages;
  const [readingSearch, setReadingSearch] = useState('');
  const [readingMessage, setReadingMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Password form state
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const filteredPartLanguages = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    if (!q) return ALL_PARTICIPATING_LANGUAGES;
    return ALL_PARTICIPATING_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [partSearch]);

  const filteredReadingLanguages = useMemo(() => {
    const q = readingSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [readingSearch]);

  const toggleParticipatingLanguage = (code: string) => {
    if (code === 'en') return; // English is always default
    setPartMessage(null);
    const current = partOverride ?? participatingLanguages;
    if (current.includes(code)) {
      setPartOverride(current.filter((item) => item !== code));
      return;
    }
    if (current.length >= MAX_PARTICIPATING_LANGUAGES) {
      setPartMessage({
        type: 'error',
        text: `You can participate in at most ${MAX_PARTICIPATING_LANGUAGES} languages including English.`,
      });
      return;
    }
    setPartOverride([...current, code]);
  };

  const toggleReadingLanguage = (code: LanguageCode) => {
    setReadingMessage(null);
    const current = readingOverride ?? savedReadingLanguages;
    setReadingOverride(
      current.includes(code)
        ? current.filter((item) => item !== code)
        : [...current, code]
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    setProfileSaving(true);
    try {
      const res = await updateProfile({displayName, bio});
      setProfileMessage(
        res.error
          ? {type: 'error', text: res.error}
          : {type: 'success', text: 'Profile updated.'}
      );
      if (!res.error) {
        setDisplayNameDraft(null);
        setBioDraft(null);
      }
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveParticipating = async () => {
    setPartMessage(null);
    setPartSaving(true);
    try {
      const res = await saveParticipatingLanguages(partDraft);
      setPartMessage(
        res.error
          ? {type: 'error', text: res.error}
          : {
              type: 'success',
              text: 'Participating languages saved for your Dashboard.',
            }
      );
      if (!res.error) {
        setPartOverride(null);
      }
    } finally {
      setPartSaving(false);
    }
  };

  const handleSaveReading = () => {
    if (readingDraft.length < MIN_SELECTED_LANGUAGES) {
      setReadingMessage({
        type: 'error',
        text: `Select at least ${MIN_SELECTED_LANGUAGES} reading languages.`,
      });
      return;
    }
    if (saveSelectedLanguages(readingDraft)) {
      setReadingOverride(null);
      setReadingMessage({
        type: 'success',
        text: 'Reading switcher languages updated.',
      });
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (newPassword.length < 8) {
      setPasswordMessage({
        type: 'error',
        text: 'Password must be at least 8 characters.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordMessage({
        type: 'error',
        text: 'Passwords do not match.',
      });
      return;
    }
    setPasswordSaving(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.error) {
        setPasswordMessage({type: 'error', text: res.error});
      } else {
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordMessage({type: 'success', text: 'Password updated.'});
      }
    } finally {
      setPasswordSaving(false);
    }
  };

  const navItems: Array<{id: SettingsTab; label: string; icon: React.ReactNode}> = [
    {
      id: 'profile',
      label: 'Profile',
      icon: <UserRound className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'participation',
      label: 'Contributor Languages',
      icon: <Globe className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'preferences',
      label: 'Reading & Appearance',
      icon:
        themeMounted && theme === 'dark' ? (
          <Moon className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Sun className="h-4 w-4" aria-hidden="true" />
        ),
    },
    {
      id: 'security',
      label: 'Security & Sign out',
      icon: <KeyRound className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F6F1] text-[#181613] dark:bg-[#111110] dark:text-[#F3F0EA]">
      <Header activeCategory={null} />

      <main className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 lg:px-8">
            <div className="h-8 w-56 animate-pulse rounded bg-[#ECE7DD] dark:bg-[#23211E]" />
            <div className="mt-6 h-64 animate-pulse rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917]" />
          </div>
        ) : !user ? (
          <AuthForm initialReferralCode={refFromUrl} />
        ) : (
          <div className="mx-auto max-w-[1160px] px-4 py-10 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 border-b border-[#E6E1D6] pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-[#2B2925]">
              <div className="min-w-0">
                <h1 className="font-serif text-3xl font-semibold tracking-tight text-[#181613] dark:text-[#F3F0EA]">
                  Account Settings
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                  <span>{profile?.email || user.email}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                    {getRoleLabel(role)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Edit window: {getEditWindowLabel(role)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {participatingLanguages.length}/{MAX_PARTICIPATING_LANGUAGES} languages
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href="/wallet"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap transition-colors hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  Wallet &amp; Referrals
                </Link>
                <Link
                  href="/advertising"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-3.5 py-2 text-xs font-medium text-[#181613] whitespace-nowrap transition-colors hover:bg-[#F3EFE6] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                >
                  <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Advertising
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#B43B1B] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110] dark:hover:bg-[#EE6C48]"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Dashboard
                </Link>
              </div>
            </div>

            {!schemaReady && schemaNotice && (
              <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{schemaNotice}</span>
              </div>
            )}

            <div className="mt-8 grid gap-8 lg:grid-cols-12">
              <aside className="lg:col-span-3">
                <nav
                  aria-label="Account settings sections"
                  className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible"
                >
                  {navItems.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`inline-flex min-h-[40px] items-center gap-2.5 rounded-lg px-3.5 py-2 text-left text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[#181613] text-[#F8F6F1] dark:bg-[#F3F0EA] dark:text-[#111110]'
                            : 'text-[#5C574F] hover:bg-[#ECE7DD] hover:text-[#181613] dark:text-[#A59F95] dark:hover:bg-[#23211E] dark:hover:text-[#F3F0EA]'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              <section className="lg:col-span-9">
                {activeTab === 'profile' && (
                  <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                    <h2 className="font-serif text-xl font-semibold">Profile</h2>
                    <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                      Manage how your name appears to moderators when you submit
                      category fixes or translations.
                    </p>

                    <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
                      <div className="grid gap-5 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="profile-email"
                            className="block text-xs font-medium"
                          >
                            Email
                          </label>
                          <input
                            id="profile-email"
                            type="email"
                            disabled
                            value={profile?.email || user.email || ''}
                            className="mt-1.5 h-10 w-full cursor-not-allowed rounded-lg border border-[#E6E1D6] bg-[#F3EFE6] px-3 text-sm text-[#5C574F] dark:border-[#2B2925] dark:bg-[#141312] dark:text-[#A59F95]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="profile-role"
                            className="block text-xs font-medium"
                          >
                            Editorial Role
                          </label>
                          <input
                            id="profile-role"
                            type="text"
                            disabled
                            value={`${getRoleLabel(role)} (${getEditWindowLabel(role)})`}
                            className="mt-1.5 h-10 w-full cursor-not-allowed rounded-lg border border-[#E6E1D6] bg-[#F3EFE6] px-3 text-sm text-[#5C574F] dark:border-[#2B2925] dark:bg-[#141312] dark:text-[#A59F95]"
                          />
                        </div>
                      </div>

                      {moderatedLanguages.length > 0 && (
                        <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                          Assigned moderation languages:{' '}
                          <span className="font-medium text-[#181613] dark:text-[#F3F0EA]">
                            {moderatedLanguages
                              .map((c) => getParticipatingLanguageInfo(c).name)
                              .join(', ')}
                          </span>
                        </p>
                      )}

                      {profile?.referral_code && (
                        <div className="flex flex-col gap-2 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-[#2B2925] dark:bg-[#111110]">
                          <div className="min-w-0">
                            <p className="text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                              Your invite code ·{' '}
                              <span className="tabular-nums">
                                {profile.referral_count ?? 0}/{MAX_REFERRALS_PER_USER} invited
                              </span>
                              {profile.referral_disabled ||
                              (profile.referral_count ?? 0) >= MAX_REFERRALS_PER_USER
                                ? ' · Disabled'
                                : ' · ₹1.00 per signup'}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-xs font-medium text-[#181613] dark:text-[#F3F0EA]">
                              {buildReferralUrl(profile.referral_code)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const url = buildReferralUrl(profile.referral_code);
                                if (!url) return;
                                void navigator.clipboard
                                  .writeText(url)
                                  .then(() => {
                                    setCopiedRef(true);
                                    setTimeout(() => setCopiedRef(false), 2000);
                                  });
                              }}
                              disabled={
                                Boolean(profile.referral_disabled) ||
                                (profile.referral_count ?? 0) >= MAX_REFERRALS_PER_USER
                              }
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#DFD8CA] bg-white px-3 py-1.5 text-xs font-medium text-[#181613] transition-colors hover:bg-[#ECE7DD] disabled:opacity-50 dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
                            >
                              {copiedRef ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {copiedRef ? 'Copied' : 'Copy link'}
                            </button>
                            <Link
                              href="/wallet"
                              className="text-xs font-medium text-[#B43B1B] underline-offset-4 hover:underline whitespace-nowrap dark:text-[#E05A36]"
                            >
                              View wallet
                            </Link>
                          </div>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="profile-display-name"
                          className="block text-xs font-medium"
                        >
                          Display name
                        </label>
                        <input
                          id="profile-display-name"
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayNameDraft(e.target.value)}
                          className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm text-[#181613] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:focus:border-[#E05A36]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="profile-bio"
                          className="block text-xs font-medium"
                        >
                          Short bio (optional)
                        </label>
                        <textarea
                          id="profile-bio"
                          rows={3}
                          value={bio}
                          onChange={(e) => setBioDraft(e.target.value)}
                          placeholder="Languages you speak or topics you follow closely"
                          className="mt-1.5 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 py-2 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                        />
                      </div>

                      {profileMessage && (
                        <p
                          className={`text-xs font-medium ${
                            profileMessage.type === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {profileMessage.text}
                        </p>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={profileSaving}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-5 py-2 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110] dark:hover:bg-[#DDD8CE]"
                        >
                          {profileSaving && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          )}
                          Save profile
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {activeTab === 'participation' && (
                  <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h2 className="font-serif text-xl font-semibold">
                          Contributor Languages
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                          Choose up to {MAX_PARTICIPATING_LANGUAGES} languages
                          you want to contribute to, including English as your
                          default language.
                        </p>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-[#B43B1B] whitespace-nowrap dark:text-[#E05A36]">
                        {partDraft.length} / {MAX_PARTICIPATING_LANGUAGES} selected
                      </span>
                    </div>

                    <div className="relative mt-5">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#756F65] dark:text-[#8E887E]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={partSearch}
                        onChange={(e) => setPartSearch(e.target.value)}
                        placeholder="Filter languages by name or code..."
                        className="h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] pl-9 pr-3 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                      />
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                      {filteredPartLanguages.map((lang) => {
                        const isEnglish = lang.code === 'en';
                        const selected = isEnglish || partDraft.includes(lang.code);
                        const atLimit =
                          !selected && partDraft.length >= MAX_PARTICIPATING_LANGUAGES;
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            disabled={isEnglish || atLimit}
                            aria-pressed={selected}
                            onClick={() => toggleParticipatingLanguage(lang.code)}
                            className={`flex min-h-[56px] items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                              selected
                                ? 'border-[#B43B1B] bg-[#B43B1B]/[0.07] text-[#181613] dark:border-[#E05A36] dark:bg-[#E05A36]/[0.14] dark:text-[#F3F0EA]'
                                : atLimit
                                  ? 'cursor-not-allowed border-[#E6E1D6] bg-[#F3EFE6]/60 text-[#8A8378] opacity-60 dark:border-[#2B2925] dark:bg-[#141312] dark:text-[#7A746B]'
                                  : 'border-[#E6E1D6] bg-[#FAF8F4] text-[#181613] hover:border-[#CFC8B8] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:hover:border-[#3E3A34]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium leading-tight">
                                <span dir={lang.dir}>{lang.nativeName}</span>
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                {lang.name}
                                {isEnglish ? ' · Default' : ` (${lang.code})`}
                              </p>
                            </div>
                            {isEnglish ? (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-[#B43B1B] dark:text-[#E05A36]"
                                aria-hidden="true"
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                  selected
                                    ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                                    : 'border-[#D4CEC2] dark:border-[#3E3A34]'
                                }`}
                              >
                                {selected && <Check className="h-3 w-3 stroke-[2.5]" />}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {partMessage && (
                      <p
                        className={`mt-4 text-xs font-medium ${
                          partMessage.type === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {partMessage.text}
                      </p>
                    )}

                    <div className="mt-6 flex justify-end">
                      <button
                        type="button"
                        onClick={handleSaveParticipating}
                        disabled={partSaving}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-5 py-2 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110] dark:hover:bg-[#DDD8CE]"
                      >
                        {partSaving && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        Save contributor languages
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'preferences' && (
                  <div className="space-y-6">
                    <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                      <h2 className="font-serif text-xl font-semibold">
                        Appearance
                      </h2>
                      <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                        Choose your preferred reading theme across inbrief.
                      </p>
                      <div className="mt-4 flex items-center justify-between gap-4 border-t border-[#E6E1D6] pt-4 dark:border-[#2B2925]">
                        <div>
                          <p className="text-sm font-medium">
                            {themeMounted && theme === 'dark'
                              ? 'Dark edition'
                              : 'Light paper edition'}
                          </p>
                          <p className="text-xs text-[#5C574F] dark:text-[#A59F95]">
                            Saved locally on this device
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={toggleTheme}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E6E1D6] bg-[#FAF8F4] px-4 py-2 text-xs font-medium text-[#181613] transition-colors hover:bg-[#ECE7DD] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                        >
                          {themeMounted && theme === 'dark' ? (
                            <>
                              <Sun className="h-3.5 w-3.5 text-[#E05A36]" aria-hidden="true" />
                              Switch to Light
                            </>
                          ) : (
                            <>
                              <Moon className="h-3.5 w-3.5 text-[#B43B1B]" aria-hidden="true" />
                              Switch to Dark
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h2 className="font-serif text-xl font-semibold">
                            Reading Languages
                          </h2>
                          <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                            Select at least {MIN_SELECTED_LANGUAGES} additional
                            languages for your feed switcher bar. English is
                            always available.
                          </p>
                        </div>
                        <span className="text-xs font-medium tabular-nums text-[#5C574F] dark:text-[#A59F95]">
                          {readingDraft.length} selected
                        </span>
                      </div>

                      <div className="relative mt-4">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#756F65] dark:text-[#8E887E]"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={readingSearch}
                          onChange={(e) => setReadingSearch(e.target.value)}
                          placeholder="Search reading languages..."
                          className="h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] pl-9 pr-3 text-sm text-[#181613] placeholder-[#8A8378] focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:placeholder-[#7A746B] dark:focus:border-[#E05A36]"
                        />
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                        {filteredReadingLanguages.map((lang) => {
                          const selected = readingDraft.includes(lang.code);
                          return (
                            <button
                              key={lang.code}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleReadingLanguage(lang.code)}
                              className={`flex min-h-[52px] items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-left transition-colors ${
                                selected
                                  ? 'border-[#B43B1B] bg-[#B43B1B]/[0.07] dark:border-[#E05A36] dark:bg-[#E05A36]/[0.14]'
                                  : 'border-[#E6E1D6] bg-[#FAF8F4] hover:border-[#CFC8B8] dark:border-[#2B2925] dark:bg-[#111110] dark:hover:border-[#3E3A34]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium leading-tight">
                                  <span dir={lang.dir}>{lang.nativeName}</span>
                                </p>
                                <p className="truncate text-[11px] text-[#5C574F] dark:text-[#A59F95]">
                                  {lang.name} ({lang.code})
                                </p>
                              </div>
                              <span
                                aria-hidden="true"
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                  selected
                                    ? 'border-[#B43B1B] bg-[#B43B1B] text-white dark:border-[#E05A36] dark:bg-[#E05A36] dark:text-[#111110]'
                                    : 'border-[#D4CEC2] dark:border-[#3E3A34]'
                                }`}
                              >
                                {selected && <Check className="h-3 w-3 stroke-[2.5]" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {readingMessage && (
                        <p
                          className={`mt-4 text-xs font-medium ${
                            readingMessage.type === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {readingMessage.text}
                        </p>
                      )}

                      <div className="mt-5 flex justify-end">
                        <button
                          type="button"
                          onClick={handleSaveReading}
                          disabled={readingDraft.length < MIN_SELECTED_LANGUAGES}
                          className="inline-flex min-h-[40px] items-center rounded-lg bg-[#181613] px-5 py-2 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110] dark:hover:bg-[#DDD8CE]"
                        >
                          Save reading languages
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'security' && (
                  <div className="space-y-6">
                    <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                      <h2 className="font-serif text-xl font-semibold">
                        Change Password
                      </h2>
                      <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                        Choose a strong password with at least 8 characters.
                      </p>

                      <form onSubmit={handleSavePassword} className="mt-5 space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="sec-new-password"
                              className="block text-xs font-medium"
                            >
                              New password
                            </label>
                            <input
                              id="sec-new-password"
                              type="password"
                              autoComplete="new-password"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:focus:border-[#E05A36]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="sec-confirm-password"
                              className="block text-xs font-medium"
                            >
                              Confirm new password
                            </label>
                            <input
                              id="sec-confirm-password"
                              type="password"
                              autoComplete="new-password"
                              value={confirmNewPassword}
                              onChange={(e) =>
                                setConfirmNewPassword(e.target.value)
                              }
                              className="mt-1.5 h-10 w-full rounded-lg border border-[#DFD8CA] bg-[#FAF8F4] px-3 text-sm focus:border-[#B43B1B] focus:bg-white focus:outline-none dark:border-[#2B2925] dark:bg-[#111110] dark:focus:border-[#E05A36]"
                            />
                          </div>
                        </div>

                        {passwordMessage && (
                          <p
                            className={`text-xs font-medium ${
                              passwordMessage.type === 'success'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {passwordMessage.text}
                          </p>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={passwordSaving}
                            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#181613] px-5 py-2 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#322E28] disabled:opacity-50 dark:bg-[#F3F0EA] dark:text-[#111110] dark:hover:bg-[#DDD8CE]"
                          >
                            {passwordSaving && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            )}
                            Update password
                          </button>
                        </div>
                      </form>
                    </div>

                    <div className="rounded-xl border border-[#E6E1D6] bg-white p-6 dark:border-[#2B2925] dark:bg-[#1A1917]">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h2 className="font-serif text-xl font-semibold">
                            Sign out
                          </h2>
                          <p className="mt-1 text-xs text-[#5C574F] dark:text-[#A59F95]">
                            You can continue reading all news editions without
                            being signed in.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void signOut()}
                          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs font-medium text-red-800 whitespace-nowrap shrink-0 transition-colors hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200 dark:hover:bg-red-950/70"
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          Log out
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
