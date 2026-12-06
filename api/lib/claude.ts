import Anthropic from '@anthropic-ai/sdk';

// The coaching model. Vision (screenshot reading) stays on Groq / Gemini.
export const COACH_MODEL = 'claude-sonnet-5-5';

export type CoachMessage = { role: 'user' | 'assistant'; content: string };

export function claudeConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Reads ANTHROPIC_API_KEY from the server environment. Never sent to the browser.
  if (!client) client = new Anthropic({ timeout: 50_000, maxRetries: 1 });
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
  const response = await getClient().beta.messages.create({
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

/** A short message that is safe to show the user for an API failure. */
export function coachErrorMessage(err: unknown): { status: number; message: string } {
  if (err instanceof CoachRefusal) return { status: 422, message: err.message };
  if (err instanceof Anthropic.AuthenticationError) {
    return { status: 500, message: 'The Claude API key on the server is invalid.' };
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { status: 500, message: 'The Claude API key is not allowed to use this model.' };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { status: 429, message: 'The coach is busy. Try again in a minute.' };
  }
  if (err instanceof Anthropic.BadRequestError) {
    return { status: 500, message: `Claude rejected the request: ${err.message}` };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { status: 504, message: 'Could not reach Claude. Try again.' };
  }
  if (err instanceof Anthropic.APIError) {
    return { status: 502, message: `Claude error ${err.status ?? ''}`.trim() };
  }
  return { status: 500, message: 'Coach error.' };
}
