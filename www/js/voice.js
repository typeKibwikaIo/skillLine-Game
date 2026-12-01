// Spoken dialogue via the browser's speech synthesis (works offline on most devices).
// Each character gets a consistent voice; whoever is speaking moves their jaw.
import { G } from './state.js';

const CAST = {
  THEO: { g: 'm', pitch: 1.0, rate: 1.03, pick: 0 }, 'DR. OSEI': { g: 'm', pitch: 0.78, rate: 0.93, pick: 1 },
  WARDEN: { g: 'm', pitch: 0.55, rate: 0.95, pick: 2 }, 'THE WARDEN': { g: 'm', pitch: 0.55, rate: 0.95, pick: 2 },
  KAEL: { g: 'm', pitch: 0.7, rate: 1.0, pick: 3 }, MANTIS: { g: 'm', pitch: 0.7, rate: 1.0, pick: 3 },
  DIRECTOR: { g: 'm', pitch: 0.72, rate: 0.9, pick: 4 }, DISPATCH: { g: 'f', pitch: 1.1, rate: 1.12, pick: 0 },
  NARRATOR: { g: 'm', pitch: 0.85, rate: 0.95, pick: 1 }, CIVILIAN: { g: 'f', pitch: 1.05, rate: 1.0, pick: 1 }, WORKER: { g: 'm', pitch: 0.95, rate: 1.05, pick: 3 },
};
let voices = [];
const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
function loadVoices() {
  if (!synth) return;
  const all = synth.getVoices().filter(v => /^en/i.test(v.lang));
  voices = all.length ? all : synth.getVoices();
}
if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }
const FEMALE = /female|woman|zira|susan|samantha|victoria|karen|moira|tessa|fiona|serena|hazel|libby|sonia|aria|jenny|emma|amy|joanna|kendra|salli|ivy|google uk english female|google us english/i;
const MALE = /male|david|mark|daniel|alex|fred|george|ryan|guy|brian|matthew|joey|justin|arthur|thomas|oliver|rishi|google uk english male/i;
function pickVoice(g, n) {
  if (!voices.length) return null;
  const pool = voices.filter(v => g === 'f' ? FEMALE.test(v.name) && !/\bmale\b/i.test(v.name.replace(/female/i, '')) : MALE.test(v.name) && !/female/i.test(v.name));
  const list = pool.length ? pool : voices;
  return list[n % list.length];
}
export const voiceOn = () => !!synth && G.settings.voices !== false;
let current = null;
export function speak(who, text, o = {}) {
  if (!voiceOn()) return false;
  try {
    const c = CAST[who] || { g: o.gender || 'm', pitch: o.pitch || 1, rate: 1, pick: o.pick || 0 };
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(o.gender || c.g, c.pick + (o.pick || 0)); if (v) u.voice = v;
    u.pitch = o.pitch || c.pitch; u.rate = c.rate; u.volume = Math.min(1, (G.settings.volume ?? 0.7) * (o.volume ?? 1) * 1.3);
    u.onstart = () => { G.speakingNow = o.speakerKey || who; };
    const end = () => { if (G.speakingNow === (o.speakerKey || who)) G.speakingNow = null; current = null; o.onend && o.onend(); };
    u.onend = end; u.onerror = end;
    if (!o.queue) synth.cancel();
    current = u; synth.speak(u);
    return true;
  } catch (e) { return false; }
}
export function hush() { if (synth) synth.cancel(); G.speakingNow = null; current = null; }
export function pauseVoice(p) { if (!synth) return; p ? synth.pause() : synth.resume(); }
export const speakingBusy = () => !!(synth && synth.speaking);
