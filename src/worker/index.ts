import { Hono, type Context, type Next } from "hono";
import { normalizePseudo, validatePseudo, isRoomCode } from "../shared/app.ts";
import { sanitizeAvatar } from "../shared/avatar.ts";
import { unownedWear } from "../shared/shop.ts";
import {
  ANNOUNCE_MAX,
  BAN_REASON_MAX,
  BETA_GAMES,
  type AdminOverview,
  type AdminUserAction,
  type FriendEntry,
  type GameId,
  type MeResponse,
  type PresenceRoom,
  type TableGame,
  type Visibility,
} from "../shared/protocol.ts";
import { REPORTS_PER_HOUR } from "../shared/report.ts";
import { findUser, findUsers, playStats, recentGames, siteCounts } from "./admin.ts";
import {
  BANNED_MESSAGE,
  clearSessionCookie,
  createSession,
  destroySession,
  getSession,
  rateLimit,
  requestLoginCode,
  sessionCookie,
  verifyLoginCode,
  type Session,
  type UserRow,
} from "./auth.ts";
import {
  acceptFriend,
  findUserByPseudo,
  versusRows,
  isAdmin,
  leaderboard,
  listFriends,
  removeFriend,
  requestFriend,
  toMe,
  toPublic,
  tourSheet,
  userProfile,
  withoutPaidWear,
} from "./users.ts";
import { albumState, craftCard, openPack, sellDoubles } from "./cards.ts";
import { buyItem, ownedItems, shopState } from "./shop.ts";
import {
  addReport,
  deleteReport,
  isReportStatus,
  listReports,
  readReport,
  readReportFilters,
  REPORT_BODY_MAX,
  setReportStatus,
} from "./reports.ts";
import { savedLooks, saveLooks } from "./looks.ts";
import { starsOf } from "./stars.ts";
import { claimStreak, streakStatus } from "./streak.ts";
import { gameStub, tourStub } from "./tourLink.ts";
import { refuseSocket } from "./arrival.ts";
import { publicTable, type PublicTable } from "../shared/publicTable.ts";
import { headToHead } from "../shared/headToHead.ts";
import { sharedTableCode, shareTags, withShareTags } from "./share.ts";
import { eveningFor } from "./evening.ts";
import { openGames } from "./betaGames.ts";
import { clientIp, encodeHeaderJson, sameOrigin } from "./util.ts";
import { adminStats } from "./adminStats.ts";
import {
  addPlayerReport,
  markWarningSeen,
  ModerationUnavailable,
  pendingPlayerReports,
  playerSheet,
  purgeModeration,
  reportedPlayers,
  saveAnnouncement,
  sentAnnouncements,
  settleReports,
  unseenWarnings,
} from "./moderation.ts";
import { isUserFilter } from "../shared/admin.ts";
import type { AdminStats } from "../shared/adminStats.ts";
import { PLAYER_REPORT_BODY_MAX, readPlayerReport, readWarning, type ModerationAction } from "../shared/playerReport.ts";

export { GameRoom } from "./room.ts";
export { NavalRoom } from "./navalRoom.ts";
export { BricksRoom } from "./bricksRoom.ts";
export { CapitaleRoom } from "./capitaleRoom.ts";
export { MecheRoom } from "./mecheRoom.ts";
export { BolidesRoom } from "./bolidesRoom.ts";
export { CramponsRoom } from "./cramponsRoom.ts";
export { CulbuteRoom } from "./culbuteRoom.ts";
export { MinigolfRoom } from "./minigolfRoom.ts";
export { BowlingRoom } from "./bowlingRoom.ts";
export { BillardRoom } from "./billardRoom.ts";
export { CourRoom } from "./courRoom.ts";
export { ToqueRoom } from "./toqueRoom.ts";
export { EscarmoucheRoom } from "./escarmoucheRoom.ts";
export { TourRoom } from "./tourRoom.ts";
export { Hub } from "./hub.ts";

type AppEnv = { Bindings: Env; Variables: { session: Session; user: UserRow } };
type Ctx = Context<AppEnv>;

const app = new Hono<AppEnv>().basePath("/api");

const MAX_PHOTO_BYTES = 120 * 1024;
/** L'accueil s'ouvre souvent dans une heure ; au-delà, c'est une boucle */
const STREAK_CLAIMS_PER_HOUR = 120;
const PHOTO_TYPES = new Set(["image/webp", "image/jpeg", "image/png"]);

// Toute requete qui modifie quelque chose doit venir du site lui-meme
app.use("*", async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && !sameOrigin(c.req.raw)) {
    return c.json({ error: "Origine refusée." }, 403);
  }
  await next();
});

async function withSession(c: Ctx, next: Next) {
  const session = await getSession(c.env, c.req.raw);
  if (!session) return c.json({ error: "Connecte-toi d'abord." }, 401);
  c.set("session", session);
  c.set("user", session.user);
  await next();
  if (session.renewed && c.res.status !== 101) {
    c.header("Set-Cookie", sessionCookie(c.req.raw, session.token, session.renewed), { append: true });
  }
}

async function withProfile(c: Ctx, next: Next) {
  if (!c.get("user").pseudo) return c.json({ error: "Choisis d'abord ton pseudo." }, 403);
  await next();
}

function hub(c: Ctx) {
  return c.env.HUB.get(c.env.HUB.idFromName("hub"));
}

function siteUrl(c: Ctx) {
  return new URL(c.req.url).origin;
}

const ALL_GAMES: GameId[] = [
  "uno",
  "naval",
  "bricks",
  "capitale",
  "meche",
  "bolides",
  "crampons",
  "escarmouche",
  "culbute",
  "minigolf",
  "bowling",
  "billard",
  "cour",
  "toque",
];
const isBeta = (game: TableGame) => (BETA_GAMES as readonly TableGame[]).includes(game);

const isGame = (value: unknown): value is GameId => (ALL_GAMES as unknown[]).includes(value);
const isTableGame = (value: unknown): value is TableGame => isGame(value) || value === "tour";

async function visibleGames(env: Env, user: UserRow): Promise<GameId[]> {
  const open = await openGames(env.DB);
  return ALL_GAMES.filter((g) => !isBeta(g) || isAdmin(user) || open.has(g));
}

async function tourVisible(env: Env, user: UserRow): Promise<boolean> {
  return isAdmin(user) || (await openGames(env.DB)).has("tour");
}

async function meResponse(env: Env, user: UserRow): Promise<MeResponse> {
  if (!user.pseudo) return { user: null, pending: { email: user.email } };
  const open = await openGames(env.DB);
  const beta = BETA_GAMES.filter((g) => !open.has(g));
  return {
    user: toMe(user),
    pending: null,
    games: ALL_GAMES.filter((g) => !isBeta(g) || isAdmin(user) || open.has(g)),
    tour: isAdmin(user) || open.has("tour"),
    ...(isAdmin(user) && beta.length > 0 ? { beta } : {}),
  };
}

/** La salle d'un code : une table de jeu, ou une tournée. */
function stubFor(c: Ctx, game: TableGame, code: string) {
  return game === "tour" ? tourStub(c.env, code) : gameStub(c.env, game, code);
}

/** La salle d'un code : le hub sait à quel jeu il appartient, UNO par défaut. */
async function roomStub(c: Ctx, code: string) {
  const summary = await hub(c).getRoom(code);
  return stubFor(c, summary?.game ?? "uno", code);
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

app.post("/auth/request", async (c) => {
  const body = await c.req.json<{ email?: unknown }>().catch(() => ({}) as { email?: unknown });
  const res = await requestLoginCode(c.env, body.email, clientIp(c.req.raw), siteUrl(c));
  if (!res.ok) return c.json({ error: res.error }, res.status as 400);
  return c.json({ ok: true, ...(res.devCode ? { devCode: res.devCode } : {}) });
});

app.post("/auth/verify", async (c) => {
  if (!(await rateLimit(c.env.DB, `verify:${clientIp(c.req.raw)}`, 40, 3600_000))) {
    return c.json({ error: "Trop d'essais depuis ta connexion. Réessaie plus tard." }, 429);
  }
  const body = await c.req.json<{ email?: unknown; code?: unknown }>().catch(() => ({}) as { email?: unknown; code?: unknown });
  const res = await verifyLoginCode(c.env, body.email, body.code);
  if (!res.ok) return c.json({ error: res.error }, res.status as 400);
  const { token, expires } = await createSession(c.env, res.user.id);
  c.header("Set-Cookie", sessionCookie(c.req.raw, token, expires));
  return c.json(await meResponse(c.env, res.user));
});

app.post("/auth/logout", async (c) => {
  const session = await getSession(c.env, c.req.raw);
  if (session) await destroySession(c.env, session.tokenHash);
  c.header("Set-Cookie", clearSessionCookie(c.req.raw));
  return c.json({ ok: true });
});

app.get("/me", async (c) => {
  const session = await getSession(c.env, c.req.raw);
  if (!session) return c.json({ user: null, pending: null } satisfies MeResponse);
  if (session.renewed) c.header("Set-Cookie", sessionCookie(c.req.raw, session.token, session.renewed));
  return c.json(await meResponse(c.env, session.user));
});

// ---------------------------------------------------------------------------
// Profil
// ---------------------------------------------------------------------------

app.patch("/me", withSession, async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ pseudo?: unknown; avatar?: unknown }>().catch(() => ({}) as { pseudo?: unknown; avatar?: unknown });
  let pseudo = user.pseudo;
  if (body.pseudo !== undefined) {
    if (typeof body.pseudo !== "string") return c.json({ error: "Pseudo invalide." }, 400);
    const problem = validatePseudo(body.pseudo);
    if (problem) return c.json({ error: problem }, 400);
    pseudo = normalizePseudo(body.pseudo);
    const taken = await findUserByPseudo(c.env.DB, pseudo);
    if (taken && taken.id !== user.id) return c.json({ error: "Ce pseudo est déjà pris." }, 409);
  }
  if (!pseudo) return c.json({ error: "Choisis un pseudo." }, 400);
  let avatar = user.avatar;
  if (body.avatar !== undefined) {
    const clean = sanitizeAvatar(body.avatar);
    if (!clean) return c.json({ error: "Avatar invalide." }, 400);
    // Ce qu'il porte doit être à lui : offert à tous, ou acheté (ce qui est inconnu a déjà été oublié)
    const missing = clean.wear ? unownedWear(clean.wear, await ownedItems(c.env.DB, user.id)) : null;
    if (missing) return c.json({ error: `« ${missing.name} » n'est pas encore à toi : achète-le d'abord.` }, 403);
    avatar = JSON.stringify(clean);
  }
  try {
    const updated = await c.env.DB.prepare("UPDATE users SET pseudo = ?, avatar = ? WHERE id = ? RETURNING *")
      .bind(pseudo, avatar, user.id)
      .first<UserRow>();
    return c.json(await meResponse(c.env, updated!));
  } catch {
    return c.json({ error: "Ce pseudo est déjà pris." }, 409);
  }
});

app.delete("/me", withSession, async (c) => {
  const user = c.get("user");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM friendships WHERE user_a = ?1 OR user_b = ?1").bind(user.id),
    c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);
  c.header("Set-Cookie", clearSessionCookie(c.req.raw));
  return c.json({ ok: true });
});

app.put("/me/photo", withSession, withProfile, async (c) => {
  const user = c.get("user");
  const type = (c.req.header("Content-Type") ?? "").split(";")[0]!.trim();
  if (!PHOTO_TYPES.has(type)) return c.json({ error: "Format d'image non pris en charge." }, 415);
  const data = await c.req.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_PHOTO_BYTES) return c.json({ error: "Image trop lourde." }, 413);
  const now = Date.now();
  const res = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO user_photos (user_id, data, mime, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(user_id) DO UPDATE SET data = ?2, mime = ?3, updated_at = ?4`,
    ).bind(user.id, data, type, now),
    c.env.DB.prepare("UPDATE users SET photo_version = photo_version + 1 WHERE id = ? RETURNING *").bind(user.id),
  ]);
  const updated = (res[1]!.results as UserRow[])[0]!;
  return c.json(await meResponse(c.env, updated));
});

app.delete("/me/photo", withSession, async (c) => {
  const user = c.get("user");
  const res = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM user_photos WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("UPDATE users SET photo_version = 0 WHERE id = ? RETURNING *").bind(user.id),
  ]);
  return c.json(await meResponse(c.env, (res[1]!.results as UserRow[])[0]!));
});

app.get("/users/:id/photo", async (c) => {
  const row = await c.env.DB.prepare("SELECT data, mime FROM user_photos WHERE user_id = ?")
    .bind(param(c, "id"))
    .first<{ data: ArrayBuffer | number[]; mime: string }>();
  if (!row) return c.body(null, 404);
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
  return c.body(bytes, 200, {
    "Content-Type": row.mime,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
});

app.get("/profile/:pseudo", withSession, async (c) => {
  const user = await findUserByPseudo(c.env.DB, param(c, "pseudo"));
  const me = c.get("user");
  if (!user || !user.pseudo || (user.banned_at && !isAdmin(me))) return c.json({ error: "Joueur introuvable." }, 404);
  const profile = await userProfile(c.env.DB, user);
  let friendship: FriendEntry["status"] | "none" | "self" = "none";
  if (user.id === me.id) friendship = "self";
  else {
    const entry = (await listFriends(c.env.DB, me.id)).find((f) => f.user.id === user.id);
    if (entry) friendship = entry.status;
  }
  // Sa série, avec le défi de sa semaine (les jeux ouverts à lui) ; le profil s'affiche même si elle est illisible
  const streak = await streakStatus(c.env.DB, user.id, Date.now(), await visibleGames(c.env, user)).catch((err: unknown) => {
    console.error("Série illisible", err);
    return null;
  });
  // Ses étoiles, jeu par jeu (le total seulement) : rien si la base n'a pas encore la table
  const stars = Object.fromEntries(
    Object.entries((await starsOf(c.env.DB, user.id)).games).map(([g, s]) => [g, { total: s.total, max: s.max }]),
  );
  return c.json({ ...profile, friendship, streak, stars });
});

// ---------------------------------------------------------------------------
// La série
// ---------------------------------------------------------------------------

/**
 * L'accueil vient de s'ouvrir : le jour est compté et payé une seule fois, le défi de la semaine aussi. Rien n'est lu
 * dans la requête : le jour vient de l'horloge du serveur, les montants de src/shared/streak.ts.
 */
app.post("/streak/claim", withSession, withProfile, async (c) => {
  const user = c.get("user");
  if (!(await rateLimit(c.env.DB, `streak:${user.id}`, STREAK_CLAIMS_PER_HOUR, 3600_000))) return c.json({ error: "Doucement !" }, 429);
  return c.json(await claimStreak(c.env.DB, user.id, Date.now(), await visibleGames(c.env, user)));
});

// ---------------------------------------------------------------------------
// Les étoiles : seulement lues ici ; les salles les accordent (stars.ts)
// ---------------------------------------------------------------------------

/** Le sel de la soirée : la ligne du joueur pour la partie de ce jeu qu'il vient de finir, ou null (voir evening.ts) */
app.get("/evening", withSession, withProfile, async (c) => {
  const game = c.req.query("game");
  if (!isTableGame(game)) return c.json({ error: "Jeu inconnu." }, 400);
  return c.json({ line: await eveningFor(c.env.DB, c.get("user").id, game) });
});

app.get("/stars", withSession, withProfile, async (c) => {
  const all = await starsOf(c.env.DB, c.get("user").id);
  // ?game=minigolf : seulement ce jeu
  const game = c.req.query("game");
  return c.json(game ? { games: game in all.games ? { [game]: all.games[game] } : {} } : all);
});

// ---------------------------------------------------------------------------
// Les apparences choisies (kart, dos de cartes, pion…), gardées sur le compte pour chaque appareil
// ---------------------------------------------------------------------------

app.get("/looks", withSession, withProfile, async (c) => c.json({ looks: await savedLooks(c.env.DB, c.get("user").id) }));

app.post("/looks", withSession, withProfile, async (c) => {
  const user = c.get("user");
  if (!(await rateLimit(c.env.DB, `looks:${user.id}`, 240, 3600_000))) return c.json({ error: "Doucement !" }, 429);
  const body = await c.req.json<{ patch?: unknown }>().catch(() => ({ patch: undefined }));
  const res = await saveLooks(c.env.DB, user.id, body.patch);
  return "error" in res ? c.json({ error: res.error }, 400) : c.json({ looks: res });
});

app.get("/leaderboard", withSession, withProfile, async (c) => {
  const scope = c.req.query("scope") === "friends" ? "friends" : "all";
  const asked = c.req.query("game");
  // « all » : tous les jeux ouverts à ce joueur, leurs points additionnés
  const game = asked === "all" ? "all" : isTableGame(asked) ? (asked as TableGame) : "uno";
  const sortParam = c.req.query("sort");
  const sort = sortParam === "elo" || sortParam === "sprint" ? sortParam : "points";
  const games = game === "all" ? await visibleGames(c.env, c.get("user")) : [];
  return c.json({ entries: await leaderboard(c.env.DB, scope, c.get("user").id, game, sort, games) });
});

app.get("/users/search", withSession, withProfile, async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (q.length < 2) return c.json({ users: [] });
  const { results } = await c.env.DB.prepare(
    "SELECT id, pseudo, avatar, photo_version, is_admin FROM users WHERE pseudo LIKE ? ESCAPE '\\' AND banned_at IS NULL AND id != ? ORDER BY length(pseudo) LIMIT 8",
  )
    .bind(`${q.replace(/[\\%_]/g, "\\$&")}%`, c.get("user").id)
    .all<Pick<UserRow, "id" | "pseudo" | "avatar" | "photo_version" | "is_admin">>();
  return c.json({ users: results.map(toPublic) });
});

// ---------------------------------------------------------------------------
// Amis
// ---------------------------------------------------------------------------

app.get("/friends", withSession, withProfile, async (c) => {
  const me = c.get("user");
  const list = await listFriends(c.env.DB, me.id);
  const accepted = list.filter((f) => f.status === "accepted").map((f) => f.user.id);
  const presence: Record<string, PresenceRoom | null> = accepted.length > 0 ? await hub(c).presence(accepted) : {};
  const friends: FriendEntry[] = list.map((f) => ({
    ...f,
    online: f.user.id in presence,
    room: presence[f.user.id] ?? null,
  }));
  return c.json({ friends });
});

app.post("/friends", withSession, withProfile, async (c) => {
  const me = c.get("user");
  const body = await c.req.json<{ pseudo?: unknown }>().catch(() => ({}) as { pseudo?: unknown });
  if (typeof body.pseudo !== "string") return c.json({ error: "Indique un pseudo." }, 400);
  if (!(await rateLimit(c.env.DB, `friend:${me.id}`, 30, 3600_000))) return c.json({ error: "Doucement !" }, 429);
  const target = await findUserByPseudo(c.env.DB, normalizePseudo(body.pseudo));
  if (!target || !target.pseudo) return c.json({ error: "Aucun joueur ne porte ce pseudo." }, 404);
  if (target.id === me.id) return c.json({ error: "Tu es déjà ton meilleur ami." }, 400);
  const result = await requestFriend(c.env.DB, me.id, target.id);
  await hub(c).friendsChanged([me.id, target.id]);
  return c.json({ result });
});

app.post("/friends/:id/accept", withSession, withProfile, async (c) => {
  const me = c.get("user");
  const other = param(c, "id");
  if (!(await acceptFriend(c.env.DB, me.id, other))) return c.json({ error: "Demande introuvable." }, 404);
  await hub(c).friendsChanged([me.id, other]);
  return c.json({ ok: true });
});

app.delete("/friends/:id", withSession, withProfile, async (c) => {
  const me = c.get("user");
  const other = param(c, "id");
  await removeFriend(c.env.DB, me.id, other);
  await hub(c).friendsChanged([me.id, other]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Salons
// ---------------------------------------------------------------------------

async function createRoom(c: Ctx, visibility: Visibility, quick: boolean, game: GameId): Promise<string> {
  const code = await hub(c).allocateCode();
  await stubFor(c, game, code).init({ code, host: toPublic(c.get("user")), visibility, quick });
  return code;
}

/** Le jeu demandé, s'il est visible pour ce compte (un jeu en bêta n'est ouvert qu'aux admins). */
async function requestedGame(c: Ctx, raw: unknown): Promise<GameId | null> {
  const game = isGame(raw) ? raw : "uno";
  return (await visibleGames(c.env, c.get("user"))).includes(game) ? game : null;
}

// ---------------------------------------------------------------------------
// Boutique
// ---------------------------------------------------------------------------

app.get("/shop", withSession, withProfile, async (c) => c.json(await shopState(c.env.DB, c.get("user").id)));

app.post("/shop/buy", withSession, withProfile, async (c) => {
  const user = c.get("user");
  if (!(await rateLimit(c.env.DB, `shop:${user.id}`, 60, 3600_000))) return c.json({ error: "Doucement !" }, 429);
  const body = await c.req.json<{ item?: unknown }>().catch(() => ({ item: undefined }));
  const res = await buyItem(c.env.DB, user.id, typeof body.item === "string" ? body.item : "");
  return "error" in res ? c.json({ error: res.error }, 400) : c.json(res);
});

// ---------------------------------------------------------------------------
// L'album
// ---------------------------------------------------------------------------

app.get("/cards", withSession, withProfile, async (c) => c.json(await albumState(c.env.DB, c.get("user").id)));

const cardsLimited = async (c: Ctx) => rateLimit(c.env.DB, `cards:${c.get("user").id}`, 240, 3600_000);

app.post("/cards/pack", withSession, withProfile, async (c) => {
  if (!(await cardsLimited(c))) return c.json({ error: "Doucement !" }, 429);
  const res = await openPack(c.env.DB, c.get("user").id);
  return "error" in res ? c.json({ error: res.error }, 400) : c.json(res);
});

app.post("/cards/sell", withSession, withProfile, async (c) => {
  if (!(await cardsLimited(c))) return c.json({ error: "Doucement !" }, 429);
  const body = await c.req.json<{ card?: unknown }>().catch(() => ({ card: undefined }));
  const res = await sellDoubles(c.env.DB, c.get("user").id, typeof body.card === "string" ? body.card : null);
  return "error" in res ? c.json({ error: res.error }, 400) : c.json(res);
});

app.post("/cards/craft", withSession, withProfile, async (c) => {
  if (!(await cardsLimited(c))) return c.json({ error: "Doucement !" }, 429);
  const body = await c.req.json<{ card?: unknown }>().catch(() => ({ card: undefined }));
  const res = await craftCard(c.env.DB, c.get("user").id, typeof body.card === "string" ? body.card : "");
  return "error" in res ? c.json({ error: res.error }, 400) : c.json(res);
});

app.post("/rooms", withSession, withProfile, async (c) => {
  const body = await c.req.json<{ visibility?: unknown; game?: unknown }>().catch(() => ({}) as { visibility?: unknown; game?: unknown });
  if (!(await rateLimit(c.env.DB, `room:${c.get("user").id}`, 40, 3600_000))) return c.json({ error: "Trop de salons créés." }, 429);
  const game = await requestedGame(c, body.game);
  if (!game) return c.json({ error: "Ce jeu n'est pas encore ouvert." }, 403);
  const visibility: Visibility = body.visibility === "public" ? "public" : "private";
  return c.json({ code: await createRoom(c, visibility, false, game) });
});

app.post("/rooms/quick", withSession, withProfile, async (c) => {
  const body = await c.req.json<{ game?: unknown }>().catch(() => ({}) as { game?: unknown });
  const game = await requestedGame(c, body.game);
  if (!game) return c.json({ error: "Ce jeu n'est pas encore ouvert." }, 403);
  const existing = await hub(c).quickMatch(game);
  if (existing) return c.json({ code: existing, created: false });
  // Comme pour les autres tables : chaque partie rapide sans table à rejoindre en ouvre une, publique
  if (!(await rateLimit(c.env.DB, `room:${c.get("user").id}`, 40, 3600_000))) return c.json({ error: "Trop de salons créés." }, 429);
  return c.json({ code: await createRoom(c, "public", true, game), created: true });
});

// ---------------------------------------------------------------------------
// Tournées
// ---------------------------------------------------------------------------

async function createTour(c: Ctx, visibility: Visibility, quick: boolean): Promise<string> {
  const code = await hub(c).allocateCode();
  await tourStub(c.env, code).init({ code, host: toPublic(c.get("user")), visibility, quick });
  return code;
}

app.post("/tours", withSession, withProfile, async (c) => {
  const body = await c.req.json<{ visibility?: unknown }>().catch(() => ({}) as { visibility?: unknown });
  if (!(await rateLimit(c.env.DB, `room:${c.get("user").id}`, 40, 3600_000))) return c.json({ error: "Trop de salons créés." }, 429);
  if (!(await tourVisible(c.env, c.get("user")))) return c.json({ error: "La tournée n'est pas encore ouverte." }, 403);
  const visibility: Visibility = body.visibility === "public" ? "public" : "private";
  return c.json({ code: await createTour(c, visibility, false) });
});

app.post("/tours/quick", withSession, withProfile, async (c) => {
  if (!(await tourVisible(c.env, c.get("user")))) return c.json({ error: "La tournée n'est pas encore ouverte." }, 403);
  const existing = await hub(c).quickMatch("tour");
  if (existing) return c.json({ code: existing, created: false });
  if (!(await rateLimit(c.env.DB, `room:${c.get("user").id}`, 40, 3600_000))) return c.json({ error: "Trop de salons créés." }, 429);
  return c.json({ code: await createTour(c, "public", true), created: true });
});

/** La feuille d'une tournée terminée : qui a gagné quoi, jeu par jeu */
app.get("/tours/:id", withSession, withProfile, async (c) => {
  const sheet = await tourSheet(c.env.DB, param(c, "id"));
  if (!sheet) return c.json({ error: "Tournée introuvable." }, 404);
  return c.json({ tour: sheet });
});

app.get("/rooms/:code", withSession, async (c) => {
  const code = param(c, "code").toUpperCase();
  if (!isRoomCode(code)) return c.json({ error: "Code invalide." }, 400);
  const stub = await roomStub(c, code);
  const summary = await stub.summary();
  if (!summary) return c.json({ error: "Ce salon n'existe pas ou est fermé." }, 404);
  // Partie lancée, porte fermée en cours de route, ami de personne : rien sur la table, seulement pourquoi
  const refused = await stub.refusal(toPublic(c.get("user")));
  if (refused) return c.json({ error: refused }, 403);
  return c.json({ room: summary });
});

/**
 * Ce qu'on dit d'une table sans être connecté : le jeu, l'hôte, la place qu'il reste (page de connexion ouverte par un
 * lien d'invitation, aperçu d'un lien). Limité par adresse : on ne parcourt pas les codes pour trouver des tables.
 */
/** Le face-à-face avec un autre joueur : les parties jouées à la même table, qui a fini devant l'autre */
app.get("/versus/:pseudo", withSession, withProfile, async (c) => {
  const other = await findUserByPseudo(c.env.DB, param(c, "pseudo"));
  const me = c.get("user");
  if (!other || !other.pseudo || other.id === me.id) return c.json({ error: "Joueur introuvable." }, 404);
  return c.json({ versus: headToHead(await versusRows(c.env.DB, me.id, other.id)) });
});

app.get("/rooms/:code/public", async (c) => {
  const code = param(c, "code").toUpperCase();
  if (!isRoomCode(code)) return c.json({ error: "Code invalide." }, 400);
  if (!(await rateLimit(c.env.DB, `public:${clientIp(c.req.raw)}`, 120, 3600_000))) {
    return c.json({ error: "Trop de demandes depuis ta connexion. Réessaie plus tard." }, 429);
  }
  const summary = await (await roomStub(c, code)).summary();
  if (!summary) return c.json({ error: "Cette table n'existe plus." }, 404);
  c.header("Cache-Control", "no-store");
  return c.json({ room: publicTable(summary) });
});

function upgradeTo(c: Ctx, stub: { fetch: (req: Request) => Promise<Response> }) {
  if (c.req.header("Upgrade") !== "websocket") return c.json({ error: "WebSocket attendu." }, 426);
  const origin = c.req.header("Origin");
  if (origin && new URL(origin).host !== new URL(c.req.url).host) return c.json({ error: "Origine refusée." }, 403);
  const headers = new Headers(c.req.raw.headers);
  headers.set("X-User", encodeHeaderJson(toPublic(c.get("user"))));
  return stub.fetch(new Request(c.req.url, { headers }));
}

/** Ce qu'on dit à celui dont la table a disparu (vidée, fermée, effacée) pendant qu'il n'était pas là */
const GONE_TABLE = "Cette table n'existe plus : elle s'est vidée ou a été fermée.";

app.get("/rooms/:code/ws", withSession, withProfile, async (c) => {
  const code = param(c, "code").toUpperCase();
  if (!isRoomCode(code)) return c.json({ error: "Code invalide." }, 400);
  const res = await upgradeTo(c, await roomStub(c, code));
  // La salle refuse (table disparue, compte exclu) : une simple erreur HTTP, le navigateur la prendrait pour une coupure
  // et retenterait sans fin (« on se reconnecte… ») ; on la dit par la connexion même, qu'il ne cherche pas à rattraper
  if (res.status === 404) return refuseSocket(GONE_TABLE);
  if (res.status === 403 && !res.headers.get("Content-Type")?.includes("json")) return refuseSocket((await res.text()) || GONE_TABLE);
  return res;
});

app.get("/hub/ws", withSession, withProfile, async (c) => upgradeTo(c, hub(c)));

// ---------------------------------------------------------------------------
// Signalements
// ---------------------------------------------------------------------------

/** Un bug, un problème ou une idée, depuis la fin d'une partie ou d'une tournée. L'auteur est le compte de la session. */
app.post("/reports", withSession, withProfile, async (c) => {
  const text = await c.req.text();
  if (text.length > REPORT_BODY_MAX) return c.json({ error: "C'est trop long." }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Lu comme un signalement vide : l'erreur dit ce qui manque
  }
  const read = readReport(body);
  if ("error" in read) return c.json({ error: read.error }, 400);
  const user = c.get("user");
  if (!(await rateLimit(c.env.DB, `report:${user.id}`, REPORTS_PER_HOUR, 3600_000))) {
    return c.json({ error: "Tu as déjà envoyé plusieurs signalements cette heure-ci. Réessaie un peu plus tard." }, 429);
  }
  await addReport(c.env.DB, user.id, read.report, Date.now());
  return c.json({ ok: true });
});

/**
 * Signaler un joueur. L'auteur est le compte de la session ; la table et la dernière partie jouée ensemble, c'est le
 * serveur qui les lit. Une fois par joueur et par table (ou par jour depuis un profil) : un second envoi répond pareil,
 * sans rien ajouter. Le joueur signalé n'en sait rien.
 */
app.post("/player-reports", withSession, withProfile, async (c) => {
  const text = await c.req.text();
  if (text.length > PLAYER_REPORT_BODY_MAX) return c.json({ error: "C'est trop long." }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Lu comme un signalement vide : l'erreur dit ce qui manque
  }
  const read = readPlayerReport(body);
  if ("error" in read) return c.json({ error: read.error }, 400);
  const { report } = read;
  const [table, targetRoom] = await Promise.all([
    report.roomCode ? hub(c).getRoom(report.roomCode) : Promise.resolve(null),
    hub(c).userRoom(report.targetId),
  ]);
  try {
    const result = await addPlayerReport(c.env.DB, c.get("user").id, report, { table, targetRoom });
    switch (result) {
      case "self":
        return c.json({ error: "Tu ne peux pas te signaler toi-même." }, 400);
      case "unknown":
        return c.json({ error: "Ce joueur n'existe plus." }, 404);
      case "limit":
        return c.json({ error: "Tu as déjà envoyé beaucoup de signalements aujourd'hui. Réessaie demain." }, 429);
      case "duplicate":
        return c.json({ ok: true, already: true });
      case "added":
        return c.json({ ok: true });
    }
  } catch (err) {
    if (err instanceof ModerationUnavailable)
      return c.json({ error: "Le signalement d'un joueur n'est pas encore ouvert. Réessaie plus tard." }, 503);
    throw err;
  }
});

/** Les avertissements de l'admin pas encore lus */
app.get("/warnings", withSession, withProfile, async (c) => c.json({ warnings: await unseenWarnings(c.env.DB, c.get("user").id) }));

app.post("/warnings/:id/seen", withSession, withProfile, async (c) => {
  const id = Number(param(c, "id"));
  if (!Number.isSafeInteger(id) || id <= 0) return c.json({ error: "Avertissement introuvable." }, 404);
  await markWarningSeen(c.env.DB, c.get("user").id, id);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Administration
// ---------------------------------------------------------------------------

async function withAdmin(c: Ctx, next: Next) {
  if (!isAdmin(c.get("user"))) return c.json({ error: "Réservé à l'administrateur du site." }, 403);
  await next();
}

async function onlineUsers(c: Ctx): Promise<Set<string>> {
  return new Set((await hub(c).adminSnapshot()).online);
}

/** Sort un compte de partout : connexions au site et table en cours. */
async function cutOff(c: Ctx, userId: string, reason: string) {
  await hub(c).signOut(userId, reason);
  const room = await hub(c).userRoom(userId);
  if (room) await (await roomStub(c, room.code)).adminKick(userId);
}

/** Suspend un compte : plus de session, coupé de partout. Renvoie ce qui l'empêche, ou null. */
async function suspend(c: Ctx, target: UserRow, rawReason: unknown): Promise<string | null> {
  if (target.id === c.get("user").id) return "Tu ne peux pas suspendre ton propre compte.";
  if (isAdmin(target)) return "Retire-lui d'abord le rôle d'admin.";
  const reason = typeof rawReason === "string" ? rawReason.trim().slice(0, BAN_REASON_MAX) || null : null;
  const db = c.env.DB;
  await db.batch([
    db.prepare("UPDATE users SET banned_at = ?, ban_reason = ? WHERE id = ?").bind(Date.now(), reason, target.id),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id),
  ]);
  await cutOff(c, target.id, BANNED_MESSAGE);
  return null;
}

/** Les tables ouvertes, et celles terminées depuis moins d'une demi-heure */
const visibleRooms = <T extends { status: string; updatedAt: number }>(rooms: T[]) =>
  rooms.filter((r) => r.status !== "finished" || Date.now() - r.updatedAt < 30 * 60_000);

/** À quoi on joue : les parties des huit dernières semaines, par jeu et par semaine */
app.get("/admin/play", withSession, withAdmin, async (c) => c.json(await playStats(c.env.DB)));

app.get("/admin/overview", withSession, withAdmin, async (c) => {
  const [counts, snapshot, games, announcement, playerReports] = await Promise.all([
    siteCounts(c.env.DB),
    hub(c).adminSnapshot(),
    recentGames(c.env.DB),
    hub(c).currentAnnouncement(),
    pendingPlayerReports(c.env.DB),
  ]);
  return c.json({
    ...counts,
    online: snapshot.online.length,
    rooms: visibleRooms(snapshot.rooms),
    recentGames: games,
    announcement,
    betaGames: await betaGames(c.env.DB),
    playerReports,
  } satisfies AdminOverview);
});

/** Les statistiques des trente derniers jours, et « en ce moment » */
app.get("/admin/stats", withSession, withAdmin, async (c) => {
  const [stats, snapshot, counts, playerReports] = await Promise.all([
    adminStats(c.env.DB),
    hub(c).adminSnapshot(),
    siteCounts(c.env.DB),
    pendingPlayerReports(c.env.DB),
  ]);
  const open = snapshot.rooms.filter((r) => r.status !== "finished");
  return c.json({
    ...stats,
    now: {
      online: snapshot.online.length,
      tables: open.length,
      seated: open.reduce((n, r) => n + r.humans, 0),
      reports: counts.newReports,
      playerReports,
    },
  } satisfies AdminStats);
});

/** Les dernières parties terminées, d'un jeu (?game=) ou de tous */
app.get("/admin/recent-games", withSession, withAdmin, async (c) => {
  const game = c.req.query("game") ?? null;
  if (game !== null && !isGame(game)) return c.json({ error: "Jeu inconnu." }, 400);
  return c.json({ games: await recentGames(c.env.DB, 40, game) });
});

async function betaGames(db: D1Database): Promise<TableGame[]> {
  const open = await openGames(db);
  return BETA_GAMES.filter((g) => !open.has(g));
}

/** Sortir un jeu de la bêta (ou l'y remettre). */
app.post("/admin/games", withSession, withAdmin, async (c) => {
  const body = await c.req.json<{ game?: unknown; beta?: unknown }>().catch(() => ({}) as { game?: unknown; beta?: unknown });
  if (!isTableGame(body.game) || !isBeta(body.game) || typeof body.beta !== "boolean") return c.json({ error: "Réglage invalide." }, 400);
  await c.env.DB.prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2")
    .bind(`${body.game}_public`, body.beta ? "0" : "1")
    .run();
  return c.json({ betaGames: await betaGames(c.env.DB) });
});

app.get("/admin/users", withSession, withAdmin, async (c) => {
  const filter = c.req.query("filter");
  return c.json({
    users: await findUsers(c.env.DB, c.req.query("q") ?? "", await onlineUsers(c), isUserFilter(filter) ? filter : "recent"),
  });
});

/** La fiche d'un joueur : son compte, sa table du moment, ses parties, ses signalements, ses avertissements */
app.get("/admin/users/:id", withSession, withAdmin, async (c) => {
  const id = param(c, "id");
  const [online, room] = await Promise.all([onlineUsers(c), hub(c).userRoom(id)]);
  const sheet = await playerSheet(c.env.DB, id, online, room);
  if (!sheet) return c.json({ error: "Compte introuvable." }, 404);
  return c.json(sheet);
});

/** Les joueurs signalés : ceux qui ont des signalements à traiter (?all=1 : aussi ceux déjà traités) */
app.get("/admin/moderation", withSession, withAdmin, async (c) => {
  await purgeModeration(c.env.DB);
  return c.json({ players: await reportedPlayers(c.env.DB, await onlineUsers(c), c.req.query("all") === "1") });
});

/** Classer les signalements d'un joueur, l'avertir (il lira le message à sa prochaine visite) ou le suspendre */
app.post("/admin/moderation/:id", withSession, withAdmin, async (c) => {
  const id = param(c, "id");
  const target = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  if (!target) return c.json({ error: "Compte introuvable." }, 404);
  const body = await c.req.json<{ action?: unknown; message?: unknown; reason?: unknown }>().catch(() => null);
  let action: ModerationAction;
  if (body?.action === "dismiss") action = { action: "dismiss" };
  else if (body?.action === "warn") {
    const message = readWarning(body.message);
    if (!message) return c.json({ error: "Écris le message qu'il lira (quelques mots au moins)." }, 400);
    action = { action: "warn", message };
  } else if (body?.action === "ban") action = { action: "ban" };
  else return c.json({ error: "Action inconnue." }, 400);
  if (action.action === "ban") {
    const problem = await suspend(c, target, body?.reason);
    if (problem) return c.json({ error: problem }, 400);
  }
  try {
    await settleReports(c.env.DB, id, action, c.get("user").pseudo ?? "L'admin");
  } catch (err) {
    if (err instanceof ModerationUnavailable) return c.json({ error: "La modération n'est pas encore ouverte (migration 0015)." }, 503);
    throw err;
  }
  return c.json({ user: await findUser(c.env.DB, id, await onlineUsers(c)) });
});

app.post("/admin/users/:id", withSession, withAdmin, async (c) => {
  const me = c.get("user");
  const id = param(c, "id");
  const target = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  if (!target) return c.json({ error: "Compte introuvable." }, 404);
  const body = await c.req.json<AdminUserAction>().catch(() => null);
  const db = c.env.DB;
  switch (body?.action) {
    case "rename": {
      if (typeof body.pseudo !== "string") return c.json({ error: "Pseudo invalide." }, 400);
      const problem = validatePseudo(body.pseudo);
      if (problem) return c.json({ error: problem }, 400);
      const pseudo = normalizePseudo(body.pseudo);
      const taken = await findUserByPseudo(db, pseudo);
      if (taken && taken.id !== id) return c.json({ error: "Ce pseudo est déjà pris." }, 409);
      await db.prepare("UPDATE users SET pseudo = ? WHERE id = ?").bind(pseudo, id).run();
      break;
    }
    case "removePhoto":
      await db.batch([
        db.prepare("DELETE FROM user_photos WHERE user_id = ?").bind(id),
        db.prepare("UPDATE users SET photo_version = 0 WHERE id = ?").bind(id),
      ]);
      break;
    case "resetStats": {
      // Ses achats s'effacent : son personnage ne garde que ce qui est offert à tous
      const avatar = withoutPaidWear(target.avatar);
      await db.batch([
        db.prepare("DELETE FROM user_stats WHERE user_id = ?").bind(id),
        db.prepare("DELETE FROM achievements WHERE user_id = ?").bind(id),
        db.prepare("DELETE FROM user_items WHERE user_id = ?").bind(id),
        db.prepare("DELETE FROM user_cards WHERE user_id = ?").bind(id),
        db.prepare("DELETE FROM card_progress WHERE user_id = ?").bind(id),
        db.prepare("DELETE FROM point_ledger WHERE user_id = ?").bind(id),
        ...(avatar !== null ? [db.prepare("UPDATE users SET avatar = ? WHERE id = ?").bind(avatar, id)] : []),
      ]);
      // Sa série repart de zéro (à part : la remise à zéro passe même si ces tables manquent encore)
      await db
        .batch([
          db.prepare("DELETE FROM user_streaks WHERE user_id = ?").bind(id),
          db.prepare("DELETE FROM play_days WHERE user_id = ?").bind(id),
        ])
        .catch((err: unknown) => console.error("Série non effacée", err));
      // Ses étoiles aussi (à part de même : la table vient de la migration 0012)
      await db
        .prepare("DELETE FROM user_stars WHERE user_id = ?")
        .bind(id)
        .run()
        .catch((err: unknown) => console.error("Étoiles non effacées", err));
      break;
    }
    case "setAdmin":
      if (id === me.id && !body.on) return c.json({ error: "Tu ne peux pas te retirer toi-même le rôle d'admin." }, 400);
      await db
        .prepare("UPDATE users SET is_admin = ? WHERE id = ?")
        .bind(body.on ? 1 : 0, id)
        .run();
      break;
    case "ban": {
      const problem = await suspend(c, target, body.reason);
      if (problem) return c.json({ error: problem }, 400);
      break;
    }
    case "unban":
      await db.prepare("UPDATE users SET banned_at = NULL, ban_reason = NULL WHERE id = ?").bind(id).run();
      break;
    default:
      return c.json({ error: "Action inconnue." }, 400);
  }
  return c.json({ user: await findUser(db, id, await onlineUsers(c)) });
});

app.delete("/admin/users/:id", withSession, withAdmin, async (c) => {
  const id = param(c, "id");
  if (id === c.get("user").id) return c.json({ error: "Pour supprimer ton propre compte, passe par la page Mon compte." }, 400);
  // Comme pour la suspension : un autre administrateur perd d'abord son rôle, on ne le supprime pas d'un geste
  const target = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
  if (target && isAdmin(target)) return c.json({ error: "Retire-lui d'abord le rôle d'admin." }, 400);
  await cutOff(c, id, "Ce compte a été supprimé par l'administrateur du site.");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM friendships WHERE user_a = ?1 OR user_b = ?1").bind(id),
    c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id),
  ]);
  return c.json({ ok: true });
});

app.delete("/admin/rooms/:code", withSession, withAdmin, async (c) => {
  const code = param(c, "code").toUpperCase();
  if (!isRoomCode(code)) return c.json({ error: "Code invalide." }, 400);
  const closed = await (await roomStub(c, code)).adminClose();
  // Une table deja disparue peut encore trainer dans la liste du hub
  if (!closed) await hub(c).removeRoom(code);
  return c.json({ ok: true });
});

app.get("/admin/reports", withSession, withAdmin, async (c) => {
  return c.json(await listReports(c.env.DB, readReportFilters(c.req.query())));
});

app.patch("/admin/reports/:id", withSession, withAdmin, async (c) => {
  const body = await c.req.json<{ status?: unknown }>().catch(() => ({}) as { status?: unknown });
  if (!isReportStatus(body.status)) return c.json({ error: "État inconnu." }, 400);
  const report = await setReportStatus(c.env.DB, param(c, "id"), body.status, Date.now());
  if (!report) return c.json({ error: "Signalement introuvable." }, 404);
  return c.json({ report });
});

app.delete("/admin/reports/:id", withSession, withAdmin, async (c) => {
  if (!(await deleteReport(c.env.DB, param(c, "id")))) return c.json({ error: "Signalement introuvable." }, 404);
  return c.json({ ok: true });
});

app.post("/admin/announce", withSession, withAdmin, async (c) => {
  const body = await c.req.json<{ text?: unknown }>().catch(() => ({}) as { text?: unknown });
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, ANNOUNCE_MAX) : "";
  if (!text) return c.json({ error: "Écris d'abord ton message." }, 400);
  const announcement = await hub(c).announce(text, c.get("user").pseudo ?? "L'admin");
  await saveAnnouncement(c.env.DB, announcement.text, announcement.from, announcement.at);
  return c.json({ announcement });
});

/** Les annonces déjà envoyées, les plus récentes d'abord */
app.get("/admin/announcements", withSession, withAdmin, async (c) => c.json({ announcements: await sentAnnouncements(c.env.DB) }));

app.delete("/admin/announce", withSession, withAdmin, async (c) => {
  await hub(c).clearAnnouncement();
  return c.json({ ok: true });
});

app.notFound((c) => c.json({ error: "Introuvable." }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Oups, une erreur est survenue côté serveur." }, 500);
});

export default {
  // ctx facultatif : les tests appellent le Worker sans contexte d'exécution
  async fetch(req: Request, env: Env, ctx?: ExecutionContext) {
    const url = new URL(req.url);
    // Une table ou une tournée partagée : la page du site, avec l'aperçu du lien (wrangler.jsonc : run_worker_first)
    if (req.method === "GET" && (url.pathname.startsWith("/salon/") || url.pathname.startsWith("/tournee/"))) {
      return sharedPage(req, env, ctx);
    }
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;

/**
 * La page du site pour une adresse partagée, avec les balises de son aperçu. Le résumé public de la table passe par la
 * même route que la page de connexion (et la même limite par adresse) ; sans lui, l'aperçu parle du site.
 */
async function sharedPage(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  // Sans les en-têtes de la demande : pas de 304, la page part toujours avec les balises de cette table
  const page = await env.ASSETS.fetch(new Request(new URL("/", url)));
  if (!page.ok || !(page.headers.get("Content-Type") ?? "").includes("text/html")) return page;
  const code = sharedTableCode(url.pathname);
  let table: PublicTable | null = null;
  if (code) {
    try {
      const res = await app.fetch(new Request(new URL(`/api/rooms/${code}/public`, url), { headers: req.headers }), env, ctx);
      if (res.ok) table = ((await res.json()) as { room: PublicTable }).room;
    } catch {
      // Le site, sans la table
    }
  }
  const shared = withShareTags(page, shareTags(url.pathname, url.origin, table));
  const headers = new Headers(shared.headers);
  headers.set("Cache-Control", "no-cache");
  headers.delete("ETag");
  return new Response(shared.body, { status: shared.status, headers });
}

function param(c: Ctx, name: string): string {
  return c.req.param(name) ?? "";
}
