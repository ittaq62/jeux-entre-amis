// Les annonces : un message à tout le site (affiché chez les connectés, et chez ceux qui arrivent dans les trois heures),
// celle en cours, et les précédentes, qu'on peut reprendre.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { SentAnnouncement } from "../../shared/admin.ts";
import { ANNOUNCE_MAX } from "../../shared/protocol.ts";
import { SkeletonRows, timeAgo } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import { AdminHeading, useAdmin } from "./AdminShell.tsx";
import { AdminSection, failed } from "./parts.tsx";

export function AnnouncePage() {
  const { overview, reload } = useAdmin();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<SentAnnouncement[] | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const current = overview?.announcement ?? null;

  const loadSent = useCallback(() => {
    api
      .get<{ announcements: SentAnnouncement[] }>("/admin/announcements")
      .then((r) => setSent(r.announcements))
      .catch(failed);
  }, []);
  useEffect(loadSent, [loadSent]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.post("/admin/announce", { text });
      setText("");
      toast({ title: "Annonce envoyée à tout le site" });
      reload();
      loadSent();
    } catch (err) {
      failed(err);
    }
    setBusy(false);
  }

  async function clear() {
    try {
      await api.del("/admin/announce");
      toast({ title: "Annonce retirée" });
      reload();
    } catch (err) {
      failed(err);
    }
  }

  return (
    <>
      <AdminHeading
        title="Annonces"
        hint="Un message à tout le site : il s'affiche chez tous les joueurs connectés, et chez ceux qui arrivent dans les trois heures. Pratique pour lancer un tournoi ou prévenir d'une coupure."
      />

      <AdminSection title="Écrire une annonce">
        {current && (
          <div className="admin-announce">
            <p>{current.text}</p>
            <span className="hint">
              En cours : envoyée {timeAgo(current.at)}, visible encore {Math.max(1, Math.round((current.until - Date.now()) / 60_000))} min
            </span>
            <button className="btn btn-sm btn-ghost" onClick={() => void clear()}>
              Retirer
            </button>
          </div>
        )}
        <form className="stack-sm admin-announce-form" onSubmit={send}>
          <textarea
            ref={box}
            className="input admin-textarea"
            value={text}
            maxLength={ANNOUNCE_MAX}
            rows={3}
            onChange={(e) => setText(e.target.value)}
            placeholder="Tournoi de UNO ce soir à 21 h, venez nombreux !"
            aria-label="Texte de l'annonce"
          />
          <div className="admin-form-foot">
            <span className="hint num">
              {text.length} / {ANNOUNCE_MAX}
            </span>
            <button className="btn btn-primary" disabled={busy || !text.trim()}>
              {busy ? <span className="spinner" /> : current ? "Remplacer l'annonce en cours" : "Envoyer à tout le monde"}
            </button>
          </div>
        </form>
      </AdminSection>

      <AdminSection title="Déjà envoyées">
        {sent === null ? (
          <SkeletonRows count={2} />
        ) : sent.length === 0 ? (
          <p className="empty">Aucune annonce envoyée pour l'instant.</p>
        ) : (
          <ul className="rows">
            {sent.map((a) => (
              <li key={a.id} className="row admin-sent">
                <span className="row-text">
                  <span className="admin-sent-text">{a.text}</span>
                  <span className="hint" title={new Date(a.at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}>
                    {timeAgo(a.at)}
                    {a.from ? `, par ${a.from}` : ""}
                  </span>
                </span>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setText(a.text);
                    box.current?.focus();
                    box.current?.scrollIntoView({ block: "center" });
                  }}
                >
                  Reprendre
                </button>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </>
  );
}
