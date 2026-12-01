import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import type { PlayerWarning } from "../../shared/playerReport.ts";
import { api } from "../lib/api.ts";
import { Icon } from "./Icon.tsx";
import { Modal, timeAgo } from "./ui.tsx";
import "./reportPlayer.css";

/** Pas plus d'une vérification toutes les cinq minutes quand on revient sur l'onglet */
const RECHECK_MS = 5 * 60_000;

/**
 * L'avertissement de l'admin, lu une fois : à l'arrivée sur le site (et en revenant sur l'onglet), hors d'une table pour
 * ne pas couper une partie. Le fermer, c'est l'avoir lu.
 */
export function WarningNotice() {
  const [warnings, setWarnings] = useState<PlayerWarning[]>([]);
  const [location] = useLocation();
  const checked = useRef(0);

  const check = useCallback(() => {
    if (Date.now() - checked.current < RECHECK_MS) return;
    checked.current = Date.now();
    api
      .get<{ warnings: PlayerWarning[] }>("/warnings")
      .then((r) => setWarnings(r.warnings))
      .catch(() => {
        // Sans réponse, on réessaiera au prochain retour sur l'onglet
        checked.current = 0;
      });
  }, []);

  useEffect(() => {
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [check]);

  const current = warnings[0];
  const atTable = location.startsWith("/salon/") || location.startsWith("/tournee/");

  // Une autre fenêtre ouverte (la carte d'habitué de l'accueil, une ouverture de paquet…) passe d'abord : l'avertissement
  // attend que l'écran soit libre depuis deux secondes, pour ne pas s'empiler dessus
  const [ready, setReady] = useState<number | null>(null);
  useEffect(() => {
    if (!current || atTable || ready === current.id) return;
    let clear = 0;
    const t = setInterval(() => {
      clear = document.querySelector('[aria-modal="true"]') ? 0 : clear + 1;
      if (clear >= 3) setReady(current.id);
    }, 700);
    return () => clearInterval(t);
  }, [current, atTable, ready]);

  const read = () => {
    if (!current) return;
    setWarnings((list) => list.slice(1));
    api.post(`/warnings/${current.id}/seen`).catch(() => {
      // Il le reverra à sa prochaine visite
    });
  };

  return (
    <Modal open={Boolean(current) && !atTable && ready === current?.id} onClose={read} title="Un message de l'équipe de La Tablée">
      {current && (
        <div className="warning-notice">
          <Icon name="shield" size={34} />
          <p className="warning-text">{current.message}</p>
          <p className="hint">Envoyé {timeAgo(current.at)}.</p>
          <button className="btn btn-primary" onClick={read} autoFocus>
            J'ai compris
          </button>
        </div>
      )}
    </Modal>
  );
}
