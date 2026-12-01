// Points de classement : ils s'additionnent partie après partie et ne baissent jamais (ce sont aussi ceux de la boutique).
// Le bonus de victoire et la valeur de chaque adversaire ont été repris tels quels dans
// migrations/0002_points.sql pour recalculer l'historique de l'époque (sans le cas de l'égalité générale, venu après).
//
// Depuis la migration 0016, une partie rapporte selon le temps joué (gamePoints) : une partie de deux minutes ne vaut plus
// autant qu'une partie de vingt, sinon on enchaîne les parties express pour amasser des points. rankingPoints reste
// l'ancien barème, celui des parties enregistrées avant.

export const RANKING_POINTS = {
  /** Bonus pour avoir gagné la partie (contre des amis ; contre des bots seulement, la moitié) */
  win: 30,
  /** Chaque joueur humain terminé derrière soi */
  human: 10,
  /** Chaque bot terminé derrière soi */
  bot: 5,
} as const;

/** Le temps dans le barème : les points d'une partie sont ceux de `refMinutes` de jeu, au prorata du temps joué */
export const POINTS_TIME = {
  /** Les points du résultat sont donnés pour 10 minutes : la moitié pour 5 minutes, le double pour 20 */
  refMinutes: 10,
  /** Au-delà de 30 minutes, une partie ne rapporte pas plus */
  capMinutes: 30,
  /** Pour être resté jusqu'au bout, quel que soit le résultat (pour 10 minutes, lui aussi) */
  presence: 5,
  /** Les adversaires battus se comptent comme à une table de quatre : à plus, chacun vaut un peu moins */
  opponents: 3,
} as const;

export interface RankedPlayer {
  /** Place finale, 1 pour le gagnant */
  rank: number;
  isBot: boolean;
  /** Son équipe dans une partie en équipes : ses coéquipiers ne sont pas ses adversaires */
  team?: number | null;
}

/**
 * Une égalité générale : tous les joueurs classés finissent premiers (une partie en équipes à égalité, par exemple).
 * Personne ne l'a gagnée. Un joueur seul classé, lui, a bien gagné.
 */
export function isDraw(players: readonly { rank: number }[]): boolean {
  const ranked = players.filter((p) => p.rank >= 1);
  return ranked.length > 1 && ranked.every((p) => p.rank === 1);
}

/** `me` a gagné la partie : premier, et pas sur une égalité générale */
export function wonGame(players: readonly { rank: number }[], me: { rank: number }): boolean {
  return me.rank === 1 && !isDraw(players);
}

/** L'ancien barème (parties enregistrées avant la migration 0016) : points rapportés par une partie à `me`, un des joueurs de `players` */
export function rankingPoints(players: RankedPlayer[], me: RankedPlayer): number {
  if (me.rank < 1) return 0;
  let points = wonGame(players, me) ? RANKING_POINTS.win : 0;
  for (const p of players) {
    if (p !== me && p.rank > me.rank) points += p.isBot ? RANKING_POINTS.bot : RANKING_POINTS.human;
  }
  return points;
}

/** Les adversaires de `me` : tous les autres joueurs, sauf ses coéquipiers */
function opponentsOf(players: readonly RankedPlayer[], me: RankedPlayer): RankedPlayer[] {
  return players.filter((p) => p !== me && !(me.team != null && p.team === me.team));
}

/**
 * Ce que vaut le résultat d'une partie pour `me`, avant le temps (c'est-à-dire pour 10 minutes de jeu) :
 * - la victoire : 30 points contre des amis, 15 contre des bots seulement, entre les deux à une table mélangée ;
 *   rien sans adversaire ;
 * - la place : 10 points par ami terminé derrière soi, 5 par bot, ramenés à une table de quatre (à huit, battre
 *   les sept autres vaut autant que battre les trois autres à quatre).
 * Une place inconnue ne vaut rien.
 */
export function resultPoints(players: RankedPlayer[], me: RankedPlayer): number {
  if (me.rank < 1) return 0;
  const opponents = opponentsOf(players, me);
  if (opponents.length === 0) return 0;
  const worth = (p: RankedPlayer) => (p.isBot ? RANKING_POINTS.bot : RANKING_POINTS.human);
  let points = 0;
  if (wonGame(players, me)) {
    const share = opponents.reduce((n, p) => n + worth(p), 0) / (opponents.length * RANKING_POINTS.human);
    points += RANKING_POINTS.win * share;
  }
  const beaten = opponents.filter((p) => p.rank > me.rank).reduce((n, p) => n + worth(p), 0);
  points += beaten * Math.min(1, POINTS_TIME.opponents / opponents.length);
  return points;
}

/**
 * Ramène au temps joué : (résultat + présence) × minutes jouées ÷ 10, sans compter au-delà de 30 minutes. Une partie de
 * quelques secondes ne rapporte presque rien ; enchaîner dix parties de deux minutes rapporte autant qu'une de vingt.
 */
export function timedPoints(result: number, playedMs: number): number {
  const minutes = Math.min(Math.max(0, playedMs) / 60_000, POINTS_TIME.capMinutes);
  return Math.round(((Math.max(0, result) + POINTS_TIME.presence) * minutes) / POINTS_TIME.refMinutes);
}

/** Les points qu'une partie rapporte à `me` (resté jusqu'au bout), d'après son résultat et le temps qu'il a joué */
export function gamePoints(players: RankedPlayer[], me: RankedPlayer, playedMs: number): number {
  if (me.rank < 1) return 0;
  return timedPoints(resultPoints(players, me), playedMs);
}

/** La place de chaque ligne déjà triée : les ex aequo (mêmes valeurs selon `key`) partagent la même, la suivante saute */
export function sharedRanks<T>(rows: readonly T[], key: (row: T) => string): number[] {
  const ranks: number[] = [];
  rows.forEach((row, i) => {
    ranks.push(i > 0 && key(rows[i - 1]!) === key(row) ? ranks[i - 1]! : i + 1);
  });
  return ranks;
}

/**
 * Ce qu'une partie rapporte à un joueur, qui y a joué `playedMs` (de son arrivée à la fin). Un joueur parti avant la fin
 * (un bot finissait pour lui) ne touche rien de ce que le bot a gagné à sa place : ni victoire, ni points, ni succès, et sa
 * série de victoires retombe. Il garde les pertes d'Elo, pour qu'on ne fuie pas une défaite, mais pas les gains. La partie
 * compte quand même comme jouée.
 */
export function gameCredit(
  players: RankedPlayer[],
  me: RankedPlayer & { absent?: boolean },
  eloDelta: number,
  playedMs: number,
): { won: boolean; points: number; eloDelta: number; achievements: boolean } {
  if (me.absent) return { won: false, points: 0, eloDelta: Math.min(0, eloDelta), achievements: false };
  return { won: wonGame(players, me), points: gamePoints(players, me, playedMs), eloDelta, achievements: true };
}
