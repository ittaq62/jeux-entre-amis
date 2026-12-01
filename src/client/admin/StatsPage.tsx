// Les statistiques : les chiffres clés de la semaine (comparés à la semaine d'avant), en ce moment, jour par jour sur
// trente jours, l'heure à laquelle on joue, jeu par jeu, et les plus assidus. Les jours et les heures sont ceux de Paris.

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { PLAY_WEEKS } from "../../shared/adminPlay.ts";
import { share, STATS_DAYS, weekChange, type AdminStats, type StatsWeek } from "../../shared/adminStats.ts";
import { TABLE_NAMES } from "../../shared/protocol.ts";
import { PlayerName } from "../components/AdminBadge.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Options, SkeletonRows } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { AdminHeading } from "./AdminShell.tsx";
import { ColumnChart, ShareBar, WeekBars, type Column } from "./charts.tsx";
import { AdminSection, failed, LedgerRow, shortDuration } from "./parts.tsx";

/** Un chiffre clé : son nom, sa valeur, l'écart avec la semaine d'avant, une ligne d'explication */
function Tile({ label, value, change, detail }: { label: string; value: string; change?: number | null; detail?: string }) {
  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {change !== undefined && (
        <span className={`stat-change ${change === null ? "" : change > 0 ? "is-up" : change < 0 ? "is-down" : ""}`}>
          {change === null ? "rien la semaine d'avant" : `${change > 0 ? "▲ +" : change < 0 ? "▼ " : "= "}${change} % sur 7 jours`}
        </span>
      )}
      {detail && <span className="stat-detail">{detail}</span>}
    </div>
  );
}

const n = (v: number) => v.toLocaleString("fr-FR");
const weekTile = (w: StatsWeek) => ({ value: n(w.value), change: weekChange(w) });

/** « lun. 3 nov. » sous la colonne, « lundi 3 novembre » dans la bulle */
function dayNames(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  return {
    short: date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }),
    long: date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
  };
}

type DayMetric = "players" | "games" | "signups";
const METRICS: Record<DayMetric, { title: string; unit: string; units: string }> = {
  players: { title: "Joueurs qui ont terminé une partie, jour par jour", unit: "joueur", units: "joueurs" },
  games: { title: "Parties terminées, jour par jour", unit: "partie", units: "parties" },
  signups: { title: "Nouveaux comptes, jour par jour", unit: "compte", units: "comptes" },
};

export function StatsPage() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [metric, setMetric] = useState<DayMetric>("players");

  useEffect(() => {
    const load = () => api.get<AdminStats>("/admin/stats").then(setStats).catch(failed);
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);

  if (!stats)
    return (
      <>
        <AdminHeading title="Statistiques" />
        <SkeletonRows count={5} />
      </>
    );

  const last = stats.days.length - 1;
  const dayColumns: Column[] = stats.days.map((d, i) => {
    const names = dayNames(d.day);
    return {
      // Une étiquette par semaine, en partant d'aujourd'hui
      axis: (last - i) % 7 === 0 ? (i === last ? "auj." : names.short) : "",
      label: i === last ? `aujourd'hui (${names.long}, en cours)` : names.long,
      value: d[metric],
    };
  });
  const hourColumns: Column[] = stats.hours.map((value, h) => ({
    axis: h % 6 === 0 ? `${h} h` : "",
    label: `de ${h} h à ${(h + 1) % 24} h`,
    value,
  }));
  const totalGames = stats.games.reduce((s, g) => s + g.games, 0);
  const d1 = share(stats.day1);
  const d7 = share(stats.day7);
  const weeksOf = (game: string) => stats.play.games.find((g) => g.game === game)?.weeks ?? Array<number>(PLAY_WEEKS).fill(0);

  return (
    <>
      <AdminHeading
        title="Statistiques"
        hint={`Sur les ${STATS_DAYS} derniers jours, à l'heure de Paris. Mises à jour toutes les minutes.`}
      />

      <div className="stat-tiles">
        <Tile
          label="Joueurs cette semaine"
          {...weekTile(stats.players)}
          detail={`ont terminé une partie · ${n(stats.players.month)} sur ${STATS_DAYS} jours`}
        />
        <Tile
          label="Parties cette semaine"
          {...weekTile(stats.gamesWeek)}
          detail={`${n(stats.gamesPerPlayer)} par joueur sur ${STATS_DAYS} jours`}
        />
        <Tile label="Nouveaux comptes" {...weekTile(stats.signupsWeek)} detail={`${n(stats.seen.accounts)} comptes en tout`} />
        <Tile
          label="Passés sur le site"
          value={n(stats.seen.week)}
          detail={`en 7 jours · ${n(stats.seen.day)} en 24 h · ${n(stats.seen.month)} en ${STATS_DAYS} jours`}
        />
        <Tile
          label="Revenus après une semaine"
          value={d7 === null ? "–" : `${d7} %`}
          detail={
            stats.day7.cohort > 0
              ? `${n(stats.day7.back)} sur ${n(stats.day7.cohort)} inscrits · le lendemain : ${d1 === null ? "–" : `${d1} %`}`
              : "pas encore assez d'inscrits"
          }
        />
        <Tile
          label="Une partie dure"
          value={stats.avgSeconds > 0 ? shortDuration(stats.avgSeconds) : "–"}
          detail="en moyenne, tous jeux confondus"
        />
      </div>

      <div className="admin-grid">
        <div className="admin-col">
          <AdminSection
            title="Jour par jour"
            aside={
              <Options
                label="Ce que montre le graphique"
                value={metric}
                onChange={setMetric}
                options={[
                  { value: "players", label: "Joueurs" },
                  { value: "games", label: "Parties" },
                  { value: "signups", label: "Inscrits" },
                ]}
              />
            }
          >
            <p className="hint admin-lead">{METRICS[metric].title}.</p>
            <ColumnChart columns={dayColumns} {...METRICS[metric]} />
          </AdminSection>

          <AdminSection title="À quelle heure on joue">
            <p className="hint admin-lead">
              Les parties terminées des {STATS_DAYS} jours, heure par heure : de quoi choisir l'heure d'un tournoi.
            </p>
            <ColumnChart columns={hourColumns} title="Parties terminées selon l'heure" unit="partie" units="parties" />
          </AdminSection>
        </div>

        <div className="admin-col">
          <AdminSection title="En ce moment">
            <dl className="ledger">
              <LedgerRow label="Joueurs en ligne" value={stats.now.online} strong />
              <LedgerRow
                label="Tables ouvertes"
                value={stats.now.tables}
                detail={`${stats.now.seated} joueur${stats.now.seated > 1 ? "s" : ""} assis`}
              />
              <LedgerRow label="Joueurs signalés à traiter" value={stats.now.playerReports} />
              <LedgerRow label="Bugs et idées à lire" value={stats.now.reports} />
            </dl>
          </AdminSection>

          <AdminSection title="Les plus assidus">
            <p className="hint admin-lead">Les parties terminées des sept derniers jours.</p>
            {stats.top.length === 0 ? (
              <p className="empty">Personne n'a joué cette semaine.</p>
            ) : (
              <ol className="rows admin-top">
                {stats.top.map((t, i) => (
                  <li key={t.user.id} className="row">
                    <span className="admin-rank">{i + 1}</span>
                    <Link href={`/admin/joueurs/${t.user.id}`} className="row-who">
                      <Avatar avatar={t.user.avatar} userId={t.user.id} photo={t.user.photo} size={32} />
                      <span className="row-text">
                        <strong>
                          <PlayerName name={t.user.pseudo} admin={t.user.admin} />
                        </strong>
                        <span className="hint">
                          {n(t.games)} partie{t.games > 1 ? "s" : ""}, {n(t.won)} gagnée{t.won > 1 ? "s" : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </AdminSection>
        </div>
      </div>

      <AdminSection title="Jeu par jeu">
        <p className="hint admin-lead">
          Sur les {STATS_DAYS} derniers jours ; les petites colonnes montrent les {PLAY_WEEKS} dernières semaines, la plus récente à droite.
        </p>
        {stats.games.length === 0 ? (
          <p className="empty">Aucune partie terminée sur cette période.</p>
        ) : (
          <ul className="rows admin-play">
            {stats.games.map((g) => {
              const part = totalGames > 0 ? g.games / totalGames : 0;
              return (
                <li key={g.game} className="row admin-game-stats">
                  <span className="row-text">
                    <strong>{TABLE_NAMES[g.game]}</strong>
                    <span className="hint">
                      {n(g.games)} partie{g.games > 1 ? "s" : ""} · {n(g.players)} joueur{g.players > 1 ? "s" : ""} différent
                      {g.players > 1 ? "s" : ""} · {shortDuration(g.avgSeconds)} en moyenne · {n(g.avgHumans)} humain
                      {g.avgHumans >= 2 ? "s" : ""} par partie
                    </span>
                    <span className="admin-share">
                      <ShareBar value={part} label={`${Math.round(part * 100)} % des parties`} />
                      <span className="hint num">{Math.round(part * 100)} %</span>
                    </span>
                  </span>
                  <WeekBars weeks={weeksOf(g.game)} label={`Par semaine : ${weeksOf(g.game).join(", ")}`} />
                </li>
              );
            })}
          </ul>
        )}
      </AdminSection>
    </>
  );
}
