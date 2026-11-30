import { createHash } from 'node:crypto';
import type { DemandeEvaluation } from './demande.schema.js';

/**
 * Empreinte d'idempotence : SHA-256 de la demande validée, sérialisée en JSON canonique (clés
 * triées à tous les niveaux). Même clé + même empreinte = même réponse ; empreinte différente = 409.
 * Les champs inconnus sont retirés par le schéma avant le calcul.
 */
export function empreinteDemande(demande: DemandeEvaluation): string {
  return createHash('sha256').update(canonique(demande), 'utf8').digest('hex');
}

function canonique(valeur: unknown): string {
  if (valeur === null || typeof valeur !== 'object') return JSON.stringify(valeur);
  if (Array.isArray(valeur)) return `[${valeur.map(canonique).join(',')}]`;
  const entrees = Object.entries(valeur as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entrees.map(([k, v]) => `${JSON.stringify(k)}:${canonique(v)}`).join(',')}}`;
}
