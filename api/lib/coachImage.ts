// A picture sent with a coach question: a chart screenshot saved with a trade.

export type CoachPart =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; data: string } };
export type CoachContent = string | CoachPart[];

// About 3 MB of picture. The app shrinks charts well below this before sending.
export const MAX_IMAGE_CHARS = 4_000_000;

/** Reads a data URL into what the model accepts, or null when it is not a usable picture */
export function parseCoachImage(value: unknown): { media_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; data: string } | null {
  if (typeof value !== 'string' || value.length > MAX_IMAGE_CHARS + 40) return null;
  const m = value.match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m || m[2].length < 64) return null;
  return { media_type: `image/${m[1] === 'jpg' ? 'jpeg' : m[1]}` as any, data: m[2] };
}

/** Puts the picture in front of the first question, so every later turn can refer to it */
export function withImage<T extends { role: 'user' | 'assistant'; content: CoachContent }>(turns: T[], image: ReturnType<typeof parseCoachImage>): T[] {
  if (!image) return turns;
  const i = turns.findIndex(t => t.role === 'user' && typeof t.content === 'string');
  if (i < 0) return turns;
  const text = turns[i].content as string;
  return turns.map((t, k) => k === i ? { ...t, content: [{ type: 'image', source: { type: 'base64', ...image } }, { type: 'text', text }] as CoachPart[] } : t);
}
