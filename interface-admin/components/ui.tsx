import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Carte({ titre, sousTitre, action, children, accent }: { titre: string; sousTitre?: ReactNode; action?: ReactNode; children: ReactNode; accent?: 'danger' }) {
  return (
    <section
      className={`rounded-2xl border bg-white shadow-[0_1px_2px_rgba(15,27,61,0.04),0_8px_24px_-12px_rgba(46,82,199,0.18)] ${
        accent === 'danger' ? 'border-danger/30' : 'border-marque-100'
      }`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-marque-100 px-6 py-4">
        <div>
          <h2 className="text-lg font-bold text-encre">{titre}</h2>
          {sousTitre && <p className="mt-0.5 text-sm text-slate-500">{sousTitre}</p>}
        </div>
        {action}
      </header>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}

export function Champ({ libelle, aide, children }: { libelle: string; aide?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-encre">{libelle}</span>
      {children}
      {aide && <span className="mt-1 block text-xs text-slate-500">{aide}</span>}
    </label>
  );
}

export const classeSaisie =
  'w-full rounded-xl border border-marque-200 bg-white px-3.5 py-2.5 text-sm text-encre placeholder:text-slate-400 outline-none transition focus:border-marque-700 focus:ring-4 focus:ring-marque-200/60 disabled:bg-slate-50';

type Variante = 'primaire' | 'secondaire' | 'danger';
const VARIANTES: Record<Variante, string> = {
  primaire: 'bg-marque-700 text-white hover:bg-marque-800 shadow-sm shadow-marque-700/30',
  secondaire: 'border border-marque-700 bg-white text-marque-700 hover:bg-marque-50',
  danger: 'bg-danger text-white hover:bg-red-600 shadow-sm shadow-danger/30',
};

export function Bouton({ variante = 'primaire', chargement, children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; chargement?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || chargement}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTES[variante]} ${className}`}
    >
      {chargement && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export type GenreMessage = 'info' | 'succes' | 'erreur';
const MESSAGES: Record<GenreMessage, string> = {
  info: 'border-marque-200 bg-marque-50 text-marque-900',
  succes: 'border-succes/30 bg-emerald-50 text-emerald-900',
  erreur: 'border-danger/30 bg-red-50 text-red-900',
};

export function Message({ genre, children, compact = false }: { genre: GenreMessage; children: ReactNode; compact?: boolean }) {
  return (
    <p
      role={genre === 'erreur' ? 'alert' : 'status'}
      className={compact ? `border-l-4 px-3 py-1 text-sm ${genre === 'erreur' ? 'border-danger text-red-900' : 'border-marque-700 text-marque-900'}` : `rounded-xl border px-4 py-3 text-sm ${MESSAGES[genre]}`}
    >
      {children}
    </p>
  );
}

/** Consommation d'un plafond : bleu, orange à partir de 80 %, rouge à 100 %. */
export function Jauge({ taux }: { taux: number }) {
  const couleur = taux >= 100 ? 'bg-danger' : taux >= 80 ? 'bg-vigilance' : 'bg-marque-700';
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 w-28 overflow-hidden rounded-full bg-marque-100" role="meter" aria-valuenow={taux} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${couleur}`} style={{ width: `${Math.min(100, Math.max(0, taux))}%` }} />
      </div>
      <span className="w-12 text-right text-sm font-semibold tabular-nums">{taux} %</span>
    </div>
  );
}

export function Tableau({ entetes, children, vide }: { entetes: { libelle: string; nombre?: boolean }[]; children: ReactNode; vide?: string }) {
  return (
    <div className="-mx-6 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-y border-marque-100 bg-marque-50/60 text-xs uppercase tracking-wide text-slate-500">
            {entetes.map((e) => (
              <th key={e.libelle} scope="col" className={`px-6 py-2.5 font-semibold ${e.nombre ? 'text-right' : 'text-left'}`}>
                {e.libelle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-marque-100">
          {vide ? (
            <tr>
              <td colSpan={entetes.length} className="px-6 py-6 text-center text-slate-500">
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
