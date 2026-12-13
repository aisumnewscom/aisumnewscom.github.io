import {
  InbriefArticle,
  formatPublishedDate,
  formatPublisherName,
  getSafeExternalUrl,
} from './supabase';
import {slugifyTitle} from './categories';

export interface GeneratedShareAssets {
  blob: Blob;
  file: File;
  dataUrl: string;
}

export interface ShareOutcome {
  method: 'native-files' | 'native-link' | 'fallback-modal' | 'aborted';
  shareUrl: string;
  sourceLink: string;
  assets: GeneratedShareAssets;
}

function loadCorsImage(url: string, timeoutMs = 3500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };

    img.src = url;
  });
}

async function fetchArticleImageAsFile(
  imageUrl: string | null,
  articleId: number
): Promise<File | null> {
  if (!imageUrl) return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    const response = await fetch(imageUrl, {
      mode: 'cors',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;
    const ext = blob.type.includes('png')
      ? 'png'
      : blob.type.includes('webp')
        ? 'webp'
        : 'jpg';
    return new File([blob], `article-image-${articleId}.${ext}`, {
      type: blob.type,
    });
  } catch {
    return null;
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = current ? `${current} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      current = testLine;
    } else {
      if (current) {
        lines.push(current);
      }
      current = word;
      if (lines.length === maxLines) {
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(`${last}...`).width > maxWidth && last.length > 0) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[maxLines - 1] = `${last}...`;
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function generateArticleShareImage(
  article: InbriefArticle,
  theme: 'light' | 'dark' = 'light'
): Promise<GeneratedShareAssets> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        bg: '#111110',
        card: '#1A1917',
        border: '#2D2A26',
        ink: '#F3F0EA',
        muted: '#A59F95',
        accent: '#E05A36',
        fallbackGradA: '#24211D',
        fallbackGradB: '#181613',
      }
    : {
        bg: '#F8F6F1',
        card: '#FFFFFF',
        border: '#E6E1D6',
        ink: '#181613',
        muted: '#5C574F',
        accent: '#B43B1B',
        fallbackGradA: '#EDE7DC',
        fallbackGradB: '#DFD7C8',
      };

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const pad = 48;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  const radius = 24;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.border;
  ctx.stroke();
  ctx.clip();

  const imageH = Math.round(cardH * 0.43);
  const loadedImage = article.image_url
    ? await loadCorsImage(article.image_url)
    : null;

  if (loadedImage && loadedImage.width > 0 && loadedImage.height > 0) {
    const scale = Math.max(cardW / loadedImage.width, imageH / loadedImage.height);
    const drawW = loadedImage.width * scale;
    const drawH = loadedImage.height * scale;
    const drawX = cardX + (cardW - drawW) / 2;
    const drawY = cardY + (imageH - drawH) / 2;
    ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);

    const scrim = ctx.createLinearGradient(0, cardY + imageH - 140, 0, cardY + imageH);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = scrim;
    ctx.fillRect(cardX, cardY + imageH - 140, cardW, 140);
  } else {
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + imageH);
    grad.addColorStop(0, palette.fallbackGradA);
    grad.addColorStop(1, palette.fallbackGradB);
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, imageH);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    for (let x = cardX + 72; x < cardX + cardW; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, cardY);
      ctx.lineTo(x, cardY + imageH);
      ctx.stroke();
    }
    ctx.fillStyle = palette.accent;
    ctx.fillRect(cardX + 56, cardY + 56, 56, 6);

    ctx.fillStyle = palette.ink;
    ctx.font = '600 32px Georgia, serif';
    ctx.fillText(article.category || 'Top Briefing', cardX + 56, cardY + 120);

    ctx.fillStyle = palette.muted;
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      formatPublisherName(article.publisher_name, article.source_url),
      cardX + 56,
      cardY + 164
    );
  }

  // Middle seam line
  const seamY = cardY + imageH;
  ctx.fillStyle = palette.border;
  ctx.fillRect(cardX, seamY, cardW, 2);

  // Middle-right "inbrief" logo + text badge
  const badgeW = 208;
  const badgeH = 56;
  const badgeX = cardX + cardW - badgeW - 44;
  const badgeY = seamY - badgeH / 2;

  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  const markX = badgeX + 18;
  const markY = badgeY + 14;
  drawRoundedRect(ctx, markX, markY, 28, 28, 6);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 17px Georgia, serif';
  ctx.fillText('ib', markX + 6, markY + 20);

  ctx.fillStyle = palette.ink;
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('inbrief', markX + 40, badgeY + 36);

  // Content area
  const contentX = cardX + 56;
  const contentW = cardW - 112;
  let cursorY = seamY + 70;

  const dateText = formatPublishedDate(article.published_at);
  const metaText = [article.category || 'News', dateText].filter(Boolean).join('  ·  ');
  ctx.fillStyle = palette.accent;
  ctx.font = '600 21px system-ui, -apple-system, sans-serif';
  ctx.fillText(metaText, contentX, cursorY);

  cursorY += 52;

  ctx.fillStyle = palette.ink;
  ctx.font = '700 40px Georgia, Cambria, serif';
  const titleLines = wrapTextLines(ctx, article.title, contentW, 4);
  for (const line of titleLines) {
    ctx.fillText(line, contentX, cursorY);
    cursorY += 50;
  }

  cursorY += 16;

  ctx.fillStyle = palette.muted;
  ctx.font = '400 25px system-ui, -apple-system, sans-serif';
  const bodyLines = wrapTextLines(ctx, article.body, contentW, 6);
  for (const line of bodyLines) {
    ctx.fillText(line, contentX, cursorY);
    cursorY += 37;
  }

  // Footer attribution strip with source link domain
  const footerY = cardY + cardH - 104;
  ctx.fillStyle = palette.border;
  ctx.fillRect(contentX, footerY, contentW, 2);

  const publisher = formatPublisherName(article.publisher_name, article.source_url);
  ctx.fillStyle = palette.muted;
  ctx.font = '500 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('Source:', contentX, footerY + 42);

  ctx.fillStyle = palette.ink;
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(publisher, contentX + 82, footerY + 42);

  const safeUrl = getSafeExternalUrl(article.source_url);
  if (safeUrl) {
    try {
      const host = new URL(safeUrl).hostname.replace(/^www\./, '');
      ctx.fillStyle = palette.muted;
      ctx.font = '400 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(host, contentX, footerY + 72);
    } catch {
      // Ignore host parsing error
    }
  }

  ctx.fillStyle = palette.accent;
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  const ctaLabel = 'inbrief summary';
  const ctaWidth = ctx.measureText(ctaLabel).width;
  ctx.fillText(ctaLabel, contentX + contentW - ctaWidth, footerY + 46);

  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Could not encode share card image'));
      },
      'image/png',
      0.95
    );
  });

  const safeSlug = slugifyTitle(article.title).slice(0, 40);
  const file = new File([blob], `inbrief-${safeSlug || article.id}.png`, {
    type: 'image/png',
  });
  const dataUrl = URL.createObjectURL(blob);

  return {blob, file, dataUrl};
}

export function buildArticleShareUrl(article: InbriefArticle): string {
  if (typeof window === 'undefined') {
    return article.source_url;
  }
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const origin = window.location.origin;
  const normalizedBase = basePath.replace(/\/+$/, '');
  return `${origin}${normalizedBase}/story/${article.id}/${slugifyTitle(article.title)}`;
}

export async function triggerArticleShare(
  article: InbriefArticle,
  theme: 'light' | 'dark'
): Promise<ShareOutcome> {
  const shareUrl = buildArticleShareUrl(article);
  const sourceLink = getSafeExternalUrl(article.source_url) || shareUrl;

  const [assets, articleImageFile] = await Promise.all([
    generateArticleShareImage(article, theme),
    fetchArticleImageAsFile(article.image_url, article.id),
  ]);

  const shareText = `${article.title}\n\n${article.body}\n\n${shareUrl}`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const allFiles = articleImageFile
      ? [assets.file, articleImageFile]
      : [assets.file];

    // 1. Try native share sheet with generated preview + article image (if CORS allowed)
    if (typeof navigator.canShare === 'function') {
      if (navigator.canShare({files: allFiles})) {
        try {
          await navigator.share({
            title: article.title,
            text: shareText,
            url: shareUrl,
            files: allFiles,
          });
          return {method: 'native-files', shareUrl, sourceLink, assets};
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return {method: 'aborted', shareUrl, sourceLink, assets};
          }
        }
      }

      if (allFiles.length > 1 && navigator.canShare({files: [assets.file]})) {
        try {
          await navigator.share({
            title: article.title,
            text: shareText,
            url: shareUrl,
            files: [assets.file],
          });
          return {method: 'native-files', shareUrl, sourceLink, assets};
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return {method: 'aborted', shareUrl, sourceLink, assets};
          }
        }
      }
    }

    // 2. Fallback to native share sheet with title, text & article link
    try {
      await navigator.share({
        title: article.title,
        text: shareText,
        url: shareUrl,
      });
      return {method: 'native-link', shareUrl, sourceLink, assets};
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return {method: 'aborted', shareUrl, sourceLink, assets};
      }
    }
  }

  return {method: 'fallback-modal', shareUrl, sourceLink, assets};
}
