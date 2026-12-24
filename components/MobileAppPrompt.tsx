'use client';

import {useEffect, useState} from 'react';
import {SITE_LOGO_PATH, getPublicAssetPath} from '@/lib/assets';

const PACKAGE_NAME = 'com.narzary.inbrief';
const ATTEMPT_KEY = 'inbrief-mobile-app-attempt';

function isAndroidMobile() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || navigator.vendor;
  return /Android/i.test(ua) && /(?:Mobile|Android)/i.test(ua);
}

function buildAppIntentUrl() {
  const {protocol, host, pathname, search, hash} = window.location;
  if (protocol !== 'https:' && protocol !== 'http:') return null;

  const fallbackUrl = `${protocol}//${host}${pathname}${search}${hash}`;
  const intentPath = `${host}${pathname}${search}${hash}`;

  return `intent://${intentPath}#Intent;scheme=${protocol.slice(0, -1)};package=${PACKAGE_NAME};S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`;
}

const DEFAULT_APP_DOWNLOAD_URL =
  'https://raw.githubusercontent.com/sanjibnarzary/myapks/main/dl/inbrief.apk';

function resolveAppDownloadUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL?.trim();
  if (!configured) return DEFAULT_APP_DOWNLOAD_URL;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback to default APK URL below
  }
  return DEFAULT_APP_DOWNLOAD_URL;
}

function isDirectApkUrl(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.apk');
  } catch {
    return false;
  }
}

export default function MobileAppPrompt() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isAndroidMobile()) return;

    const intentUrl = buildAppIntentUrl();
    if (!intentUrl) return;

    let promptTimeoutId: number | undefined;
    let intentTimeoutId: number | undefined;

    promptTimeoutId = window.setTimeout(() => setVisible(true), 700);

    if (sessionStorage.getItem(ATTEMPT_KEY) !== 'attempted') {
      sessionStorage.setItem(ATTEMPT_KEY, 'attempted');
      intentTimeoutId = window.setTimeout(() => {
        window.location.href = intentUrl;
      }, 300);
    }

    return () => {
      if (promptTimeoutId) window.clearTimeout(promptTimeoutId);
      if (intentTimeoutId) window.clearTimeout(intentTimeoutId);
    };
  }, []);

  const openApp = () => {
    const intentUrl = buildAppIntentUrl();
    if (intentUrl) window.location.href = intentUrl;
  };

  if (!visible) return null;

  const appDownloadUrl = resolveAppDownloadUrl();
  const isApk = isDirectApkUrl(appDownloadUrl);

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="mobile-app-title"
      className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-md rounded-2xl border border-[#E6E1D6] bg-[#F8F6F1] p-4 text-[#181613] shadow-[0_16px_50px_rgba(24,22,19,0.25)] dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
    >
      <div className="flex items-start gap-3">
        <img
          src={getPublicAssetPath(SITE_LOGO_PATH)}
          alt="inbrief logo"
          className="h-11 w-11 shrink-0 rounded-xl object-cover"
        />
        <div className="min-w-0 flex-1">
          <h2 id="mobile-app-title" className="font-serif text-base font-semibold">
            Open in the inbrief app
          </h2>
          <p className="mt-1 text-sm leading-5 text-[#5C574F] dark:text-[#A59F95]">
            Continue this page in the inbrief mobile app, or keep reading in your browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Close app prompt"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl leading-none text-[#5C574F] dark:text-[#A59F95]"
        >
          ×
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={openApp}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#B43B1B] px-3 text-sm font-semibold text-white transition-colors hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110] dark:hover:bg-[#EE6C48]"
        >
          Open app
        </button>
        <a
          href={appDownloadUrl}
          {...(isApk ? {download: 'inbrief.apk'} : {})}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#D8D1C2] px-3 text-sm font-semibold transition-colors hover:bg-[#ECE7DD] dark:border-[#3A3731] dark:hover:bg-[#23211E]"
        >
          Get the app
        </a>
      </div>

      <button
        type="button"
        onClick={() => setVisible(false)}
        className="mt-2 inline-flex min-h-11 w-full items-center justify-center text-sm font-medium text-[#5C574F] underline-offset-4 hover:underline dark:text-[#A59F95]"
      >
        Continue in browser
      </button>
    </div>
  );
}
