// Les voix de Toque ! : un charabia expressif, comme dans les dessins animés. Pas de vrais mots, seulement le ton
// (content, pressé, paniqué, fier, qui doute, qui demande), fabriqué à la volée pour sonner pareil partout : une source
// de voix douce (des harmoniques qui s'éteignent vite, un souffle) passe par trois filtres de bouche (les formants
// d'une voyelle), qui glissent d'une syllabe à l'autre ; les consonnes sont de petites bouffées de bruit (s, ch, t, k,
// p, f) ou une bouche fermée (m, n, l). Chaque personnage a sa hauteur, son timbre, son débit, son chevrotement.
// Une réplique ne dure jamais plus de deux secondes : le texte reste à l'écran, la voix l'accompagne. Tout passe par un
// limiteur, assez bas, pour ne jamais couvrir le jeu.

import { limiterOut, noiseBuffer } from "../lib/sfxKit.ts";
import { audioOut, effectsLevel } from "../lib/sound.ts";
import { usePrefs } from "../stores/prefs.ts";

export type Mood = "neutre" | "content" | "presse" | "panique" | "fier" | "question" | "doute";

/** Une voix : sa hauteur (Hz), son timbre (les formants plus ou moins hauts), son débit, son chevrotement, son souffle */
export interface VoiceProfile {
  f0: number;
  timbre: number;
  speed: number;
  shake: number;
  breath: number;
  /** L'étendue de sa mélodie (1 : normale) */
  range: number;
}

export const VOICES = {
  meme: { f0: 255, timbre: 1.08, speed: 0.88, shake: 0.035, breath: 0.22, range: 1.2 },
  yvon: { f0: 104, timbre: 0.9, speed: 0.95, shake: 0.008, breath: 0.2, range: 0.9 },
  lucienne: { f0: 225, timbre: 1.04, speed: 1.18, shake: 0.006, breath: 0.1, range: 1.1 },
  gino: { f0: 132, timbre: 0.96, speed: 1.28, shake: 0.01, breath: 0.08, range: 1.45 },
  paulette: { f0: 205, timbre: 1.0, speed: 1.12, shake: 0.006, breath: 0.12, range: 1.25 },
  firmin: { f0: 94, timbre: 0.88, speed: 0.8, shake: 0.012, breath: 0.24, range: 0.8 },
  hector: { f0: 118, timbre: 0.95, speed: 1.02, shake: 0.004, breath: 0.1, range: 0.95 },
  mado: { f0: 248, timbre: 1.1, speed: 1.2, shake: 0.008, breath: 0.12, range: 1.5 },
  // Les chefs de la brigade (une par place)
  chef0: { f0: 150, timbre: 0.97, speed: 1.1, shake: 0.005, breath: 0.1, range: 1.1 },
  chef1: { f0: 215, timbre: 1.05, speed: 1.15, shake: 0.005, breath: 0.1, range: 1.2 },
  chef2: { f0: 122, timbre: 0.93, speed: 1.05, shake: 0.006, breath: 0.14, range: 1 },
  chef3: { f0: 240, timbre: 1.08, speed: 1.2, shake: 0.005, breath: 0.1, range: 1.3 },
} satisfies Record<string, VoiceProfile>;

export type VoiceId = keyof typeof VOICES;

/** Le ton d'une réplique, d'après ses mots et sa ponctuation */
export function moodOf(text: string): Mood {
  const t = text.trim();
  if (/^h+m+/i.test(t)) return "doute";
  if (/feu|au secours|vite|folie|pétrin|gare|attention|ne restez pas|silence/i.test(t)) return "presse";
  if (t.endsWith("?")) return "question";
  if (/merci|bravo|meilleure|à vous|grand jour|oui,|enfin/i.test(t)) return "fier";
  if (t.includes("!")) return "content";
  if (t.endsWith("…")) return "doute";
  return "neutre";
}

/** Un nombre au hasard, toujours le même pour la même graine (la même réplique sonne pareil à chaque fois) */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Les voyelles : leurs trois formants (Hz), et le gain de chacun */
const VOWELS: [number, number, number][] = [
  [800, 1250, 2550], // a
  [420, 2050, 2650], // é
  [560, 1750, 2500], // è
  [300, 2250, 3000], // i
  [460, 850, 2500], // o
  [330, 780, 2300], // ou
  [400, 1500, 2350], // eu
  [640, 1050, 2400], // an
];

type Consonant = "s" | "ch" | "f" | "t" | "k" | "p" | "m" | "n" | "l" | "b" | "";
const CONSONANTS: Consonant[] = ["s", "ch", "f", "t", "k", "p", "m", "n", "l", "b", "", ""];

/** Combien de syllabes et à quelle vitesse, selon le ton */
const MOOD_SHAPE: Record<Mood, { syll: [number, number]; dur: number; pitch: number; jitter: number; loud: number }> = {
  neutre: { syll: [6, 10], dur: 0.115, pitch: 1, jitter: 0.06, loud: 0.85 },
  content: { syll: [6, 10], dur: 0.105, pitch: 1.1, jitter: 0.09, loud: 0.95 },
  presse: { syll: [7, 12], dur: 0.078, pitch: 1.12, jitter: 0.07, loud: 1 },
  panique: { syll: [7, 12], dur: 0.07, pitch: 1.35, jitter: 0.16, loud: 1 },
  fier: { syll: [4, 7], dur: 0.14, pitch: 0.94, jitter: 0.05, loud: 1 },
  question: { syll: [5, 8], dur: 0.11, pitch: 1.04, jitter: 0.06, loud: 0.85 },
  doute: { syll: [2, 3], dur: 0.32, pitch: 0.92, jitter: 0.03, loud: 0.6 },
};

export class Babble {
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private level: GainNode | null = null;
  private live: { stop: (at: number) => void }[] = [];
  private unsub: (() => void) | null = null;

  constructor() {
    const a = audioOut();
    if (!a) return;
    this.ctx = a.ctx;
    this.level = a.ctx.createGain();
    this.level.gain.value = effectsLevel() * 0.55;
    this.level.connect(a.out);
    this.out = limiterOut(a.ctx, this.level, { input: 0.5 });
    this.unsub = usePrefs.subscribe(() => {
      if (this.level && this.ctx) this.level.gain.setTargetAtTime(effectsLevel() * 0.55, this.ctx.currentTime, 0.1);
    });
  }

  /** Coupe ce qui se dit (une réplique passée) */
  hush() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const l of this.live) l.stop(t);
    this.live = [];
  }

  /** Une réplique : sa durée en secondes (0 si le son n'est pas disponible) */
  say(voice: VoiceProfile, mood: Mood, seed: number, opts: { maxSyll?: number; delay?: number; gain?: number } = {}): number {
    const ctx = this.ctx;
    if (!ctx || !this.out || ctx.state !== "running") return 0;
    const rand = seeded(seed);
    const shape = MOOD_SHAPE[mood];
    const n = Math.min(opts.maxSyll ?? 99, shape.syll[0] + Math.floor(rand() * (shape.syll[1] - shape.syll[0] + 1)));
    const t0 = ctx.currentTime + 0.03 + (opts.delay ?? 0);
    // Une voix grave passe moins d'énergie par la bouche : on la remonte d'autant (toutes au même niveau)
    const peak = 0.5 * shape.loud * (opts.gain ?? 1) * Math.pow(190 / voice.f0, 0.85);

    // La source de voix : des harmoniques qui s'éteignent vite (plus doux qu'une dent de scie)
    const real = new Float32Array(24);
    const imag = new Float32Array(24);
    for (let h = 1; h < 24; h++) imag[h] = 1 / Math.pow(h, 1.45);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(ctx.createPeriodicWave(real, imag));
    // Le chevrotement (une voix âgée, un peu de vie pour les autres)
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.2 + rand() * 1.5;
    const vibGain = ctx.createGain();
    vib.connect(vibGain).connect(osc.frequency);

    const voiced = ctx.createGain();
    voiced.gain.value = 0;
    osc.connect(voiced);
    // Le souffle, qui passe aussi par la bouche
    const breath = ctx.createBufferSource();
    breath.buffer = noiseBuffer(ctx);
    breath.loop = true;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0;
    breath.connect(breathGain);

    // La bouche : trois formants en parallèle
    const mouth = ctx.createGain();
    const formants = [0, 1, 2].map((k) => {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = [7, 11, 14][k]!;
      const g = ctx.createGain();
      g.gain.value = [1, 0.55, 0.22][k]!;
      voiced.connect(bp);
      breathGain.connect(bp);
      bp.connect(g).connect(mouth);
      return bp;
    });
    // Les consonnes : une bouffée de bruit filtrée
    const hiss = ctx.createBufferSource();
    hiss.buffer = noiseBuffer(ctx);
    hiss.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = "bandpass";
    hissFilter.Q.value = 1.2;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0;
    hiss.connect(hissFilter).connect(hissGain).connect(mouth);

    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 5200;
    const outGain = ctx.createGain();
    outGain.gain.value = 1;
    mouth.connect(soft).connect(outGain).connect(this.out);

    // La mélodie de la phrase : une pente, des accents de mots, et la fin selon le ton
    const f0 = voice.f0 * shape.pitch;
    let t = t0;
    let lastVowel = -1;
    let word = 0;
    const set = (p: AudioParam, v: number, at: number, tau: number) => p.setTargetAtTime(v, at, tau);
    osc.frequency.setValueAtTime(f0, t0);
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      let dur = (shape.dur / voice.speed) * (0.75 + rand() * 0.55);
      if (last) dur *= mood === "fier" || mood === "question" || mood === "doute" ? 1.9 : 1.35;
      // Une petite pause entre deux « mots »
      if (word >= 2 + Math.floor(rand() * 3) && !last) {
        t += 0.05 + rand() * 0.06;
        word = 0;
      }
      const accent = word === 0 ? 1.1 : 1;
      word++;
      // La hauteur : la pente du ton, un peu de hasard, la fin qui monte (question, fier) ou qui tombe
      const k = i / Math.max(1, n - 1);
      let contour = 1 + (rand() - 0.5) * 2 * shape.jitter * voice.range;
      if (mood === "content") contour *= 1 + 0.08 * Math.sin(i * 1.9) * voice.range;
      if (mood === "question" && last) contour *= 1.32;
      if (mood === "fier" && last) contour *= 1.18;
      if (mood === "neutre" || mood === "presse") contour *= 1 - 0.1 * k;
      if (mood === "panique") contour *= 1 + 0.12 * k;
      if (mood === "doute") contour *= 1 - 0.06 * i;
      const f = f0 * contour * accent;
      osc.frequency.linearRampToValueAtTime(f, t + dur * 0.35);
      if (last && (mood === "question" || mood === "fier")) osc.frequency.linearRampToValueAtTime(f * 1.12, t + dur * 0.9);
      vibGain.gain.setValueAtTime(f * voice.shake * (last ? 1.6 : 1), t);

      // La consonne, juste avant la voyelle
      const c: Consonant = mood === "doute" ? "m" : CONSONANTS[Math.floor(rand() * CONSONANTS.length)]!;
      // La voyelle : jamais deux fois la même d'affilée (ça sonnerait comme une boucle)
      let v = Math.floor(rand() * VOWELS.length);
      if (v === lastVowel) v = (v + 1 + Math.floor(rand() * (VOWELS.length - 1))) % VOWELS.length;
      if (mood === "doute") v = 5;
      lastVowel = v;
      const [F1, F2, F3] = VOWELS[v]!;
      const tm = voice.timbre;
      const nasal = c === "m" || c === "n" || c === "l" || c === "b";
      if (nasal) {
        // Bouche fermée un instant, puis elle s'ouvre sur la voyelle
        set(formants[0]!.frequency, 260 * tm, t, 0.006);
        set(formants[1]!.frequency, (c === "l" ? 1300 : 1100) * tm, t, 0.006);
        set(formants[2]!.frequency, 2400 * tm, t, 0.006);
        set(voiced.gain, peak * 0.35 * (mood === "doute" ? 1.4 : 1), t, 0.008);
      }
      const open = t + (nasal ? 0.035 : 0.012);
      set(formants[0]!.frequency, F1 * tm, open, 0.018);
      set(formants[1]!.frequency, F2 * tm, open, 0.022);
      set(formants[2]!.frequency, F3 * tm, open, 0.03);
      if (c && !nasal) {
        const hf = c === "s" ? 6200 : c === "ch" ? 3200 : c === "f" ? 4800 : c === "t" ? 4200 : c === "k" ? 2600 : 1400;
        const len = c === "s" || c === "ch" || c === "f" ? 0.055 : 0.018;
        hissFilter.frequency.setValueAtTime(hf, t);
        hissGain.gain.setValueAtTime(0, t);
        hissGain.gain.linearRampToValueAtTime(peak * (c === "s" || c === "ch" ? 0.22 : 0.3), t + 0.004);
        hissGain.gain.linearRampToValueAtTime(0, t + len);
      }
      const vStart = c && !nasal ? t + (c === "s" || c === "ch" || c === "f" ? 0.045 : 0.014) : open;
      set(voiced.gain, peak * accent * (last && mood === "fier" ? 1.1 : 1), vStart, 0.012);
      set(breathGain.gain, peak * voice.breath * 0.6, vStart, 0.02);
      // La fin de la syllabe (un léger creux, sauf entre deux syllabes très rapides)
      const end = t + dur;
      set(voiced.gain, peak * (last ? 0.0001 : 0.28), end - 0.03, last ? 0.05 : 0.012);
      set(breathGain.gain, last ? 0.0001 : peak * voice.breath * 0.2, end - 0.03, 0.02);
      t = end;
    }
    const stopAt = t + 0.35;
    for (const s of [osc, vib, breath, hiss]) {
      s.start(t0 - 0.01);
      s.stop(stopAt);
    }
    const nodes = { stop: (at: number) => outGain.gain.setTargetAtTime(0, at, 0.03) };
    this.live.push(nodes);
    osc.onended = () => {
      this.live = this.live.filter((l) => l !== nodes);
      outGain.disconnect();
    };
    return t - t0;
  }

  /** Toute la brigade d'une seule voix (trois voix, un peu décalées) */
  chorus(mood: Mood, seed: number) {
    const ids: VoiceId[] = ["chef0", "chef1", "chef2"];
    ids.forEach((id, i) => this.say(VOICES[id], mood, seed + i * 7, { maxSyll: 4, delay: i * 0.035, gain: 0.6 }));
  }

  dispose() {
    this.hush();
    this.unsub?.();
    this.unsub = null;
    this.level?.disconnect();
    this.level = null;
    this.ctx = null;
  }
}
