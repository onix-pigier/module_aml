/** Icônes de la navigation : tracé de 1,75 px sur une grille de 24, dessinées pour l'interface (aucune bibliothèque). */
const trait = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden focusable="false" {...trait}>
      {children}
    </svg>
  );
}

/** Cumuls : barres croissantes sur une ligne de base, la dernière touche le plafond. */
export const IconeCumuls = () => (
  <Svg>
    <path d="M4 20h16" />
    <path d="M3.5 5h17" strokeDasharray="2 2.5" />
    <path d="M7 20v-5M12 20v-9M17 20V5" />
  </Svg>
);

/** Alertes : panneau triangulaire. */
export const IconeAlertes = () => (
  <Svg>
    <path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9.5v4" />
    <path d="M12 17h.01" />
  </Svg>
);

/** Transactions signalées : fanion. */
export const IconeSignalees = () => (
  <Svg>
    <path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
  </Svg>
);

/** Liste noire : cercle barré. */
export const IconeListeNoire = () => (
  <Svg>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m6 18 12-12" />
  </Svg>
);

/** Changer d'utilisateur : deux flèches opposées. */
export const IconeChanger = () => (
  <Svg>
    <path d="M7 4 3 8l4 4" />
    <path d="M3 8h13a4 4 0 0 1 4 4" />
    <path d="m17 20 4-4-4-4" />
    <path d="M21 16H8a4 4 0 0 1-4-4" />
  </Svg>
);

/** Se déconnecter : porte et flèche sortante. */
export const IconeSortie = () => (
  <Svg>
    <path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8" />
    <path d="M10 12h10" />
    <path d="m17 9 3 3-3 3" />
  </Svg>
);
