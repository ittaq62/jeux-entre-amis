import { describe, expect, it } from "vitest";
import { averageSeconds, niceTicks, parisHour, share, statsDays, STATS_DAYS, summarizeActivity, weekChange } from "./adminStats.ts";
import { parisDay } from "./streak.ts";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
// Lundi 30 novembre 2026, 12 h en temps universel : 13 h à Paris
const NOW = Date.UTC(2026, 10, 30, 12);
const hourOf = (ts: number) => Math.floor(ts / HOUR);

describe("l'heure et les jours de Paris", () => {
  it("l'heure suit l'heure d'hiver et l'heure d'été", () => {
    expect(parisHour(Date.UTC(2026, 0, 15, 20, 30))).toBe(21);
    expect(parisHour(Date.UTC(2026, 6, 15, 20, 30))).toBe(22);
    expect(parisHour(Date.UTC(2026, 6, 15, 22, 30))).toBe(0);
  });

  it("trente jours qui se suivent, aujourd'hui en dernier", () => {
    const days = statsDays(NOW);
    expect(days).toHaveLength(STATS_DAYS);
    expect(days.at(-1)).toBe("2026-11-30");
    expect(days[0]).toBe("2026-11-01");
    expect(new Set(days).size).toBe(STATS_DAYS);
  });
});

describe("ce que la page Statistiques compte", () => {
  const activity = summarizeActivity({
    now: NOW,
    userHours: [
      { user: "a", hour: hourOf(NOW - HOUR), n: 2, won: 1 },
      { user: "b", hour: hourOf(NOW - HOUR), n: 1, won: 0 },
      { user: "a", hour: hourOf(NOW - 3 * DAY), n: 1, won: 1 },
      { user: "c", hour: hourOf(NOW - 10 * DAY), n: 1, won: 0 },
      // Hors de la fenêtre : ne compte nulle part
      { user: "d", hour: hourOf(NOW - 40 * DAY), n: 5, won: 5 },
    ],
    gameHours: [
      { hour: hourOf(NOW - HOUR), n: 2 },
      { hour: hourOf(NOW - 3 * DAY), n: 1 },
      { hour: hourOf(NOW - 10 * DAY), n: 1 },
      // 23 h 30 en temps universel le 29 : déjà le 30 à Paris
      { hour: hourOf(Date.UTC(2026, 10, 29, 23, 30)), n: 4 },
    ],
    signupHours: [
      { hour: hourOf(NOW - 2 * HOUR), n: 1 },
      { hour: hourOf(NOW - 9 * DAY), n: 2 },
    ],
  });

  it("les jours : joueurs différents, parties, inscrits", () => {
    const today = activity.days.at(-1)!;
    expect(today.day).toBe("2026-11-30");
    expect(today.players).toBe(2);
    expect(today.games).toBe(6);
    expect(today.signups).toBe(1);
    const threeDaysAgo = activity.days.find((d) => d.day === parisDay(NOW - 3 * DAY))!;
    expect(threeDaysAgo).toMatchObject({ players: 1, games: 1 });
    expect(activity.days.reduce((n, d) => n + d.players, 0)).toBe(4);
  });

  it("les heures de la journée, à Paris", () => {
    expect(activity.hours).toHaveLength(24);
    expect(activity.hours[12]).toBe(2);
    expect(activity.hours[0]).toBe(4);
    expect(activity.hours.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("la semaine et celle d'avant", () => {
    expect(activity.players).toEqual({ value: 2, previous: 1, month: 3 });
    expect(activity.gamesWeek).toEqual({ value: 7, previous: 1 });
    expect(activity.signupsWeek).toEqual({ value: 1, previous: 2 });
  });

  it("les plus assidus de la semaine, puis les parties par joueur sur trente jours", () => {
    expect(activity.top).toEqual([
      { id: "a", games: 3, won: 2 },
      { id: "b", games: 1, won: 0 },
    ]);
    expect(activity.gamesPerPlayer).toBe(1.7);
  });

  it("rien à compter : des zéros, pas d'erreur", () => {
    const empty = summarizeActivity({ now: NOW, userHours: [], gameHours: [], signupHours: [] });
    expect(empty.days.every((d) => d.players === 0 && d.games === 0 && d.signups === 0)).toBe(true);
    expect(empty.gamesPerPlayer).toBe(0);
    expect(empty.top).toEqual([]);
  });
});

describe("les écarts, les parts, les graduations", () => {
  it("l'écart d'une semaine sur l'autre", () => {
    expect(weekChange({ value: 10, previous: 5 })).toBe(100);
    expect(weekChange({ value: 5, previous: 10 })).toBe(-50);
    expect(weekChange({ value: 3, previous: 0 })).toBeNull();
  });

  it("la part des inscrits revenus", () => {
    expect(share({ cohort: 4, back: 1 })).toBe(25);
    expect(share({ cohort: 0, back: 0 })).toBeNull();
  });

  it("la durée moyenne pèse chaque jeu par son nombre de parties", () => {
    expect(
      averageSeconds([
        { game: "uno", games: 3, players: 3, avgSeconds: 100, avgHumans: 2 },
        { game: "bowling", games: 1, players: 1, avgSeconds: 500, avgHumans: 1 },
      ]),
    ).toBe(200);
    expect(averageSeconds([])).toBe(0);
  });

  it("des graduations entières et rondes, la dernière au-dessus du pic", () => {
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(1)).toEqual([0, 1]);
    expect(niceTicks(7)).toEqual([0, 5, 10]);
    expect(niceTicks(10)).toEqual([0, 5, 10]);
    expect(niceTicks(12)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(250)).toEqual([0, 100, 200, 300]);
  });
});
