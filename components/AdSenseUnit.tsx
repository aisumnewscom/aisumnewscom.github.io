'use client';

import React, {useEffect, useRef, useSyncExternalStore} from 'react';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

interface AdSenseUnitProps {
  adClient?: string;
  adSlot?: string;
  adFormat?: 'vertical' | 'auto' | 'horizontal' | 'rectangle';
  className?: string;
  ariaLabel?: string;
}

const emptySubscribe = () => () => {};

export default function AdSenseUnit({
  adClient = 'ca-pub-0175657744917151',
  adSlot = '6052700503',
  adFormat = 'vertical',
  className = '',
  ariaLabel = 'Advertisement',
}: AdSenseUnitProps) {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!mounted) return;
    const el = insRef.current;
    if (!el) return;

    const pushAdIfVisible = () => {
      if (pushedRef.current) return false;
      if (el.dataset.adsbygoogleStatus) {
        pushedRef.current = true;
        return true;
      }
      if (el.offsetWidth <= 0) return false;

      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore adblocker or duplicate slot initialization errors
      }
      return true;
    };

    if (pushAdIfVisible()) return;

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (pushAdIfVisible()) {
        observer.disconnect();
      }
    });
    observer.observe(el);

    return () => observer.disconnect();
  }, [mounted, adClient, adSlot]);

  return (
    <aside
      aria-label={ariaLabel}
      className={`min-h-[600px] w-full overflow-hidden ${className}`}
    >
      {mounted && (
        <ins
          ref={insRef}
          className="adsbygoogle block min-h-[600px] w-full"
          style={{display: 'block'}}
          data-ad-client={adClient}
          data-ad-slot={adSlot}
          data-ad-format={adFormat}
          data-full-width-responsive="true"
        />
      )}
    </aside>
  );
}
