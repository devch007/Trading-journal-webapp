/**
 * The illustration behind each page. Images live in public/art as white-on-transparent masks
 * and are tinted with the theme, so they suit light and dark. A page left out gets the default;
 * null means no illustration.
 */
const DEFAULT = '/art/bust.webp';
const BY_PAGE: Record<string, string | null> = {};

export function artFor(pathname: string): string | null {
  const page = '/' + (pathname.split('/')[1] || '');
  return page in BY_PAGE ? BY_PAGE[page] : DEFAULT;
}
