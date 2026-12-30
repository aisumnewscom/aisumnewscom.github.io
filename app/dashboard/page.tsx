import React, {Suspense} from 'react';
import type {Metadata} from 'next';
import DashboardClient from '@/components/DashboardClient';

export const metadata: Metadata = {
  title: 'Editorial Dashboard — inbrief',
  description:
    'Participate in categorizing articles, editing English summaries, translating news, and reviewing submissions on inbrief.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F6F1] dark:bg-[#111110]" />
      }
    >
      <DashboardClient />
    </Suspense>
  );
}
