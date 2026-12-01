// « Règles » pendant la partie : un bouton dans l'en-tête de la table, à côté du son, qui ouvre les règles telles qu'au
// salon (le résumé de la table, les règles tirées au sort, celles des équipes, puis « Comment jouer »). La fenêtre se
// ferme d'un geste (Échap, la croix, le fond, « Retour à la partie ») et ne met rien en pause : la partie continue.
import { useState, type ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import { Modal } from "./ui.tsx";
import "./rulesButton.css";

export interface RulesButtonProps {
  /** Les règles de la table en une ligne, comme à côté du départ au salon (« UNO classique · premier à finir · … ») */
  summary?: string | null;
  /** Les règles tirées au sort de la partie en cours (DrawnRulesNote), s'il y en a */
  drawn?: ReactNode;
  /** Les règles des équipes de cette table, s'il y en a */
  teams?: ReactNode;
  /** « Comment jouer » : le même texte qu'au salon, selon les règles de la table */
  children: ReactNode;
  /** La classe du bouton : celle des boutons de l'en-tête des tables par défaut */
  className?: string;
  /** Ouverte ou non, tenu par le jeu quand son en-tête se redessine ailleurs en cours de partie (sinon le bouton s'en charge) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function RulesButton({
  summary,
  drawn,
  teams,
  children,
  className = "btn btn-ghost btn-icon",
  open: held,
  onOpenChange,
}: RulesButtonProps) {
  const [own, setOwn] = useState(false);
  const open = held ?? own;
  const setOpen = (v: boolean) => (onOpenChange ? onOpenChange(v) : setOwn(v));
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        aria-label="Règles du jeu"
        title="Règles du jeu"
        aria-haspopup="dialog"
      >
        <Icon name="info" />
      </button>
      <Modal open={open} onClose={close} title="Règles" wide>
        <div className="rules-game">
          {(summary || teams) && (
            <section className="rules-game-table" aria-label="À cette table">
              <span className="rules-game-label">À cette table</span>
              {summary && <p className="rules-game-summary">{summary}</p>}
              {teams && (
                <p className="rules-game-teams">
                  <strong>En équipes :</strong> {teams}
                </p>
              )}
            </section>
          )}
          {drawn}
          {children}
          <div className="rules-game-close">
            <button type="button" className="btn btn-primary" onClick={close}>
              Retour à la partie
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
