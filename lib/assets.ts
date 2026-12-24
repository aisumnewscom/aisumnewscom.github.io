export const DEFAULT_ARTICLE_IMAGE_PATH = '/inbrief_default_image.jpg';
export const SITE_LOGO_PATH = '/inbrief_logo.jpg';

export function getPublicAssetPath(assetPath: string): string {
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
  const normalizedPath = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${basePath}${normalizedPath}`;
}
