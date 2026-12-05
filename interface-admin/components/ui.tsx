'use client';

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

export function Carte({
  titre,
  sousTitre,
  action,
  children,
  accent,
}: {
  /** Sans titre : carte sans en-tête (l'écran porte déjà le titre). */
  titre?: string;
  sousTitre?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  accent?: 'danger';
}) {
  return (
    <section
      className={`rounded-2xl border bg-white shadow-[0_1px_2px_rgba(15,27,61,0.04),0_8px_24px_-12px_rgba(46,82,199,0.18)] ${
        accent === 'danger' ? 'border-danger/30' : 'border-marque-100'
      }`}
    >
      {titre && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-marque-100 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-encre">{titre}</h2>
            {sousTitre && <p className="mt-0.5 text-sm text-slate-600">{sousTitre}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}

export function Champ({ libelle, aide, children }: { libelle: string; aide?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-encre">{libelle}</span>
      {children}
      {aide && <span className="mt-1 block text-xs text-slate-600">{aide}</span>}
    </label>
  );
}

export const classeSaisie =
  'w-full rounded-xl border border-marque-200 bg-white px-3.5 py-2.5 text-sm text-encre placeholder:text-slate-500 outline-none transition focus:border-marque-700 focus:ring-4 focus:ring-marque-200/60 disabled:bg-slate-50';

type Variante = 'primaire' | 'secondaire' | 'danger' | 'discret';
const VARIANTES: Record<Variante, string> = {
  primaire: 'bg-marque-700 text-white hover:bg-marque-800 shadow-sm shadow-marque-700/30',
  secondaire: 'border border-marque-700 bg-white text-marque-700 hover:bg-marque-50',
  danger: 'bg-danger text-white hover:bg-danger-fonce shadow-sm shadow-danger/30',
  discret: 'text-marque-700 hover:bg-marque-50',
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
      className={`inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-marque-300 disabled:cursor-not-allowed disabled:opacity-50 ${
        variante === 'discret' ? 'px-3 py-1.5' : 'px-5 py-2.5'
      } ${VARIANTES[variante]} ${className}`}
    >
      {chargement && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export type GenreMessage = 'info' | 'succes' | 'avertissement' | 'erreur';
const MESSAGES: Record<GenreMessage, string> = {
  info: 'border-marque-200 bg-marque-50 text-marque-900',
  succes: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  avertissement: 'border-amber-300 bg-amber-50 text-amber-950',
  erreur: 'border-red-200 bg-red-50 text-red-900',
};

/** Message rattaché à une action : affiché dans la carte de cette action, au plus près du bouton. */
export function Message({ genre, children }: { genre: GenreMessage; children: ReactNode }) {
  return (
    <p role={genre === 'erreur' || genre === 'avertissement' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${MESSAGES[genre]}`}>
      {children}
    </p>
  );
}

export type Ton = 'neutre' | 'info' | 'succes' | 'avertissement' | 'danger';
const TONS: Record<Ton, string> = {
  neutre: 'bg-slate-100 text-slate-700',
  info: 'bg-marque-100 text-marque-800',
  succes: 'bg-emerald-100 text-emerald-800',
  avertissement: 'bg-amber-100 text-amber-900',
  danger: 'bg-red-100 text-red-800',
};

export function Pastille({ ton, children }: { ton: Ton; children: ReactNode }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONS[ton]}`}>{children}</span>;
}

/** Consommation d'un plafond : bleu, orange à partir de 80 %, rouge à 100 %. Le taux est lu avant la barre. */
export function Jauge({ taux, libelle }: { taux: number; libelle: string }) {
  const couleur = taux >= 100 ? 'bg-danger' : taux >= 80 ? 'bg-vigilance' : 'bg-marque-700';
  return (
    <div className="flex items-center justify-end gap-2.5">
      <span className="text-sm font-semibold tabular-nums">{taux} %</span>
      <div
        className="h-2 w-16 shrink-0 overflow-hidden rounded-full bg-marque-100"
        role="meter"
        aria-label={libelle}
        aria-valuenow={taux}
        aria-valuemin={0}
        aria-valuemax={Math.max(100, taux)}
      >
        <div className={`h-full rounded-full ${couleur}`} style={{ width: `${Math.min(100, Math.max(0, taux))}%` }} />
      </div>
    </div>
  );
}

/**
 * Tableau de données : la première et la dernière colonne s'alignent sur le contenu de la carte
 * (pl-6 / pr-6), les autres sont resserrées (px-3) pour tenir sur un portable de 1280 px.
 */
export function Tableau({
  entetes,
  children,
  vide,
  largeurMin = 560,
}: {
  entetes: { libelle: string; nombre?: boolean; masque?: boolean }[];
  children: ReactNode;
  vide?: string;
  largeurMin?: number;
}) {
  return (
    <div className="-mx-6 overflow-x-auto">
      <table
        className="w-full text-sm [&_td:first-child]:pl-6 [&_td:last-child]:pr-6 [&_td]:px-3 [&_th:first-child]:pl-6 [&_th:last-child]:pr-6 [&_th]:px-3"
        style={{ minWidth: largeurMin }}
      >
        <thead>
          <tr className="border-y border-marque-100 bg-marque-50/60 text-xs font-semibold text-slate-600">
            {entetes.map((e) => (
              <th key={e.libelle} scope="col" className={`py-2.5 font-semibold ${e.nombre ? 'text-right' : 'text-left'}`}>
                {e.masque ? <span className="sr-only">{e.libelle}</span> : e.libelle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-marque-100">
          {vide ? (
            <tr>
              <td colSpan={entetes.length} className="py-6 text-center text-slate-600">
                {vide}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Zone d'attente avant la première consultation d'un écran. */
export function EtatVide({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-2xl border-2 border-dashed border-marque-200 bg-white/60 px-6 py-16 text-center">
      <div className="max-w-sm">
        <p className="font-display text-lg font-bold">{titre}</p>
        <p className="mt-2 text-sm text-slate-600">{children}</p>
      </div>
    </div>
  );
}

/** Boîte de dialogue modale native : focus initial sur le premier bouton (Annuler), Échap ferme sauf pendant l'envoi. */
export function Dialogue({
  ouvert,
  titre,
  chargement,
  onFermer,
  children,
}: {
  ouvert: boolean;
  titre: string;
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
      className="m-auto w-[min(92vw,560px)] rounded-2xl border border-danger/30 bg-white p-0 text-encre shadow-2xl backdrop:bg-encre/40"
    >
      <div className="border-b border-marque-100 px-6 py-4">
        <h2 className="text-lg font-bold">{titre}</h2>
      </div>
      {children}
    </dialog>
  );
}
