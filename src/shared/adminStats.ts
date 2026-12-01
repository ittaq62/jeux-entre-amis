// Les statistiques de la page Admin : qui vient, qui joue, à quoi et quand, sur les trente derniers jours.
// Les requêtes (src/worker/adminStats.ts) rendent des comptes par heure ; ce fichier les range en jours et en heures de
// Paris, l'heure d'été comprise, et calcule ce que la page affiche. Rien ici ne parle à la base : tout se teste.

import type { AdminPlay } from "./adminPlay.ts";
import type { PublicUser, TableGame } from "./protocol.ts";
import { addDays, parisDay } from "./streak.ts";

/** Les jours montrés, aujourd'hui compris */
export const STATS_DAYS = 30;
/** Les plus assidus montrés */
export const STATS_TOP = 5;

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

/** Un jour de Paris : ceux qui ont terminé une partie, les parties terminées, les comptes créés */
export interface StatsDay {
  day: string;
  players: number;
  games: number;
  signups: number;
}

/** Un chiffre sur les sept derniers jours, et le même sur les sept jours d'avant */
export interface StatsWeek {
  value: number;
  previous: number;
}

/** Parmi les inscrits d'une période, ceux qui sont revenus */
export interface StatsRetention {
  cohort: number;
  back: number;
}

export interface StatsGame {
  game: TableGame;
  games: number;
  /** Joueurs différents (sans les bots) */
  players: number;
  /** Durée moyenne d'une partie, en secondes */
  avgSeconds: number;
  /** Vrais joueurs par partie, en moyenne */
  avgHumans: number;
}

export interface StatsTopPlayer {
  user: PublicUser;
  games: number;
  won: number;
}

export interface AdminStats {
  /** Les jours de Paris, du plus ancien à aujourd'hui */
  days: StatsDay[];
  /** Les parties terminées des trente jours, par heure de Paris (0 à 23) */
  hours: number[];
  /** Les jeux des trente jours, les plus joués d'abord */
  games: StatsGame[];
  /** Les mêmes jeux, semaine par semaine sur huit semaines */
  play: AdminPlay;
  /** Comptes passés sur le site depuis 24 h, 7 jours, 30 jours, et tous les comptes */
  seen: { day: number; week: number; month: number; accounts: number };
  /** Joueurs qui ont terminé une partie */
  players: StatsWeek & { month: number };
  gamesWeek: StatsWeek;
  signupsWeek: StatsWeek;
  /** Revenus au moins un jour après leur inscription (inscrits il y a 1 à 31 jours) */
  day1: StatsRetention;
  /** Revenus au moins sept jours après (inscrits il y a 7 à 37 jours) */
  day7: StatsRetention;
  /** Sur les trente jours : durée moyenne d'une partie (secondes), parties par joueur */
  avgSeconds: number;
  gamesPerPlayer: number;
  /** Les plus assidus des sept derniers jours */
  top: StatsTopPlayer[];
  /** En ce moment */
  now: { online: number; tables: number; seated: number; reports: number; playerReports: number };
}

/** Une ligne « joueur × heure » : ses parties terminées dans cette heure (heure = instant / 3 600 000, arrondi) */
export interface UserHourRow {
  user: string;
  hour: number;
  n: number;
  won: number;
}

/** Une ligne « heure » : un compte dans cette heure */
export interface HourRow {
  hour: number;
  n: number;
}

/** Le début de ce que les requêtes lisent : un jour de plus que la fenêtre, pour couvrir le premier jour de Paris */
export function statsSince(now: number): number {
  return now - (STATS_DAYS + 1) * DAY_MS;
}

const PARIS_HOUR = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" });

/** L'heure à Paris (0 à 23) d'un instant, heure d'été comprise */
export function parisHour(ts: number): number {
  return Number(PARIS_HOUR.formatToParts(ts).find((p) => p.type === "hour")?.value ?? 0) % 24;
}

/** Les jours de la fenêtre, du plus ancien à aujourd'hui */
export function statsDays(now: number): string[] {
  const today = parisDay(now);
  return Array.from({ length: STATS_DAYS }, (_, i) => addDays(today, i - (STATS_DAYS - 1)));
}

export interface ActivityInput {
  now: number;
  userHours: UserHourRow[];
  gameHours: HourRow[];
  signupHours: HourRow[];
}

export interface Activity {
  days: StatsDay[];
  hours: number[];
  players: StatsWeek & { month: number };
  gamesWeek: StatsWeek;
  signupsWeek: StatsWeek;
  gamesPerPlayer: number;
  /** Les plus assidus des sept derniers jours, sans leur fiche (le Worker la complète) */
  top: { id: string; games: number; won: number }[];
}

/** Range les comptes par heure en jours de Paris, en heures de la journée et en semaines glissantes */
export function summarizeActivity({ now, userHours, gameHours, signupHours }: ActivityInput): Activity {
  const days = statsDays(now);
  const index = new Map(days.map((d, i) => [d, i]));
  const rows: StatsDay[] = days.map((day) => ({ day, players: 0, games: 0, signups: 0 }));
  const dayOf = (hour: number) => index.get(parisDay(hour * HOUR_MS));
  // Une heure est « dans les sept derniers jours » si elle commence après now − 7 jours (au plus une heure de flou)
  const weekStart = now - 7 * DAY_MS;
  const prevStart = now - 14 * DAY_MS;
  const monthStart = now - STATS_DAYS * DAY_MS;
  const inWeek = (hour: number) => hour * HOUR_MS >= weekStart;
  const inPrev = (hour: number) => hour * HOUR_MS >= prevStart && hour * HOUR_MS < weekStart;

  const hours = Array<number>(24).fill(0);
  const gamesWeek = { value: 0, previous: 0 };
  let monthGames = 0;
  for (const r of gameHours) {
    const i = dayOf(r.hour);
    if (i !== undefined) {
      rows[i]!.games += r.n;
      hours[parisHour(r.hour * HOUR_MS)]! += r.n;
    }
    if (inWeek(r.hour)) gamesWeek.value += r.n;
    else if (inPrev(r.hour)) gamesWeek.previous += r.n;
    if (r.hour * HOUR_MS >= monthStart) monthGames += r.n;
  }

  const signupsWeek = { value: 0, previous: 0 };
  for (const r of signupHours) {
    const i = dayOf(r.hour);
    if (i !== undefined) rows[i]!.signups += r.n;
    if (inWeek(r.hour)) signupsWeek.value += r.n;
    else if (inPrev(r.hour)) signupsWeek.previous += r.n;
  }

  const perDay = rows.map(() => new Set<string>());
  const week = new Map<string, { games: number; won: number }>();
  const prev = new Set<string>();
  const month = new Set<string>();
  let monthPlays = 0;
  for (const r of userHours) {
    const i = dayOf(r.hour);
    if (i !== undefined) perDay[i]!.add(r.user);
    if (inWeek(r.hour)) {
      const w = week.get(r.user) ?? { games: 0, won: 0 };
      w.games += r.n;
      w.won += r.won;
      week.set(r.user, w);
    } else if (inPrev(r.hour)) prev.add(r.user);
    if (r.hour * HOUR_MS >= monthStart) {
      month.add(r.user);
      monthPlays += r.n;
    }
  }
  perDay.forEach((users, i) => (rows[i]!.players = users.size));

  const top = [...week.entries()]
    .map(([id, w]) => ({ id, ...w }))
    .sort((a, b) => b.games - a.games || b.won - a.won || a.id.localeCompare(b.id))
    .slice(0, STATS_TOP);

  return {
    days: rows,
    hours,
    players: { value: week.size, previous: prev.size, month: month.size },
    gamesWeek,
    signupsWeek,
    // Une partie à quatre compte pour chacun des quatre : c'est ce qu'un joueur joue, pas ce que le site héberge
    gamesPerPlayer: month.size > 0 ? Math.round((monthPlays / month.size) * 10) / 10 : 0,
    top,
  };
}

/** L'écart d'une semaine sur l'autre, en pour cent arrondi ; null quand la semaine d'avant est vide */
export function weekChange({ value, previous }: StatsWeek): number | null {
  if (previous === 0) return null;
  return Math.round(((value - previous) / previous) * 100);
}

/** Une part en pour cent arrondi ; null quand il n'y a personne à compter */
export function share({ cohort, back }: StatsRetention): number | null {
  return cohort > 0 ? Math.round((back / cohort) * 100) : null;
}

/** Ce qu'ont en commun les parties de la fenêtre : la durée moyenne, pondérée par le nombre de parties de chaque jeu */
export function averageSeconds(games: StatsGame[]): number {
  const total = games.reduce((n, g) => n + g.games, 0);
  return total > 0 ? Math.round(games.reduce((s, g) => s + g.avgSeconds * g.games, 0) / total) : 0;
}

/**
 * Des graduations rondes pour un axe de comptes qui monte jusqu'à `peak` : 0, puis des paliers entiers de 1, 2 ou 5 × 10ⁿ,
 * le dernier au moins égal au pic
 */
export function niceTicks(peak: number): number[] {
  if (peak <= 0) return [0, 1];
  const raw = peak / 3;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude);
  const ticks = [0];
  for (let t = step; t < peak + step; t += step) ticks.push(t);
  return ticks;
}
