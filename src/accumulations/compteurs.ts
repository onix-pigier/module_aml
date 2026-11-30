import type { Perimetre, Periode, TypeCible, TypeService } from '../generated/prisma/enums.js';
import { cleTranche } from './tranche.js';

export const PERIODES: readonly Periode[] = ['HEURE', 'JOUR', 'SEMAINE', 'MOIS'];

/** Clé naturelle d'un compteur (contrainte unique de ACCUMULATION). */
export interface CleCompteur {
  paysCode: string;
  typeCible: TypeCible;
  valeurCible: string;
  perimetre: Perimetre;
  periode: Periode;
  tranche: string;
}

export interface CibleCompteur {
  typeCible: TypeCible;
  valeurCible: string;
}

/**
 * Compteurs alimentés par une transaction (AGENTS.md §12, « Compteurs tenus ») :
 * pour chaque cible, 4 périodes × 2 périmètres (type du service + TOUS).
 * Le choix des cibles (téléphones, agences, partenaire si une règle PARTENAIRE est active)
 * appartient à l'appelant. Une cible présente deux fois (même numéro en origine et en
 * destination) n'est comptée qu'une fois. Résultat trié dans l'ordre de verrouillage.
 */
export function clesCompteurs(
  paysCode: string,
  typeService: TypeService,
  cibles: readonly CibleCompteur[],
  instant: Date,
): CleCompteur[] {
  const cles: CleCompteur[] = [];
  for (const cible of cibles) {
    for (const periode of PERIODES) {
      const tranche = cleTranche(periode, instant);
      for (const perimetre of [typeService, 'TOUS'] as const) {
        cles.push({ paysCode, typeCible: cible.typeCible, valeurCible: cible.valeurCible, perimetre, periode, tranche });
      }
    }
  }
  return trierCles(cles);
}

/**
 * Ordre unique de verrouillage : tuple (pays, typeCible, valeurCible, périmètre, période, tranche)
 * comparé octet par octet. PostgreSQL trie de la même façon avec `::text COLLATE "C"` :
 * les deux ordres coïncident tant que les valeurs sont en ASCII (vérifié ici).
 * Doublons retirés.
 */
export function trierCles(cles: readonly CleCompteur[]): CleCompteur[] {
  const uniques = new Map<string, CleCompteur>();
  for (const cle of cles) {
    const champs = champsCle(cle);
    for (const champ of champs) {
      if (!/^[\x20-\x7e]+$/.test(champ)) {
        throw new RangeError(`clé de compteur non ASCII ou vide : ${JSON.stringify(champ)}`);
      }
    }
    uniques.set(champs.join('\u0000'), cle);
  }
  return [...uniques.values()].sort(comparerCles);
}

export function comparerCles(a: CleCompteur, b: CleCompteur): number {
  const ca = champsCle(a);
  const cb = champsCle(b);
  for (let i = 0; i < ca.length; i++) {
    if (ca[i] < cb[i]) return -1;
    if (ca[i] > cb[i]) return 1;
  }
  return 0;
}

function champsCle(c: CleCompteur): string[] {
  return [c.paysCode, c.typeCible, c.valeurCible, c.perimetre, c.periode, c.tranche];
}
