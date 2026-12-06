import type { VercelRequest, VercelResponse } from '@vercel/node';
import { adminClient, loadMarket, sendSummary } from '../lib/dailySummary.js';

/**
 * Runs once a day (see vercel.json) and sends the summary to everyone who has it switched on.
 * Vercel calls it with "Authorization: Bearer <CRON_SECRET>" when that variable is set.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Not allowed.' });
  }

  // Reading every user's settings needs the service role key. Without it row security hides them all,
  // which used to look like "nobody has the summary on" and no email was ever sent.
  const admin = adminClient();
  if (!admin) {
    console.error('[Cron DailySummary] SUPABASE_SERVICE_ROLE_KEY is not set, so no summaries can be sent.');
    return res.status(500).json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set in Vercel. The daily summary cannot read who has it switched on.' });
  }
  if (!process.env.RESEND_API_KEY) {
    return res.status(500).json({ error: 'RESEND_API_KEY is not set in Vercel.' });
  }

  const { data: rows, error } = await admin.from('user_notification_settings').select('user_id, timezone').eq('daily_summary_enabled', true);
  if (error) {
    console.error('[Cron DailySummary] Settings could not be read:', error.message);
    return res.status(500).json({ error: `Settings could not be read: ${error.message}` });
  }
  if (!rows?.length) return res.status(200).json({ message: 'Nobody has the daily summary switched on.', sent: 0, skipped: 0, failed: 0 });

  // Prices, headlines and the market lines are the same for everyone: fetch them once
  const market = await loadMarket();
  const out = { sent: 0, skipped: 0, failed: 0, details: [] as { user: string; status: string; error?: string }[] };

  for (const row of rows) {
    let status = 'failed', problem: string | undefined;
    try {
      const { data, error: userError } = await admin.auth.admin.getUserById(row.user_id);
      const email = data?.user?.email;
      if (!email) problem = userError?.message || 'This account has no email address.';
      else {
        const meta = data.user.user_metadata || {};
        const r = await sendSummary({ db: admin, log: admin, userId: row.user_id, email, name: meta.full_name || meta.name || email.split('@')[0], tz: row.timezone || 'Asia/Kolkata', market });
        status = r.status; problem = r.error;
      }
    } catch (e) {
      problem = String((e as Error)?.message || e);
    }
    if (status === 'sent') out.sent++; else if (status === 'skipped') out.skipped++; else out.failed++;
    if (problem) console.error(`[Cron DailySummary] ${row.user_id}: ${problem}`);
    out.details.push({ user: row.user_id, status, ...(problem ? { error: problem } : {}) });
  }

  return res.status(out.failed && !out.sent ? 500 : 200).json({ message: `Sent ${out.sent}, already sent ${out.skipped}, failed ${out.failed}.`, ...out });
}
