import type { VercelRequest, VercelResponse } from '@vercel/node';
import { askCoach, streamCoach, claudeConfigured, coachErrorMessage, type CoachMessage } from './lib/claude.js';
import { parseCoachImage, withImage } from './lib/coachImage.js';
import { authenticateUserFromHeader, withinCoachAllowance } from './lib/supabaseServer.js';

export const config = { maxDuration: 60 };

// Keeps one request from carrying an unbounded amount of text to the paid API.
const MAX_SYSTEM_CHARS = 60_000;
const MAX_TURNS = 12;
const MAX_TURN_CHARS = 8_000;
// Coach messages one account may send per day (UTC). Set COACH_DAILY_LIMIT in Vercel to change it.
const DAILY_LIMIT = Math.max(1, Number(process.env.COACH_DAILY_LIMIT) || 60);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const { messages, userKey, stream, image } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'Messages array is required.' });
    }

    // Claude is the coach whenever the server has a key. Signed-in users only,
    // so nobody else can spend the credit.
    if (claudeConfigured()) {
      const { user } = await authenticateUserFromHeader(req.headers.authorization);
      if (!user) {
        return res.status(401).json({ error: 'SIGN_IN_REQUIRED', message: 'Sign in to use the AI coach.' });
      }

      const system = messages
        .filter((m: any) => m?.role === 'system' && typeof m.content === 'string')
        .map((m: any) => m.content)
        .join('\n\n')
        .slice(0, MAX_SYSTEM_CHARS);
      let turns: CoachMessage[] = messages
        .filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-MAX_TURNS)
        .map((m: any) => ({ role: m.role, content: m.content.slice(0, MAX_TURN_CHARS) }));
      while (turns.length && turns[0].role !== 'user') turns.shift();
      if (!turns.length) {
        return res.status(400).json({ error: 'A user message is required.' });
      }
      // A chart picture sent with the question goes in front of the first turn
      if (image) {
        const picture = parseCoachImage(image);
        if (!picture) return res.status(400).json({ error: 'That picture could not be read. Use a JPEG or PNG under 3 MB.' });
        turns = withImage(turns, picture);
      }

      if (!(await withinCoachAllowance(req.headers.authorization, DAILY_LIMIT))) {
        return res.status(429).json({ error: `You have used today's ${DAILY_LIMIT} coach messages. The count resets at midnight UTC.` });
      }

      if (stream === true) {
        // Server-sent events: {t: text} as it is written, then {done} or {error}.
        // Headers go out with the first piece of text, so a failure before that is still a normal JSON error.
        let started = false;
        const event = (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`);
        const start = () => {
          if (started) return;
          started = true;
          res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
        };
        try {
          const reply = await streamCoach({ system: system || 'You are a trading coach.', messages: turns }, delta => { start(); event({ t: delta }); });
          if (!started) {
            if (reply) return res.status(200).json({ success: true, reply, provider: 'claude' });
            return res.status(502).json({ error: 'The coach returned an empty answer. Try again.' });
          }
          event({ done: true });
          return res.end();
        } catch (err) {
          console.error('Claude coach stream error:', err);
          const { status, message } = coachErrorMessage(err);
          if (!started) return res.status(status).json({ error: message });
          event({ error: message });
          return res.end();
        }
      }

      try {
        const reply = await askCoach({ system: system || 'You are a trading coach.', messages: turns });
        if (reply) return res.status(200).json({ success: true, reply, provider: 'claude' });
        return res.status(502).json({ error: 'The coach returned an empty answer. Try again.' });
      } catch (err) {
        console.error('Claude coach error:', err);
        const { status, message } = coachErrorMessage(err);
        return res.status(status).json({ error: message });
      }
    }

    const groqKey = userKey || process.env.GROQ_API_KEY || process.env.VITE_GROQ_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;

    if (!groqKey && !geminiKey) {
      return res.status(400).json({
        error: 'API_KEY_REQUIRED',
        message: 'Please connect your free Groq or Gemini API key in the AI Keys modal.',
      });
    }

    // These models are sent text only, so they must not pretend to see a picture
    if (image) messages.unshift({ role: 'system', content: 'The trader attached a chart picture, but you cannot see pictures. Say so in one line and answer from the trade details only.' });

    let reply = '';

    // 1. Groq (Llama 3.3 70B - High speed, pro reasoning)
    if (groqKey) {
      try {
        const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${groqKey}`,
          },
          body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            messages,
            temperature: 0.6,
            max_tokens: 1000,
          }),
        });

        if (groqRes.ok) {
          const data = await groqRes.json();
          reply = data.choices?.[0]?.message?.content || '';
        } else {
          const errBody = await groqRes.text();
          console.warn('Groq server error:', errBody);
        }
      } catch (groqErr) {
        console.warn('Groq fetch error:', groqErr);
      }
    }

    // 2. Fallback to Gemini if Groq did not reply
    if (!reply && geminiKey) {
      try {
        const lastUserMessage = [...messages].reverse().find(m => m.role === 'user')?.content || 'Analyze my trading performance.';
        const systemMessage = messages.find(m => m.role === 'system')?.content || '';
        const combinedPrompt = `${systemMessage}\n\nUser Question: ${lastUserMessage}`;

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: combinedPrompt }] }],
            }),
          }
        );

        if (geminiRes.ok) {
          const gData = await geminiRes.json();
          reply = gData.candidates?.[0]?.content?.parts?.[0]?.text || '';
        }
      } catch (geminiErr) {
        console.warn('Gemini fetch error:', geminiErr);
      }
    }

    if (!reply) {
      return res.status(500).json({
        error: 'Invalid or unreachable API key. Please check your Groq API key.',
      });
    }

    return res.status(200).json({
      success: true,
      reply,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: err.message || 'Internal Server Error',
    });
  }
}
