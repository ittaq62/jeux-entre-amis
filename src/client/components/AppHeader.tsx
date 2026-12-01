import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useHub } from "../stores/hub.ts";
import { useSession } from "../stores/session.ts";
import { useShop } from "../stores/shop.ts";
import { AccountMenu } from "./AccountMenu.tsx";
import { Icon } from "./Icon.tsx";
import { SoundButton } from "./SoundSettings.tsx";
import { Logo } from "./ui.tsx";

/** Bandeau du haut, comme la rampe en bois d'une table de jeu. */
export function AppHeader() {
  const user = useSession((s) => s.user);
  const friends = useHub((s) => s.friends);
  const [location] = useLocation();
  const requests = friends.filter((f) => f.status === "incoming").length;
  const balance = useShop((s) => s.balance);
  const loadShop = useShop((s) => s.load);
  const signedIn = user !== null;
  useEffect(() => {
    if (signedIn) void loadShop();
  }, [signedIn, loadShop, location]);
  if (!user) return null;
  return (
    <header className="app-header">
      <Link href="/" className="logo-link" aria-label="Accueil">
        <Logo size={22} />
      </Link>
      <nav className="app-nav">
        {user.admin && (
          <Link
            href="/admin"
            className={`nav-link nav-admin ${location === "/admin" || location.startsWith("/admin/") ? "is-active" : ""}`}
            aria-label="Administration"
          >
            <Icon name="shield" size={17} />
            <span className="nav-admin-label">Admin</span>
          </Link>
        )}
        <Link
          href="/boutique"
          className={`nav-link nav-shop ${location === "/boutique" ? "is-active" : ""}`}
          aria-label={`Boutique, ${balance} point${balance > 1 ? "s" : ""}`}
          title="Boutique"
        >
          <Icon name="coin" size={17} />
          <span className="num">{balance}</span>
        </Link>
        <Link href="/classement" className={`nav-link ${location === "/classement" ? "is-active" : ""}`} aria-label="Classement">
          <Icon name="trophy" size={19} className="nav-icon" />
          <span className="nav-text">Classement</span>
        </Link>
        <Link href="/amis" className={`nav-link ${location === "/amis" ? "is-active" : ""}`} aria-label="Amis">
          <Icon name="users" size={19} className="nav-icon" />
          <span className="nav-text">Amis</span>
          {requests > 0 && (
            <span className="nav-count" aria-label={`${requests} demande${requests > 1 ? "s" : ""}`}>
              {requests}
            </span>
          )}
        </Link>
        {/* Le son de tous les jeux : coupé ou non, et les volumes (général, effets, musique et ambiance) */}
        <SoundButton className="nav-sound" />
        {/* L'avatar ouvre le menu du compte : profil, personnage, album, réglages, signaler, se déconnecter */}
        <AccountMenu />
      </nav>
    </header>
  );
}
