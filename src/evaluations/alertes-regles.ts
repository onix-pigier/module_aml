import type { Logger } from '@nestjs/common';
import { dateFrancaise } from '../common/identite.js';
import { inscriptionCouvrante, verrouillerCibles, type CibleInscription } from '../liste-noire/inscriptions.js';
import type { Tx } from '../prisma/prisma.service.js';
import { laPlusConsommee } from './niveaux/decision.js';
import type { Mesure } from './niveaux/mesures.js';
import type { AlerteReponse } from './reponse.js';

/**
 * Niveau 5 — alertes des mesures violées, commun à l'évaluation (règles AVANT) et à la confirmation
 * REUSSIE (règles APRÈS, évolution du 04/12/2026).
 */

/** Identité déclarée, normalisée (nom et prénom en lettres majuscules) ; stockée en JSON dans ident_Trans. */
export interface IdentiteNormalisee {
  nom: string;
  prenom: string;
  dateNaissance: string; // AAAA-MM-JJ
  lieuNaissance?: string;
  numeroPiece?: string;
}

export const LIBELLE_MESURE: Record<Mesure['type'], string> = {
  MONTANT: 'Montant par transaction',
  NOMBRE: 'Nombre de transactions',
  CUMUL: 'Montant cumulé',
  SERIE: 'Série de montants identiques',
  DELAI: 'Délai depuis la transaction précédente (s)',
  ECART: 'Montant comparé au profil habituel',
};

/**
 * Une alerte par règle violée et par cible (§6), dans l'ordre des mesures. Conséquence BANNIR : la
 * cible est inscrite en liste noire (TELEPHONE ou AGENCE), plus l'identité déclarée si elle est
 * fournie (§12) ; une cible PARTENAIRE ne peut pas l'être (alerte seule, journalisée). Conséquence
 * ALERTER : alerte ALERTE, sans blocage ni inscription (alerte sans blocage). `apresExecution` (règles APRÈS) :
 * l'opération est déjà exécutée, une alerte n'est donc jamais BLOCAGE.
 * Toutes les cibles à bannir (et l'identité déclarée) sont verrouillées en une fois, clés triées,
 * avant toute inscription : deux opérations qui bannissent les mêmes cibles dans un ordre différent
 * ne peuvent pas s'interbloquer. L'appelant tient déjà les compteurs de ses cibles (ordre global :
 * compteurs puis verrous consultatifs de liste noire).
 */
export async function creerAlertes(
  tx: Tx,
  transaction: { reference: string; instant: Date; identite: IdentiteNormalisee | null; apresExecution?: boolean },
  mesures: readonly Mesure[],
  logger: Logger,
): Promise<AlerteReponse[]> {
  const { reference, instant, identite, apresExecution = false } = transaction;
  const alertes: AlerteReponse[] = [];
  let identiteInscrite = false;
  const groupes = [...grouper(mesures.filter((m) => m.violee), (m) => `${m.regle.code}|${m.cible.typeCible}|${m.cible.valeur}`).values()];
  const aBannir = groupes.map(laPlusConsommee).filter((m) => m.regle.consequence === 'BANNIR' && m.cible.typeCible !== 'PARTENAIRE');
  if (aBannir.length > 0) {
    await verrouillerCibles(tx, [...aBannir.map(cibleDeMesure), ...(identite ? [cibleIdentite(identite)] : [])]);
  }
  for (const ms of groupes) {
    const m = laPlusConsommee(ms);
    const motif = motifAlerte(m);
    let listeNoire: string | null = null;
    if (m.regle.consequence === 'BANNIR') {
      if (m.cible.typeCible === 'PARTENAIRE') {
        logger.warn(`${m.regle.code} : un partenaire ne peut pas être inscrit en liste noire ; aucune inscription`);
      } else {
        listeNoire = await inscrire(tx, m, motif, instant);
        if (identite && !identiteInscrite) {
          await inscrireIdentite(tx, identite, m, motif, instant);
          identiteInscrite = true;
        }
      }
    }
    const alerte = await tx.alerte.create({
      data: {
        // Après l'exécution (règles APRÈS), rien n'est bloqué : jamais d'alerte BLOCAGE. Le seul cas d'une
        // règle BANNIR sans inscription (cible PARTENAIRE) est refusé par la base (un partenaire
        // n'est jamais inscrit en liste noire : regle_bannir_sans_partenaire) : défense en profondeur.
        consequence: listeNoire ? 'BANNISSEMENT' : m.regle.consequence === 'ALERTER' || apresExecution ? 'ALERTE' : 'BLOCAGE',
        motif,
        transactionRef: reference,
        regleCode: m.regle.code,
        listeNoireNumero: listeNoire,
        dateHeure: instant,
      },
    });
    alertes.push({ numero: alerte.numero, consequence: alerte.consequence, motif, listeNoire });
  }
  return alertes;
}

/**
 * Inscription automatique (liste noire globale) de la cible qui a violé une règle BANNIR, sous
 * verrou de la cible (pris par `creerAlertes`) : si une inscription ACTIVE la couvre déjà (autre
 * règle BANNIR de la même opération, inscription manuelle simultanée), elle est reprise au lieu d'être doublée.
 */
async function inscrire(tx: Tx, m: Mesure, motif: string, instant: Date): Promise<string> {
  const existante = await inscriptionCouvrante(tx, cibleDeMesure(m), ['ACTIVE']);
  if (existante) return existante.numero;
  const inscription = await tx.listeNoire.create({
    data: {
      typeCible: m.cible.typeCible === 'TELEPHONE' ? 'TELEPHONE' : 'AGENCE',
      telephone: m.cible.typeCible === 'TELEPHONE' ? m.cible.valeur : null,
      agenceCode: m.cible.typeCible === 'AGENCE' ? m.cible.valeur : null,
      cause: tronquer(`Règle ${m.regle.code} : bannissement automatique`, 100),
      description: motif,
      origine: 'AUTOMATIQUE',
      dateInscription: instant,
    },
  });
  return inscription.numero;
}

/** Inscription de l'identité déclarée, sous verrou de l'identité et de sa pièce (pris par `creerAlertes`), sans doublon. */
async function inscrireIdentite(tx: Tx, identite: IdentiteNormalisee, m: Mesure, motif: string, instant: Date): Promise<void> {
  const date = dateFrancaise(identite.dateNaissance);
  if (await inscriptionCouvrante(tx, cibleIdentite(identite), ['ACTIVE'])) return;
  await tx.listeNoire.create({
    data: {
      typeCible: 'IDENTITE',
      nom: identite.nom,
      prenoms: identite.prenom,
      dateLieuNaissance: identite.lieuNaissance ? `${date}, ${identite.lieuNaissance}` : date,
      numeroPiece: identite.numeroPiece ?? null,
      cause: tronquer(`Règle ${m.regle.code} : bannissement automatique`, 100),
      description: motif,
      origine: 'AUTOMATIQUE',
      dateInscription: instant,
    },
  });
}

/**
 * Motif d'une alerte (255 caractères au plus) : « [CODE] intitulé — CIBLE valeur — mesure : valeur pour
 * un maximum (ou minimum) de seuil » ; une mesure d'écart ajoute son explication : facteur, moyenne,
 * nombre de transactions réussies et fenêtre du profil (« (300 % de la moyenne 20000, 3 réussies en 30 j) »).
 */
export function motifAlerte(m: Mesure): string {
  const base =
    `[${m.regle.code}] ${m.regle.intitule} — ${m.cible.typeCible} ${m.cible.valeur} — ${LIBELLE_MESURE[m.type]} : ` +
    `${m.valeurMesuree} pour un ${m.type === 'DELAI' ? 'minimum' : 'maximum'} de ${m.seuil}`;
  if (m.type !== 'ECART' || !m.profil || m.profil.nb === 0) return tronquer(base);
  const moyenne = m.profil.somme / BigInt(m.profil.nb);
  return tronquer(`${base} (${m.regle.facteurProfil} % de la moyenne ${moyenne}, ${m.profil.nb} réussies en ${m.regle.fenetreJours} j)`);
}

export function tronquer(texte: string, max = 255): string {
  return texte.length <= max ? texte : `${texte.slice(0, max - 1)}…`;
}

/** Cible de liste noire d'une mesure violée (téléphone ou agence ; jamais un partenaire). */
export function cibleDeMesure(m: Mesure): CibleInscription {
  return m.cible.typeCible === 'TELEPHONE' ? { typeCible: 'TELEPHONE', telephone: m.cible.valeur } : { typeCible: 'AGENCE', agenceCode: m.cible.valeur };
}

export function cibleIdentite(identite: IdentiteNormalisee): CibleInscription {
  return {
    typeCible: 'IDENTITE',
    nom: identite.nom,
    prenoms: identite.prenom,
    date: dateFrancaise(identite.dateNaissance),
    numeroPiece: identite.numeroPiece ?? null,
  };
}

/** Ligne EVALUER d'une règle : la mesure la plus consommée ; VIOLEE si une mesure l'est, NON_APPLICABLE si toutes le sont. */
export function ligneEvaluer(reference: string, regleCode: string, mesures: readonly Mesure[]) {
  const m = laPlusConsommee(mesures);
  return {
    transactionRef: reference,
    regleCode,
    valeurMesuree: m.valeurMesuree,
    seuil: m.seuil,
    taux: m.taux,
    resultat: mesures.some((x) => x.violee)
      ? ('VIOLEE' as const)
      : mesures.every((x) => x.nonApplicable)
        ? ('NON_APPLICABLE' as const)
        : ('CONFORME' as const),
  };
}

export function grouper<T>(elements: readonly T[], cle: (e: T) => string): Map<string, T[]> {
  const groupes = new Map<string, T[]>();
  for (const e of elements) groupes.set(cle(e), [...(groupes.get(cle(e)) ?? []), e]);
  return groupes;
}
