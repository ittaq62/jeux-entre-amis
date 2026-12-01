// Les graphiques de l'administration : des colonnes d'une seule série (l'or du site), une grille fine, des graduations
// rondes, une bulle au survol ou au clavier (flèches gauche et droite), et le tableau des chiffres juste en dessous pour qui
// ne lit pas le graphique.

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { niceTicks } from "../../shared/adminStats.ts";

export interface Column {
  /** Ce que dit l'axe, sous la colonne (vide : rien sous cette colonne) */
  axis: string;
  /** Le nom complet, dans la bulle et le tableau */
  label: string;
  value: number;
}

export function ColumnChart({
  columns,
  title,
  unit,
  units,
}: {
  columns: Column[];
  /** Ce que montre le graphique, pour les lecteurs d'écran et la légende du tableau */
  title: string;
  /** « joueur » / « joueurs » */
  unit: string;
  units: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const peak = Math.max(0, ...columns.map((c) => c.value));
  const ticks = niceTicks(peak);
  const top = ticks[ticks.length - 1]!;
  const count = (n: number) => `${n.toLocaleString("fr-FR")} ${n > 1 ? units : unit}`;
  const total = columns.reduce((n, c) => n + c.value, 0);

  // La colonne visée : toute la largeur de sa case, pas seulement la barre peinte
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || columns.length === 0) return;
    const i = Math.floor(((e.clientX - box.left) / box.width) * columns.length);
    setActive(Math.min(columns.length - 1, Math.max(0, i)));
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const last = columns.length - 1;
    setActive((i) => {
      if (e.key === "Home") return 0;
      if (e.key === "End") return last;
      const from = i ?? last;
      return Math.min(last, Math.max(0, from + (e.key === "ArrowLeft" ? -1 : 1)));
    });
  };

  const shown = active !== null ? columns[active] : undefined;
  return (
    <figure className="admin-chart">
      <div className="chart-frame">
        <div className="chart-ticks" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>
              {t.toLocaleString("fr-FR")}
            </span>
          ))}
        </div>
        <div
          ref={plot}
          className="chart-plot"
          role="img"
          tabIndex={0}
          aria-label={`${title} : ${count(total)} en tout, au plus ${count(peak)}. Flèches gauche et droite pour lire chaque colonne.`}
          onPointerMove={pick}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((i) => i ?? columns.length - 1)}
          onBlur={() => setActive(null)}
          onKeyDown={keys}
        >
          {ticks.map((t) => (
            <i key={t} className="chart-grid" style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          <div className="chart-bars" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
            {columns.map((c, i) => (
              <span key={i} className={`chart-slot ${i === active ? "is-active" : ""}`}>
                {c.value > 0 && <span className="chart-bar" style={{ height: `${(c.value / top) * 100}%` }} />}
              </span>
            ))}
          </div>
          {shown && active !== null && (
            <div
              className={`chart-tip ${active > columns.length / 2 ? "is-left" : ""}`}
              style={{ left: `${((active + 0.5) / columns.length) * 100}%` }}
              aria-live="polite"
            >
              <strong>{count(shown.value)}</strong>
              <span>{shown.label}</span>
            </div>
          )}
        </div>
      </div>
      <div className="chart-axis" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
        {columns.map((c, i) => (
          <span key={i}>{c.axis}</span>
        ))}
      </div>
      <details className="chart-table">
        <summary>Voir les chiffres</summary>
        <table>
          <caption className="visually-hidden">{title}</caption>
          <tbody>
            {columns.map((c, i) => (
              <tr key={i}>
                <th scope="row">{c.label}</th>
                <td className="num">{c.value.toLocaleString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Une part, en barre fine : la piste et la part remplie, du même or */
export function ShareBar({ value, label }: { value: number; label: string }) {
  return (
    <span className="share-bar" role="img" aria-label={label}>
      <span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </span>
  );
}

/** Huit petites colonnes, une par semaine, la plus récente à droite (et plus claire) */
export function WeekBars({ weeks, label }: { weeks: number[]; label: string }) {
  const peak = Math.max(1, ...weeks);
  return (
    <span className="admin-play-weeks" role="img" aria-label={label}>
      {weeks.map((n, i) => (
        <i key={i} style={{ height: `${Math.max(n > 0 ? 8 : 2, (n / peak) * 100)}%` }} title={`${n}`} />
      ))}
    </span>
  );
}
