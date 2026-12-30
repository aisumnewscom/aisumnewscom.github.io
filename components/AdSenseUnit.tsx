'use client';

import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {ExternalLink, Globe} from 'lucide-react';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>> & {loaded?: boolean};
  }
}

interface AdSenseUnitProps {
  adClient?: string;
  adSlot?: string;
  adFormat?: 'vertical' | 'auto' | 'horizontal' | 'rectangle';
  variant?: 'sidebar' | 'card' | 'story';
  forceDefaultHouseAd?: boolean;
  defaultSlotIndex?: number;
  className?: string;
  ariaLabel?: string;
}

interface FallbackAdTarget {
  title: string;
  domain: string;
  href: string;
  tagline: string;
}

const FALLBACK_ADS: FallbackAdTarget[] = [
  {
    title: 'alayaran.com',
    domain: 'alayaran.com',
    href: 'https://alayaran.com',
    tagline: 'Explore language tools, open resources, and projects on Alayaran.',
  },
  {
    title: 'Echo AI Search Engine',
    domain: 'echo.narzary.com',
    href: 'https://echo.narzary.com',
    tagline: 'Fast, focused AI search engine on echo.narzary.com.',
  },
];

const emptySubscribe = () => () => {};
const AD_LOAD_TIMEOUT_MS = 2500;
const STRICT_MODE_SETTLE_MS = 120;
let defaultAdRoundRobin = 0;

export default function AdSenseUnit({
  adClient = 'ca-pub-0175657744917151',
  adSlot = '6052700503',
  adFormat = 'vertical',
  variant = 'sidebar',
  forceDefaultHouseAd = false,
  defaultSlotIndex,
  className = '',
  ariaLabel = 'Advertisement',
}: AdSenseUnitProps) {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const asideRef = useRef<HTMLElement>(null);
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [isContainerVisible, setIsContainerVisible] = useState(false);
  const [slotState, setSlotState] = useState<{
    status: 'pending' | 'filled' | 'fallback';
    fallbackIndex: number;
  }>(() => ({
    status: forceDefaultHouseAd ? 'fallback' : 'pending',
    fallbackIndex:
      typeof defaultSlotIndex === 'number'
        ? Math.abs(defaultSlotIndex) % FALLBACK_ADS.length
        : defaultAdRoundRobin++ % FALLBACK_ADS.length,
  }));

  useEffect(() => {
    if (!mounted) return;
    const container = asideRef.current;
    if (!container) return;

    const checkVisibility = () => {
      const visible =
        container.isConnected &&
        container.offsetParent !== null &&
        container.offsetWidth > 0;
      setIsContainerVisible(visible);
    };

    checkVisibility();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(checkVisibility);
      resizeObserver.observe(container);
    }

    window.addEventListener('resize', checkVisibility);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', checkVisibility);
    };
  }, [mounted]);

  useEffect(() => {
    if (!mounted || !isContainerVisible || slotState.status !== 'pending') return;
    const el = insRef.current;
    if (!el) return;

    let cancelled = false;
    let settleTimerId: number | null = null;
    let pollTimerId: number | null = null;
    let timeoutId: number | null = null;
    let mutationObserver: MutationObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let adsScriptEl: HTMLScriptElement | null = null;

    const cleanupObservers = () => {
      if (settleTimerId !== null) {
        window.clearTimeout(settleTimerId);
        settleTimerId = null;
      }
      if (pollTimerId !== null) {
        window.clearInterval(pollTimerId);
        pollTimerId = null;
      }
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
      if (adsScriptEl) {
        adsScriptEl.removeEventListener('load', handleScriptLoad);
        adsScriptEl.removeEventListener('error', handleScriptError);
      }
    };

    const triggerFallback = () => {
      if (cancelled) return;
      cleanupObservers();
      const randomIndex = Math.random() < 0.5 ? 0 : 1;
      setSlotState({status: 'fallback', fallbackIndex: randomIndex});
    };

    const inspectSlotStatus = () => {
      if (cancelled) return false;
      const status = el.getAttribute('data-ad-status');
      if (status === 'unfilled') {
        triggerFallback();
        return true;
      }
      if (status === 'filled') {
        cleanupObservers();
        setSlotState((prev) => ({...prev, status: 'filled'}));
        return true;
      }
      return false;
    };

    const startTimeoutCheck = () => {
      if (timeoutId !== null || cancelled) return;
      timeoutId = window.setTimeout(() => {
        if (cancelled) return;
        const status = el.getAttribute('data-ad-status');
        const iframe = el.querySelector('iframe');
        const hasRenderedFrame = Boolean(iframe && iframe.offsetHeight > 0);
        if (status === 'filled' || hasRenderedFrame) {
          cleanupObservers();
          setSlotState((prev) => ({...prev, status: 'filled'}));
        } else {
          triggerFallback();
        }
      }, AD_LOAD_TIMEOUT_MS);
    };

    const tryPushWhenReady = () => {
      if (
        cancelled ||
        !el.isConnected ||
        el.offsetParent === null ||
        el.offsetWidth <= 0
      ) {
        return false;
      }

      if (inspectSlotStatus()) return true;

      startTimeoutCheck();

      const scriptLoaded = Boolean(window.adsbygoogle?.loaded);
      if (!scriptLoaded) {
        return false;
      }

      if (pollTimerId !== null) {
        window.clearInterval(pollTimerId);
        pollTimerId = null;
      }

      if (!pushedRef.current) {
        if (el.dataset.adsbygoogleStatus) {
          pushedRef.current = true;
        } else {
          const unprocessedCount = document.querySelectorAll(
            'ins.adsbygoogle:not([data-adsbygoogle-status])'
          ).length;
          if (unprocessedCount === 0) {
            return true;
          }
          pushedRef.current = true;
          try {
            (window.adsbygoogle = window.adsbygoogle || []).push({});
          } catch {
            window.setTimeout(triggerFallback, 0);
            return true;
          }
        }
      }

      return true;
    };

    const handleScriptLoad = () => {
      if (cancelled) return;
      window.setTimeout(() => {
        tryPushWhenReady();
      }, 50);
    };

    const handleScriptError = () => {
      triggerFallback();
    };

    mutationObserver = new MutationObserver(() => {
      inspectSlotStatus();
    });
    mutationObserver.observe(el, {
      attributes: true,
      attributeFilter: ['data-ad-status', 'data-adsbygoogle-status'],
      childList: true,
    });

    adsScriptEl = document.querySelector<HTMLScriptElement>(
      'script[src*="pagead2.googlesyndication.com"]'
    );
    if (adsScriptEl) {
      adsScriptEl.addEventListener('load', handleScriptLoad);
      adsScriptEl.addEventListener('error', handleScriptError);
    }

    // Defer initial push past React StrictMode synchronous unmount/remount cycle
    settleTimerId = window.setTimeout(() => {
      if (cancelled) return;
      if (!tryPushWhenReady()) {
        if (el.offsetWidth <= 0 && typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (el.offsetWidth > 0 && tryPushWhenReady()) {
              resizeObserver?.disconnect();
            }
          });
          resizeObserver.observe(el);
        }
        pollTimerId = window.setInterval(() => {
          if (tryPushWhenReady() && pollTimerId !== null) {
            window.clearInterval(pollTimerId);
            pollTimerId = null;
          }
        }, 250);
      }
    }, STRICT_MODE_SETTLE_MS);

    return () => {
      cancelled = true;
      cleanupObservers();
    };
  }, [mounted, isContainerVisible, slotState.status, adClient, adSlot]);

  const fallback = FALLBACK_ADS[slotState.fallbackIndex] ?? FALLBACK_ADS[0];

  const isCard = variant === 'card';
  const isStory = variant === 'story';

  return (
    <aside
      ref={asideRef}
      aria-label={ariaLabel}
      className={
        isStory
          ? `flex min-h-[540px] w-full flex-1 flex-col overflow-hidden bg-white dark:bg-[#1A1917] ${className}`
          : isCard
            ? `flex h-full min-h-[300px] w-full flex-col overflow-hidden rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917] ${className}`
            : `min-h-[600px] w-full overflow-hidden ${className}`
      }
    >
      {mounted && isContainerVisible && slotState.status !== 'fallback' && (
        <div
          className={
            isStory
              ? 'flex w-full flex-1 items-center justify-center px-5 pt-16 pb-6 lg:pt-6'
              : isCard
                ? 'flex w-full flex-1'
                : 'block w-full'
          }
        >
          <ins
            ref={insRef}
            className={
              isStory
                ? 'adsbygoogle block min-h-[420px] w-full flex-1'
                : isCard
                  ? 'adsbygoogle block min-h-[280px] w-full flex-1'
                  : 'adsbygoogle block min-h-[600px] w-full'
            }
            style={{display: 'block'}}
            data-ad-client={adClient}
            data-ad-slot={adSlot}
            data-ad-format={adFormat}
            data-full-width-responsive="true"
          />
        </div>
      )}

      {mounted && slotState.status === 'fallback' && (
        <a
          href={fallback.href}
          target="_blank"
          rel="noopener noreferrer"
          className={
            isStory
              ? 'group flex h-full min-h-[540px] w-full flex-1 flex-col justify-between px-6 pt-16 pb-6 text-left transition-colors duration-200 hover:bg-[#FAF8F3] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#B43B1B] sm:px-8 lg:pt-6 dark:hover:bg-[#201E1B] dark:focus-visible:outline-[#E05A36]'
              : isCard
                ? 'group flex h-full min-h-[300px] w-full flex-col justify-between p-5 text-left transition-colors duration-200 hover:bg-[#FAF8F3] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#B43B1B] dark:hover:bg-[#201E1B] dark:focus-visible:outline-[#E05A36]'
                : 'group flex min-h-[600px] w-full flex-col justify-between rounded-xl border border-[#E6E1D6] bg-white p-5 text-left transition-colors duration-200 hover:border-[#B43B1B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#1A1917] dark:hover:border-[#E05A36]'
          }
        >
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

            <div
              className={`${
                isCard ? 'mt-7' : 'mt-12'
              } border-t-2 border-[#B43B1B] pt-5 dark:border-[#E05A36]`}
            >
              <p className="font-serif text-xl font-semibold leading-snug tracking-tight text-[#181613] break-words transition-colors group-hover:text-[#B43B1B] dark:text-[#F3F0EA] dark:group-hover:text-[#E05A36]">
                {fallback.title}
              </p>
              {fallback.title !== fallback.domain && (
                <p className="mt-1.5 text-[11px] font-medium text-[#857E73] dark:text-[#8E887E]">
                  {fallback.domain}
                </p>
              )}
              <p className="mt-3 text-xs leading-relaxed text-[#5C574F] dark:text-[#A59F95]">
                {fallback.tagline}
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-[#ECE7DD] pt-4 dark:border-[#2B2925]">
            <span className="inline-flex w-full items-center justify-between rounded-lg bg-[#181613] px-3.5 py-2.5 text-xs font-medium text-[#F8F6F1] transition-colors group-hover:bg-[#B43B1B] dark:bg-[#F3F0EA] dark:text-[#111110] dark:group-hover:bg-[#E05A36] dark:group-hover:text-white">
              <span>Visit Site</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </span>
          </div>
        </a>
      )}
    </aside>
  );
}
