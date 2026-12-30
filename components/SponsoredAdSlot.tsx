'use client';

import React, {useEffect, useId, useRef, useState} from 'react';
import {ExternalLink, Globe, Maximize2, X} from 'lucide-react';
import AdSenseUnit from './AdSenseUnit';
import {getSafeExternalUrl} from '@/lib/supabase';
import {
  PublicAdCreative,
  extractDisplayDomain,
  getCachedPublicAdsPool,
  recordPublicAdClick,
  recordPublicAdImpression,
} from '@/lib/wallet-ads';

interface SponsoredAdSlotProps {
  placement: 'feed_card' | 'sidebar';
  variant?: 'card' | 'sidebar' | 'story';
  slotIndex?: number;
  adClient?: string;
  adSlot?: string;
  adFormat?: 'vertical' | 'auto' | 'horizontal' | 'rectangle';
  ariaLabel?: string;
  className?: string;
}

let fallbackRoundRobinCounter = 0;

export default function SponsoredAdSlot({
  placement,
  variant = 'sidebar',
  slotIndex,
  adClient,
  adSlot,
  adFormat,
  ariaLabel = 'Sponsored advertisement',
  className = '',
}: SponsoredAdSlotProps) {
  const reactId = useId();
  const sessionKeyRef = useRef(`${placement}-${variant}-${reactId}`);
  const containerRef = useRef<HTMLElement>(null);
  const impressionSentRef = useRef(false);
  const visibleAtRef = useRef<number | null>(null);
  const renderedAtRef = useRef<number | null>(null);
  const clickSentRef = useRef(false);

  const [resolved, setResolved] = useState(false);
  const [ad, setAd] = useState<PublicAdCreative | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getCachedPublicAdsPool(placement, 10)
      .then((items) => {
        if (!active) return;
        if (!items || items.length === 0) {
          setAd(null);
          setResolved(true);
          return;
        }
        const index =
          typeof slotIndex === 'number'
            ? Math.abs(slotIndex)
            : fallbackRoundRobinCounter++;
        setAd(items[index % items.length] ?? null);
        setResolved(true);
      })
      .catch(() => {
        if (!active) return;
        setAd(null);
        setResolved(true);
      });
    return () => {
      active = false;
    };
  }, [placement, slotIndex]);

  useEffect(() => {
    if (!ad) return;
    renderedAtRef.current = Date.now();
    clickSentRef.current = false;
    if (impressionSentRef.current) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      visibleAtRef.current = Date.now();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some(
          (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.35
        );
        if (visible) {
          if (visibleAtRef.current === null) {
            visibleAtRef.current = Date.now();
          }
          if (!impressionSentRef.current) {
            impressionSentRef.current = true;
            observer.disconnect();
            void recordPublicAdImpression({
              adId: ad.id,
              placement,
              sessionKey: sessionKeyRef.current,
            });
          }
        }
      },
      {threshold: [0.35]}
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [ad, placement]);

  const isCard = variant === 'card';
  const isStory = variant === 'story';

  if (!resolved) {
    return (
      <div
        className={
          isStory
            ? `min-h-[540px] w-full flex-1 bg-white dark:bg-[#1A1917] ${className}`
            : isCard
              ? `min-h-[300px] w-full rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917] ${className}`
              : `min-h-[420px] w-full ${className}`
        }
        aria-hidden="true"
      />
    );
  }

  if (!ad) {
    return (
      <AdSenseUnit
        variant={variant}
        forceDefaultHouseAd
        defaultSlotIndex={slotIndex}
        adClient={adClient}
        adSlot={adSlot}
        adFormat={adFormat}
        ariaLabel={ariaLabel}
        className={className}
      />
    );
  }

  const safeHref = getSafeExternalUrl(ad.target_url);
  const handleOutboundClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (clickSentRef.current) return;
    clickSentRef.current = true;
    const startedAt = visibleAtRef.current ?? renderedAtRef.current ?? Date.now();
    const dwellMs = Math.max(0, Date.now() - startedAt);
    void recordPublicAdClick({
      adId: ad.id,
      placement,
      sessionKey: sessionKeyRef.current,
      dwellMs,
      isTrusted: e.nativeEvent ? e.nativeEvent.isTrusted : e.isTrusted,
    });
  };

  // Text-Only Card (matches the Echo Search / Alayaran editorial card style)
  if (ad.format === 'text_only' || !ad.image_url) {
    const domain = extractDisplayDomain(safeHref || ad.target_url);
    const subtitle =
      domain && domain.toLowerCase() !== ad.title.trim().toLowerCase()
        ? domain
        : ad.business_name &&
            ad.business_name.trim().toLowerCase() !== ad.title.trim().toLowerCase()
          ? ad.business_name
          : null;

    const cardInner = (
      <>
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
              isCard ? 'mt-7' : isStory ? 'mt-10' : 'mt-12'
            } border-t-2 border-[#B43B1B] pt-5 dark:border-[#E05A36]`}
          >
            <p
              className={`font-serif font-semibold leading-snug tracking-tight text-[#181613] break-words transition-colors group-hover:text-[#B43B1B] dark:text-[#F3F0EA] dark:group-hover:text-[#E05A36] ${
                isStory ? 'text-2xl' : 'text-xl'
              }`}
            >
              {ad.title}
            </p>
            {subtitle && (
              <p className="mt-1.5 text-[11px] font-medium text-[#857E73] dark:text-[#8E887E]">
                {subtitle}
              </p>
            )}
            {ad.body && (
              <p
                className={`mt-3 leading-relaxed text-[#5C574F] dark:text-[#A59F95] ${
                  isStory ? 'text-sm sm:text-base' : 'text-xs'
                }`}
              >
                {ad.body}
              </p>
            )}
          </div>
        </div>

        {safeHref && (
          <div className="mt-6 border-t border-[#ECE7DD] pt-4 dark:border-[#2B2925]">
            <span className="inline-flex w-full items-center justify-between rounded-lg bg-[#181613] px-3.5 py-2.5 text-xs font-medium text-[#F8F6F1] transition-colors group-hover:bg-[#B43B1B] dark:bg-[#F3F0EA] dark:text-[#111110] dark:group-hover:bg-[#E05A36] dark:group-hover:text-white">
              <span>{ad.cta_text || 'Visit Site'}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </span>
          </div>
        )}
      </>
    );

    const cardSurfaceClass = isStory
      ? `flex flex-1 min-h-[540px] w-full flex-col overflow-hidden bg-white dark:bg-[#1A1917] ${className}`
      : isCard
        ? `flex h-full min-h-[300px] w-full flex-col overflow-hidden rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#1A1917] ${className}`
        : `min-h-[600px] w-full overflow-hidden ${className}`;

    const bodyLayoutClass = isStory
      ? 'group flex h-full min-h-[540px] w-full flex-1 flex-col justify-between px-6 pt-16 pb-6 text-left transition-colors duration-200 hover:bg-[#FAF8F3] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#B43B1B] sm:px-8 lg:pt-6 dark:hover:bg-[#201E1B] dark:focus-visible:outline-[#E05A36]'
      : isCard
        ? 'group flex h-full min-h-[300px] w-full flex-col justify-between p-5 text-left transition-colors duration-200 hover:bg-[#FAF8F3] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#B43B1B] dark:hover:bg-[#201E1B] dark:focus-visible:outline-[#E05A36]'
        : 'group flex min-h-[600px] w-full flex-col justify-between rounded-xl border border-[#E6E1D6] bg-white p-5 text-left transition-colors duration-200 hover:border-[#B43B1B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B43B1B] dark:border-[#2B2925] dark:bg-[#1A1917] dark:hover:border-[#E05A36]';

    return (
      <aside ref={containerRef} aria-label={ariaLabel} className={cardSurfaceClass}>
        {safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={handleOutboundClick}
            className={bodyLayoutClass}
          >
            {cardInner}
          </a>
        ) : (
          <div className={bodyLayoutClass}>{cardInner}</div>
        )}
      </aside>
    );
  }

  if (ad.format === 'portrait_image_fullscreen') {
    return (
      <>
        <aside
          ref={containerRef}
          aria-label={ariaLabel}
          className={`relative w-full overflow-hidden bg-[#181613] ${
            isStory
              ? 'min-h-[78dvh] flex-1 lg:min-h-[560px]'
              : isCard
                ? 'min-h-[380px] aspect-[3/4] rounded-xl border border-[#E6E1D6] shadow-xs dark:border-[#2B2925]'
                : 'aspect-[9/16] rounded-xl border border-[#E6E1D6] shadow-xs dark:border-[#2B2925]'
          } ${className}`}
        >
          <img
            src={ad.image_url}
            alt={ad.title}
            referrerPolicy="no-referrer"
            draggable={false}
            className="h-full w-full object-cover"
          />
          <div
            className={`absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent px-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-white ${
              isStory ? 'pt-16 pb-4 lg:pt-3.5 lg:pb-3' : 'py-2.5 px-3'
            }`}
          >
            <span>Sponsored</span>
            <button
              type="button"
              onClick={() => setFullscreenOpen(true)}
              aria-label="Expand full-screen sponsored card"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-black/45 text-white hover:bg-black/70"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5 text-white">
            {ad.business_name && (
              <p className="text-[11px] font-medium text-white/80">
                {ad.business_name}
              </p>
            )}
            <p
              className={`mt-0.5 font-serif font-semibold leading-snug ${
                isStory ? 'text-xl' : 'text-base'
              }`}
            >
              {ad.title}
            </p>
            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={handleOutboundClick}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-medium text-[#181613] hover:bg-[#F3EFE6]"
              >
                <span>{ad.cta_text || 'Learn More'}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </aside>

        {fullscreenOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={ad.title}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
            onClick={() => setFullscreenOpen(false)}
          >
            <div
              className="relative h-full max-h-[90dvh] aspect-[9/16] max-w-full overflow-hidden rounded-xl bg-black"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={ad.image_url}
                alt={ad.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent p-4 text-white">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">
                  Sponsored {ad.business_name ? `· ${ad.business_name}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(false)}
                  aria-label="Close advertisement"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/80"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-5 text-white">
                <p className="font-serif text-xl font-semibold leading-snug">
                  {ad.title}
                </p>
                {safeHref && (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    onClick={handleOutboundClick}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-[#181613] hover:bg-[#F3EFE6]"
                  >
                    <span>{ad.cta_text || 'Learn More'}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // Portrait Mixed (Image + Text)
  return (
    <aside
      ref={containerRef}
      aria-label={ariaLabel}
      className={`flex w-full flex-col overflow-hidden bg-white dark:bg-[#1A1917] ${
        isStory
          ? 'flex-1 min-h-[540px]'
          : 'h-full rounded-xl border border-[#E6E1D6] dark:border-[#2B2925]'
      } ${className}`}
    >
      <div
        className={`relative w-full shrink-0 bg-[#ECE7DD] dark:bg-[#25221E] ${
          isStory ? 'h-[45dvh] min-h-[260px] lg:h-72' : 'aspect-[3/4]'
        }`}
      >
        <img
          src={ad.image_url}
          alt={ad.title}
          referrerPolicy="no-referrer"
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>
      <div
        className={`flex flex-1 flex-col justify-between ${
          isStory ? 'px-5 py-5 sm:px-8 sm:py-6' : 'p-4'
        }`}
      >
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#857E73] dark:text-[#8E887E]">
            Sponsored{ad.business_name ? ` · ${ad.business_name}` : ''}
          </p>
          <h3
            className={`mt-1.5 font-serif font-semibold leading-snug text-[#181613] dark:text-[#F3F0EA] ${
              isStory ? 'text-xl sm:text-2xl' : 'text-base'
            }`}
          >
            {ad.title}
          </h3>
          {ad.body && (
            <p
              className={`mt-2 leading-relaxed text-[#5C574F] dark:text-[#A59F95] ${
                isStory ? 'text-sm sm:text-[15px]' : 'text-xs'
              }`}
            >
              {ad.body}
            </p>
          )}
        </div>

        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={handleOutboundClick}
            className="mt-4 inline-flex w-full items-center justify-between rounded-lg bg-[#181613] px-4 py-2.5 text-xs font-medium text-[#F8F6F1] transition-colors hover:bg-[#B43B1B] dark:bg-[#F3F0EA] dark:text-[#111110] dark:hover:bg-[#E05A36] dark:hover:text-white"
          >
            <span>{ad.cta_text || 'Learn More'}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>
    </aside>
  );
}
