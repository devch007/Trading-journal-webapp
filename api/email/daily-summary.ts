import type { VercelRequest, VercelResponse } from '@vercel/node';
import { adminClient, anonKey, loadMarket, sendSummary, serviceKey, supabaseUrl, userClient } from '../lib/dailySummary.js';
import { claudeConfigured } from '../lib/claude.js';

/**
 * For the signed-in user, from the Settings page:
 *   GET  → is everything the daily email needs in place, and what were the last deliveries
 *   POST → send today's summary to yourself now (the same email the scheduled job sends)
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST.' });

  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Sign in first.' });
  if (!supabaseUrl() || !(anonKey() || serviceKey())) return res.status(500).json({ error: 'The Supabase address or key is not set in Vercel.' });

  const db = userClient(token);
  const { data: who, error: authError } = await db.auth.getUser(token);
  const user = who?.user;
  if (authError || !user) return res.status(401).json({ error: 'Your session has ended. Sign in again.' });
  if (!user.email) return res.status(400).json({ error: 'Your account has no email address.' });

  try {
    if (req.method === 'GET') {
      const [settings, deliveries] = await Promise.all([
        db.from('user_notification_settings').select('daily_summary_enabled, timezone').eq('user_id', user.id).maybeSingle(),
        db.from('daily_summary_deliveries').select('summary_date, status, sent_at, error').eq('user_id', user.id).order('summary_date', { ascending: false }).limit(5),
      ]);
      return res.status(200).json({
        // Only whether each piece is in place. No values are ever returned.
        checks: {
          serviceKey: !!serviceKey(), resend: !!process.env.RESEND_API_KEY, coach: claudeConfigured(),
          tables: !settings.error && !deliveries.error,
          saved: !!settings.data, enabled: !!settings.data?.daily_summary_enabled,
        },
        tableError: settings.error?.message || deliveries.error?.message || null,
        deliveries: deliveries.data || [],
      });
    }

    const tz = typeof req.body?.timezone === 'string' && req.body.timezone ? req.body.timezone : 'Asia/Kolkata';
    const meta = user.user_metadata || {};
    const market = await loadMarket();
    const result = await sendSummary({ db, log: adminClient(), userId: user.id, email: user.email, name: meta.full_name || meta.name || user.email.split('@')[0], tz, market, isTest: true });
    if (result.status !== 'sent') return res.status(502).json({ success: false, error: result.error || 'The email could not be sent.' });
    return res.status(200).json({ success: true, messageId: result.messageId, trades: result.stats?.n ?? 0 });
  } catch (e) {
    console.error('[Email DailySummary]', e);
    return res.status(500).json({ success: false, error: 'Something went wrong while building the email.' });
  }
}
