import QRCode from 'qrcode';
import {
  InbriefArticle,
  formatPublishedDate,
  formatPublisherName,
  getSafeExternalUrl,
} from './supabase';
import {slugifyTitle} from './categories';
import {getLanguagePrefix} from './languages';
import {
  DEFAULT_ARTICLE_IMAGE_PATH,
  SITE_LOGO_PATH,
  getPublicAssetPath,
} from './assets';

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

interface LoadedArticleMedia {
  image: HTMLImageElement | null;
  file: File | null;
}

function loadImageFromSrc(src: string, useCors: boolean, timeoutMs = 3000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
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

    img.src = src;
  });
}

async function fetchBlobImage(
  fetchUrl: string,
  articleId: number,
  timeoutMs: number
): Promise<LoadedArticleMedia | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(fetchUrl, {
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
    const file = new File([blob], `article-image-${articleId}.${ext}`, {
      type: blob.type,
    });

    const objectUrl = URL.createObjectURL(blob);
    const image = await loadImageFromSrc(objectUrl, false, 2500);
    URL.revokeObjectURL(objectUrl);

    if (!image) return null;
    return {image, file};
  } catch {
    return null;
  }
}

async function loadArticleMedia(
  imageUrl: string | null,
  articleId: number
): Promise<LoadedArticleMedia> {
  if (!imageUrl) return {image: null, file: null};
  const safeImageUrl = getSafeExternalUrl(imageUrl);
  if (!safeImageUrl) return {image: null, file: null};

  // 1. Direct CORS fetch (fastest when publisher allows CORS)
  const direct = await fetchBlobImage(safeImageUrl, articleId, 2200);
  if (direct) return direct;

  // 2. Direct <img> with crossOrigin="anonymous"
  const directImg = await loadImageFromSrc(safeImageUrl, true, 2200);
  if (directImg) return {image: directImg, file: null};

  // 3. CORS-enabled image proxy fallback so publisher images still render on the canvas
  const proxiedWsrv = `https://wsrv.nl/?url=${encodeURIComponent(safeImageUrl)}&w=1080&output=jpg`;
  const viaProxy = await fetchBlobImage(proxiedWsrv, articleId, 3800);
  if (viaProxy) return viaProxy;

  const proxyImg = await loadImageFromSrc(proxiedWsrv, true, 3200);
  if (proxyImg) return {image: proxyImg, file: null};

  return {image: null, file: null};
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

function drawQrCodeOnCanvas(
  ctx: CanvasRenderingContext2D,
  url: string,
  centerX: number,
  topY: number,
  boxSize: number,
  borderColor: string,
  mutedColor: string
) {
  try {
    const qr = QRCode.create(url, {errorCorrectionLevel: 'M'});
    const moduleCount = qr.modules.size;
    const padding = 10;
    const available = boxSize - padding * 2;
    const cellSize = Math.floor(available / moduleCount);
    const actualQrSize = cellSize * moduleCount;
    const boxX = Math.round(centerX - boxSize / 2);

    // Crisp white quiet-zone card so cameras scan reliably in both light & dark themes
    drawRoundedRect(ctx, boxX, topY, boxSize, boxSize, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    const startX = Math.round(boxX + (boxSize - actualQrSize) / 2);
    const startY = Math.round(topY + (boxSize - actualQrSize) / 2);

    ctx.fillStyle = '#111110';
    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        if (qr.modules.get(row, col)) {
          ctx.fillRect(
            startX + col * cellSize,
            startY + row * cellSize,
            cellSize,
            cellSize
          );
        }
      }
    }

    ctx.fillStyle = mutedColor;
    ctx.font = '500 15px system-ui, -apple-system, sans-serif';
    const caption = 'Scan to open story';
    const captionW = ctx.measureText(caption).width;
    ctx.fillText(caption, centerX - captionW / 2, topY + boxSize + 20);
  } catch {
    // Skip QR rendering if URL cannot be encoded
  }
}

export async function generateArticleShareImage(
  article: InbriefArticle,
  theme: 'light' | 'dark' = 'light',
  preloadedImage?: HTMLImageElement | null,
  articleShareUrl?: string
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

  const imageH = Math.round(cardH * 0.39);
  const articleImage =
    preloadedImage !== undefined
      ? preloadedImage
      : (await loadArticleMedia(article.image_url, article.id)).image;
  const loadedImage =
    articleImage ||
    (await loadImageFromSrc(getPublicAssetPath(DEFAULT_ARTICLE_IMAGE_PATH), false, 2000));
  const logoImage = await loadImageFromSrc(
    getPublicAssetPath(SITE_LOGO_PATH),
    false,
    1500
  );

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
  if (logoImage && logoImage.width > 0 && logoImage.height > 0) {
    ctx.save();
    drawRoundedRect(ctx, markX, markY, 28, 28, 6);
    ctx.clip();
    ctx.drawImage(logoImage, markX, markY, 28, 28);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, markX, markY, 28, 28, 6);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 17px Georgia, serif';
    ctx.fillText('ib', markX + 6, markY + 20);
  }

  ctx.fillStyle = palette.ink;
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('inbrief', markX + 40, badgeY + 36);

  // Content area + Bottom Footer budget
  const contentX = cardX + 56;
  const contentW = cardW - 112;
  const footerY = cardY + cardH - 188;
  let cursorY = seamY + 66;

  const dateText = formatPublishedDate(article.published_at);
  const metaText = [article.category || 'News', dateText].filter(Boolean).join('  ·  ');
  ctx.fillStyle = palette.accent;
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(metaText, contentX, cursorY);

  cursorY += 48;

  ctx.fillStyle = palette.ink;
  ctx.font = '700 38px Georgia, Cambria, serif';
  const titleLines = wrapTextLines(ctx, article.title, contentW, 4);
  for (const line of titleLines) {
    ctx.fillText(line, contentX, cursorY);
    cursorY += 48;
  }

  cursorY += 14;

  const bodyLineHeight = 35;
  const maxBodyLines = Math.max(
    2,
    Math.min(6, Math.floor((footerY - 28 - cursorY) / bodyLineHeight))
  );
  ctx.fillStyle = palette.muted;
  ctx.font = '400 24px system-ui, -apple-system, sans-serif';
  const bodyLines = wrapTextLines(ctx, article.body, contentW, maxBodyLines);
  for (const line of bodyLines) {
    ctx.fillText(line, contentX, cursorY);
    cursorY += bodyLineHeight;
  }

  // Bottom 3-column footer: Left (Source), Center (QR code of article URL), Right (inbrief brand & date)
  ctx.fillStyle = palette.border;
  ctx.fillRect(contentX, footerY, contentW, 2);

  const shareUrlForQr = articleShareUrl || buildArticleShareUrl(article);
  const qrBoxSize = 124;
  const centerX = cardX + cardW / 2;
  drawQrCodeOnCanvas(
    ctx,
    shareUrlForQr,
    centerX,
    footerY + 20,
    qrBoxSize,
    palette.border,
    palette.muted
  );

  // Left bottom item: Original Source & Domain
  const sideMaxWidth = 310;
  const publisher = formatPublisherName(article.publisher_name, article.source_url);
  ctx.fillStyle = palette.muted;
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('Original source', contentX, footerY + 52);

  ctx.fillStyle = palette.ink;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  const pubLine = wrapTextLines(ctx, publisher, sideMaxWidth, 1)[0] || publisher;
  ctx.fillText(pubLine, contentX, footerY + 86);

  const safeUrl = getSafeExternalUrl(article.source_url);
  if (safeUrl) {
    try {
      const host = new URL(safeUrl).hostname.replace(/^www\./, '');
      ctx.fillStyle = palette.muted;
      ctx.font = '400 17px system-ui, -apple-system, sans-serif';
      const hostLine = wrapTextLines(ctx, host, sideMaxWidth, 1)[0] || host;
      ctx.fillText(hostLine, contentX, footerY + 116);
    } catch {
      // Ignore host parsing error
    }
  }

  // Right bottom item: inbrief branding & edition info
  const rightEdge = contentX + contentW;
  ctx.fillStyle = palette.accent;
  ctx.font = '700 24px Georgia, serif';
  const brandLabel = 'inbrief';
  const brandW = ctx.measureText(brandLabel).width;
  ctx.fillText(brandLabel, rightEdge - brandW, footerY + 56);

  ctx.fillStyle = palette.ink;
  ctx.font = '600 19px system-ui, -apple-system, sans-serif';
  const summaryLabel = 'Short news briefing';
  const summaryW = ctx.measureText(summaryLabel).width;
  ctx.fillText(summaryLabel, rightEdge - summaryW, footerY + 88);

  if (dateText) {
    ctx.fillStyle = palette.muted;
    ctx.font = '400 17px system-ui, -apple-system, sans-serif';
    const dateW = ctx.measureText(dateText).width;
    ctx.fillText(dateText, rightEdge - dateW, footerY + 118);
  }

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

export function buildArticleShareUrl(
  article: InbriefArticle,
  langCode?: string | null
): string {
  if (typeof window === 'undefined') {
    return article.source_url;
  }
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const origin = window.location.origin;
  const normalizedBase = basePath.replace(/\/+$/, '');
  const langPrefix = getLanguagePrefix(langCode ?? article.language_code);
  const slugSource = article.original_title || article.title;
  return `${origin}${normalizedBase}${langPrefix}/story/${article.id}/${slugifyTitle(slugSource)}`;
}

export async function triggerArticleShare(
  article: InbriefArticle,
  theme: 'light' | 'dark',
  langCode?: string | null
): Promise<ShareOutcome> {
  const shareUrl = buildArticleShareUrl(article, langCode);
  const sourceLink = getSafeExternalUrl(article.source_url) || shareUrl;

  const media = await loadArticleMedia(article.image_url, article.id);
  const assets = await generateArticleShareImage(
    article,
    theme,
    media.image,
    shareUrl
  );
  const articleImageFile = media.file;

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
