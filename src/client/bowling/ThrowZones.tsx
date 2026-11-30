// Les deux réglages d'avant le lancer, écrits là où on les fait : glisser en haut pour viser, glisser en bas sur un
// côté pour se placer. Chaque étiquette s'en va dès qu'on s'en est servi une fois.

import type { HudState } from "./runtime.ts";

export function ThrowZones({ hud }: { hud: HudState }) {
  if (hud.placed && hud.aimed) return null;
  return (
    <div className="bw-zones" aria-hidden="true">
      {!hud.aimed && (
        <span className="bw-zone is-aim">
          <b>‹</b> Glisse ici pour viser <b>›</b>
        </span>
      )}
      {!hud.placed && (
        <>
          <span className="bw-zone is-move is-left">
            <b>‹</b> Se placer
          </span>
          <span className="bw-zone is-move is-right">
            Se placer <b>›</b>
          </span>
        </>
      )}
    </div>
  );
}
