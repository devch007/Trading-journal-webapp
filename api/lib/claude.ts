import type Anthropic from '@anthropic-ai/sdk';

// The coaching model. Vision (screenshot reading) stays on Groq / Gemini.
export const COACH_MODEL = 'claude-sonnet-5-5';

export type CoachMessage = { role: 'user' | 'assistant'; content: string };

export function claudeConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

let client: Anthropic | null = null;
async function getClient(): Promise<Anthropic> {
  if (!client) {
    // Loaded on first use so a problem loading the SDK is reported as a normal error.
    const { default: Sdk } = await import('@anthropic-ai/sdk');
    // The key stays in the server environment. Trimmed in case it was pasted with spaces or a line break.
    client = new Sdk({ apiKey: (process.env.ANTHROPIC_API_KEY || '').trim(), timeout: 50_000, maxRetries: 1 });
  }
  return client;
}

export class CoachRefusal extends Error {}

/**
 * One coaching request. Returns the reply text.
 * `jsonSchema` makes the reply a JSON string that matches the schema.
 */
export async function askCoach(opts: {
  system: string;
  messages: CoachMessage[];
  maxTokens?: number;
  jsonSchema?: Record<string, unknown>;
}): Promise<string> {
  const response = await (await getClient()).beta.messages.create({
    model: COACH_MODEL,
    max_tokens: opts.maxTokens ?? 4000,
    // If a safety filter declines a request, the API retries it on the previous model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // The system prompt holds the trader's statement and repeats across a chat.
    system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
    messages: opts.messages,
    output_config: {
      effort: 'low',
      ...(opts.jsonSchema ? { format: { type: 'json_schema' as const, schema: opts.jsonSchema } } : {}),
    },
  });

  if (response.stop_reason === 'refusal') {
    throw new CoachRefusal('The coach declined to answer this one.');
  }

  let text = '';
  for (const block of response.content) {
    if (block.type === 'text') text += block.text;
  }
  return text.trim();
}

/** A short message that is safe to show the user for a failure. Never includes the key. */
export function coachErrorMessage(err: unknown): { status: number; message: string } {
  if (err instanceof CoachRefusal) return { status: 422, message: err.message };
  const e = err as { status?: number; name?: string; message?: string } | null;
  const detail = String(e?.message || '').replace(/sk-ant-[\w-]+/g, '[key]').slice(0, 220);
  switch (e?.status) {
    case 401: return { status: 500, message: 'Claude rejected the API key saved on the server. Check the key in Vercel.' };
    case 403: return { status: 500, message: `This API key is not allowed to do that: ${detail}` };
    case 404: return { status: 500, message: `Claude could not find the model or endpoint: ${detail}` };
    case 429: return { status: 429, message: 'Claude is rate limiting this key or the credit has run out. Try again in a minute.' };
    case 400: return { status: 500, message: `Claude rejected the request: ${detail}` };
  }
  if (typeof e?.status === 'number') return { status: 502, message: `Claude error ${e.status}: ${detail}` };
  if (/timed? ?out/i.test(detail)) return { status: 504, message: 'Claude took too long to answer. Try again.' };
  return { status: 500, message: `Coach error (${e?.name || 'unknown'}): ${detail || 'no details'}` };
}
