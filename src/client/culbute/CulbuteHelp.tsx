import { bindingText, loadSettings, type CulbuteSettings } from "./bindings.ts";

/** Comment on joue : la règle en deux phrases, puis les commandes (celles réglées sur cet appareil), à la manette et au doigt */
export function HowToPlay({ compact = false, settings }: { compact?: boolean; settings?: CulbuteSettings }) {
  const s = settings ?? loadSettings();
  const move = [bindingText(s, "left"), bindingText(s, "right"), bindingText(s, "up"), bindingText(s, "down")];
  const rows = [
    { keys: move.join(" · "), what: s.aimMouse ? "Se déplacer" : "Se déplacer (et diriger les coups)" },
    { keys: bindingText(s, "attack"), what: "Frapper, aussitôt (en courant : coup en courant ; vite plusieurs fois : ça enchaîne)" },
    {
      keys: bindingText(s, "strong"),
      what: s.holdStrong
        ? "Coup fort, tout de suite (tenir pour le charger) ; ou garder le clic qui frappe enfoncé"
        : "Coup fort, tout de suite (tenir pour le charger)",
    },
    { keys: bindingText(s, "special"), what: "Spécial (haut + Spécial : remonter)" },
    {
      keys: bindingText(s, "jump"),
      what: `Sauter, deux fois${s.upJumps ? " (la touche Haut aussi ; Haut avec un coup : le coup vers le haut)" : ""}`,
    },
    { keys: bindingText(s, "shield"), what: "Garde (+ direction : esquive ; levée juste avant le coup : parade)" },
    {
      keys: bindingText(s, "grab"),
      what: "Ramasser l'objet à ses pieds (ou attraper au vol), lancer celui qu'on tient ; sinon saisir (aussi : Frapper pendant la garde), puis une direction pour projeter",
    },
    { keys: bindingText(s, "taunt"), what: "Narguer (pour rire)" },
  ];
  return (
    <div className={`cb-howto ${compact ? "is-compact" : ""}`}>
      <p>
        <strong>Fais culbuter les autres hors de l'arène.</strong> Chaque coup reçu fait monter les pourcents ; plus ils sont hauts, plus on
        vole loin. On perd une vie en sortant des limites. Pour revenir : saute deux fois, puis le spécial vers le haut, et accroche-toi au
        rebord.
      </p>
      {!compact && (
        <>
          <ul className="cb-keys">
            {rows.map((k) => (
              <li key={k.what}>
                <kbd>{k.keys}</kbd>
                <span>{k.what}</span>
              </li>
            ))}
          </ul>
          {s.aimMouse && (
            <p className="hint">
              <strong>Viser à la souris :</strong> les coups, les spéciaux et les lancers partent vers le curseur. Au-dessus du combattant,
              c'est le coup vers le haut ; dessous, vers le bas ; de côté, de côté ; sur lui, le coup sans direction. La flèche jaune montre
              le coup qui partira. Spécial vers le haut (clic droit au-dessus) pour remonter vers l'arène.
            </p>
          )}
          <p className="hint">
            Les coups suivent la direction : de côté, vers le haut, vers le bas, ou sans rien. En l'air, ce sont d'autres coups. Le coup de
            côté se donne en marchant : garde la direction, tu avances (ou recules) en frappant. Vers le bas en l'air, on tombe plus vite ;
            debout sur une planche, vers le bas, on passe au travers. Saut et Frapper en même temps : un petit saut avec une attaque en
            l'air. Au bord, on s'arrête et on vacille : pour descendre, pousse de nouveau vers le vide (ou saute). Le petit coup s'enchaîne
            trois fois au plus quand il touche : pour sortir quelqu'un, il faut le coup fort.
          </p>
          <p className="hint">
            La garde s'use et rétrécit ; levée au tout dernier moment, elle pare le coup (un tintement clair) et l'attaquant reste figé un
            instant : à toi de punir. Un même coup répété s'use aussi, il pousse moins : varie tes attaques. Éjecté, tiens la direction en
            travers de ta trajectoire (vers le haut, vers l'arène) : tu iras un peu moins loin.
          </p>
          <p className="hint">
            Bouger paie : un coup donné en courant, ou en filant de côté en l'air, frappe plus fort et pousse plus loin que le même coup
            donné sans bouger (une gerbe de traits le montre). Les meilleurs objets (le gâteau qui soigne, la baguette, le pot, le café) ne
            tombent qu'en hauteur, sur les bancs, les auvents, les planches ou les toits : monte les chercher.
          </p>
          <p className="hint">
            La vie de l'arène : de temps en temps, un événement s'annonce (un mot en haut de l'écran, un bruit) et oblige à bouger. Sur la
            place, la charrette traverse le plancher : saute ou monte sur un banc. Au clocher, la cloche repousse tout le monde vers le bord
            : écarte-toi du bord, lève ta garde quand elle sonne. Au bal, les pétards éclatent sur leurs marques ; au marché, les cagettes
            tombent sur les leurs : sors-en. Réglable au salon.
          </p>
          <p className="hint">
            Un coup qui ne touche personne se paie : on reprend son équilibre un instant. Frapper dans le vide encore et encore sans bouger
            essouffle (de petites bouffées le montrent) : la reprise s'allonge à chaque fois, de quoi se faire punir. Quelques pas, un saut,
            un instant sans frapper ou un coup qui touche, et le souffle revient.
          </p>
          <p className="hint">
            À la manette : stick gauche, A pour sauter, X pour frapper, le stick droit pour le coup fort, B pour le spécial, la gâchette
            haute droite pour saisir et ramasser, une autre gâchette pour la garde, Retour pour narguer. Au doigt : le pouce gauche se pose
            n'importe où pour diriger, à droite Frapper (garde le doigt dessus pour le coup fort), Spécial, Saut et Saisir (qui ramasse
            aussi les objets) ; pose le pouce sur Frapper et Spécial à la fois pour te protéger (avec une direction : une esquive).
          </p>
        </>
      )}
    </div>
  );
}
