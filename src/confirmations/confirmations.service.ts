import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AccumulationsService } from '../accumulations/accumulations.service.js';
import { Horloge } from '../common/horloge.js';
import { creerAlertes, grouper, ligneEvaluer, type IdentiteNormalisee } from '../evaluations/alertes-regles.js';
import { ciblesDe, reglesApplicables, type ContexteApplicabilite, type RegleChargee } from '../evaluations/niveaux/applicabilite.js';
import { mesurer, type CibleMesuree, type Mesure } from '../evaluations/niveaux/mesures.js';
import type { AlerteReponse } from '../evaluations/reponse.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { Confirmation } from './confirmation.schema.js';

/**
 * Réponse 200 d'une confirmation [validé — 04/12/2026, annexe 4] : dérivée de l'état final (alertes relues dans ALERTE),
 * donc identique au rejeu. `alertes` : alertes des règles APRÈS (vide pour ECHOUEE ou ANNULEE).
 */
export interface ReponseConfirmation {
  reference: string;
  statutOperationnel: Confirmation['statut'];
  reservations: 'CONFIRMEE' | 'LIBEREE';
  alertes: AlerteReponse[];
}

/** Ce qu'il faut pour appliquer les règles APRÈS, lu avant d'entrer dans la section verrouillée. */
interface Preparation {
  reference: string;
  paysCode: string;
  montant: bigint;
  identite: IdentiteNormalisee | null;
  contexte: ContexteApplicabilite;
  regles: RegleChargee[];
}

/**
 * Après l'exécution (AGENTS.md §6 niveau 6, §9, annexe 4) : REUSSIE confirme les cumuls réservés,
 * puis applique les règles APRÈS ; ECHOUEE ou ANNULEE libèrent les cumuls.
 *
 * Protocole (conditions d'usage du module 3) : dans une seule transaction SQL,
 *  1. transition conditionnelle `UPDATE … WHERE statOp = 'EN_ATTENTE' AND verdict = 'AUTORISEE'`
 *     **d'abord** : deux confirmations simultanées se sérialisent sur la ligne de TRANSACTION, et
 *     une seule fait la transition ;
 *  2. puis `confirmer` ou `liberer` (verrous des compteurs, transitions d'ALIMENTER conditionnelles) ;
 *  3. REUSSIE : règles APRÈS (évolution du 04/12/2026), sous les verrous déjà pris par `confirmer`,
 *     sans nouvelle acquisition de verrou de compteur : part confirmée des compteurs de la tranche
 *     de l'évaluation, mesures avec le même moteur, EVALUER, alertes ; BANNIR prend ensuite les
 *     verrous consultatifs de liste noire.
 * `confirmer` recompte une réservation déjà libérée par expiration : sa sûreté repose sur la
 * transition 1, qui interdit de confirmer une transaction déjà ECHOUEE ou ANNULEE.
 * Ordre des verrous : ligne de TRANSACTION, compteurs, verrous consultatifs de liste noire ; aucun
 * autre chemin ne verrouille une TRANSACTION existante après des compteurs (l'évaluation insère sa
 * propre ligne, l'expiration ne touche pas TRANSACTION) : pas d'interblocage.
 * Tout ou rien : une erreur à l'étape 3 annule aussi la confirmation des cumuls (500 / 503, statut
 * EN_ATTENTE, réservations PROVISOIRE) ; la plateforme rejoue la confirmation.
 * Préparation hors verrou : si la transaction n'y était pas encore visible EN_ATTENTE (confirmation
 * envoyée avant la fin de l'évaluation) mais que la transition réussit ensuite, les règles APRÈS n'ont
 * pas été préparées : erreur (500, rien n'est confirmé), jamais une confirmation sans elles.
 */
@Injectable()
export class ConfirmationsService {
  private readonly logger = new Logger(ConfirmationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accumulations: AccumulationsService,
    private readonly horloge: Horloge,
  ) {}

  async confirmer(reference: string, { statut }: Confirmation): Promise<ReponseConfirmation> {
    // Lectures sans besoin de verrou (transaction, agences, règles APRÈS), hors section verrouillée.
    const preparation = statut === 'REUSSIE' ? await this.preparer(reference) : null;

    return this.prisma.enTransaction(async (tx) => {
      const { count } = await tx.transaction.updateMany({
        where: { reference, statutOperationnel: 'EN_ATTENTE', verdict: 'AUTORISEE' },
        data: { statutOperationnel: statut },
      });

      if (count === 0) {
        // Aucune transition : référence inconnue, transaction bloquée, rejeu ou statut contradictoire.
        const t = await tx.transaction.findUnique({ where: { reference }, select: { verdict: true, statutOperationnel: true } });
        if (!t) throw new NotFoundException('Transaction inconnue');
        if (t.verdict === 'BLOQUEE') throw new ConflictException("Une transaction bloquée n'a pas de réservation à confirmer");
        if (t.statutOperationnel === statut) return this.reponse(tx, reference, statut); // même statut rejoué
        throw new ConflictException(`Statut contradictoire : la transaction est déjà ${t.statutOperationnel}`);
      }

      if (statut === 'REUSSIE') {
        if (!preparation) throw new Error('Confirmation REUSSIE d’une transaction encore invisible à la préparation des règles APRÈS : à rejouer');
        await this.accumulations.confirmer(tx, reference);
        if (preparation.regles.length > 0) await this.appliquerReglesApres(tx, preparation);
      } else {
        await this.accumulations.liberer(tx, reference);
      }
      return this.reponse(tx, reference, statut);
    });
  }

  /**
   * Contexte d'une transaction encore à confirmer et ses règles APRÈS applicables (liste vide : aucune) ;
   * null si la transaction n'est pas vue EN_ATTENTE et AUTORISEE (inconnue, déjà traitée, bloquée, ou
   * pas encore validée). La décision finale reste celle de la transition conditionnelle, dans la
   * transaction SQL ; une transition réussie après une préparation null est une erreur (voir plus haut).
   */
  private async preparer(reference: string): Promise<Preparation | null> {
    const t = await this.prisma.transaction.findUnique({
      where: { reference },
      include: { service: true, impliquer: { include: { agence: true } } },
    });
    if (!t || t.verdict !== 'AUTORISEE' || t.statutOperationnel !== 'EN_ATTENTE') return null;
    const agence = (role: 'ORIGINE' | 'DESTINATION') => t.impliquer.find((i) => i.role === role)?.agence ?? null;
    const contexte: ContexteApplicabilite = {
      serviceCode: t.serviceCode,
      typeService: t.service.type,
      numeroOrigine: t.numeroOrigine,
      numeroDestination: t.numeroDestination,
      agences: { origine: agence('ORIGINE'), destination: agence('DESTINATION') },
      partenaireCode: t.partenaireCode,
    };
    const reglesDuPays = await this.prisma.regleAml.findMany({
      where: { paysCode: t.paysCode, statut: 'ACTIF', moment: 'APRES' },
      include: { concerner: true, viser: true, encadrer: true },
    });
    const regles = reglesApplicables(contexte, reglesDuPays, 'APRES');
    return {
      reference,
      paysCode: t.paysCode,
      montant: t.montant,
      identite: t.identite ? (JSON.parse(t.identite) as IdentiteNormalisee) : null,
      contexte,
      regles,
    };
  }

  /**
   * Règles APRÈS d'une transaction réussie, sur les cumuls confirmés uniquement (part confirmée des
   * compteurs de la tranche de l'évaluation, transaction courante comprise). Une règle APRÈS ne bloque
   * jamais (contrainte regle_apres_sans_blocage) : une règle BLOQUER rencontrée malgré tout est une
   * erreur de configuration (500, jamais une confirmation silencieuse). Compteur absent (règle créée
   * après l'évaluation, par exemple une règle PARTENAIRE) : contrôle NON_APPLICABLE.
   */
  private async appliquerReglesApres(tx: Tx, p: Preparation): Promise<void> {
    // Seuls les compteurs visés par les règles (cible, périmètre, période) sont relus.
    const visees = p.regles.flatMap((regle) =>
      regle.periode === null ? [] : ciblesDe(regle, p.contexte).map((c) => ({ typeCible: c.typeCible, valeurCible: c.valeur, perimetre: regle.perimetre, periode: regle.periode! })),
    );
    const compteurs = await this.accumulations.partsConfirmees(tx, p.reference, visees);
    const instant = this.horloge.maintenant();
    const mesures: Mesure[] = [];
    for (const regle of p.regles) {
      if (regle.consequence === 'BLOQUER') throw new Error(`${regle.code} : règle APRES de conséquence BLOQUER (configuration interdite)`);
      if (regle.periode === null) throw new Error(`${regle.code} : règle APRES sans période`);
      for (const cible of ciblesDe(regle, p.contexte)) {
        const c = compteurs.find(
          (k) => k.typeCible === cible.typeCible && k.valeurCible === cible.valeur && k.perimetre === regle.perimetre && k.periode === regle.periode,
        );
        if (!c) {
          mesures.push(...nonApplicables(regle, cible));
          continue;
        }
        // La part confirmée comprend déjà cette transaction ; le moteur l'ajoute lui-même à la
        // valeur mesurée (nombre + 1, cumul + montant) : on lui passe donc le confirmé sans elle.
        const sansElle = { nbTransactions: c.nbTransactions - 1, cumul: c.cumul - p.montant };
        if (sansElle.nbTransactions < 0 || sansElle.cumul < 0n) throw new Error(`${regle.code} : part confirmée incohérente`);
        mesures.push(...mesurer(regle, cible, { montant: p.montant, instant, compteur: sansElle, serie: null, derniereOperation: null, profil: null }));
      }
    }
    const evaluer = [...grouper(mesures, (m) => m.regle.code)].map(([regleCode, ms]) => ligneEvaluer(p.reference, regleCode, ms));
    if (evaluer.length > 0) await tx.evaluer.createMany({ data: evaluer });
    await creerAlertes(tx, { reference: p.reference, instant, identite: p.identite, apresExecution: true }, mesures, this.logger);
  }

  /** Réponse dérivée de l'état final : même lecture pour la première réponse et pour le rejeu. */
  private async reponse(tx: Tx, reference: string, statut: Confirmation['statut']): Promise<ReponseConfirmation> {
    const alertes =
      statut !== 'REUSSIE'
        ? []
        : await tx.alerte.findMany({
            where: { transactionRef: reference, regle: { moment: 'APRES' } },
            orderBy: [{ dateHeure: 'asc' }, { numero: 'asc' }],
          });
    return {
      reference,
      statutOperationnel: statut,
      reservations: statut === 'REUSSIE' ? 'CONFIRMEE' : 'LIBEREE',
      alertes: alertes.map((a) => ({ numero: a.numero, consequence: a.consequence, motif: a.motif, listeNoire: a.listeNoireNumero })),
    };
  }
}

/** Mesures non applicables d'une règle APRÈS dont le compteur n'existe pas (nombre et/ou cumul). */
function nonApplicables(regle: RegleChargee, cible: CibleMesuree): Mesure[] {
  const types = [...(regle.nbMax !== null ? (['NOMBRE'] as const) : []), ...(regle.cumulMax !== null ? (['CUMUL'] as const) : [])];
  return types.map((type) => ({ regle, cible, type, valeurMesuree: null, seuil: null, taux: null, violee: false, nonApplicable: true }));
}
