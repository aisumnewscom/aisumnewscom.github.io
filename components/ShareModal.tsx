'use client';

import React, {useEffect, useState} from 'react';
import {Check, Copy, Download, ExternalLink, X} from 'lucide-react';
import {InbriefArticle, formatPublisherName, getSafeExternalUrl} from '@/lib/supabase';
import {GeneratedShareAssets} from '@/lib/share-card';

interface ShareModalProps {
  article: InbriefArticle;
  shareUrl: string;
  assets: GeneratedShareAssets;
  onClose: () => void;
}

export default function ShareModal({
  article,
  shareUrl,
  assets,
  onClose,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const safeExternal = getSafeExternalUrl(article.source_url);
  const publisher = formatPublisherName(article.publisher_name, article.source_url);
  const displayShareUrl = shareUrl;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(displayShareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadImage = () => {
    const link = document.createElement('a');
    link.href = assets.dataUrl;
    link.download = assets.file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E6E1D6] bg-[#F8F6F1] text-[#181613] shadow-xl dark:border-[#2B2925] dark:bg-[#1A1917] dark:text-[#F3F0EA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E6E1D6] px-5 py-4 dark:border-[#2B2925]">
          <div className="min-w-0 pr-3">
            <h3 id="share-modal-title" className="font-serif text-lg font-semibold">
              Share Story Card
            </h3>
            <p className="truncate text-xs text-[#5C574F] dark:text-[#A59F95]">
              {article.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#5C574F] transition-colors hover:bg-[#ECE7DD] hover:text-[#181613] dark:text-[#A59F95] dark:hover:bg-[#2B2925] dark:hover:text-[#F3F0EA]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5">
          {/* Generated PNG preview */}
          <div className="mx-auto max-h-[50vh] w-full max-w-[300px] overflow-hidden rounded-xl border border-[#E6E1D6] bg-white dark:border-[#2B2925] dark:bg-[#111110]">
            <img
              src={assets.dataUrl}
              alt={`Generated summary card for ${article.title}`}
              className="h-auto w-full object-contain"
            />
          </div>

          {/* Source Link Input & Actions */}
          <div className="mt-5 space-y-3">
            <div className="flex items-center gap-2 rounded-lg border border-[#E6E1D6] bg-white px-3 py-2 dark:border-[#2B2925] dark:bg-[#111110]">
              <input
                type="text"
                readOnly
                value={displayShareUrl}
                aria-label="Article source link"
                className="min-w-0 flex-1 bg-transparent text-xs text-[#5C574F] outline-none dark:text-[#A59F95]"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#F8F6F1] px-3 py-1.5 text-xs font-medium text-[#181613] whitespace-nowrap shrink-0 transition-colors hover:bg-[#ECE7DD] dark:bg-[#23211E] dark:text-[#F3F0EA] dark:hover:bg-[#2E2B27]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {safeExternal ? (
                <a
                  href={safeExternal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E6E1D6] bg-white px-4 py-2 text-xs font-medium text-[#181613] whitespace-nowrap transition-colors hover:bg-[#ECE7DD] dark:border-[#2B2925] dark:bg-[#111110] dark:text-[#F3F0EA] dark:hover:bg-[#23211E]"
                >
                  <span>{publisher}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={handleDownloadImage}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#B43B1B] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#993115] dark:bg-[#E05A36] dark:text-[#111110] dark:hover:bg-[#EE6C48]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Image</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
