import {Suspense} from 'react';
import type {Metadata} from 'next';
import AccountSettingsClient from '@/components/AccountSettingsClient';

export const metadata: Metadata = {
  title: 'Account Settings — inbrief',
  description:
    'Sign in or register optionally on inbrief to manage reading preferences, participating languages, wallet, referrals, and editorial account settings.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F6F1] dark:bg-[#111110]" />
      }
    >
      <AccountSettingsClient />
    </Suspense>
  );
}
