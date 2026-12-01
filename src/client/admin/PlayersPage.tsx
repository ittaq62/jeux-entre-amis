// Les joueurs : un filtre (vus récemment, en ligne, nouveaux, signalés, suspendus, admins), une recherche par pseudo ou
// email, et chaque joueur mène à sa fiche. Le filtre reste dans l'adresse : /admin/joueurs?filtre=signales.

import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { USER_FILTER_NAMES, USER_FILTERS, type UserFilter } from "../../shared/admin.ts";
import type { AdminUser } from "../../shared/protocol.ts";
import { PlayerName } from "../components/AdminBadge.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Icon } from "../components/Icon.tsx";
import { SkeletonRows, timeAgo } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { AdminHeading } from "./AdminShell.tsx";
import { AdminSection, failed } from "./parts.tsx";

/** Le filtre tel qu'il s'écrit dans l'adresse */
const SLUGS: Record<UserFilter, string> = {
  recent: "",
  online: "en-ligne",
  new: "nouveaux",
  reported: "signales",
  banned: "suspendus",
  admins: "admins",
};
const fromSlug = (slug: string | null): UserFilter => USER_FILTERS.find((f) => SLUGS[f] === slug && slug !== "") ?? "recent";

export function PlayersPage() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const filter = fromSlug(new URLSearchParams(search).get("filtre"));
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[] | null>(null);

  // La liste d'avant reste affichée (estompée) le temps que la nouvelle arrive : rien ne saute pendant la frappe
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    // Une réponse arrivée après une frappe plus récente ne remplace pas la bonne liste
    let live = true;
    setLoading(true);
    const t = setTimeout(
      () => {
        api
          .get<{ users: AdminUser[] }>(`/admin/users?filter=${filter}&q=${encodeURIComponent(query)}`)
          .then((r) => live && setUsers(r.users))
          .catch((err: unknown) => live && failed(err))
          .finally(() => live && setLoading(false));
      },
      query ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [filter, query]);

  const choose = (f: UserFilter) => navigate(SLUGS[f] ? `/admin/joueurs?filtre=${SLUGS[f]}` : "/admin/joueurs", { replace: true });

  return (
    <>
      <AdminHeading
        title="Joueurs"
        hint="Chaque joueur a sa fiche : ses parties, ses signalements, et ce qu'on peut faire de son compte."
      />

      <AdminSection>
        <div className="admin-filters">
          <div className="admin-chips" role="radiogroup" aria-label="Quels joueurs">
            {USER_FILTERS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={f === filter} className="admin-chip" onClick={() => choose(f)}>
                {USER_FILTER_NAMES[f]}
              </button>
            ))}
          </div>
          <label className="admin-search">
            <Icon name="search" size={17} />
            <input
              className="input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pseudo ou email…"
              aria-label="Chercher un joueur"
            />
          </label>
        </div>

        {users === null ? (
          <SkeletonRows count={5} />
        ) : users.length === 0 ? (
          <p className="empty">
            {query
              ? "Personne ne correspond."
              : filter === "reported"
                ? "Aucun joueur signalé à traiter."
                : "Personne dans cette liste pour l'instant."}
          </p>
        ) : (
          <ul className={`rows ${loading ? "is-refreshing" : ""}`} aria-busy={loading}>
            {users.map((u) => (
              <li key={u.user.id} className="row">
                <Link href={`/admin/joueurs/${u.user.id}`} className="row-who">
                  <span className="avatar-wrap">
                    <Avatar avatar={u.user.avatar} userId={u.user.id} photo={u.user.photo} size={38} />
                    <span className={`dot presence-dot ${u.online ? "dot-online" : ""}`} />
                  </span>
                  <span className="row-text">
                    <strong>
                      <PlayerName name={u.pending ? "Sans pseudo" : u.user.pseudo} admin={u.user.admin} />
                    </strong>
                    <span className="hint admin-user-meta">
                      {u.banned && <span className="admin-banned">suspendu</span>}
                      {u.email} · vu {timeAgo(u.lastSeenAt)} · {u.played} partie{u.played > 1 ? "s" : ""}
                    </span>
                  </span>
                </Link>
                <Icon name="chevronDown" size={16} className="admin-row-go" />
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </>
  );
}
