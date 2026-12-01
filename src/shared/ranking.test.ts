import { describe, expect, it } from "vitest";
import {
  gameCredit,
  gamePoints,
  isDraw,
  rankingPoints,
  resultPoints,
  sharedRanks,
  timedPoints,
  wonGame,
  type RankedPlayer,
} from "./ranking.ts";

const MIN = 60_000;

const table = (...kinds: ("h" | "b")[]): RankedPlayer[] => kinds.map((k, i) => ({ rank: i + 1, isBot: k === "b" }));

describe("points de classement", () => {
  it("le gagnant touche le bonus plus chaque adversaire battu", () => {
    const players = table("h", "h", "b", "b");
    expect(rankingPoints(players, players[0]!)).toBe(30 + 10 + 5 + 5);
  });

  it("un deuxième marque seulement ceux qu'il devance", () => {
    const players = table("h", "h", "h", "b");
    expect(rankingPoints(players, players[1]!)).toBe(10 + 5);
  });

  it("le dernier ne gagne rien mais ne perd rien", () => {
    const players = table("b", "h", "h");
    expect(rankingPoints(players, players[2]!)).toBe(0);
  });

  it("une victoire contre des amis vaut plus qu'une victoire contre des bots", () => {
    const amis = table("h", "h", "h");
    const bots = table("h", "b", "b");
    expect(rankingPoints(amis, amis[0]!)).toBeGreaterThan(rankingPoints(bots, bots[0]!));
  });

  it("un joueur sans place connue ne marque rien", () => {
    const players = [{ rank: 0, isBot: false }, ...table("b", "b")];
    expect(rankingPoints(players, players[0]!)).toBe(0);
  });

  it("une égalité générale ne rapporte pas le bonus de victoire", () => {
    // Deux équipes à égalité : tout le monde est classé premier
    const players: RankedPlayer[] = [
      { rank: 1, isBot: false },
      { rank: 1, isBot: false },
      { rank: 1, isBot: true },
      { rank: 1, isBot: true },
    ];
    expect(rankingPoints(players, players[0]!)).toBe(0);
  });

  it("deux premiers ex aequo devant d'autres gagnent tous les deux", () => {
    const players: RankedPlayer[] = [
      { rank: 1, isBot: false },
      { rank: 1, isBot: false },
      { rank: 3, isBot: true },
    ];
    expect(rankingPoints(players, players[1]!)).toBe(30 + 5);
  });
});

describe("victoire ou égalité", () => {
  it("tout le monde premier : une égalité, personne n'a gagné", () => {
    const players = [{ rank: 1 }, { rank: 1 }];
    expect(isDraw(players)).toBe(true);
    expect(wonGame(players, players[0]!)).toBe(false);
  });

  it("un seul premier a gagné", () => {
    const players = [{ rank: 1 }, { rank: 2 }];
    expect(isDraw(players)).toBe(false);
    expect(wonGame(players, players[0]!)).toBe(true);
    expect(wonGame(players, players[1]!)).toBe(false);
  });

  it("un joueur seul classé (les autres sans place) a bien gagné", () => {
    const players = [{ rank: 1 }, { rank: 0 }];
    expect(isDraw(players)).toBe(false);
    expect(wonGame(players, players[0]!)).toBe(true);
  });

  it("les joueurs sans place ne font pas une égalité", () => {
    const players = [{ rank: 1 }, { rank: 1 }, { rank: 0 }];
    expect(isDraw(players)).toBe(true);
  });
});

describe("les places du classement", () => {
  it("deux joueurs aux mêmes chiffres partagent la même place, le suivant saute", () => {
    const rows = [60, 60, 40, 30, 30, 30, 10];
    expect(sharedRanks(rows, String)).toEqual([1, 1, 3, 4, 4, 4, 7]);
  });

  it("des chiffres différents donnent des places qui se suivent", () => {
    expect(sharedRanks([5, 4, 3], String)).toEqual([1, 2, 3]);
    expect(sharedRanks([], String)).toEqual([]);
  });
});

describe("ce que rapporte une partie", () => {
  const seats: (RankedPlayer & { absent?: boolean })[] = [
    { rank: 1, isBot: false, absent: true },
    { rank: 2, isBot: false },
    { rank: 3, isBot: true },
  ];

  it("un joueur resté à la table touche sa victoire, ses points, son Elo et ses succès", () => {
    const present = { ...seats[0]!, absent: false };
    const players = [present, seats[1]!, seats[2]!];
    // Contre un ami et un bot : victoire 30 × 3/4, place 10 + 5, présence 5, pour 10 minutes (42,5 arrondis)
    expect(gameCredit(players, present, 18, 10 * MIN)).toEqual({
      won: true,
      points: 43,
      eloDelta: 18,
      achievements: true,
    });
  });

  it("un joueur parti ne touche rien de ce que le bot a gagné pour lui", () => {
    expect(gameCredit(seats, seats[0]!, 18, 10 * MIN)).toEqual({ won: false, points: 0, eloDelta: 0, achievements: false });
  });

  it("mais il garde ses pertes d'Elo : partir ne fait pas fuir une défaite", () => {
    const last = { rank: 3, isBot: false, absent: true };
    expect(gameCredit([seats[1]!, seats[2]!, last], last, -21, 10 * MIN).eloDelta).toBe(-21);
  });

  it("les points suivent le temps joué, l'Elo non", () => {
    const players = table("h", "h");
    expect(gameCredit(players, players[0]!, 12, 2 * MIN)).toEqual({ won: true, points: 9, eloDelta: 12, achievements: true });
    expect(gameCredit(players, players[0]!, 12, 20 * MIN).points).toBe(90);
  });
});

describe("le résultat d'une partie (pour 10 minutes)", () => {
  it("à quatre amis : 30 pour la victoire, 10 par ami battu", () => {
    const players = table("h", "h", "h", "h");
    expect(players.map((p) => resultPoints(players, p))).toEqual([60, 20, 10, 0]);
  });

  it("contre des bots, tout compte moitié : la victoire aussi", () => {
    const players = table("h", "b", "b", "b");
    expect(resultPoints(players, players[0]!)).toBe(15 + 15);
  });

  it("à une table mélangée, la victoire vaut entre les deux", () => {
    const players = table("h", "h", "b", "b");
    // Adversaires : un ami et deux bots, (10 + 5 + 5) / 30 de la victoire
    expect(resultPoints(players, players[0]!)).toBeCloseTo(20 + 20);
  });

  it("à plus de quatre, battre toute la table vaut autant qu'à quatre", () => {
    const huit = table("h", "h", "h", "h", "h", "h", "h", "h");
    const quatre = table("h", "h", "h", "h");
    expect(resultPoints(huit, huit[0]!)).toBeCloseTo(resultPoints(quatre, quatre[0]!));
    // Le milieu de table d'une grande partie ne rapporte pas plus que celui d'une petite
    expect(resultPoints(huit, huit[3]!)).toBeCloseTo((40 * 3) / 7);
  });

  it("une partie de trente candidats contre des bots ne fait pas pleuvoir les points", () => {
    const cour = table("h", ...Array<"b">(31).fill("b"));
    expect(resultPoints(cour, cour[0]!)).toBeCloseTo(15 + 15);
  });

  it("en équipes, les coéquipiers ne sont pas des adversaires", () => {
    const players: RankedPlayer[] = [
      { rank: 1, isBot: false, team: 0 },
      { rank: 1, isBot: true, team: 0 },
      { rank: 2, isBot: false, team: 1 },
      { rank: 2, isBot: false, team: 1 },
    ];
    // Deux amis battus en face : la victoire entière, 20 de place
    expect(resultPoints(players, players[0]!)).toBe(30 + 20);
    expect(resultPoints(players, players[2]!)).toBe(0);
  });

  it("une égalité générale, une place inconnue ou personne en face ne rapportent rien", () => {
    const draw: RankedPlayer[] = [
      { rank: 1, isBot: false },
      { rank: 1, isBot: false },
    ];
    expect(resultPoints(draw, draw[0]!)).toBe(0);
    const unknown = [{ rank: 0, isBot: false }, ...table("h")];
    expect(resultPoints(unknown, unknown[0]!)).toBe(0);
    const alone = table("h");
    expect(resultPoints(alone, alone[0]!)).toBe(0);
  });
});

describe("le temps joué", () => {
  it("les points d'un résultat sont ceux de dix minutes, au prorata", () => {
    expect(timedPoints(60, 10 * MIN)).toBe(65);
    expect(timedPoints(60, 5 * MIN)).toBe(33);
    expect(timedPoints(60, 20 * MIN)).toBe(130);
  });

  it("au-delà de trente minutes, ça n'augmente plus", () => {
    expect(timedPoints(60, 30 * MIN)).toBe(195);
    expect(timedPoints(60, 90 * MIN)).toBe(195);
  });

  it("une partie de quelques secondes ne rapporte presque rien", () => {
    expect(timedPoints(60, 10_000)).toBe(1);
    expect(timedPoints(60, 0)).toBe(0);
    expect(timedPoints(60, -5000)).toBe(0);
  });

  it("rester jusqu'au bout rapporte un peu, même dernier", () => {
    const players = table("h", "h", "h", "h");
    expect(gamePoints(players, players[3]!, 10 * MIN)).toBe(5);
    expect(gamePoints(players, players[3]!, 30 * MIN)).toBe(15);
  });

  it("enchaîner des parties express ne rapporte pas plus qu'une longue partie", () => {
    const duel = table("h", "b");
    // Dix victoires de deux minutes contre un bot, ou une seule de vingt minutes
    const express = Array.from({ length: 10 }, () => gamePoints(duel, duel[0]!, 2 * MIN)).reduce((a, b) => a + b, 0);
    const longue = gamePoints(duel, duel[0]!, 20 * MIN);
    expect(express).toBeLessThanOrEqual(longue + 10);
    // Avant, chaque victoire express en valait 35
    expect(rankingPoints(duel, duel[0]!)).toBe(35);
    expect(gamePoints(duel, duel[0]!, 2 * MIN)).toBe(5);
  });

  it("une minute de victoire contre des bots vaut moins qu'une minute de victoire contre des amis", () => {
    const amis = table("h", "h", "h", "h");
    const bots = table("h", "b", "b", "b");
    expect(gamePoints(bots, bots[0]!, 10 * MIN)).toBeLessThan(gamePoints(amis, amis[0]!, 10 * MIN));
  });
});
