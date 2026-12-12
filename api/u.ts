import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseServerClient } from './lib/supabaseServer.js';
import { HANDLE_RE, cardData, injectMeta, metaTags } from './lib/profileCard.js';

/**
 * Serves /u/<handle>: the normal app page, with the profile's own title,
 * description and preview picture written into the HTML so that apps which
 * show link previews can read them. If anything here fails the plain app page
 * is served, so the profile itself always opens.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const origin = `${String(req.headers['x-forwarded-proto'] || 'https').split(',')[0]}://${host}`;

  let html = '';
  try {
    const page = await fetch(`${origin}/index.html`);
    if (page.ok) html = await page.text();
  } catch { /* handled below */ }
  if (!html) return res.status(502).send('The page could not be loaded. Try again in a moment.');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const handle = String(req.query.handle || '').toLowerCase();
  if (HANDLE_RE.test(handle)) {
    try {
      const { data } = await getSupabaseServerClient().from('public_profiles').select('snapshot,updatedAt').eq('handle', handle).eq('published', true).maybeSingle();
      if ((data as any)?.snapshot) {
        const version = String((data as any).updatedAt || '').replace(/[^0-9]/g, '').slice(0, 14);
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
        return res.status(200).send(injectMeta(html, metaTags(cardData(handle, (data as any).snapshot), origin, version)));
      }
    } catch { /* the plain page below */ }
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(html);
}
