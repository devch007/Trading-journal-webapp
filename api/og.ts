import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ImageResponse } from '@vercel/og';
import { getSupabaseServerClient } from './lib/supabaseServer.js';
import { HANDLE_RE, cardData, cardElement } from './lib/profileCard.js';

/** The preview picture for a public profile: /api/og?handle=<handle> */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const handle = String(req.query.handle || '').toLowerCase();
  if (!HANDLE_RE.test(handle)) return res.status(400).send('Unknown profile');

  // Published pages only. This key can read past the row rules, so the check is made here as well.
  let snapshot: unknown = null;
  try {
    const { data } = await getSupabaseServerClient().from('public_profiles').select('snapshot').eq('handle', handle).eq('published', true).maybeSingle();
    snapshot = (data as any)?.snapshot ?? null;
  } catch { /* the card falls back to the handle alone */ }
  if (!snapshot) return res.status(404).send('Unknown profile');

  try {
    const image = new ImageResponse(cardElement(cardData(handle, snapshot)) as any, { width: 1200, height: 630 });
    const png = Buffer.from(await image.arrayBuffer());
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=86400');
    return res.status(200).send(png);
  } catch (e: any) {
    console.error('[og] could not draw the card:', e?.message);
    return res.status(500).send('The preview picture could not be made');
  }
}
