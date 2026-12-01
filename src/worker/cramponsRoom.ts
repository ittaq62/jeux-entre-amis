import { DurableObject } from "cloudflare:workers";
import type { AvatarConfig } from "../shared/avatar.ts";
import { FETE_BY_ID, isFeteId, type FeteId } from "../shared/games/crampons/boutique.ts";
import { CLUB_BY_ID, CLUBS, deClub, isLegend } from "../shared/games/crampons/clubs.ts";
import { addHuman, createMatch, dropHuman, pushAction, setInput, stepMatch } from "../shared/games/crampons/match.ts";
import type { HumanActionKind, Match, MatchEvent, Team } from "../shared/games/crampons/model.ts";
import { DT } from "../shared/games/crampons/pitch.ts";
import { cramponsView, DEFAULT_CONFIG, encodeTick, mergeConfig, stateKey, teamsFor } from "../shared/games/crampons/view.ts";
import {
  CHAT_MAX,
  CRAMPONS_MAX_PLAYERS,
  REACTIONS,
  TAUNTS,
  type ChatMessage,
  type CramponsClientMessage,
  type CramponsRoomSettings,
  type CramponsRoomView,
  type CramponsServerMessage,
  type PresenceRoom,
  type PublicUser,
  type RoomStatus,
  type RoomSummary,
} from "../shared/protocol.ts";
import { forgetPlayer, gatePassed, markLoaded, openGate, settleGate, type LoadGate } from "../shared/loadGate.ts";
import { randomSeed } from "../shared/rng.ts";
import { lookOf } from "../shared/looks.ts";
import { canUse, clubItem, feteItem } from "../shared/shop.ts";
import { TOUR_BOT_LEVELS, variantSettings, type TourInit } from "../shared/tour.ts";
import { applyDrawnRules, drawNotice, drawRules, hostDraw, hostPatch } from "../shared/randomRules.ts";
import type { RoomInit } from "./room.ts";
import { abortToTour, reportToTour, TOUR_JOIN_MS, TOUR_LOCKED, TOUR_PICK_MS, TOUR_TABLE_LINGER_MS, tourChat } from "./tourLink.ts";
import { ownedItems } from "./shop.ts";
import { recordGame, type EloResults } from "./users.ts";
import { isLive, replaceOlder } from "./sockets.ts";
import { emptyTableDelay, LEFT_EMPTY_MS, nextHost } from "./tableLife.ts";
import { decodeHeaderJson } from "./util.ts";
import {
  CLOSED_TABLE,
  defaultLateJoin,
  forgetWatcher,
  intentFrom,
  JOINS_STARTED,
  lateJoinNotice,
  lateJoinOf,
  maySit,
  rememberWatcher,
  type Arrival,
  type ArrivalCase,
  type ArrivalIntent,
} from "../shared/lateJoin.ts";
import { decide, friendForArrival, refuseSocket } from "./arrival.ts";
import { ANNOUNCE_MS } from "../shared/announce.ts";

const AWAY_AFTER_MS = 8000;
const SEAT_RELEASE_MS = 25_000;
/** Pendant la partie, l'alarme de garde ne dort jamais plus longtemps */
const WATCHDOG_MS = 60_000;
const CHAT_KEEP = 80;
/** Le serveur envoie les positions de tout le monde une trentaine de fois par seconde */
const TICK_MS = 34;
const SAVE_EVERY_MS = 15_000;

const ACTIONS: readonly string[] = [
  "pass",
  "through",
  "lob",
  "shot",
  "finesse",
  "chip",
  "cross",
  "clear",
  "tackle",
  "slide",
  "switch",
  "rush",
  "skill",
  "skip",
];

interface Seat {
  id: string;
  kind: "human" | "bot";
  userId: string | null;
  name: string;
  avatar: AvatarConfig;
  photo: number;
  admin?: boolean;
  autoplay: false | "away";
  disconnectedAt: number | null;
  team: Team;
  /** La célébration de ses buts (absent : à sa façon) */
  fete?: FeteId;
  /** Quand il est entré sur le terrain : arrivé en plein match, ses points se comptent depuis là (absent : dès le départ) */
  joinedAt?: number;
}

type TimerKind = "away" | "seatCleanup" | "cleanup" | "tourStart";

interface Timer {
  at: number;
  kind: TimerKind;
  seatId?: string;
}

interface CramponsData {
  code: string;
  createdAt: number;
  hostId: string;
  quick: boolean;
  settings: CramponsRoomSettings;
  status: RoomStatus;
  seats: Seat[];
  match: Match | null;
  startedAt: number | null;
  rematch: string[];
  chat: ChatMessage[];
  chatSeq: number;
  timers: Timer[];
  kicked: string[];
  recorded: boolean;
  results?: EloResults | null;
  /** Table d'une tournée : la tournée l'a créée et attend son résultat */
  tour?: TourInit | null;
  /** Ceux qui regardent la table (venus pour regarder, ou arrivés pendant une partie) : jamais assis sans le demander */
  watchers?: string[];
  /** Tournée : la fenêtre de choix des skins avant la partie, jusqu'à cette heure ; ceux qui sont déjà prêts */
  pickUntil?: number | null;
  ready?: string[];
  /** Le coup d'envoi retenu le temps que chacun charge le match (voir loadGate.ts) ; null : le match tourne */
  gate?: LoadGate | null;
}

interface Attachment {
  userId: string;
  user: PublicUser;
  /** Un autre appareil du même compte a pris sa place */
  replaced?: boolean;
}

/** Une table de Crampons : le salon commun, puis un match que le serveur arbitre de bout en bout. */
export class CramponsRoom extends DurableObject<Env> {
  private data: CramponsData | null = null;
  private lastSummary = "";
  private lastPresence = new Map<string, string>();
  private lastMessageAt = new Map<string, number>();
  private loop: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private acc = 0;
  private lastKey = "";
  private lastSave = 0;
  /** Le dernier envoi des positions pendant le compte à rebours du départ */
  private gateTickAt = 0;
  /** La dernière commande de chaque joueur, renvoyée telle quelle pour qu'il mesure son temps de trajet */
  private stamps = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.data = (await ctx.storage.get<CramponsData>("room")) ?? null;
      if (this.data?.status === "playing" && this.data.match) this.startLoop();
    });
  }

  private get hub() {
    return this.env.HUB.get(this.env.HUB.idFromName("hub"));
  }

  // -------------------------------------------------------------------------
  // API appelée par le worker
  // -------------------------------------------------------------------------

  async init(opts: RoomInit): Promise<boolean> {
    if (this.data) return false;
    const now = Date.now();
    this.data = {
      code: opts.code,
      createdAt: now,
      hostId: opts.host.id,
      quick: opts.quick,
      settings: {
        visibility: opts.visibility,
        maxPlayers: CRAMPONS_MAX_PLAYERS,
        lateJoin: defaultLateJoin(opts.quick),
        crampons: { ...DEFAULT_CONFIG },
      },
      status: "lobby",
      seats: [],
      match: null,
      startedAt: null,
      rematch: [],
      chat: [],
      chatSeq: 0,
      timers: [{ at: now + 10 * 60_000, kind: "cleanup" }],
      kicked: [],
      recorded: false,
      tour: opts.tour ?? null,
    };
    if (opts.tour) this.seatTour(opts.tour, now);
    await this.persist();
    await this.syncHub();
    await this.armAlarm();
    return true;
  }

  /**
   * Table d'une tournée : tout le monde est déjà assis, les bots de la tournée aussi (sous leur nom, chacun dans une
   * équipe dont il partage le résultat). Les équipes de la tournée s'il y en a, sinon moitié-moitié, les humains
   * d'abord. L'affiche, l'heure et le temps sont tirés au sort : chaque match de la tournée a les siens.
   */
  private seatTour(tour: TourInit, now: number) {
    const d = this.data!;
    const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
    const ids = CLUBS.filter((c) => !isLegend(c)).map((c) => c.id);
    const home = pick(ids);
    const away = pick(ids.filter((id) => id !== home));
    const rain = Math.random();
    d.settings.crampons = mergeConfig(d.settings.crampons, {
      ...variantSettings("crampons", tour.variant),
      level: TOUR_BOT_LEVELS[tour.botLevel]?.crampons ?? d.settings.crampons.level,
      clubs: [home, away],
      formations: [CLUB_BY_ID.get(home)!.formation, CLUB_BY_ID.get(away)!.formation],
      ambience: pick(["jour", "soir", "nuit"] as const),
      weather: rain < 0.7 ? "clair" : rain < 0.9 ? "pluie" : "neige",
    });
    const humans: Seat[] = tour.players.map((u) => {
      // La célébration choisie sur son appareil (« maison » : celle de tout le monde)
      const fete = lookOf(tour.looks, u.id).cramponsFete;
      return {
        id: u.id,
        kind: "human",
        userId: u.id,
        name: u.pseudo,
        avatar: u.avatar,
        photo: u.photo,
        admin: Boolean(u.admin),
        autoplay: false,
        disconnectedAt: now,
        team: 0,
        ...(fete && fete !== "maison" ? { fete } : {}),
      };
    });
    const bots: Seat[] = tour.bots.map((b) => ({
      id: b.id,
      kind: "bot",
      userId: null,
      name: b.name,
      avatar: b.avatar,
      photo: 0,
      autoplay: false,
      disconnectedAt: null,
      team: 0,
    }));
    if (tour.teams) {
      for (const s of [...humans, ...bots]) s.team = tour.teams[s.userId ?? s.id] ?? 0;
    } else {
      // Les humains au hasard, un de chaque côté à tour de rôle, puis chaque bot là où il y a le moins de monde
      const count: [number, number] = [0, 0];
      for (const s of [...humans].sort(() => Math.random() - 0.5)) {
        s.team = count[0] <= count[1] ? 0 : 1;
        count[s.team]++;
      }
      for (const b of bots) {
        b.team = count[0] <= count[1] ? 0 : 1;
        count[b.team]++;
      }
    }
    d.seats = [...humans, ...bots];
    d.settings.maxPlayers = Math.min(CRAMPONS_MAX_PLAYERS, Math.max(1, d.seats.length));
    d.hostId = humans[0]?.userId ?? d.hostId;
    d.timers.push({ at: now + TOUR_JOIN_MS, kind: "tourStart" });
  }

  async summary(): Promise<RoomSummary | null> {
    return this.data ? this.buildSummary() : null;
  }

  /** Pourquoi ce compte reste à la porte (partie lancée, table fermée en cours de route, ami de personne), ou null */
  async refusal(user: PublicUser): Promise<string | null> {
    const d = this.data;
    if (!d || d.tour) return null;
    const c = this.arrivalCase(user.id, null);
    const friend = await friendForArrival(this.env.DB, user, c, d.seats);
    return this.data && decide(this.arrivalCase(user.id, null), friend) === "deny" ? CLOSED_TABLE : null;
  }

  async adminClose(): Promise<boolean> {
    if (!this.data) return false;
    await this.close("La table a été fermée par l'administrateur du site.");
    return true;
  }

  async adminKick(userId: string): Promise<void> {
    if (!this.data) return;
    await this.kickUser(userId, Date.now());
  }

  override async fetch(request: Request): Promise<Response> {
    const d = this.data;
    if (!d) return new Response("Salon introuvable", { status: 404 });
    const user = decodeHeaderJson<PublicUser>(request.headers.get("X-User"));
    if (!user || request.headers.get("Upgrade") !== "websocket") return new Response("Requête invalide", { status: 400 });
    if (d.kicked.includes(user.id)) return new Response("Tu as été exclu de ce salon", { status: 403 });
    // Ce que veut celui qui arrive (« Regarder » : jamais assis), puis ce que la table permet
    const intent = intentFrom(new URL(request.url).search);
    const friend = await friendForArrival(this.env.DB, user, this.arrivalCase(user.id, intent), d.seats);
    if (!this.data) return new Response("Salon introuvable", { status: 404 });
    const decision = d.tour ? "watch" : decide(this.arrivalCase(user.id, intent), friend);
    if (decision === "deny") return refuseSocket(CLOSED_TABLE);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [user.id]);
    server.serializeAttachment({ userId: user.id, user } satisfies Attachment);
    // Un seul appareil par compte : s'il était déjà là ailleurs, l'ancien appareil est prévenu et laisse la place
    replaceOlder(this.ctx.getWebSockets(user.id), server);
    await this.onJoin(user, server, decision);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Rejoindre en cours de route (voir lateJoin.ts) : tout ce qui compte pour celui qui arrive */
  private arrivalCase(userId: string, intent: ArrivalIntent): ArrivalCase {
    const d = this.data!;
    return {
      intent,
      seated: d.seats.some((s) => s.userId === userId),
      started: d.status === "playing",
      lateJoin: lateJoinOf(d.settings, d.quick),
      midGame: JOINS_STARTED.crampons,
      watcher: (d.watchers ?? []).includes(userId),
      friend: false,
      room: d.seats.length < d.settings.maxPlayers,
    };
  }

  // -------------------------------------------------------------------------
  // Arrivées et départs
  // -------------------------------------------------------------------------

  private async onJoin(user: PublicUser, ws: WebSocket, decision: Arrival) {
    const d = this.data!;
    const now = Date.now();
    d.timers = d.timers.filter((t) => t.kind !== "cleanup");
    let seat = d.seats.find((s) => s.userId === user.id);
    if (seat) {
      seat.disconnectedAt = null;
      seat.admin = Boolean(user.admin);
      d.timers = d.timers.filter((t) => !((t.kind === "away" || t.kind === "seatCleanup") && t.seatId === seat!.id));
      if (seat.autoplay === "away") {
        seat.autoplay = false;
        if (d.status === "playing" && d.match) {
          this.systemChat(`${seat.name} est de retour.`);
          addHuman(d.match, seat.id, seat.team);
        }
      }
      if (d.status !== "playing") {
        seat.name = user.pseudo;
        seat.avatar = user.avatar;
        seat.photo = user.photo;
      }
    } else if (decision === "seat") {
      // Avant le match, ou en plein match si l'hôte le permet : l'ordinateur lui confie un joueur de son équipe
      seat = this.enterPitch(user) ?? undefined;
    }
    if (!seat) {
      // Spectateur : il le reste, même s'il revient plus tard, tant qu'il ne prend pas une place lui-même
      d.watchers = rememberWatcher(d.watchers, user.id);
      this.systemChat(`${user.pseudo} s'installe en tribune.`);
    }
    this.ensureHost();
    this.send(ws, { t: "chat", messages: d.chat, reset: true });
    if (d.tour && d.status === "lobby" && !d.pickUntil && d.seats.every((s) => s.kind === "bot" || this.isConnected(s.userId))) {
      // Tout le monde est là : une fenêtre pour choisir ses skins, puis la partie part (plus tôt si tous sont prêts)
      d.pickUntil = now + TOUR_PICK_MS;
      d.timers = d.timers.filter((t) => t.kind !== "tourStart");
      d.timers.push({ at: d.pickUntil, kind: "tourStart" });
    }
    await this.afterChange([], now);
    // Arrivé après le coup de sifflet final (ou la page rechargée) : plus aucun tic ne part, on lui donne les dernières
    // positions, sans leurs événements (sinon le terrain reste noir derrière le tableau de fin)
    if (d.status === "finished" && d.match) this.send(ws, { t: "tick", now, ...encodeTick(d.match, [], this.stamps) });
    void this.setPresence(user.id, this.presenceRoom()).catch(() => {});
  }

  /**
   * Entre sur le terrain : une place dans l'équipe qui a le moins de monde. En plein match, l'ordinateur lui confie
   * aussitôt un joueur de cette équipe, comme à quelqu'un qui revient.
   */
  private enterPitch(user: PublicUser): Seat | null {
    const d = this.data!;
    const seat = this.seatHuman(user);
    if (!seat) return null;
    if (d.status === "playing" && d.match) {
      addHuman(d.match, seat.id, seat.team);
      this.systemChat(`${user.pseudo} entre sur le terrain en cours de match.`);
    } else this.systemChat(`${user.pseudo} entre sur le terrain.`);
    return seat;
  }

  private seatHuman(user: PublicUser): Seat | null {
    const d = this.data!;
    if (d.seats.length >= d.settings.maxPlayers) return null;
    // Il rejoint l'équipe qui a le moins de monde
    const inTeam = (t: Team) => d.seats.filter((s) => s.team === t).length;
    const seat: Seat = {
      id: user.id,
      kind: "human",
      userId: user.id,
      name: user.pseudo,
      avatar: user.avatar,
      photo: user.photo,
      admin: Boolean(user.admin),
      autoplay: false,
      disconnectedAt: null,
      team: inTeam(0) <= inTeam(1) ? 0 : 1,
      joinedAt: Date.now(),
    };
    d.seats.push(seat);
    return seat;
  }

  private connectedUsers(except?: WebSocket): Map<string, PublicUser> {
    const out = new Map<string, PublicUser>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || !isLive(ws)) continue;
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att) out.set(att.userId, att.user);
    }
    return out;
  }

  private isConnected(userId: string | null): boolean {
    if (!userId) return false;
    return this.ctx.getWebSockets(userId).some((ws) => isLive(ws));
  }

  override async webSocketClose(ws: WebSocket) {
    await this.onSocketGone(ws);
  }

  override async webSocketError(ws: WebSocket) {
    await this.onSocketGone(ws);
  }

  private async onSocketGone(ws: WebSocket) {
    const d = this.data;
    const att = ws.deserializeAttachment() as Attachment | null;
    // Remplacée par un autre appareil du même compte : il est toujours là, rien ne change pour lui
    if (!d || !att || att.replaced) return;
    const stillHere = this.ctx.getWebSockets(att.userId).some((o) => o !== ws && isLive(o));
    if (stillHere) return;
    const now = Date.now();
    const seat = d.seats.find((s) => s.userId === att.userId);
    if (seat) {
      seat.disconnectedAt = now;
      // Parti pendant le chargement : les autres ne l'attendent plus
      if (forgetPlayer(d.gate, seat.id)) settleGate(d.gate, now);
      if (d.status === "playing") this.addTimer({ at: now + AWAY_AFTER_MS, kind: "away", seatId: seat.id });
      else this.addTimer({ at: now + SEAT_RELEASE_MS, kind: "seatCleanup", seatId: seat.id });
    }
    if (this.connectedUsers(ws).size === 0) {
      this.addTimer({ at: now + emptyTableDelay(d.status), kind: "cleanup" });
    }
    // Un hôte sans place (il regardait) qui s'en va : la main passe à un joueur présent
    this.ensureHost();
    void this.setPresence(att.userId, null).catch(() => {});
    await this.afterChange([], now, ws);
  }

  /** L'écran d'annonce est ouvert : avant un jeu de tournée, ou avant la revanche (hors tournée) */
  private announcing(): boolean {
    const d = this.data!;
    return d.tour ? d.status === "lobby" : d.status === "finished" && Boolean(d.pickUntil);
  }

  /** Tous les joueurs sont prêts (les présents, à la revanche) : on n'attend pas la fin de l'annonce */
  private allReady(): boolean {
    const d = this.data!;
    const ready = d.ready ?? [];
    const humans = d.seats.filter((s) => s.kind === "human");
    if (d.tour) return humans.every((s) => this.isConnected(s.userId) && ready.includes(s.userId!));
    const here = humans.filter((s) => this.isConnected(s.userId));
    return here.length > 0 && here.every((s) => ready.includes(s.userId!));
  }

  /** La revanche demandée par tous : l'écran d'annonce, quinze secondes (moins si tous sont prêts) avant la partie */
  private async openAnnounce(now: number) {
    const d = this.data!;
    if (d.status === "finished" && !d.pickUntil) {
      d.pickUntil = now + ANNOUNCE_MS;
      d.ready = [];
      d.timers = d.timers.filter((t) => t.kind !== "tourStart");
      d.timers.push({ at: d.pickUntil, kind: "tourStart" });
    }
    return this.afterChange([], now);
  }
  /** Ce qui empêche un match de partir avec les joueurs présents, ou null */
  private startProblem(): string | null {
    const here = this.data!.seats.some((s) => s.kind === "human" && this.isConnected(s.userId));
    return here ? null : "Il faut au moins un joueur.";
  }

  /** L'annonce de la revanche est finie (compte à rebours, ou tous prêts) : la partie part, ou la table dit pourquoi */
  private async announceDone(now: number) {
    const d = this.data!;
    const problem = this.startProblem();
    if (!problem) return this.startGame(now);
    d.pickUntil = null;
    d.ready = [];
    d.rematch = [];
    d.timers = d.timers.filter((t) => t.kind !== "tourStart");
    this.systemChat(`La partie ne peut pas partir. ${problem}`);
    return this.afterChange([], now);
  }

  /** La revanche part : la partie est finie et tous les joueurs restés à la table l'ont demandée */
  private rematchReady(): boolean {
    const d = this.data!;
    if (d.status !== "finished" || d.rematch.length === 0) return false;
    // Au moins un joueur encore là : sans personne, le compte à rebours lancerait une partie de bots seuls, et celui qui
    // revient trouverait sa table commencée sans lui
    const here = d.seats.filter((s) => this.isConnected(s.userId));
    return here.length > 0 && here.every((s) => d.rematch.includes(s.userId!));
  }

  /**
   * Après la partie, la place d'un joueur parti pendant le jeu se libère comme au salon. Sans ça, elle restait (avec
   * la main d'hôte s'il l'avait : plus personne ne pouvait lancer la suite ni changer les règles).
   */
  private releaseAbsent(now: number) {
    const d = this.data!;
    if (d.status === "playing" || d.tour) return;
    for (const s of d.seats) {
      if (s.disconnectedAt === null || this.isConnected(s.userId)) continue;
      if (d.timers.some((t) => t.kind === "seatCleanup" && t.seatId === s.id)) continue;
      this.addTimer({ at: Math.max(now, s.disconnectedAt + SEAT_RELEASE_MS), kind: "seatCleanup", seatId: s.id });
    }
  }

  /**
   * L'hôte n'est plus là (sans place, ou `absent` : parti, remplacé par un bot) : la main passe à un joueur présent
   * (voir tableLife.ts)
   */
  private ensureHost(absent?: string) {
    const d = this.data!;
    const next = nextHost(d.seats, d.hostId, this.connectedUsers(), absent);
    if (!next) return;
    d.hostId = next.id;
    this.systemChat(`${next.name} prend la main sur la table.`);
  }

  // -------------------------------------------------------------------------
  // Messages des joueurs
  // -------------------------------------------------------------------------

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const d = this.data;
    if (!d || typeof raw !== "string" || raw.length > 4000) return;
    let msg: CramponsClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    // « null », un nombre, une liste : rien à lire
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    const att = ws.deserializeAttachment() as Attachment;
    if (att.replaced) return;
    const userId = att.userId;
    const isHost = userId === d.hostId;
    const isAdmin = Boolean(att.user.admin);
    const seat = d.seats.find((s) => s.userId === userId) ?? null;
    const now = Date.now();
    const error = (message: string) => this.send(ws, { t: "error", message });
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
    // À une table de tournée, c'est la tournée qui décide des règles, des équipes et des revanches
    if (d.tour && TOUR_LOCKED.has(msg.t)) return;

    switch (msg.t) {
      case "in": {
        // Le stick : jamais enregistré, seulement appliqué
        if (!seat || !d.match || d.status !== "playing") return;
        setInput(d.match, seat.id, num(msg.x), num(msg.z), msg.s === true, msg.p === true);
        if (typeof msg.c === "number" && Number.isFinite(msg.c)) this.stamps.set(seat.id, msg.c);
        return;
      }

      case "act": {
        // Chaque sorte de geste a sa propre cadence : un changement de joueur ne fait pas perdre la passe qui le suit
        if (!seat || !d.match || d.status !== "playing" || !ACTIONS.includes(msg.k)) return;
        // (la file de gestes du match est de toute façon bornée)
        if (!this.allowMessage(`act:${userId}:${msg.k}`, 40)) return;
        pushAction(d.match, seat.id, msg.k as HumanActionKind, Math.max(0, num(msg.p)), num(msg.x), num(msg.z), msg.to ?? -1);
        return;
      }

      case "chat": {
        if (typeof msg.text !== "string") return;
        const text = msg.text.replace(/\s+/g, " ").trim().slice(0, CHAT_MAX);
        if (!text || !this.allowMessage(userId, 700)) return;
        const message: ChatMessage = { id: ++d.chatSeq, userId, name: att.user.pseudo, text, at: now, ...(isAdmin ? { admin: true } : {}) };
        this.pushChat(message);
        await this.persist();
        return this.broadcastRaw({ t: "chat", messages: [message] });
      }

      case "emote": {
        const valid = (REACTIONS as readonly string[]).includes(msg.emote) || (TAUNTS as readonly string[]).includes(msg.emote);
        if (!valid || !this.allowMessage(`emote:${userId}`, 900)) return;
        return this.broadcastRaw({ t: "emote", seatId: seat?.id ?? null, userId, emote: msg.emote });
      }

      case "team": {
        if (!seat || d.status === "playing" || (msg.team !== 0 && msg.team !== 1)) return;
        seat.team = msg.team;
        return this.afterChange([], now);
      }

      case "loaded": {
        // Son jeu a fini de charger le match : le coup d'envoi part quand tout le monde l'a dit
        if (!seat || d.status !== "playing" || !markLoaded(d.gate, seat.id, msg.gate)) return;
        settleGate(d.gate, now);
        return this.afterChange([], now);
      }

      case "ready": {
        // Prêt à jouer, sans attendre la fin de l'annonce : avant un jeu de tournée, ou avant la revanche
        if (!this.announcing() || !seat || !this.allowMessage(`ready:${userId}`, 150)) return;
        d.ready = [...new Set([...(d.ready ?? []), userId])];
        if (this.allReady()) return d.tour ? this.startTourGame(now) : this.announceDone(now);
        return this.afterChange([], now);
      }

      case "fete": {
        // La célébration de ses buts : à tout moment, s'il l'a (les autres s'achètent à la boutique)
        if (!seat || !isFeteId(msg.fete) || !this.allowMessage(`fete:${userId}`, 300)) return;
        const fete = msg.fete === "maison" ? undefined : msg.fete;
        if (seat.fete === fete) return;
        if (fete && !canUse(feteItem(fete), await ownedItems(this.env.DB, userId)))
          return error(`${FETE_BY_ID.get(fete)!.name} s'achète à la boutique.`);
        seat.fete = fete;
        return this.afterChange([], now);
      }

      case "sit": {
        if (seat || d.tour || !maySit(this.arrivalCase(userId, "play"))) return;
        if (!this.enterPitch(att.user)) return error("Le terrain est complet.");
        d.watchers = forgetWatcher(d.watchers, userId);
        this.ensureHost();
        return this.afterChange([], now);
      }

      case "leave": {
        if (seat) {
          if (d.status === "playing") {
            seat.autoplay = "away";
            seat.disconnectedAt = now;
            if (forgetPlayer(d.gate, seat.id)) settleGate(d.gate, now);
            if (d.match) dropHuman(d.match, seat.id);
            this.systemChat(`${seat.name} a quitté le match, l'ordinateur prend sa place.`);
          } else {
            d.seats = d.seats.filter((s) => s !== seat);
            d.rematch = d.rematch.filter((id) => id !== userId);
            this.systemChat(`${seat.name} a quitté la table.`);
          }
        }
        for (const other of this.ctx.getWebSockets(userId)) {
          try {
            other.close(1000, "Au revoir");
          } catch {
            // déjà fermée
          }
        }
        // L'hôte qui s'en va passe la main tout de suite, même en pleine partie (sa place gardée pour un bot ne la retient plus)
        this.ensureHost(userId);
        void this.setPresence(userId, null).catch(() => {});
        // Plus personne : la table ferme presque aussitôt, au lieu de laisser ses bots jouer seuls
        if (this.connectedUsers().size === 0) this.addTimer({ at: now + LEFT_EMPTY_MS, kind: "cleanup" });
        if (this.rematchReady()) return this.openAnnounce(now);
        return this.afterChange([], now, ws);
      }

      case "rematch": {
        if (d.status !== "finished" || !seat || d.rematch.includes(userId)) return;
        d.rematch.push(userId);
        if (this.rematchReady()) return this.openAnnounce(now);
        return this.afterChange([], now);
      }
    }

    if (msg.t === "close") {
      if (!isAdmin) return error("Seul l'administrateur du site peut fermer une table.");
      return this.close("La table a été fermée par l'administrateur du site.");
    }

    const moderation = msg.t === "kick" || msg.t === "removeSeat";
    if (!isHost && !(isAdmin && moderation)) return error("Seul l'hôte peut faire ça.");
    switch (msg.t) {
      case "settings": {
        // Rejoindre en cours de route : la porte de la table, que l'hôte ouvre ou ferme à tout moment
        if (typeof msg.lateJoin === "boolean" && msg.lateJoin !== lateJoinOf(d.settings, d.quick)) {
          d.settings.lateJoin = msg.lateJoin;
          this.systemChat(lateJoinNotice("crampons", msg.lateJoin));
          if (d.status === "playing") return this.afterChange([], now);
        }
        if (d.status === "playing") return msg.lateJoin === undefined ? error("On ne change pas les règles en plein match.") : undefined;
        // Un club de légende se joue si l'hôte l'a débloqué à la boutique ; sinon on garde le club d'avant
        const wanted = msg.settings?.clubs;
        if (Array.isArray(wanted)) {
          const fresh = wanted.filter((id) => typeof id === "string" && !d.settings.crampons.clubs.includes(id));
          const locked = fresh.map((id) => CLUB_BY_ID.get(id)).filter((c) => c !== undefined && isLegend(c));
          if (locked.length > 0) {
            const owned = await ownedItems(this.env.DB, userId);
            const missing = locked.find((c) => !canUse(clubItem(c!.id), owned));
            if (missing) return error(`${missing.name} se débloque à la boutique.`);
          }
        }
        // Règles au hasard : le serveur tire (ou retire) les règles, l'hôte ne règle plus à la main ce qu'elles décident
        const current = { ...DEFAULT_CONFIG, ...d.settings.crampons };
        const drawn = d.tour ? null : hostDraw("crampons", d.settings.randomRules, current, DEFAULT_CONFIG, msg.randomRules, Math.random);
        if (drawn) {
          d.settings.randomRules = drawn.draw;
          d.settings.crampons = drawn.settings;
          this.systemChat(drawn.notice);
        }
        d.settings.crampons = mergeConfig(d.settings.crampons, hostPatch("crampons", d.settings.randomRules, msg.settings));
        if (msg.visibility === "public" || msg.visibility === "private") d.settings.visibility = msg.visibility;
        if (typeof msg.maxPlayers === "number") {
          const max = Math.round(msg.maxPlayers);
          if (max >= 1 && max <= CRAMPONS_MAX_PLAYERS) d.settings.maxPlayers = Math.max(max, d.seats.length);
        }
        return this.afterChange([], now);
      }

      case "removeSeat": {
        if (d.status === "playing") return;
        const target = d.seats.find((s) => s.id === msg.seatId);
        if (!target || target.userId === userId) return;
        d.seats = d.seats.filter((s) => s !== target);
        this.systemChat(`${target.name} a été retiré de la table.`);
        // Celui qu'on attendait parti, la revanche part si tous les autres l'ont demandée
        if (target.userId) d.rematch = d.rematch.filter((id) => id !== target.userId);
        if (this.rematchReady()) return this.openAnnounce(now);
        return this.afterChange([], now);
      }

      case "kick": {
        if (typeof msg.userId !== "string" || msg.userId === userId) return;
        return this.kickUser(msg.userId, now);
      }

      case "start": {
        if (d.status === "playing") return;
        // Après une partie, « Rejouer » passe par l'annonce, comme la revanche ; ce qui l'empêche se dit tout de suite
        if (d.status === "finished" && !d.tour) {
          const problem = this.startProblem();
          if (problem) return this.send(ws, { t: "error", message: problem });
          return this.openAnnounce(now);
        }
        return this.startGame(now, ws);
      }
    }
  }

  private async kickUser(target: string, now: number) {
    const d = this.data!;
    if (!d.kicked.includes(target)) d.kicked.push(target);
    const seat = d.seats.find((s) => s.userId === target);
    if (seat) {
      if (d.status === "playing") {
        seat.autoplay = "away";
        seat.disconnectedAt = now;
        if (d.match) dropHuman(d.match, seat.id);
      } else {
        d.seats = d.seats.filter((s) => s !== seat);
      }
      this.systemChat(`${seat.name} a été exclu du salon.`);
    }
    for (const other of this.ctx.getWebSockets(target)) {
      this.send(other, { t: "kicked" });
      try {
        other.close(4003, "Exclu");
      } catch {
        // déjà fermée
      }
    }
    this.ensureHost();
    void this.setPresence(target, null).catch(() => {});
    // Sa voix pour la revanche part avec lui ; tous les autres l'avaient peut-être demandée
    d.rematch = d.rematch.filter((id) => id !== target);
    if (this.rematchReady()) return this.openAnnounce(now);
    return this.afterChange([], now);
  }

  private async close(reason: string) {
    const connected = [...this.connectedUsers().keys()];
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { t: "closed", reason });
      try {
        ws.close(4004, "Table fermee");
      } catch {
        // déjà fermée
      }
    }
    for (const id of connected) void this.setPresence(id, null).catch(() => {});
    await this.destroy();
  }

  private allowMessage(key: string, minGapMs: number): boolean {
    const now = Date.now();
    const last = this.lastMessageAt.get(key) ?? 0;
    if (now - last < minGapMs) return false;
    this.lastMessageAt.set(key, now);
    return true;
  }

  // -------------------------------------------------------------------------
  // Le match
  // -------------------------------------------------------------------------

  /** Table de tournée : on joue avec ceux qui sont arrivés ; sans assez de monde, la tournée reprend la main. */
  private async startTourGame(now: number) {
    const d = this.data!;
    d.timers = d.timers.filter((t) => t.kind !== "tourStart");
    d.pickUntil = null;
    d.ready = [];
    const present = d.seats.filter((s) => s.kind === "bot" || this.isConnected(s.userId));
    if (present.length < 2 || !present.some((s) => s.kind === "human")) {
      await abortToTour(this.env, d.tour!.code, d.code);
      await this.close("Pas assez de joueurs arrivés : la tournée reprend la main.");
      return;
    }
    return this.startGame(now);
  }

  private async startGame(now: number, ws?: WebSocket) {
    const d = this.data!;
    // L'annonce (revanche ou tournée) est passée
    d.pickUntil = null;
    d.ready = [];
    d.timers = d.timers.filter((t) => t.kind !== "tourStart");
    d.seats = d.seats.filter((x) => x.kind === "bot" || this.isConnected(x.userId));
    this.ensureHost();
    if (!d.seats.some((s) => s.kind === "human")) {
      if (ws) this.send(ws, { t: "error", message: "Il faut au moins un joueur." });
      return this.afterChange([], now);
    }
    for (const seat of d.seats) {
      seat.autoplay = false;
      seat.disconnectedAt = null;
    }
    // Règles au hasard : celles tirées pour ce match (affichées au salon depuis le tirage)
    if (d.settings.randomRules && !d.tour) {
      d.settings.crampons = applyDrawnRules(
        "crampons",
        { ...DEFAULT_CONFIG, ...d.settings.crampons },
        DEFAULT_CONFIG,
        d.settings.randomRules,
      );
    }
    const cfg = d.settings.crampons;
    d.match = createMatch(
      cfg,
      teamsFor(cfg),
      d.seats.filter((s) => s.kind === "human").map((s) => ({ id: s.id, team: s.team })),
      randomSeed(),
    );
    d.status = "playing";
    d.startedAt = now;
    d.recorded = false;
    d.results = null;
    d.rematch = [];
    d.timers = d.timers.filter((t) => t.kind === "cleanup" || t.kind === "seatCleanup");
    // Le coup d'envoi attend que chaque joueur présent ait chargé le match (au plus quelques secondes)
    d.gate = openGate(
      d.seats.filter((s) => s.kind === "human" && this.isConnected(s.userId)).map((s) => s.id),
      now,
      d.gate,
    );
    this.lastKey = stateKey(d.match);
    this.systemChat("Coup d'envoi !");
    if (d.settings.randomRules && !d.tour) this.systemChat(drawNotice("crampons", d.settings.randomRules, "start"));
    this.startLoop();
    return this.afterChange([], now);
  }

  private startLoop() {
    if (this.loop) return;
    this.lastTick = Date.now();
    this.acc = 0;
    this.loop = setInterval(() => void this.tick(), TICK_MS);
  }

  private stopLoop() {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }

  /** Un tic : le match avance d'autant de pas que le temps écoulé, et tout le monde reçoit les positions */
  private async tick() {
    const d = this.data;
    const m = d?.match;
    if (!d || !m || d.status !== "playing") {
      this.stopLoop();
      return;
    }
    const now = Date.now();
    // Le chargement de chacun : rien ne bouge avant le coup d'envoi, qui part pour tous au même instant
    if (d.gate) {
      if (settleGate(d.gate, now)) await this.afterChange([], now);
      this.lastTick = now;
      this.acc = 0;
      if (!gatePassed(d.gate, now)) {
        // Le compte à rebours : les joueurs en place pour le coup d'envoi, à une heure de match négative qui rejoint zéro
        // au départ (le stade et la présentation se voient déjà, et l'horloge de chacun reste continue)
        if (d.gate.goAt !== null && now - this.gateTickAt >= 100) {
          this.gateTickAt = now;
          this.broadcastRaw({ t: "tick", now, ...encodeTick(m, [], this.stamps), s: -(d.gate.goAt - now) / 1000 });
        }
        return;
      }
      d.gate = null;
      this.lastSave = now;
      this.saveLive();
      this.broadcast([]);
      return;
    }
    this.acc += Math.min(now - this.lastTick, 250);
    this.lastTick = now;
    const events: MatchEvent[] = [];
    const step = DT * 1000;
    let steps = 0;
    while (this.acc >= step) {
      this.acc -= step;
      steps++;
      events.push(...stepMatch(m));
      if (m.phase === "over") break;
    }
    // Rien n'a avancé depuis le dernier envoi : inutile de renvoyer la même chose
    if (steps === 0) return;
    this.broadcastRaw({ t: "tick", now, ...encodeTick(m, events, this.stamps) });
    const key = stateKey(m);
    if (key !== this.lastKey) {
      this.lastKey = key;
      if (m.phase === "over") {
        await this.finishGame(now);
        return;
      }
      this.saveLive();
      this.lastSave = now;
      this.broadcast([]);
    } else if (now - this.lastSave > SAVE_EVERY_MS) {
      this.lastSave = now;
      this.saveLive();
    }
  }

  private async finishGame(now: number) {
    const d = this.data!;
    d.status = "finished";
    this.stopLoop();
    if (d.tour) this.addTimer({ at: now + TOUR_TABLE_LINGER_MS, kind: "cleanup" });
    const m = d.match!;
    const name = (t: Team) => cramponsView(m, d.settings.crampons).teams[t].name;
    this.systemChat(
      `Fin du match : ${m.score[0]} - ${m.score[1]}${m.winner !== null ? `, victoire ${deClub(name(m.winner))}` : ", match nul"}.`,
    );
    // Règles au hasard : on tire tout de suite celles du match suivant, pour que chacun les lise avant
    if (d.settings.randomRules && !d.tour) {
      d.settings.randomRules = drawRules("crampons", Math.random, d.settings.randomRules);
      this.systemChat(drawNotice("crampons", d.settings.randomRules, "next"));
    }
    await this.afterChange([], now);
  }

  // -------------------------------------------------------------------------
  // Boucle des minuteurs
  // -------------------------------------------------------------------------

  private async afterChange(events: MatchEvent[], now: number, closing?: WebSocket) {
    const d = this.data;
    if (!d) return;
    this.releaseAbsent(now);
    await this.persist();
    this.broadcast(events, closing);
    await this.armAlarm();
    await this.syncHub();
    void now;
    await this.recordIfNeeded();
  }

  private async recordIfNeeded() {
    const d = this.data;
    if (!d || d.status !== "finished" || d.recorded || d.match?.phase !== "over") return;
    d.recorded = true;
    await this.persist();
    await this.recordResults(Date.now());
    this.broadcast([]);
  }

  private addTimer(t: Timer) {
    this.data!.timers.push(t);
  }

  private async armAlarm() {
    const d = this.data;
    // Pendant la partie, une alarme de garde : si l'objet redémarre (une mise en ligne) sans personne pour le rappeler,
    // elle le réveille, la boucle repart et la partie va à son terme
    const watch = d?.status === "playing" ? [Date.now() + WATCHDOG_MS] : [];
    if (!d || d.timers.length + watch.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const next = Math.min(...d.timers.map((t) => t.at), ...watch);
    await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 5));
  }

  override async alarm() {
    const d = this.data;
    if (!d) return;
    const now = Date.now();
    if (d.status === "playing" && d.match) this.startLoop();
    const due = d.timers.filter((t) => t.at <= now + 15).sort((a, b) => a.at - b.at);
    d.timers = d.timers.filter((t) => t.at > now + 15);
    let changed = false;
    for (const t of due) {
      if (!this.data) return;
      if (await this.runTimer(t)) changed = true;
    }
    if (!this.data) return;
    // Une place s'est libérée après la partie : si tous ceux qui restent ont demandé la revanche, elle part
    if (changed && this.rematchReady()) return void (await this.openAnnounce(now));
    if (changed) await this.afterChange([], now);
    else {
      await this.persist();
      await this.armAlarm();
    }
  }

  private async runTimer(t: Timer): Promise<boolean> {
    const d = this.data!;
    const seat = t.seatId ? d.seats.find((s) => s.id === t.seatId) : undefined;
    switch (t.kind) {
      case "away": {
        if (!seat || seat.disconnectedAt === null || d.status !== "playing" || seat.autoplay) return false;
        seat.autoplay = "away";
        if (d.match) dropHuman(d.match, seat.id);
        this.systemChat(`${seat.name} s'est déconnecté : l'ordinateur prend sa place en attendant son retour.`);
        // L'hôte coupé le temps qu'un bot le remplace : la main passe à un joueur présent
        if (seat.userId === d.hostId) this.ensureHost(seat.userId);
        return true;
      }
      case "seatCleanup": {
        if (!seat || seat.disconnectedAt === null || d.status === "playing") return false;
        if (this.isConnected(seat.userId)) return false;
        d.seats = d.seats.filter((s) => s !== seat);
        d.rematch = d.rematch.filter((id) => id !== seat.userId);
        this.ensureHost();
        return true;
      }
      case "cleanup":
        if (this.connectedUsers().size > 0) return false;
        await this.destroy();
        return false;
      case "tourStart":
        // Hors tournée : l'annonce de la revanche est passée, la partie part
        if (!d.tour && d.status === "finished" && d.pickUntil) {
          await this.announceDone(Date.now());
          return false;
        }
        if (!d.tour || d.status !== "lobby") return false;
        await this.startTourGame(Date.now());
        return false;
    }
  }

  private async destroy() {
    const d = this.data!;
    this.stopLoop();
    for (const s of d.seats) if (s.userId) void this.setPresence(s.userId, null).catch(() => {});
    await this.hub.removeRoom(d.code).catch(() => {});
    this.data = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private async recordResults(now: number) {
    const d = this.data!;
    const m = d.match!;
    try {
      // Égalité sans vainqueur : tout le monde est deuxième, personne ne compte pour une victoire
      const rankOf = (t: Team) => (m.winner === t ? 1 : 2);
      // Les buts de l'humain lui-même, pas ceux du joueur qu'il dirigeait au coup de sifflet final
      const goalsOf = (id: string) => m.humans.find((h) => h.id === id)?.goals ?? 0;
      const statsOf = (t: Team, id: string | null) => {
        const s = m.stats[t];
        return {
          goals: m.score[t],
          conceded: m.score[t === 0 ? 1 : 0],
          shots: s.shots,
          onTarget: s.onTarget,
          passes: s.passes,
          passesOk: s.passesOk,
          myGoals: id ? goalsOf(id) : 0,
        };
      };
      const players = d.seats
        .filter((s) => s.userId)
        .map((s, i) => ({
          seat: i,
          userId: s.userId,
          name: s.name,
          isBot: false,
          absent: Boolean(s.autoplay),
          // Entré en plein match : ses points ne comptent que le temps joué
          joinedAt: s.joinedAt ?? null,
          rank: rankOf(s.team),
          score: m.score[s.team],
          eliminated: false,
          team: s.team as number,
          stats: statsOf(s.team, s.id),
        }));
      // L'ordinateur compte comme un adversaire pour une équipe sans humain en face (à une table de tournée, une
      // équipe de bots de la tournée aussi)
      for (const t of [0, 1] as const) {
        if (d.seats.some((s) => s.team === t && s.userId)) continue;
        players.push({
          seat: players.length,
          userId: null,
          name: cramponsView(m, d.settings.crampons).teams[t].name,
          isBot: true,
          absent: false,
          joinedAt: null,
          rank: rankOf(t),
          score: m.score[t],
          eliminated: false,
          team: t,
          stats: statsOf(t, null),
        });
      }
      if (d.tour) await this.reportTour(m, goalsOf, statsOf);
      const { unlocked, elo } = await recordGame(this.env.DB, {
        game: "crampons",
        mode: `${d.settings.crampons.side}`,
        roomCode: d.code,
        settings: d.settings.crampons,
        startedAt: d.startedAt ?? now,
        endedAt: now,
        rounds: 1,
        players,
      });
      const unlocks = Object.entries(unlocked).map(([userId, ids]) => ({ userId, ids }));
      if (unlocks.length > 0) this.broadcastRaw({ t: "achievements", unlocks });
      if (this.data === d && Object.keys(elo).length > 0) {
        d.results = elo;
        await this.persist();
      }
    } catch (err) {
      console.error("Enregistrement du match de Crampons impossible", err);
    }
  }

  /**
   * Le classement pour la tournée, entre ses membres (humains et bots) : l'équipe gagnante devant (personne en cas de
   * match nul), puis, dans chaque équipe, celui qui a marqué le plus. Les ex aequo partagent leur place.
   */
  private async reportTour(m: Match, goalsOf: (id: string) => number, statsOf: (t: Team, id: string | null) => Record<string, number>) {
    const d = this.data!;
    const tour = d.tour!;
    const lines = d.seats.map((s) => ({
      seat: s,
      lost: m.winner !== null && m.winner !== s.team ? 1 : 0,
      goals: s.kind === "human" ? goalsOf(s.id) : 0,
    }));
    const ahead = (a: (typeof lines)[number], b: (typeof lines)[number]) => a.lost < b.lost || (a.lost === b.lost && a.goals > b.goals);
    await reportToTour(this.env, tour.code, {
      code: d.code,
      index: tour.index,
      game: "crampons",
      seats: lines.length,
      // Un bot de la tournée se reconnaît à son id de siège
      players: lines.map((l) => ({
        userId: l.seat.userId ?? l.seat.id,
        rank: 1 + lines.filter((o) => ahead(o, l)).length,
        stats: statsOf(l.seat.team, l.seat.kind === "human" ? l.seat.id : null),
      })),
    });
  }

  // -------------------------------------------------------------------------
  // Diffusion
  // -------------------------------------------------------------------------

  /** Statut montré aux amis ; à une table de tournée, c'est la tournée qui le donne */
  private setPresence(userId: string, room: PresenceRoom | null): Promise<void> {
    if (this.data?.tour) return Promise.resolve();
    return this.hub.setUserRoom(userId, room);
  }

  private systemChat(text: string) {
    const d = this.data!;
    if (d.tour && d.status !== "lobby") tourChat(this.env, d.tour.code, d.code, text);
    const message: ChatMessage = { id: ++d.chatSeq, userId: null, name: "", text, at: Date.now(), system: true };
    this.pushChat(message);
    this.broadcastRaw({ t: "chat", messages: [message] });
  }

  private pushChat(message: ChatMessage) {
    const d = this.data!;
    d.chat.push(message);
    if (d.chat.length > CHAT_KEEP) d.chat.splice(0, d.chat.length - CHAT_KEEP);
  }

  private viewFor(userId: string, connected: Map<string, PublicUser>): CramponsRoomView {
    const d = this.data!;
    const seat = d.seats.find((s) => s.userId === userId);
    const seatedUsers = new Set(d.seats.map((s) => s.userId));
    return {
      code: d.code,
      game: "crampons",
      status: d.status,
      settings: { ...d.settings, lateJoin: lateJoinOf(d.settings, d.quick), crampons: { ...DEFAULT_CONFIG, ...d.settings.crampons } },
      seats: d.seats.map((s) => ({
        id: s.id,
        kind: s.kind,
        userId: s.userId,
        name: s.name,
        avatar: s.avatar,
        photo: s.photo,
        admin: Boolean(s.admin),
        connected: connected.has(s.userId!),
        autoplay: Boolean(s.autoplay),
        ...(s.autoplay ? { autoplayReason: s.autoplay } : {}),
        awayAt:
          d.status === "playing" && !s.autoplay && s.disconnectedAt !== null && !connected.has(s.userId!)
            ? s.disconnectedAt + AWAY_AFTER_MS
            : null,
        isHost: s.userId === d.hostId,
        ...(s.fete ? { fete: s.fete } : {}),
      })),
      spectators: [...connected.values()].filter((u) => !seatedUsers.has(u.id)).map((u) => ({ userId: u.id, name: u.pseudo })),
      hostId: d.hostId,
      you: { userId, seatId: seat?.id ?? null, isHost: userId === d.hostId, isAdmin: Boolean(connected.get(userId)?.admin) },
      teams: Object.fromEntries(d.seats.map((s) => [s.id, s.team])),
      crampons: d.match ? cramponsView(d.match, d.settings.crampons) : null,
      gate: d.status === "playing" ? (d.gate ?? null) : null,
      serverNow: Date.now(),
      rematch: d.rematch,
      results: d.results ?? null,
      quick: d.quick,
      tour: d.tour?.code ?? null,
      pickUntil: d.pickUntil ?? null,
      ready: d.ready ?? [],
    };
  }

  private broadcast(events: MatchEvent[], except?: WebSocket) {
    const connected = this.connectedUsers(except);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || !isLive(ws)) continue;
      const att = ws.deserializeAttachment() as Attachment | null;
      if (!att) continue;
      this.send(ws, { t: "room", room: this.viewFor(att.userId, connected), events });
    }
  }

  private broadcastRaw(msg: CramponsServerMessage) {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        // déjà fermée
      }
    }
  }

  private send(ws: WebSocket, msg: CramponsServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // déjà fermée
    }
  }

  /** Pendant le match : on enregistre sans faire attendre les positions en route vers les joueurs */
  private saveLive() {
    if (this.data) void this.ctx.storage.put("room", this.data, { allowUnconfirmed: true });
  }

  private async persist() {
    if (this.data) await this.ctx.storage.put("room", this.data);
  }

  private presenceRoom(): PresenceRoom {
    const d = this.data!;
    return { code: d.code, game: "crampons", status: d.status, lateJoin: lateJoinOf(d.settings, d.quick) };
  }

  private buildSummary(): RoomSummary {
    const d = this.data!;
    const host = d.seats.find((s) => s.userId === d.hostId);
    return {
      code: d.code,
      game: "crampons",
      variant: `${d.settings.crampons.side}`,
      status: d.status,
      visibility: d.settings.visibility,
      hostName: host?.name ?? "",
      humans: d.seats.filter((s) => s.kind === "human").length,
      bots: d.seats.filter((s) => s.kind === "bot").length,
      maxPlayers: d.settings.maxPlayers,
      names: d.seats.map((s) => s.name),
      createdAt: d.createdAt,
      quick: d.quick,
      lateJoin: lateJoinOf(d.settings, d.quick),
    };
  }

  private async syncHub() {
    const d = this.data;
    if (!d) return;
    const summary = this.buildSummary();
    const json = JSON.stringify(summary);
    if (json !== this.lastSummary) {
      this.lastSummary = json;
      await this.hub.upsertRoom(summary).catch((err) => console.error("Hub injoignable", err));
    }
    const presence = JSON.stringify(this.presenceRoom());
    for (const userId of this.connectedUsers().keys()) {
      if (this.lastPresence.get(userId) === presence) continue;
      this.lastPresence.set(userId, presence);
      void this.setPresence(userId, this.presenceRoom()).catch(() => {});
    }
  }
}
