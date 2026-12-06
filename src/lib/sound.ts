/**
 * Small interface sounds, synthesised with the Web Audio API so there are no
 * files to load. They are quiet by design and can be switched off in Settings.
 */
export type Sound = 'tap' | 'toggle' | 'open' | 'close' | 'success' | 'error' | 'send' | 'receive';

const KEY = 'tradex_sound';
let ctx: AudioContext | null = null;
let last = 0;

export const soundEnabled = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setSoundEnabled(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {}
  window.dispatchEvent(new CustomEvent('tradex-sound', { detail: on }));
  if (on) play('toggle');
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** One soft note: a sine that glides from `from` to `to` hertz and fades out */
function note(c: AudioContext, at: number, from: number, to: number, length: number, peak: number, type: OscillatorType = 'sine') {
  const osc = c.createOscillator(), gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(c.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

export function play(sound: Sound) {
  if (!soundEnabled()) return;
  const now = performance.now();
  if (sound === 'tap' && now - last < 60) return;
  last = now;
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.005;
  switch (sound) {
    case 'tap': note(c, t, 1150, 820, 0.05, 0.022); break;
    case 'toggle': note(c, t, 700, 1050, 0.07, 0.03); break;
    case 'open': note(c, t, 420, 760, 0.12, 0.028); break;
    case 'close': note(c, t, 700, 400, 0.1, 0.024); break;
    case 'send': note(c, t, 520, 1040, 0.11, 0.03); break;
    case 'receive': note(c, t, 784, 784, 0.12, 0.03); note(c, t + 0.09, 1047, 1047, 0.2, 0.03); break;
    case 'success': note(c, t, 659, 659, 0.12, 0.034); note(c, t + 0.08, 880, 880, 0.14, 0.034); note(c, t + 0.16, 1319, 1319, 0.28, 0.03); break;
    case 'error': note(c, t, 220, 180, 0.16, 0.04, 'triangle'); note(c, t + 0.12, 180, 150, 0.2, 0.035, 'triangle'); break;
  }
}

/** A light tick on every button, link and tab press. Returns a function that removes it. */
export function installTapSound() {
  const down = (e: PointerEvent) => {
    const el = (e.target as HTMLElement | null)?.closest?.('button, a[href], [role="tab"], [role="button"], summary, input[type="checkbox"], input[type="radio"], select');
    if (!el || (el as HTMLButtonElement).disabled || el.hasAttribute('data-silent')) return;
    play(el.getAttribute('role') === 'switch' || (el as HTMLInputElement).type === 'checkbox' ? 'toggle' : 'tap');
  };
  document.addEventListener('pointerdown', down, true);
  return () => document.removeEventListener('pointerdown', down, true);
}
