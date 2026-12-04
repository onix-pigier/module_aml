import { ConflictException, Injectable, Logger, NotFoundException, type OnApplicationBootstrap, UnprocessableEntityException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Agence, ListeNoire, TypeCible, TypeService } from '../generated/prisma/client.js';
import { AccumulationsService, type Compteur } from '../accumulations/accumulations.service.js';
import { clesCompteurs, type CibleCompteur } from '../accumulations/compteurs.js';
import { cleTranche } from '../accumulations/tranche.js';
import { Horloge } from '../common/horloge.js';
import { dateFrancaise, normaliserNom, normaliserPiece } from '../common/identite.js';
import { versNombre } from '../common/taux.js';
import { normaliserTelephone } from '../common/telephone.js';
import { inscriptionCouvrante, verrouillerCibles, type CibleInscription } from '../liste-noire/inscriptions.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { anomaliesDeRegles } from './configuration.js';
import type { DemandeEvaluation } from './demande.schema.js';
import { empreinteDemande } from './empreinte.js';
import { decider, laPlusConsommee, ordreRegles, type Decision } from './niveaux/decision.js';
import { mesurer, type CibleMesuree, type Mesure, type Profil, type RegleMesurable } from './niveaux/mesures.js';
import type { AlerteReponse, ControleReponse, CumulReponse, ReponseEvaluation } from './reponse.js';

/** Demande vérifiée au niveau 1 : données normalisées et référentiel chargé. */
interface ContexteEvaluation {
  demande: DemandeEvaluation;
  empreinte: string;
  paysCode: string;
  devise: string;
  serviceCode: string;
  typeService: TypeService;
  montant: bigint;
  numeroOrigine: string | null;
  numeroDestination: string | null;
  agences: { origine: Agence | null; destination: Agence | null };
  partenaireCode: string | null;
  identite: IdentiteNormalisee | null;
}

interface IdentiteNormalisee {
  nom: string;
  prenom: string;
  dateNaissance: string; // AAAA-MM-JJ
  lieuNaissance?: string;
  numeroPiece?: string;
}

interface PartieListee {
  inscription: ListeNoire;
  partie: string; // « TELEPHONE +225… », « AGENCE AG_… », « IDENTITE NOM PRENOM »
}

type RegleChargee = RegleMesurable & {
  facteurProfil: number | null;
  fenetreJours: number | null;
  historiqueMin: number | null;
  moment: 'AVANT' | 'APRES';
  viser: { agenceCode: string }[];
  encadrer: { partenaireCode: string }[];
  concerner: { serviceCode: string }[];
};
type RegleListeNoire = { code: string; famille: string; intitule: string };

const LONGUEUR_TELEPHONE = 15;

const NATURES_PAR_TYPE: Record<TypeService, readonly string[]> = {
  PAYIN: ['CASHOUT', 'PAIEMENT_MARCHAND'],
  PAYOUT: ['CASHIN'],
};

const LIBELLE_MESURE: Record<Mesure['type'], string> = {
  MONTANT: 'Montant par transaction',
  NOMBRE: 'Nombre de transactions',
  CUMUL: 'Montant cumulé',
  SERIE: 'Série de montants identiques',
  DELAI: 'Délai depuis la transaction précédente (s)',
  ECART: 'Montant comparé au profil habituel',
};

/** Annulation volontaire d'une simulation : la transaction SQL est annulée, la réponse est rendue. */
class AnnulationSimulation extends Error {
  constructor(readonly reponse: ReponseEvaluation) {
    super('simulation');
  }
}

/**
 * Pipeline d'évaluation en 5 niveaux (AGENTS.md §6) :
 *  1. réception et vérification (400 par le schéma, 409 idempotence, 422 données métier) ;
 *  2. contrôle des parties en liste noire (lu hors verrou) ;
 *  3. application des règles : compteurs verrouillés, mesures sous le verrou ;
 *  4. décision ;
 *  5. alertes, inscription automatique (BANNIR), journal (TRANSACTION, EVALUER), réservation.
 * Une erreur technique remonte (500 / 503) : jamais d'autorisation implicite.
 */
@Injectable()
export class EvaluationsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(EvaluationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly horloge: Horloge,
    private readonly accumulations: AccumulationsService,
  ) {}

  /**
   * Configuration (écart assumé : alerte rattachée à une règle au niveau physique, AGENTS.md §5) : toute alerte porte
   * une règle, donc tout pays actif doit avoir sa règle technique de liste noire, sinon une
   * partie listée de ce pays produit une erreur 500 au lieu d'un verdict (`bloquerPartiesListees`,
   * jamais d'autorisation). Signalé au démarrage en erreur, pays par pays, sans empêcher le
   * démarrage : un pays mal configuré ne doit pas rendre les autres pays indisponibles.
   */
  async onApplicationBootstrap(): Promise<void> {
    const incomplets = await this.prisma.pays.findMany({
      where: { statut: 'ACTIF', regles: { none: CRITERE_REGLE_LISTE_NOIRE } },
      select: { code: true },
      orderBy: { code: 'asc' },
    });
    if (incomplets.length > 0) {
      const codes = incomplets.map((p) => p.code);
      this.logger.error(
        `Pays actifs sans règle technique de liste noire (alerte rattachée à une règle au niveau physique) : ${codes.join(', ')}. Une partie listée de ces pays produira ` +
          `une erreur 500 sans verdict. Créer une règle active sans cible dont le code commence par R_LISTE_NOIRE ` +
          `(ex. R_LISTE_NOIRE_${codes[0]}) : voir docs/ajouter-un-pays.md`,
      );
    }
    // Règles APRÈS et règles d'écart : mêmes vérifications que les contraintes SQL de REGLE_AML.
    // Une règle fautive est signalée, sans empêcher le démarrage des autres pays.
    const anomalies = anomaliesDeRegles(await this.prisma.regleAml.findMany({ orderBy: { code: 'asc' } }));
    for (const anomalie of anomalies) this.logger.error(`Règle mal configurée : ${anomalie}`);
  }

  evaluer(demande: DemandeEvaluation): Promise<ReponseEvaluation> {
    return this.executer(demande, false);
  }

  /** Même contrôle, rien n'est enregistré : ni transaction, ni cumul, ni alerte (BF8). */
  simuler(demande: DemandeEvaluation): Promise<ReponseEvaluation> {
    return this.executer(demande, true);
  }

  /** Réponse 200 figée d'une évaluation (GET /aml/v1/transactions/{reference}). */
  async rejouer(reference: string): Promise<ReponseEvaluation> {
    const t = await this.prisma.transaction.findUnique({ where: { reference }, select: { reponse: true } });
    if (!t) throw new NotFoundException('Transaction inconnue');
    return t.reponse as unknown as ReponseEvaluation;
  }

  // ---------------------------------------------------------------------------

  private async executer(demande: DemandeEvaluation, simulation: boolean): Promise<ReponseEvaluation> {
    const empreinte = empreinteDemande(demande);
    if (!simulation) {
      const rejeu = await this.rejeuOuConflit(this.prisma, demande, empreinte);
      if (rejeu) return rejeu;
    }

    // Niveau 1 (hors verrou) : 422 sans rien enregistrer.
    const ctx = await this.verifier(demande, empreinte);
    const instant = this.horloge.maintenant();
    // Niveau 2 et chargement des règles (hors verrou, AGENTS.md §12 « conditions d'usage ») ; la
    // liste noire est relue sous le verrou des compteurs avant toute mesure (appliquerRegles).
    const [listees, reglesDuPays, regleListeNoire] = await Promise.all([
      this.partiesListees(this.prisma, ctx),
      this.reglesDuPays(ctx.paysCode),
      this.regleListeNoire(ctx.paysCode),
    ]);
    const references = simulation ? referencesDeSimulation() : { reference: demande.reference, cle: demande.cleIdempotence };

    try {
      // Dans la transaction, uniquement `tx` : une requête sur `this.prisma` réclamerait une seconde
      // connexion pendant que la première attend un verrou (épuisement du pool, AGENTS.md §12).
      return await this.prisma.enTransaction(async (tx) => {
        const reponse =
          listees.length > 0
            ? await this.bloquerPartiesListees(tx, ctx, references, instant, listees, regleListeNoire)
            : await this.appliquerRegles(tx, ctx, references, instant, reglesDuPays, regleListeNoire);
        if (simulation) throw new AnnulationSimulation({ ...reponse, reference: demande.reference, alertes: [] });
        return reponse;
      });
    } catch (erreur) {
      if (erreur instanceof AnnulationSimulation) return erreur.reponse;
      if (!simulation && (erreur as { code?: string }).code === 'P2002') {
        // Envoi concurrent de la même demande : une seule évaluation, l'autre rejoue ou reçoit 409.
        const rejeu = await this.rejeuOuConflit(this.prisma, demande, empreinte);
        if (rejeu) return rejeu;
        throw new ConflictException("Conflit d'idempotence");
      }
      throw erreur;
    }
  }

  /** Même clé + même contenu = même réponse ; même clé + contenu différent, ou référence déjà prise = 409. */
  private async rejeuOuConflit(
    client: Tx | PrismaService,
    demande: DemandeEvaluation,
    empreinte: string,
  ): Promise<ReponseEvaluation | null> {
    // Une seule requête : la clé (rejeu ou conflit) ou la référence (conflit).
    const existantes = await client.transaction.findMany({
      where: { OR: [{ cleIdempotence: demande.cleIdempotence }, { reference: demande.reference }] },
      select: { cleIdempotence: true, empreinte: true, reponse: true },
    });
    const memeCle = existantes.find((t) => t.cleIdempotence === demande.cleIdempotence);
    if (memeCle) {
      if (memeCle.empreinte === empreinte) return memeCle.reponse as unknown as ReponseEvaluation;
      throw new ConflictException("Clé d'idempotence déjà utilisée avec un contenu différent");
    }
    if (existantes.length > 0) throw new ConflictException("Référence déjà évaluée avec une autre clé d'idempotence");
    return null;
  }

  // --- Niveau 1 ----------------------------------------------------------------

  private async verifier(demande: DemandeEvaluation, empreinte: string): Promise<ContexteEvaluation> {
    const invalide = (message: string) => new UnprocessableEntityException(message);

    // Lectures du référentiel en parallèle (hors verrou).
    const [pays, service, agenceOrigine, agenceDestination] = await Promise.all([
      this.prisma.pays.findUnique({ where: { code: demande.paysCode } }),
      this.prisma.service.findUnique({ where: { code: demande.serviceCode } }),
      demande.agenceOrigine === undefined ? null : this.prisma.agence.findUnique({ where: { code: demande.agenceOrigine } }),
      demande.agenceDestination === undefined ? null : this.prisma.agence.findUnique({ where: { code: demande.agenceDestination } }),
    ]);
    if (!pays || pays.statut !== 'ACTIF') throw invalide('Pays inconnu ou inactif');
    if (demande.devise !== undefined && demande.devise !== pays.devise) {
      throw invalide(`Devise incohérente : les transactions de ce pays sont déclarées en ${pays.devise}`);
    }

    if (!service || service.statut !== 'ACTIF') throw invalide('Service inconnu ou inactif');
    if (!NATURES_PAR_TYPE[service.type].includes(demande.natureOperation)) {
      throw invalide(`Nature ${demande.natureOperation} incompatible avec un service ${service.type}`);
    }

    const telephone = (saisie: string | undefined, role: string) => {
      if (saisie === undefined) return null;
      const e164 = normaliserTelephone(saisie, pays.code);
      // E.164 admet 15 chiffres (16 caractères) ; le MLD stocke 15 caractères (numOrig, valCib, tel_LN).
      if (!e164 || e164.length > LONGUEUR_TELEPHONE) throw invalide(`Numéro de ${role} invalide`);
      return e164;
    };
    const numeroOrigine = telephone(demande.numeroOrigine, 'origine');
    const numeroDestination = telephone(demande.numeroDestination, 'destination');

    const agence = (code: string | undefined, a: Agence | null) => {
      if (code === undefined) return null;
      if (!a || a.statut !== 'ACTIF') throw invalide(`Agence ${code} inconnue ou inactive`);
      return a;
    };
    const agences = { origine: agence(demande.agenceOrigine, agenceOrigine), destination: agence(demande.agenceDestination, agenceDestination) };

    if (!numeroOrigine && !numeroDestination && !agences.origine && !agences.destination) {
      throw invalide('Au moins un numéro ou une agence est requis');
    }

    // Partenaire (BENEFICIER, APPARTENIR ; AGENTS.md §12 choix 22) : celui de l'agence d'origine, sinon de
    // destination ; l'origine l'emporte si les deux diffèrent. Fourni, il doit être celui-là.
    const partenaireDeduit = agences.origine?.partenaireCode ?? agences.destination?.partenaireCode ?? null;
    if (demande.partenaireCode !== undefined && partenaireDeduit !== null && demande.partenaireCode !== partenaireDeduit) {
      throw invalide("Le partenaire ne correspond pas à l'agence");
    }
    const partenaireCode = partenaireDeduit ?? demande.partenaireCode ?? null;
    // Le partenaire retenu et celui de chaque agence présente doivent exister et être actifs.
    const partenairesAControler = uniques([partenaireCode, agences.origine?.partenaireCode, agences.destination?.partenaireCode]);
    if (partenairesAControler.length > 0) {
      const actifs = await this.prisma.partenaireReseau.findMany({ where: { code: { in: partenairesAControler }, statut: 'ACTIF' }, select: { code: true } });
      if (actifs.length !== partenairesAControler.length) throw invalide('Partenaire inconnu ou inactif');
    }

    let identite: IdentiteNormalisee | null = null;
    if (demande.identiteDeclaree) {
      const { nom, prenom, dateNaissance, lieuNaissance, numeroPiece } = demande.identiteDeclaree;
      identite = {
        nom: normaliserNom(nom),
        prenom: normaliserNom(prenom),
        dateNaissance,
        lieuNaissance,
        numeroPiece: numeroPiece === undefined ? undefined : normaliserPiece(numeroPiece),
      };
      if (!identite.nom || !identite.prenom) throw invalide('Identité déclarée : nom et prénom doivent contenir des lettres');
      // La décomposition NFKD peut allonger un nom (ligatures) : bornes du MLD (nom_LN 50, pren_LN 50).
      if (identite.nom.length > 50 || identite.prenom.length > 50) throw invalide('Identité déclarée : nom ou prénom trop long');
      if (identite.numeroPiece === '') throw invalide('Identité déclarée : numéro de pièce sans lettre ni chiffre');
    }

    return {
      demande,
      empreinte,
      paysCode: pays.code,
      devise: pays.devise,
      serviceCode: service.code,
      typeService: service.type,
      montant: BigInt(demande.montant),
      numeroOrigine,
      numeroDestination,
      agences,
      partenaireCode,
      identite,
    };
  }

  // --- Niveau 2 ----------------------------------------------------------------

  /**
   * Parties inscrites en liste noire, des deux côtés (BF3) : téléphones, agences, identité
   * (nom + prénom + date de naissance normalisés, ou numéro de pièce). Une inscription dont la
   * levée est seulement demandée reste active. La liste noire est globale : tous les services.
   */
  private async partiesListees(client: Tx | PrismaService, ctx: ContexteEvaluation): Promise<PartieListee[]> {
    const telephones = uniques([ctx.numeroOrigine, ctx.numeroDestination]);
    const agences = uniques([ctx.agences.origine?.code ?? null, ctx.agences.destination?.code ?? null]);
    const criteres: object[] = [];
    if (telephones.length) criteres.push({ typeCible: 'TELEPHONE', telephone: { in: telephones } });
    if (agences.length) criteres.push({ typeCible: 'AGENCE', agenceCode: { in: agences } });
    if (ctx.identite) {
      criteres.push({
        typeCible: 'IDENTITE',
        nom: ctx.identite.nom,
        prenoms: ctx.identite.prenom,
        dateLieuNaissance: { startsWith: dateFrancaise(ctx.identite.dateNaissance) },
      });
      if (ctx.identite.numeroPiece) criteres.push({ typeCible: 'IDENTITE', numeroPiece: ctx.identite.numeroPiece });
    }
    const inscriptions = await client.listeNoire.findMany({
      where: {
        statut: { in: ['ACTIVE', 'LEVEE_DEMANDEE'] },
        OR: criteres,
      },
      orderBy: { numero: 'asc' },
    });
    return inscriptions.map((inscription) => ({
      inscription,
      partie:
        inscription.typeCible === 'TELEPHONE'
          ? `TELEPHONE ${inscription.telephone}`
          : inscription.typeCible === 'AGENCE'
            ? `AGENCE ${inscription.agenceCode}`
            : `IDENTITE ${inscription.nom} ${inscription.prenoms}`,
    }));
  }

  /** Partie listée : BLOQUÉE sans exécuter les niveaux 3 et 4, mais avec alertes et journal (§6). */
  private async bloquerPartiesListees(
    tx: Tx,
    ctx: ContexteEvaluation,
    refs: { reference: string; cle: string },
    instant: Date,
    listees: PartieListee[],
    regle: RegleListeNoire | null,
  ): Promise<ReponseEvaluation> {
    // Configuration incomplète : erreur (500), jamais d'autorisation.
    if (!regle) throw new Error(`règle technique de liste noire absente pour ${ctx.paysCode} (alerte rattachée à une règle au niveau physique)`);

    const decision = decider([], true);
    await this.creerTransaction(tx, ctx, refs, instant, decision);
    await tx.evaluer.create({
      data: { transactionRef: refs.reference, regleCode: regle.code, valeurMesuree: null, seuil: null, taux: null, resultat: 'VIOLEE' },
    });
    const controle: ControleReponse = {
      regle: regle.code,
      famille: regle.famille,
      intitule: regle.intitule,
      resultat: 'VIOLEE',
      valeurMesuree: null,
      seuil: null,
      taux: null,
    };
    const alertes: AlerteReponse[] = [];
    for (const { inscription, partie } of listees) {
      const motif = tronquer(`[${regle.code}] ${regle.intitule} — ${partie} — inscription ${inscription.numero} : ${inscription.cause}`);
      const alerte = await tx.alerte.create({
        data: { consequence: 'BLOCAGE', motif, transactionRef: refs.reference, regleCode: regle.code, listeNoireNumero: inscription.numero, dateHeure: instant },
      });
      alertes.push({ numero: alerte.numero, consequence: 'BLOCAGE', motif, listeNoire: inscription.numero });
    }
    // Un seul contrôle R_LISTE_NOIRE, quel que soit le nombre d'inscriptions (une alerte par inscription).
    return this.finaliser(tx, ctx, refs, decision, [controle], alertes, []);
  }

  // --- Niveaux 3, 4 et 5 ---------------------------------------------------------

  private async appliquerRegles(
    tx: Tx,
    ctx: ContexteEvaluation,
    refs: { reference: string; cle: string },
    instant: Date,
    reglesDuPays: RegleChargee[],
    regleListeNoire: RegleListeNoire | null,
  ): Promise<ReponseEvaluation> {
    const regles = this.reglesApplicables(ctx, reglesDuPays);

    // Compteurs tenus (AGENTS.md §12) : téléphones et agences présents ; partenaire seulement si une
    // règle PARTENAIRE est active dans le pays. Une seule acquisition de verrous par transaction.
    const cibles: CibleCompteur[] = [
      ...uniques([ctx.numeroOrigine, ctx.numeroDestination]).map((v) => ({ typeCible: 'TELEPHONE' as const, valeurCible: v })),
      ...uniques([ctx.agences.origine?.code ?? null, ctx.agences.destination?.code ?? null]).map((v) => ({ typeCible: 'AGENCE' as const, valeurCible: v })),
      ...(ctx.partenaireCode && reglesDuPays.some((r) => r.cible === 'PARTENAIRE')
        ? [{ typeCible: 'PARTENAIRE' as const, valeurCible: ctx.partenaireCode }]
        : []),
    ];
    const compteurs = await this.accumulations.verrouiller(tx, clesCompteurs(ctx.paysCode, ctx.typeService, cibles, instant));

    // Idempotence revérifiée sous le verrou : un renvoi concurrent identique est sérialisé ici.
    if (refs.cle === ctx.demande.cleIdempotence) {
      const rejeu = await this.rejeuOuConflit(tx, ctx.demande, ctx.empreinte);
      if (rejeu) return rejeu;
    }

    // Liste noire relue sous le verrou (revue du module 4, M2) : une inscription validée pendant
    // notre attente par une évaluation concurrente du même téléphone ou de la même agence (BANNIR)
    // est vue ici, en READ COMMITTED. Limite : l'identité seule n'a pas de compteur, donc pas de verrou.
    const listeesSousVerrou = await this.partiesListees(tx, ctx);
    if (listeesSousVerrou.length > 0) {
      return this.bloquerPartiesListees(tx, ctx, refs, instant, listeesSousVerrou, regleListeNoire);
    }

    const parCle = new Map(compteurs.map((c) => [cleTexte(c.typeCible, c.valeurCible, c.perimetre, c.periode, c.tranche), c]));
    const mesures: Mesure[] = [];
    for (const regle of regles) {
      for (const cible of this.ciblesDe(regle, ctx)) {
        let compteur: Compteur | null = null;
        let serie: number | null = null;
        let derniere: Date | null = null;
        let profil: Profil | null = null;
        if (regle.nbMax !== null || regle.cumulMax !== null || regle.serieMax !== null) {
          if (regle.periode === null) throw new Error(`${regle.code} : plafond par période sans période`);
          compteur = parCle.get(cleTexte(cible.typeCible, cible.valeur, regle.perimetre, regle.periode, cleTranche(regle.periode, instant))) ?? null;
          // Message sans la valeur de la cible : il finit dans le journal (pas de numéro de téléphone).
          if (!compteur) throw new Error(`${regle.code} : compteur non verrouillé pour une cible ${cible.typeCible}`);
          if (regle.serieMax !== null) serie = await this.accumulations.serie(tx, compteur.numero, ctx.montant);
        }
        if (regle.delaiSecondes !== null) {
          if (cible.typeCible !== 'TELEPHONE') throw new Error(`${regle.code} : délai minimal défini seulement pour un téléphone`);
          derniere = await this.accumulations.derniereOperation(tx, ctx.paysCode, cible.valeur);
        }
        if (regle.facteurProfil !== null) {
          // Règle d'écart : profil du numéro sur la fenêtre glissante qui précède l'instant d'évaluation,
          // lu sous le verrou de ses compteurs (cohérent avec les confirmations du même numéro).
          if (cible.typeCible !== 'TELEPHONE') throw new Error(`${regle.code} : écart au profil défini seulement pour un téléphone`);
          if (regle.fenetreJours === null) throw new Error(`${regle.code} : règle d'écart sans fenêtre`);
          const debut = new Date(instant.getTime() - regle.fenetreJours * 86_400_000);
          profil = await this.accumulations.profil(tx, ctx.paysCode, cible.valeur, regle.perimetre, debut, instant);
        }
        mesures.push(...mesurer(regle, cible, { montant: ctx.montant, instant, compteur, serie, derniereOperation: derniere, profil }));
      }
    }

    const decision = decider(mesures, false);
    await this.creerTransaction(tx, ctx, refs, instant, decision);

    // Journal : une ligne EVALUER par règle (mesure la plus consommée).
    const evaluer = [...grouper(mesures, (m) => m.regle.code)].map(([regleCode, ms]) => {
      const m = laPlusConsommee(ms);
      return {
        transactionRef: refs.reference,
        regleCode,
        valeurMesuree: m.valeurMesuree,
        seuil: m.seuil,
        taux: m.taux,
        resultat: ms.some((x) => x.violee) ? ('VIOLEE' as const) : ms.every((x) => x.nonApplicable) ? ('NON_APPLICABLE' as const) : ('CONFORME' as const),
      };
    });
    if (evaluer.length > 0) await tx.evaluer.createMany({ data: evaluer });

    const alertes = await this.alerter(tx, ctx, refs.reference, instant, mesures);

    let cumuls: CumulReponse[] = [];
    if (decision.verdict === 'AUTORISEE') {
      await this.accumulations.reserver(tx, refs.reference, compteurs, ctx.montant, ctx.typeService);
      const signe = ctx.typeService === 'PAYIN' ? 1n : -1n;
      cumuls = compteurs.map((c) => ({
        cible: `${c.typeCible} ${c.valeurCible}`,
        perimetre: c.perimetre,
        tranche: `${c.periode} ${c.tranche}`,
        reservation: 'PROVISOIRE',
        nbTransactions: c.nbTransactions + 1,
        montantCumule: versNombre(c.cumul + ctx.montant),
        soldeCalcule: versNombre(c.solde + signe * ctx.montant),
      }));
    }

    return this.finaliser(tx, ctx, refs, decision, mesures.map(controleDe), alertes, cumuls);
  }

  /**
   * Niveau 5 : une alerte par règle violée et par cible (§6). Conséquence BANNIR : la cible est
   * inscrite en liste noire (TELEPHONE ou AGENCE), plus l'identité déclarée si elle est fournie (§12).
   * Conséquence ALERTER : alerte ALERTE, sans blocage ni inscription (RG 17 modifiée).
   */
  private async alerter(tx: Tx, ctx: ContexteEvaluation, reference: string, instant: Date, mesures: Mesure[]): Promise<AlerteReponse[]> {
    const alertes: AlerteReponse[] = [];
    let identiteInscrite = false;
    const groupes = [...grouper(mesures.filter((m) => m.violee), (m) => `${m.regle.code}|${m.cible.typeCible}|${m.cible.valeur}`).values()];
    // Toutes les cibles à bannir (et l'identité déclarée) sont verrouillées en une fois, clés triées,
    // avant toute inscription : deux évaluations (de pays différents, donc sans compteur commun) qui
    // bannissent les mêmes cibles dans un ordre différent ne peuvent pas s'interbloquer.
    const aBannir = groupes.map(laPlusConsommee).filter((m) => m.regle.consequence === 'BANNIR' && m.cible.typeCible !== 'PARTENAIRE');
    if (aBannir.length > 0) {
      await verrouillerCibles(tx, [...aBannir.map(cibleDeMesure), ...(ctx.identite ? [cibleIdentite(ctx.identite)] : [])]);
    }
    for (const ms of groupes) {
      const m = laPlusConsommee(ms);
      const motif = motifAlerte(m);
      let listeNoire: string | null = null;
      if (m.regle.consequence === 'BANNIR') {
        if (m.cible.typeCible === 'PARTENAIRE') {
          this.logger.warn(`${m.regle.code} : un partenaire ne peut pas être inscrit en liste noire ; blocage seul`);
        } else {
          listeNoire = await this.inscrire(tx, ctx, m, motif, instant);
          if (ctx.identite && !identiteInscrite) {
            await this.inscrireIdentite(tx, ctx.identite, m, motif, instant);
            identiteInscrite = true;
          }
        }
      }
      const alerte = await tx.alerte.create({
        data: {
          consequence: listeNoire ? 'BANNISSEMENT' : m.regle.consequence === 'ALERTER' ? 'ALERTE' : 'BLOCAGE',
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
   * verrou de la cible (pris par `alerter`) : si une inscription en vigueur la couvre déjà (autre règle BANNIR de la même
   * évaluation, inscription manuelle simultanée), elle est reprise au lieu d'être doublée.
   */
  private async inscrire(tx: Tx, ctx: ContexteEvaluation, m: Mesure, motif: string, instant: Date): Promise<string> {
    // Verrou de la cible déjà pris par `alerter`.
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

  /** Inscription de l'identité déclarée, sous verrou de l'identité et de sa pièce (pris par `alerter`), sans doublon. */
  private async inscrireIdentite(tx: Tx, identite: IdentiteNormalisee, m: Mesure, motif: string, instant: Date): Promise<void> {
    const date = dateFrancaise(identite.dateNaissance);
    // Verrou de l'identité déjà pris par `alerter`.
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

  // --- Règles ------------------------------------------------------------------

  /** Règles actives du pays, tous moments (les compteurs PARTENAIRE en dépendent, §12) ; seules les règles AVANT sont appliquées. */
  private reglesDuPays(paysCode: string) {
    return this.prisma.regleAml.findMany({
      where: { paysCode, statut: 'ACTIF' },
      include: { concerner: true, viser: true, encadrer: true },
    });
  }

  /** Règle technique d'alerte sur partie listée (alerte rattachée à une règle au niveau physique) : règle active du pays, sans cible, code préfixé. */
  private regleListeNoire(paysCode: string) {
    return this.prisma.regleAml.findFirst({
      where: { paysCode, ...CRITERE_REGLE_LISTE_NOIRE },
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Règles applicables (BF4, Annexe A : jamais hors contexte) : service concerné (CONCERNER),
   * périmètre compatible, agence visée (VISER : aucune ligne = toutes), partenaire encadré
   * (ENCADRER : aucune ligne = tous). Les règles techniques sans mesure (liste noire) sont exclues.
   * Ordre : réglementaires puis internes, puis par code.
   */
  private reglesApplicables(ctx: ContexteEvaluation, regles: RegleChargee[]): RegleChargee[] {
    const agences = uniques([ctx.agences.origine?.code ?? null, ctx.agences.destination?.code ?? null]);
    return regles
      .filter((r) => r.moment === 'AVANT') // règles APRÈS : modélisées, non appliquées en V1
      .filter((r) => r.nbMax !== null || r.cumulMax !== null || r.montantMax !== null || r.serieMax !== null || r.delaiSecondes !== null || r.facteurProfil !== null)
      .filter((r) => r.concerner.some((c) => c.serviceCode === ctx.serviceCode))
      .filter((r) => r.perimetre === 'TOUS' || r.perimetre === ctx.typeService)
      .filter((r) => r.viser.length === 0 || r.viser.some((v) => agences.includes(v.agenceCode)))
      .filter((r) => r.encadrer.length === 0 || (ctx.partenaireCode !== null && r.encadrer.some((e) => e.partenaireCode === ctx.partenaireCode)))
      .map((r) => {
        if (r.cible === null) throw new Error(`${r.code} : règle à mesure sans cible`);
        return r;
      })
      .sort(ordreRegles);
  }

  private ciblesDe(regle: RegleChargee, ctx: ContexteEvaluation): CibleMesuree[] {
    const avec = (typeCible: TypeCible, valeurs: (string | null)[]) => uniques(valeurs).map((valeur) => ({ typeCible, valeur }));
    switch (regle.cible) {
      case 'TELEPHONE':
        return avec('TELEPHONE', [ctx.numeroOrigine, ctx.numeroDestination]);
      case 'AGENCE': {
        // Seules les agences visées (VISER) et rattachées à un partenaire encadré (ENCADRER) sont
        // mesurées : une agence non visée présente dans la même transaction ne l'est pas (revue M1).
        const agences = [ctx.agences.origine, ctx.agences.destination]
          .filter((a): a is Agence => a !== null)
          .filter((a) => regle.viser.length === 0 || regle.viser.some((v) => v.agenceCode === a.code))
          .filter((a) => regle.encadrer.length === 0 || regle.encadrer.some((e) => e.partenaireCode === a.partenaireCode));
        return avec('AGENCE', agences.map((a) => a.code));
      }
      case 'PARTENAIRE':
        return avec('PARTENAIRE', [ctx.partenaireCode]);
      default:
        return [];
    }
  }

  // --- Écritures communes -------------------------------------------------------

  private async creerTransaction(tx: Tx, ctx: ContexteEvaluation, refs: { reference: string; cle: string }, instant: Date, decision: Decision) {
    await tx.transaction.create({
      data: {
        reference: refs.reference,
        nature: ctx.demande.natureOperation,
        montant: ctx.montant,
        dateHeure: new Date(ctx.demande.dateHeure),
        numeroOrigine: ctx.numeroOrigine,
        numeroDestination: ctx.numeroDestination,
        identite: ctx.identite ? JSON.stringify(ctx.identite) : null,
        verdict: decision.verdict,
        score: decision.score,
        serviceCode: ctx.serviceCode,
        partenaireCode: ctx.partenaireCode,
        paysCode: ctx.paysCode,
        cleIdempotence: refs.cle,
        empreinte: ctx.empreinte,
        dateEvaluation: instant, // heure du module, jamais now() de la base
        reponse: {},
      },
    });
    // IMPLIQUER : au plus une agence d'origine et une de destination ; clé (transaction, agence).
    const impliquer: { transactionRef: string; agenceCode: string; role: 'ORIGINE' | 'DESTINATION' }[] = [];
    if (ctx.agences.origine) impliquer.push({ transactionRef: refs.reference, agenceCode: ctx.agences.origine.code, role: 'ORIGINE' });
    if (ctx.agences.destination && ctx.agences.destination.code !== ctx.agences.origine?.code) {
      impliquer.push({ transactionRef: refs.reference, agenceCode: ctx.agences.destination.code, role: 'DESTINATION' });
    }
    if (impliquer.length) await tx.impliquer.createMany({ data: impliquer });
  }

  /** Construit la réponse 200 et la fige dans reponse_Trans (rejouée à l'identique). */
  private async finaliser(
    tx: Tx,
    ctx: ContexteEvaluation,
    refs: { reference: string },
    decision: Decision,
    controles: ControleReponse[],
    alertes: AlerteReponse[],
    cumuls: CumulReponse[],
  ): Promise<ReponseEvaluation> {
    const reponse: ReponseEvaluation = {
      reference: ctx.demande.reference,
      pays: ctx.paysCode,
      montant: versNombre(ctx.montant),
      devise: ctx.devise,
      verdict: decision.verdict,
      score: decision.score,
      niveau: decision.niveau,
      signalee: decision.signalee,
      statutOperationnel: 'EN_ATTENTE',
      motifs: controles.filter((c) => c.resultat === 'VIOLEE'),
      controles,
      alertes,
      cumuls,
    };
    await tx.transaction.update({ where: { reference: refs.reference }, data: { reponse: reponse as object } });
    return reponse;
  }
}

// -----------------------------------------------------------------------------

function controleDe(m: Mesure): ControleReponse {
  return {
    regle: m.regle.code,
    famille: m.regle.famille,
    intitule: m.regle.intitule,
    resultat: m.violee ? 'VIOLEE' : m.nonApplicable ? 'NON_APPLICABLE' : 'CONFORME',
    valeurMesuree: m.valeurMesuree === null ? null : versNombre(m.valeurMesuree),
    seuil: m.seuil === null ? null : versNombre(m.seuil),
    taux: m.taux,
  };
}

function referencesDeSimulation() {
  const id = `SIM-${randomBytes(10).toString('hex')}`; // 24 caractères ≤ ref_Trans (30)
  return { reference: id, cle: id };
}

function uniques(valeurs: (string | null | undefined)[]): string[] {
  return [...new Set(valeurs.filter((v): v is string => typeof v === 'string'))];
}

function grouper<T>(elements: readonly T[], cle: (e: T) => string): Map<string, T[]> {
  const groupes = new Map<string, T[]>();
  for (const e of elements) groupes.set(cle(e), [...(groupes.get(cle(e)) ?? []), e]);
  return groupes;
}

function cleTexte(typeCible: string, valeur: string, perimetre: string, periode: string, tranche: string): string {
  return [typeCible, valeur, perimetre, periode, tranche].join('|');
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

function tronquer(texte: string, max = 255): string {
  return texte.length <= max ? texte : `${texte.slice(0, max - 1)}…`;
}

/** Cible de liste noire d'une mesure violée (téléphone ou agence ; jamais un partenaire). */
function cibleDeMesure(m: Mesure): CibleInscription {
  return m.cible.typeCible === 'TELEPHONE' ? { typeCible: 'TELEPHONE', telephone: m.cible.valeur } : { typeCible: 'AGENCE', agenceCode: m.cible.valeur };
}

function cibleIdentite(identite: IdentiteNormalisee): CibleInscription {
  return {
    typeCible: 'IDENTITE',
    nom: identite.nom,
    prenoms: identite.prenom,
    date: dateFrancaise(identite.dateNaissance),
    numeroPiece: identite.numeroPiece ?? null,
  };
}

/** Règle technique de liste noire d'un pays (alerte rattachée à une règle au niveau physique) : active, sans cible, code préfixé R_LISTE_NOIRE. */
const CRITERE_REGLE_LISTE_NOIRE = { statut: 'ACTIF', cible: null, code: { startsWith: 'R_LISTE_NOIRE' } } as const;
