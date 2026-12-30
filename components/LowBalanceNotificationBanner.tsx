'use client';

import React, {useEffect, useState} from 'react';
import Link from 'next/link';
import {AlertTriangle, Check, Wallet} from 'lucide-react';
import {
  InbriefNotificationRow,
  MIN_AD_DISPLAY_BALANCE_PAISE,
  fetchMyNotifications,
  formatInrFromPaise,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/wallet-ads';

interface LowBalanceNotificationBannerProps {
  userId: string;
  balancePaise?: number | null;
  hasAds?: boolean;
  hideTopupLink?: boolean;
  className?: string;
}

export default function LowBalanceNotificationBanner({
  userId,
  balancePaise,
  hasAds = false,
  hideTopupLink = false,
  className = '',
}: LowBalanceNotificationBannerProps) {
  const [notifications, setNotifications] = useState<InbriefNotificationRow[]>([]);
  const [dismissing, setDismissing] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchMyNotifications(userId, true)
      .then((rows) => {
        if (active) setNotifications(rows);
      })
      .catch(() => {
        if (active) setNotifications([]);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const lowBalanceFallback =
    typeof balancePaise === 'number' &&
    balancePaise < MIN_AD_DISPLAY_BALANCE_PAISE &&
    hasAds &&
    notifications.length === 0;

  if (notifications.length === 0 && !lowBalanceFallback) {
    return null;
  }

  const handleDismiss = async (id: number) => {
    setDismissing(true);
    try {
      await markNotificationRead(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } catch {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } finally {
      setDismissing(false);
    }
  };

  const handleDismissAll = async () => {
    setDismissing(true);
    try {
      await markAllNotificationsRead();
      setNotifications([]);
    } catch {
      setNotifications([]);
    } finally {
      setDismissing(false);
    }
  };

  return (
    <div className={`space-y-2.5 ${className}`}>
      {notifications.map((note) => (
        <div
          key={note.id}
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-400/80 bg-amber-50 px-4 py-3.5 text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold">{note.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                {note.message}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hideTopupLink && (
              <Link
                href={note.action_url || '/wallet'}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#B43B1B] px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
              >
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Top up wallet
              </Link>
            )}
            <button
              type="button"
              disabled={dismissing}
              onClick={() => void handleDismiss(note.id)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-400/70 bg-white/70 px-3 py-1.5 text-xs font-medium text-amber-950 whitespace-nowrap hover:bg-white disabled:opacity-50 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-100"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Mark read
            </button>
          </div>
        </div>
      ))}

      {notifications.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={dismissing}
            onClick={() => void handleDismissAll()}
            className="text-[11px] font-medium text-amber-800 underline-offset-4 hover:underline dark:text-amber-300"
          >
            Mark all notifications read
          </button>
        </div>
      )}

      {lowBalanceFallback && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-400/80 bg-amber-50 px-4 py-3.5 text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold">
                Your ads have stopped — low wallet balance
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                Your wallet balance is{' '}
                <strong className="tabular-nums">
                  {formatInrFromPaise(balancePaise)}
                </strong>{' '}
                (below the ₹10.00 minimum). All your advertisements are stopped
                from displaying until you top up your wallet.
              </p>
            </div>
          </div>
          {!hideTopupLink && (
            <Link
              href="/wallet"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#B43B1B] px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110]"
            >
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              Top up wallet
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
