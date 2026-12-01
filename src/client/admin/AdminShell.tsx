// Le cadre de l'administration : l'en-tête du site, le menu des rubriques (une colonne sur ordinateur, une rangée qui
// défile sous le pouce sur téléphone), et la vue d'ensemble partagée par les pages, rechargée toutes les 15 secondes
// pour les pastilles du menu.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import type { AdminOverview } from "../../shared/protocol.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { Icon, type IconName } from "../components/Icon.tsx";
import { api } from "../lib/api.ts";
import { failed } from "./parts.tsx";
import "../styles/admin.css";

interface AdminState {
  overview: AdminOverview | null;
  reload: () => void;
}

const AdminContext = createContext<AdminState>({ overview: null, reload: () => {} });

/** La vue d'ensemble (null tant qu'elle n'est pas arrivée) et de quoi la recharger après un changement */
export const useAdmin = () => useContext(AdminContext);

interface Section {
  href: string;
  label: string;
  icon: IconName;
  /** Une pastille rouge : ce qui attend l'admin */
  badge?: (o: AdminOverview) => number;
  /** Un nombre discret : ce qui est en cours */
  count?: (o: AdminOverview) => number;
}

export const ADMIN_SECTIONS: Section[] = [
  { href: "/admin", label: "Vue d'ensemble", icon: "layers" },
  { href: "/admin/statistiques", label: "Statistiques", icon: "chart" },
  { href: "/admin/joueurs", label: "Joueurs", icon: "users", count: (o) => o.online },
  { href: "/admin/moderation", label: "Modération", icon: "flag", badge: (o) => o.playerReports },
  { href: "/admin/tables", label: "Tables", icon: "list", count: (o) => o.rooms.filter((r) => r.status !== "finished").length },
  { href: "/admin/jeux", label: "Jeux", icon: "dice" },
  { href: "/admin/annonces", label: "Annonces", icon: "megaphone", count: (o) => (o.announcement ? 1 : 0) },
  { href: "/admin/retours", label: "Bugs et idées", icon: "chat", badge: (o) => o.newReports },
];

/** La rubrique d'une adresse : la plus longue qui la préfixe (/admin/joueurs/abc → Joueurs) */
export function sectionOf(path: string): Section | undefined {
  return ADMIN_SECTIONS.filter((s) => path === s.href || path.startsWith(`${s.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
}

function AdminNav({ overview }: { overview: AdminOverview | null }) {
  const [location] = useLocation();
  const current = sectionOf(location);
  // Sur téléphone, le menu est une rangée qui défile : la rubrique ouverte y revient au milieu
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = list.current;
    const link = ul?.querySelector<HTMLElement>(".admin-nav-link.is-active");
    if (!ul || !link || ul.scrollWidth <= ul.clientWidth) return;
    ul.scrollLeft = link.offsetLeft - (ul.clientWidth - link.offsetWidth) / 2;
  }, [current?.href]);
  return (
    <nav className="admin-nav" aria-label="Rubriques de l'administration">
      <ul ref={list}>
        {ADMIN_SECTIONS.map((s) => {
          const badge = overview && s.badge ? s.badge(overview) : 0;
          const count = overview && s.count ? s.count(overview) : 0;
          const active = current?.href === s.href;
          return (
            <li key={s.href}>
              <Link href={s.href} className={`admin-nav-link ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined}>
                <Icon name={s.icon} size={18} />
                <span className="admin-nav-label">{s.label}</span>
                {badge > 0 ? (
                  <span className="admin-tab-badge num" aria-label={`${badge} à traiter`}>
                    {badge}
                  </span>
                ) : count > 0 ? (
                  <span className="admin-nav-count num">{count}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const reload = useCallback(() => {
    api.get<AdminOverview>("/admin/overview").then(setOverview).catch(failed);
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(reload, 15_000);
    return () => clearInterval(t);
  }, [reload]);

  // Une nouvelle rubrique s'ouvre en haut de page, comme une page du site
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location]);

  return (
    <AdminContext.Provider value={{ overview, reload }}>
      <div className="felt page">
        <AppHeader />
        <div className="admin-layout">
          <AdminNav overview={overview} />
          <main className="admin admin-main" key={sectionOf(location)?.href}>
            {children}
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}

/** Le titre d'une page de l'administration, et une ligne d'explication */
export function AdminHeading({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-heading admin-heading">
      <div>
        <h1>{title}</h1>
        {hint && <p className="hint">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
