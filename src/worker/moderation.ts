// La modération côté serveur : enregistrer le signalement d'un joueur avec ce que le serveur sait lui-même (la table, la
// dernière partie jouée ensemble), regrouper les signalements pour l'admin, classer, avertir, et la fiche d'un joueur.
// Les tables viennent de la migration 0015 : tant qu'elle n'est pas passée, les lectures rendent du vide plutôt qu'une
// erreur, et l'envoi d'un signalement dit que ce n'est pas encore possible.

import { SHEET_GAMES, type AdminPlayerGame, type AdminPlayerSheet, type SentAnnouncement } from "../shared/admin.ts";
import {
  PLAYER_REPORT_CHAT_DAYS,
  PLAYER_REPORT_KEEP_DAYS,
  PLAYER_REPORTS_PER_DAY,
  type AdminPlayerReport,
  type AdminReportedPlayer,
  type AdminWarning,
  type ModerationAction,
  type PlayerReportContext,
  type PlayerReportInput,
  type PlayerReportReason,
  type PlayerReportStatus,
  type PlayerWarning,
  type ReportedChatLine,
} from "../shared/playerReport.ts";
import type { GameId, PresenceRoom, RoomSummary } from "../shared/protocol.ts";
import { usersByIds } from "./admin.ts";
import { toPublic } from "./users.ts";

const DAY_MS = 24 * 3600_000;

/** Les signalements montrés par joueur dans la modération */
const REPORTS_PER_PLAYER = 20;
/** Les joueurs signalés montrés */
const MODERATION_PLAYERS = 60;

/** Une requête sur les tables de la migration 0015 : sans elles, la valeur de repli */
async function orElse<T>(fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Error && /no such table/i.test(err.message)) return fallback;
    throw err;
  }
}

export class ModerationUnavailable extends Error {}

// ---------------------------------------------------------------------------
// Envoyer un signalement
// ---------------------------------------------------------------------------

export type AddReportResult = "added" | "duplicate" | "limit" | "self" | "unknown";

/** La dernière partie terminée qu'ils ont jouée ensemble : à cette table depuis 24 h, ou n'importe où depuis 7 jours */
async function sharedGame(db: D1Database, a: string, b: string, roomCode: string | null, now: number) {
  const since = now - (roomCode ? 1 : 7) * DAY_MS;
  const game = await db
    .prepare(
      `SELECT g.id, g.game, g.variant, g.room_code, g.ended_at FROM game_players pa
       JOIN game_players pb ON pb.game_id = pa.game_id AND pb.user_id = ?2
       JOIN games g ON g.id = pa.game_id
       WHERE pa.user_id = ?1 AND g.ended_at >= ?3 AND (?4 IS NULL OR g.room_code = ?4)
       ORDER BY g.ended_at DESC LIMIT 1`,
    )
    .bind(a, b, since, roomCode)
    .first<{ id: string; game: GameId; variant: string; room_code: string; ended_at: number }>();
  if (!game) return null;
  const { results } = await db
    .prepare("SELECT name, rank, is_bot, user_id FROM game_players WHERE game_id = ? ORDER BY rank, seat")
    .bind(game.id)
    .all<{ name: string; rank: number; is_bot: number; user_id: string | null }>();
  return {
    game: game.game,
    variant: game.variant,
    roomCode: game.room_code || null,
    endedAt: game.ended_at,
    players: results.map((p) => ({ name: p.name, rank: p.rank, bot: p.is_bot === 1, userId: p.user_id })),
  };
}

/**
 * Enregistre le signalement. `table` et `targetRoom` viennent du hub (la table telle qu'elle est, où est le joueur
 * signalé) : le Worker les lit avant d'appeler.
 */
export async function addPlayerReport(
  db: D1Database,
  reporterId: string,
  input: PlayerReportInput,
  live: { table: RoomSummary | null; targetRoom: PresenceRoom | null },
  now = Date.now(),
): Promise<AddReportResult> {
  if (input.targetId === reporterId) return "self";
  const target = await db.prepare("SELECT id FROM users WHERE id = ? AND pseudo IS NOT NULL").bind(input.targetId).first<{ id: string }>();
  if (!target) return "unknown";
  try {
    const counts = await db
      .prepare(
        `SELECT COUNT(*) AS today,
           SUM(target_id = ?2 AND (room_code IS ?3 OR ?3 IS NULL)) AS same
         FROM player_reports WHERE reporter_id = ?1 AND created_at >= ?4`,
      )
      .bind(reporterId, input.targetId, input.roomCode, now - DAY_MS)
      .first<{ today: number; same: number | null }>();
    // Une fois par joueur et par table (ou par jour, depuis un profil) : un second envoi ne compte pas double
    if ((counts?.same ?? 0) > 0) return "duplicate";
    if ((counts?.today ?? 0) >= PLAYER_REPORTS_PER_DAY) return "limit";
  } catch (err) {
    if (err instanceof Error && /no such table/i.test(err.message)) throw new ModerationUnavailable();
    throw err;
  }

  const table = live.table && input.roomCode === live.table.code ? live.table : null;
  const context: PlayerReportContext = {
    table: table ? { code: table.code, game: table.game, variant: table.variant, status: table.status, names: table.names } : null,
    sharedGame: await sharedGame(db, reporterId, input.targetId, input.roomCode, now),
    targetRoom: live.targetRoom ? { code: live.targetRoom.code, game: live.targetRoom.game } : null,
  };
  const game = context.table?.game ?? context.sharedGame?.game ?? null;
  await db
    .prepare(
      `INSERT INTO player_reports (reporter_id, target_id, reason, comment, room_code, game, context, chat, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
    )
    .bind(
      reporterId,
      input.targetId,
      input.reason,
      input.comment,
      input.roomCode,
      game,
      JSON.stringify(context),
      input.chat.length > 0 ? JSON.stringify(input.chat) : null,
      now,
    )
    .run();
  return "added";
}

// ---------------------------------------------------------------------------
// Lire les signalements
// ---------------------------------------------------------------------------

const REPORT_SELECT = `SELECT r.*,
    ru.pseudo AS r_pseudo, ru.avatar AS r_avatar, ru.photo_version AS r_photo, ru.is_admin AS r_admin,
    tu.pseudo AS t_pseudo, tu.avatar AS t_avatar, tu.photo_version AS t_photo, tu.is_admin AS t_admin
  FROM player_reports r
  LEFT JOIN users ru ON ru.id = r.reporter_id
  JOIN users tu ON tu.id = r.target_id`;

interface ReportRow {
  id: number;
  reporter_id: string | null;
  target_id: string;
  reason: PlayerReportReason;
  comment: string | null;
  room_code: string | null;
  context: string | null;
  chat: string | null;
  status: PlayerReportStatus;
  handled_at: number | null;
  handled_by: string | null;
  created_at: number;
  r_pseudo: string | null;
  r_avatar: string | null;
  r_photo: number | null;
  r_admin: number | null;
  t_pseudo: string | null;
  t_avatar: string;
  t_photo: number;
  t_admin: number;
}

function parse<T>(json: string | null): T | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function toReport(r: ReportRow): AdminPlayerReport {
  return {
    id: r.id,
    reporter:
      r.reporter_id && r.r_avatar !== null
        ? toPublic({ id: r.reporter_id, pseudo: r.r_pseudo, avatar: r.r_avatar, photo_version: r.r_photo ?? 0, is_admin: r.r_admin ?? 0 })
        : null,
    target: toPublic({ id: r.target_id, pseudo: r.t_pseudo, avatar: r.t_avatar, photo_version: r.t_photo, is_admin: r.t_admin }),
    reason: r.reason,
    comment: r.comment,
    roomCode: r.room_code,
    context: parse<PlayerReportContext>(r.context),
    chat: parse<ReportedChatLine[]>(r.chat),
    status: r.status,
    handledAt: r.handled_at,
    handledBy: r.handled_by,
    createdAt: r.created_at,
  };
}

/** Les messages du chat partent au bout de 90 jours, les signalements et les avertissements au bout d'un an */
export async function purgeModeration(db: D1Database, now = Date.now()): Promise<void> {
  await orElse(undefined, async () => {
    await db.batch([
      db
        .prepare("UPDATE player_reports SET chat = NULL WHERE chat IS NOT NULL AND created_at < ?")
        .bind(now - PLAYER_REPORT_CHAT_DAYS * DAY_MS),
      db.prepare("DELETE FROM player_reports WHERE created_at < ?").bind(now - PLAYER_REPORT_KEEP_DAYS * DAY_MS),
      db.prepare("DELETE FROM player_warnings WHERE created_at < ?").bind(now - PLAYER_REPORT_KEEP_DAYS * DAY_MS),
    ]);
  });
}

/** Les signalements encore à traiter : la pastille du menu */
export async function pendingPlayerReports(db: D1Database): Promise<number> {
  return orElse(0, async () => {
    const row = await db.prepare("SELECT COUNT(*) AS n FROM player_reports WHERE status = 'new'").first<{ n: number }>();
    return row?.n ?? 0;
  });
}

/** Les joueurs signalés, ceux qui ont des signalements à traiter d'abord ; `all` : aussi ceux déjà traités */
export async function reportedPlayers(db: D1Database, online: Set<string>, all: boolean): Promise<AdminReportedPlayer[]> {
  return orElse([], async () => {
    const { results: groups } = await db
      .prepare(
        `SELECT target_id, SUM(status = 'new') AS pending, COUNT(DISTINCT reporter_id) AS reporters, MAX(created_at) AS last_at
         FROM player_reports GROUP BY target_id
         HAVING ?1 = 1 OR SUM(status = 'new') > 0
         ORDER BY SUM(status = 'new') > 0 DESC, last_at DESC LIMIT ?2`,
      )
      .bind(all ? 1 : 0, MODERATION_PLAYERS)
      .all<{ target_id: string; pending: number; reporters: number; last_at: number }>();
    if (groups.length === 0) return [];
    const ids = JSON.stringify(groups.map((g) => g.target_id));
    const [users, reports, warnings] = await Promise.all([
      usersByIds(
        db,
        groups.map((g) => g.target_id),
        online,
      ),
      db
        .prepare(`${REPORT_SELECT} WHERE r.target_id IN (SELECT value FROM json_each(?)) ORDER BY r.status = 'new' DESC, r.created_at DESC`)
        .bind(ids)
        .all<ReportRow>(),
      db
        .prepare("SELECT user_id, COUNT(*) AS n FROM player_warnings WHERE user_id IN (SELECT value FROM json_each(?)) GROUP BY user_id")
        .bind(ids)
        .all<{ user_id: string; n: number }>(),
    ]);
    const byTarget = new Map<string, AdminPlayerReport[]>();
    for (const row of reports.results) {
      const list = byTarget.get(row.target_id) ?? [];
      if (list.length < REPORTS_PER_PLAYER) list.push(toReport(row));
      byTarget.set(row.target_id, list);
    }
    const warned = new Map(warnings.results.map((w) => [w.user_id, w.n]));
    const userById = new Map(users.map((u) => [u.user.id, u]));
    return groups.flatMap((g) => {
      const user = userById.get(g.target_id);
      if (!user) return [];
      return [
        {
          user,
          pending: g.pending,
          reporters: g.reporters,
          warnings: warned.get(g.target_id) ?? 0,
          lastAt: g.last_at,
          reports: byTarget.get(g.target_id) ?? [],
        },
      ];
    });
  });
}

// ---------------------------------------------------------------------------
// Classer, avertir
// ---------------------------------------------------------------------------

const STATUS_OF: Record<ModerationAction["action"], PlayerReportStatus> = { dismiss: "dismissed", warn: "warned", ban: "banned" };

/**
 * Marque les signalements à traiter du joueur ; pour « avertir », laisse aussi le message qu'il lira à sa prochaine
 * visite. La suspension elle-même passe par la route des comptes (le Worker coupe aussi ses connexions).
 */
export async function settleReports(db: D1Database, targetId: string, action: ModerationAction, adminName: string, now = Date.now()) {
  const statements = [
    db
      .prepare("UPDATE player_reports SET status = ?, handled_at = ?, handled_by = ? WHERE target_id = ? AND status = 'new'")
      .bind(STATUS_OF[action.action], now, adminName, targetId),
  ];
  if (action.action === "warn") {
    statements.push(
      db
        .prepare("INSERT INTO player_warnings (user_id, message, from_name, created_at) VALUES (?, ?, ?, ?)")
        .bind(targetId, action.message, adminName, now),
    );
  }
  try {
    await db.batch(statements);
  } catch (err) {
    if (err instanceof Error && /no such table/i.test(err.message)) throw new ModerationUnavailable();
    throw err;
  }
}

/** Les avertissements que le joueur n'a pas encore lus, du plus ancien au plus récent */
export async function unseenWarnings(db: D1Database, userId: string): Promise<PlayerWarning[]> {
  return orElse([], async () => {
    const { results } = await db
      .prepare("SELECT id, message, created_at FROM player_warnings WHERE user_id = ? AND seen_at IS NULL ORDER BY created_at LIMIT 5")
      .bind(userId)
      .all<{ id: number; message: string; created_at: number }>();
    return results.map((w) => ({ id: w.id, message: w.message, at: w.created_at }));
  });
}

export async function markWarningSeen(db: D1Database, userId: string, id: number, now = Date.now()): Promise<boolean> {
  return orElse(false, async () => {
    const res = await db
      .prepare("UPDATE player_warnings SET seen_at = ? WHERE id = ? AND user_id = ? AND seen_at IS NULL")
      .bind(now, id, userId)
      .run();
    return (res.meta.changes ?? 0) > 0;
  });
}

// ---------------------------------------------------------------------------
// La fiche d'un joueur
// ---------------------------------------------------------------------------

async function recentGamesOf(db: D1Database, userId: string): Promise<AdminPlayerGame[]> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.game, g.variant, g.room_code, g.started_at, g.ended_at, me.rank AS my_rank,
         (SELECT json_group_array(json_object('name', p.name, 'rank', p.rank, 'bot', p.is_bot, 'userId', p.user_id))
            FROM game_players p WHERE p.game_id = g.id) AS players
       FROM game_players me JOIN games g ON g.id = me.game_id
       WHERE me.user_id = ? ORDER BY g.ended_at DESC LIMIT ?`,
    )
    .bind(userId, SHEET_GAMES)
    .all<{
      id: string;
      game: GameId;
      variant: string;
      room_code: string;
      started_at: number;
      ended_at: number;
      my_rank: number;
      players: string;
    }>();
  return results.map((r) => ({
    id: r.id,
    game: r.game,
    variant: r.variant,
    roomCode: r.room_code || null,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    rank: r.my_rank,
    players: (parse<{ name: string; rank: number; bot: number; userId: string | null }[]>(r.players) ?? [])
      .sort((a, b) => a.rank - b.rank)
      .map((p) => ({ name: p.name, rank: p.rank, bot: p.bot === 1, userId: p.userId })),
  }));
}

/** Tout ce que l'admin voit d'un joueur ; null s'il n'existe pas. `room` vient du hub. */
export async function playerSheet(
  db: D1Database,
  id: string,
  online: Set<string>,
  room: PresenceRoom | null,
): Promise<AdminPlayerSheet | null> {
  const [user] = await usersByIds(db, [id], online);
  if (!user) return null;
  const [friends, games, received, sent, warnings] = await Promise.all([
    db
      .prepare("SELECT COUNT(*) AS n FROM friendships WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted'")
      .bind(id)
      .first<{ n: number }>(),
    recentGamesOf(db, id),
    orElse([] as AdminPlayerReport[], async () =>
      (
        await db.prepare(`${REPORT_SELECT} WHERE r.target_id = ? ORDER BY r.created_at DESC LIMIT 30`).bind(id).all<ReportRow>()
      ).results.map(toReport),
    ),
    orElse([] as AdminPlayerReport[], async () =>
      (
        await db.prepare(`${REPORT_SELECT} WHERE r.reporter_id = ? ORDER BY r.created_at DESC LIMIT 20`).bind(id).all<ReportRow>()
      ).results.map(toReport),
    ),
    orElse([] as AdminWarning[], async () => {
      const { results } = await db
        .prepare(
          "SELECT id, message, from_name, created_at, seen_at FROM player_warnings WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
        )
        .bind(id)
        .all<{ id: number; message: string; from_name: string | null; created_at: number; seen_at: number | null }>();
      return results.map((w) => ({ id: w.id, message: w.message, at: w.created_at, from: w.from_name, seenAt: w.seen_at }));
    }),
  ]);
  return { user, room, friends: friends?.n ?? 0, games, received, sent, warnings };
}

// ---------------------------------------------------------------------------
// Les annonces envoyées
// ---------------------------------------------------------------------------

export async function saveAnnouncement(db: D1Database, text: string, from: string, at: number): Promise<void> {
  await orElse(undefined, async () => {
    await db.prepare("INSERT INTO announcements (text, from_name, created_at) VALUES (?, ?, ?)").bind(text, from, at).run();
  });
}

export async function sentAnnouncements(db: D1Database, limit = 20): Promise<SentAnnouncement[]> {
  return orElse([], async () => {
    const { results } = await db
      .prepare("SELECT id, text, from_name, created_at FROM announcements ORDER BY created_at DESC LIMIT ?")
      .bind(limit)
      .all<{ id: number; text: string; from_name: string | null; created_at: number }>();
    return results.map((a) => ({ id: a.id, text: a.text, from: a.from_name, at: a.created_at }));
  });
}
