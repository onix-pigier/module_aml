'use client';

import { useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { tronquerMilieu } from '@/lib/format';

/** Carte blanche arrondie ; `accent="danger"` : zone d'action irréversible (en-tête teinté rouge). */
export function Carte({
  titre,
  sousTitre,
  action,
  children,
  accent,
  flush,
}: {
  /** Sans titre : carte sans en-tête (l'écran porte déjà le titre). */
  titre?: string;
  sousTitre?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  accent?: 'danger';
  /** Sans marge basse : le contenu (tableau, pied de pagination) touche le bord bas de la carte. */
  flush?: boolean;
}) {
  const danger = accent === 'danger';
  return (
    <section className={`overflow-hidden rounded-[14px] border bg-white shadow-[0_1px_2px_rgba(24,24,27,0.05)] ${danger ? 'border-danger/25' : 'border-bord'}`}>
      {titre && (
        <header className={`flex flex-wrap items-start justify-between gap-3 border-b px-6 py-4 ${danger ? 'border-danger/15 bg-danger-50' : 'border-filet'}`}>
          <div className="flex min-w-0 items-start gap-3">
            {danger && (
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-danger/10 text-danger" aria-hidden>
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 8v5M12 16.5h.01" />
                  <circle cx="12" cy="12" r="9" />
                </svg>
              </span>
            )}
            <div className="min-w-0">
              <h2 className={`text-base font-semibold leading-6 ${danger ? 'text-danger-fonce' : 'text-encre'}`}>{titre}</h2>
              {sousTitre && <p className="mt-0.5 text-sm text-encre-doux">{sousTitre}</p>}
            </div>
          </div>
          {action}
        </header>
      )}
      <div className={flush ? 'px-6 pt-5' : 'px-6 py-5'}>{children}</div>
    </section>
  );
}

export function Champ({ libelle, aide, children }: { libelle: string; aide?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-encre">{libelle}</span>
      {children}
      {aide && <span className="mt-1 block text-xs text-encre-pale">{aide}</span>}
    </label>
  );
}

export const classeSaisie =
  'w-full min-h-10 rounded-[10px] border border-trait bg-white px-3 py-2 text-sm text-encre placeholder:text-encre-pale outline-none transition focus:border-violet-600 focus:ring-4 focus:ring-violet-100 disabled:bg-perle';

type Variante = 'primaire' | 'secondaire' | 'danger' | 'discret';
const VARIANTES: Record<Variante, string> = {
  // Pilule violette : l'action principale de la zone.
  primaire: 'bg-violet-600 text-white shadow-[0_1px_2px_rgba(91,33,182,0.25)] hover:bg-violet-700',
  secondaire: 'bg-white text-encre ring-1 ring-inset ring-trait hover:bg-perle',
  danger: 'bg-danger text-white shadow-[0_1px_2px_rgba(180,35,24,0.25)] hover:bg-danger-fonce',
  discret: 'text-violet-700 hover:bg-violet-50',
};

export function Bouton({
  variante = 'primaire',
  chargement,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; chargement?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || chargement}
      aria-busy={chargement || undefined}
      className={`inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition disabled:cursor-not-allowed ${
        // Indisponible : ton neutre (aucune couleur d'action) ; en cours : la couleur reste, atténuée.
        chargement ? 'disabled:opacity-80' : 'disabled:bg-piste disabled:text-encre-pale disabled:shadow-none disabled:ring-0'
      } ${variante === 'discret' ? 'px-3' : 'px-5'} ${VARIANTES[variante]} ${className}`}
    >
      {chargement && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export type GenreMessage = 'info' | 'succes' | 'avertissement' | 'erreur';
const MESSAGES: Record<GenreMessage, string> = {
  info: 'bg-violet-50 text-violet-800',
  succes: 'bg-succes-50 text-succes',
  avertissement: 'bg-ambre-50 text-ambre-texte',
  erreur: 'bg-danger-50 text-danger-fonce',
};

/** Message rattaché à une action : affiché dans la carte de cette action, au plus près du bouton. */
export function Message({ genre, children }: { genre: GenreMessage; children: ReactNode }) {
  return (
    <p role={genre === 'erreur' || genre === 'avertissement' ? 'alert' : 'status'} className={`rounded-[10px] px-4 py-3 text-sm ${MESSAGES[genre]}`}>
      {children}
    </p>
  );
}

/** Pastilles d'état à point coloré : une couleur fixe par état, partout. */
export type Ton = 'neutre' | 'info' | 'succes' | 'avertissement' | 'danger' | 'encre';
const TONS: Record<Ton, { fond: string; point: string }> = {
  neutre: { fond: 'bg-piste text-encre-doux', point: 'bg-encre-pale' },
  info: { fond: 'bg-info-50 text-info', point: 'bg-info' },
  succes: { fond: 'bg-succes-50 text-succes', point: 'bg-succes-point' },
  avertissement: { fond: 'bg-ambre-50 text-ambre-texte', point: 'bg-ambre' },
  danger: { fond: 'bg-danger-50 text-danger-fonce', point: 'bg-danger' },
  encre: { fond: 'bg-encre text-white', point: 'bg-white' },
};

export function Pastille({ ton, children }: { ton: Ton; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium leading-5 ${TONS[ton].fond}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${TONS[ton].point}`} aria-hidden />
      {children}
    </span>
  );
}

/**
 * Consommation d'un plafond : barre arrondie violette, ambre à partir de 80 %, rouge au-delà du plafond.
 * Repère fixe au plafond ; la longueur est exactement proportionnelle au taux, sans écrêtage :
 * la part au-delà de 100 % est peinte en rouge après le repère.
 */
export function Jauge({ taux, libelle }: { taux: number; libelle: string }) {
  const echelle = Math.max(125, taux); // 100 % du plafond tient aux 4/5 de la barre, ou moins s'il est dépassé
  const pct = (v: number) => `${(Math.max(0, v) / echelle) * 100}%`;
  const couleur = taux > 100 ? 'bg-violet-600' : taux >= 80 ? 'bg-ambre' : 'bg-violet-600';
  return (
    <div className="flex min-w-44 items-center justify-end gap-3">
      <span className={`w-12 shrink-0 text-right text-sm font-semibold tabular-nums ${taux > 100 ? 'text-danger' : 'text-encre'}`}>{taux} %</span>
      <div
        className="relative h-2 w-full min-w-28 rounded-full bg-piste"
        role="meter"
        aria-label={libelle}
        aria-valuenow={taux}
        aria-valuemin={0}
        aria-valuemax={Math.max(100, taux)}
      >
        <div className={`absolute inset-y-0 left-0 rounded-full ${couleur}`} style={{ width: pct(Math.min(taux, 100)) }} />
        {taux > 100 && <div className="absolute inset-y-0 rounded-r-full bg-danger" style={{ left: pct(100), width: pct(taux - 100) }} />}
        <div className="absolute -inset-y-1 w-0.5 rounded-full bg-encre" style={{ left: pct(100) }} aria-hidden />
      </div>
    </div>
  );
}

/**
 * Tableau de données : la première et la dernière colonne s'alignent sur le contenu de la carte
 * (pl-6 / pr-6), les autres sont resserrées (px-3).
 */
export function Tableau({
  entetes,
  children,
  vide,
  largeurMin = 560,
  serre,
}: {
  entetes: { libelle: string; nombre?: boolean; masque?: boolean }[];
  children: ReactNode;
  vide?: string;
  largeurMin?: number;
  /** Colonnes intérieures resserrées (tableaux de plus de dix colonnes). */
  serre?: boolean;
}) {
  // Repère de défilement : fondu sur le bord droit tant qu'il reste des colonnes à droite.
  const zone = useRef<HTMLDivElement>(null);
  const [suite, setSuite] = useState(false);
  useEffect(() => {
    const z = zone.current;
    if (!z) return;
    const mesurer = () => setSuite(z.scrollWidth - z.clientWidth - z.scrollLeft > 1);
    mesurer();
    const obs = new ResizeObserver(mesurer);
    obs.observe(z);
    z.addEventListener('scroll', mesurer, { passive: true });
    return () => {
      obs.disconnect();
      z.removeEventListener('scroll', mesurer);
    };
  }, [children]);
  return (
    <div className="relative -mx-6">
    <div ref={zone} className="overflow-x-auto">
      <table
        className={`w-full text-sm [&_td:first-child]:pl-6 [&_td:last-child]:pr-6 [&_th:first-child]:pl-6 [&_th:last-child]:pr-6 ${serre ? '[&_td]:px-2 [&_th]:px-2' : '[&_td]:px-3 [&_th]:px-3'}`}
        style={{ minWidth: largeurMin }}
      >
        <thead>
          <tr className="border-y border-filet bg-perle/60 text-xs text-encre-pale">
            {entetes.map((e) => (
              <th key={e.libelle} scope="col" className={`whitespace-nowrap py-2.5 font-medium ${e.nombre ? 'text-right' : 'text-left'}`}>
                {e.masque ? <span className="sr-only">{e.libelle}</span> : e.libelle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-filet">{!vide && children}</tbody>
      </table>
      {/* Hors du tableau : lisible à toute largeur, même quand le tableau défile. */}
      {vide && <p className="sticky left-0 max-w-[100vw] px-6 py-10 text-sm text-encre-doux sm:text-center">{vide}</p>}
    </div>
      {suite && (
        <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white via-white/70 to-transparent" aria-hidden />
      )}
    </div>
  );
}

/**
 * Identifiant long (numéro d'inscription) tronqué au milieu : début et fin, qui distinguent les lignes, restent visibles.
 * La valeur entière est lue par les lecteurs d'écran, en infobulle, et copiée telle quelle par une sélection.
 */
export function Identifiant({ valeur }: { valeur: string }) {
  return (
    <span className="block whitespace-nowrap font-mono text-xs" title={valeur}>
      <span aria-hidden>{tronquerMilieu(valeur)}</span>
      <span className="sr-only">{valeur}</span>
    </span>
  );
}

export const TAILLES_PAGE = [10, 25, 50, 100] as const;

/** Pagination côté navigateur des lignes déjà reçues (200 au plus par l'API) ; revient à la page 1 à chaque nouvelle liste. */
export function usePagination<T>(lignes: T[] | null, parDefaut = 25) {
  const [page, setPage] = useState(1);
  const [parPage, setParPage] = useState<number>(parDefaut);
  useEffect(() => setPage(1), [lignes, parPage]);
  const total = lignes?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / parPage));
  const visibles = useMemo(() => (lignes ?? []).slice((page - 1) * parPage, page * parPage), [lignes, page, parPage]);
  return { visibles, page: Math.min(page, pages), pages, parPage, setPage, setParPage, total };
}

/** Pied de tableau : Précédent / Suivant à gauche, taille de page et position à droite. */
export function Pagination({ p, libelle }: { p: ReturnType<typeof usePagination>; libelle: string }) {
  return (
    <nav aria-label={`Pagination : ${libelle}`} className="-mx-6 flex flex-wrap items-center justify-between gap-3 border-t border-filet px-6 py-4">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => p.setPage(p.page - 1)}
          disabled={p.page <= 1}
          className="h-9 rounded-full bg-white px-4 text-sm font-semibold text-encre ring-1 ring-inset ring-trait transition hover:bg-perle disabled:cursor-not-allowed disabled:bg-piste disabled:text-encre-pale disabled:ring-0"
        >
          Précédent
        </button>
        <button
          type="button"
          onClick={() => p.setPage(p.page + 1)}
          disabled={p.page >= p.pages}
          className="h-9 rounded-full bg-white px-4 text-sm font-semibold text-encre ring-1 ring-inset ring-trait transition hover:bg-perle disabled:cursor-not-allowed disabled:bg-piste disabled:text-encre-pale disabled:ring-0"
        >
          Suivant
        </button>
      </div>
      <div className="flex items-center gap-4 text-sm text-encre-doux">
        <label className="flex items-center gap-2">
          <span className="sr-only">Lignes par page</span>
          <select
            value={p.parPage}
            onChange={(e) => p.setParPage(Number(e.target.value))}
            className="h-9 rounded-full border border-trait bg-white pl-3 pr-8 text-sm text-encre outline-none focus:border-violet-600 focus:ring-4 focus:ring-violet-100"
          >
            {TAILLES_PAGE.map((n) => (
              <option key={n} value={n}>
                {n} par page
              </option>
            ))}
          </select>
        </label>
        <span aria-live="polite" className="whitespace-nowrap tabular-nums">
          Page {p.page} sur {p.pages}
        </span>
      </div>
    </nav>
  );
}

/** Zone d'attente avant la première consultation d'un écran. */
export function EtatVide({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-[14px] border border-dashed border-bord bg-white px-6 py-16 text-center">
      <div className="max-w-sm">
        <p className="text-base font-semibold text-encre">{titre}</p>
        <p className="mt-1.5 text-sm text-encre-doux">{children}</p>
      </div>
    </div>
  );
}

/** Boîte de dialogue modale native : focus initial sur le premier bouton (Annuler), Échap ferme sauf pendant l'envoi. */
export function Dialogue({
  ouvert,
  titre,
  ton = 'danger',
  chargement,
  onFermer,
  children,
}: {
  ouvert: boolean;
  titre: string;
  /** Rouge pour une action irréversible ; neutre pour une étape sans effet immédiat (demande de levée). */
  ton?: 'danger' | 'neutre';
  chargement: boolean;
  onFermer: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouvert && !d.open) d.showModal();
    if (!ouvert && d.open) d.close();
  }, [ouvert]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!chargement) onFermer();
      }}
      aria-label={titre}
      className="m-auto w-[min(92vw,560px)] overflow-hidden rounded-[16px] bg-white p-0 text-encre shadow-[0_24px_48px_-12px_rgba(24,24,27,0.28)] backdrop:bg-encre/40"
    >
      <div className="flex items-start gap-3 px-6 pt-6">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-full ${ton === 'danger' ? 'bg-danger-50 text-danger' : 'bg-violet-50 text-violet-700'}`}
          aria-hidden
        >
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            {ton === 'danger' ? (
              <>
                <path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
                <path d="M12 9.5v4M12 17h.01" />
              </>
            ) : (
              <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </>
            )}
          </svg>
        </span>
        <h2 className="pt-1.5 text-lg font-semibold leading-6">{titre}</h2>
      </div>
      {children}
    </dialog>
  );
}
