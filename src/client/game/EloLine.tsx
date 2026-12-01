import { motion } from "motion/react";
import type { EloResult } from "../../shared/protocol.ts";
import { POINTS_TIME } from "../../shared/ranking.ts";

/**
 * Sur la feuille de fin : le nouvel Elo et ce que la partie a fait gagner ou perdre, puis les points qu'elle a rapportés.
 * Il arrive juste après la fin. `lead` (« Pour toi ») la précède quand elle est posée à côté du portrait d'un autre.
 */
export function EloLine({ result, lead }: { result: EloResult | null | undefined; lead?: string }) {
  if (!result) return null;
  const tone = result.delta > 0 ? "is-up" : result.delta < 0 ? "is-down" : "";
  const sign = result.delta > 0 ? "+" : result.delta < 0 ? "−" : "±";
  return (
    <>
      <motion.p className="gameover-elo" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
        {lead && <span>{lead}&nbsp;:</span>}
        Elo <strong className="num">{result.elo}</strong>
        <span className={`elo-delta num ${tone}`}>
          {sign}
          {Math.abs(result.delta)}
        </span>
      </motion.p>
      <PointsLine result={result} />
    </>
  );
}

const POINTS_HINT =
  `Une partie rapporte selon ton résultat et le temps joué : ses points sont ceux de ${POINTS_TIME.refMinutes} minutes, ` +
  `au prorata, jusqu'à ${POINTS_TIME.capMinutes} minutes.`;

/**
 * Les points de classement que la partie a rapportés, avec le temps joué (ils le suivent). Rien pour un résultat qui ne
 * les donne pas. À part pour une feuille de fin sans Elo (un service en brigade, par exemple), ou qui écrit son Elo à sa
 * façon : `className` l'habille alors comme cette ligne-là (« hint »).
 */
export function PointsLine({ result, className }: { result: EloResult | null | undefined; className?: string }) {
  if (!result || typeof result.points !== "number") return null;
  const minutes = Math.max(0, result.minutes ?? 0);
  // Au-delà du plafond, le temps ne compte plus : on ne dit pas « 1 168 min » pour une table restée ouverte la nuit
  const time =
    minutes < 1
      ? "moins d'une minute de jeu"
      : minutes > POINTS_TIME.capMinutes
        ? `plus de ${POINTS_TIME.capMinutes} min de jeu`
        : `${minutes} min de jeu`;
  return (
    // Habillée comme la ligne de l'Elo : les feuilles de fin qui la recolorent (sur fond sombre) recolorent celle-ci aussi
    <motion.p
      className={className ?? "gameover-elo gameover-gain"}
      title={POINTS_HINT}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.08 }}
    >
      {result.points > 0 ? (
        <>
          <strong className="num">+{result.points}</strong> point{result.points > 1 ? "s" : ""} pour {time}
        </>
      ) : minutes < 1 ? (
        "Pas de point : partie trop courte"
      ) : (
        "Pas de point cette fois"
      )}
    </motion.p>
  );
}
