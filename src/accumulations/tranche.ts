import type { Periode } from '../generated/prisma/enums.js';

/**
 * Clé de tranche d'un compteur (docs/modele.md, tranche_Acc ; annexe 3).
 * Calculée sur l'heure du serveur en UTC (AGENTS.md §12 [validé — 05/12/2026] : la Côte d'Ivoire
 * et la Guinée sont en UTC+0) ; la `dateHeure` déclarée par le client ne choisit pas la tranche.
 *
 *   HEURE   2026112610   (AAAAMMJJhh)
 *   JOUR    20261126     (AAAAMMJJ)
 *   SEMAINE 2026-W48     (semaine ISO 8601 ; l'année est celle de la semaine ISO)
 *   MOIS    202611       (AAAAMM)
 */
export function cleTranche(periode: Periode, instant: Date): string {
  const a = instant.getUTCFullYear();
  const m = deux(instant.getUTCMonth() + 1);
  const j = deux(instant.getUTCDate());
  switch (periode) {
    case 'HEURE':
      return `${a}${m}${j}${deux(instant.getUTCHours())}`;
    case 'JOUR':
      return `${a}${m}${j}`;
    case 'SEMAINE': {
      const { annee, semaine } = semaineIso(instant);
      return `${annee}-W${deux(semaine)}`;
    }
    case 'MOIS':
      return `${a}${m}`;
  }
}

function semaineIso(instant: Date): { annee: number; semaine: number } {
  // Le jeudi de la semaine courante détermine l'année ISO.
  const d = new Date(Date.UTC(instant.getUTCFullYear(), instant.getUTCMonth(), instant.getUTCDate()));
  const jourIso = d.getUTCDay() || 7; // lundi = 1 … dimanche = 7
  d.setUTCDate(d.getUTCDate() + 4 - jourIso);
  const annee = d.getUTCFullYear();
  const premierJanvier = Date.UTC(annee, 0, 1);
  const semaine = Math.ceil(((d.getTime() - premierJanvier) / 86_400_000 + 1) / 7);
  return { annee, semaine };
}

function deux(n: number): string {
  return n.toString().padStart(2, '0');
}
