import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { ListeNoire } from '../generated/prisma/client.js';
import { Horloge } from '../common/horloge.js';
import { dateFrancaise, normaliserNom, normaliserPiece } from '../common/identite.js';
import { normaliserTelephone } from '../common/telephone.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { inscriptionCouvrante, verrouillerCibles, type CibleInscription } from './inscriptions.js';
import type { FiltreListeNoire, Inscription } from './liste-noire.schema.js';

const LONGUEUR_TELEPHONE = 15; // tel_LN
const LIMITE_LISTE = 200;
/** valLev_LN (MLD : 50 caractères) contient « demandeur / validateur » : 23 + 3 + 23 = 49. */
export const LONGUEUR_NOM_LEVEE = 23;

export interface InscriptionReponse {
  numero: string;
  typeCible: ListeNoire['typeCible'];
  telephone: string | null;
  agence: string | null;
  nom: string | null;
  prenoms: string | null;
  dateLieuNaissance: string | null;
  numeroPiece: string | null;
  service: string | null;
  cause: string;
  description: string | null;
  origine: ListeNoire['origine'];
  dateInscription: string;
  statut: ListeNoire['statut'];
  validationLevee: string | null;
  dateLevee: string | null;
}

/**
 * Liste noire (BF5, BF10, scénario 10) : consultation, inscription manuelle, levée en double
 * validation. Une inscription dont la levée est demandée reste active (AGENTS.md §12).
 * Transitions de statut par UPDATE conditionnel : deux levées simultanées ne passent pas toutes deux.
 */
@Injectable()
export class ListeNoireService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly horloge: Horloge,
  ) {}

  async lister(filtre: FiltreListeNoire): Promise<InscriptionReponse[]> {
    const lignes = await this.prisma.listeNoire.findMany({
      where: { statut: filtre.statut, typeCible: filtre.typeCible },
      orderBy: [{ dateInscription: 'desc' }, { numero: 'asc' }],
      take: LIMITE_LISTE,
    });
    return lignes.map(versReponse);
  }

  async inscrire(auteur: string, demande: Inscription): Promise<InscriptionReponse> {
    if (demande.serviceCode !== undefined) {
      const service = await this.prisma.service.findUnique({ where: { code: demande.serviceCode } });
      if (!service) throw new UnprocessableEntityException('Service inconnu');
    }
    const { cible, donnees } = await this.cible(demande);

    // Sous verrou de la cible : deux inscriptions simultanées (manuelles ou automatiques) ne créent
    // jamais deux lignes. Une cible déjà inscrite sur une portée qui couvre celle-ci : 409.
    const inscription = await this.prisma.enTransaction(async (tx) => {
      await verrouillerCibles(tx, [cible]);
      const existante = await inscriptionCouvrante(tx, cible, demande.serviceCode ?? null);
      if (existante) throw new ConflictException(`Cible déjà inscrite (inscription ${existante.numero})`);
      return tx.listeNoire.create({
        data: {
          ...donnees,
          typeCible: demande.typeCible,
          cause: demande.cause,
          // Pas de colonne d'auteur pour une inscription (MLD) : l'auteur est tracé dans la description.
          description: tronquer(`Inscription manuelle par ${auteur}${demande.description ? ` — ${demande.description}` : ''}`, 255),
          origine: 'MANUELLE',
          statut: 'ACTIVE',
          serviceCode: demande.serviceCode ?? null,
          dateInscription: this.horloge.maintenant(),
        },
      });
    });
    return versReponse(inscription);
  }

  /** Étape 1 : une inscription ACTIVE passe à LEVEE_DEMANDEE ; le demandeur est tracé. */
  async demanderLevee(demandeur: string, numero: string): Promise<InscriptionReponse> {
    verifierNomLevee(demandeur);
    const { count } = await this.prisma.listeNoire.updateMany({
      where: { numero, statut: 'ACTIVE' },
      data: { statut: 'LEVEE_DEMANDEE', validationLevee: demandeur },
    });
    if (count === 0) {
      const ln = await this.trouver(numero);
      throw new ConflictException(`Levée impossible : l'inscription est ${ln.statut}`);
    }
    return versReponse(await this.trouver(numero));
  }

  /** Étape 2 : par un validateur distinct du demandeur (422 sinon) ; sans demande préalable = 409. */
  async validerLevee(validateur: string, numero: string): Promise<InscriptionReponse> {
    verifierNomLevee(validateur);
    const ln = await this.trouver(numero);
    if (ln.statut !== 'LEVEE_DEMANDEE' || ln.validationLevee === null) {
      throw new ConflictException(`Validation impossible : l'inscription est ${ln.statut}`);
    }
    const demandeur = ln.validationLevee;
    if (demandeur.toLowerCase() === validateur.toLowerCase()) {
      throw new UnprocessableEntityException('Le validateur doit être distinct du demandeur (double validation)');
    }
    const { count } = await this.prisma.listeNoire.updateMany({
      where: { numero, statut: 'LEVEE_DEMANDEE', validationLevee: demandeur },
      data: { statut: 'LEVEE', validationLevee: `${demandeur} / ${validateur}`, dateLevee: this.horloge.maintenant() },
    });
    if (count === 0) throw new ConflictException("L'inscription a changé pendant la validation");
    return versReponse(await this.trouver(numero));
  }

  // ---------------------------------------------------------------------------

  private async trouver(numero: string): Promise<ListeNoire> {
    const ln = await this.prisma.listeNoire.findUnique({ where: { numero } });
    if (!ln) throw new NotFoundException('Inscription inconnue');
    return ln;
  }

  /** Cible normalisée comme à l'évaluation (E.164, identité NFKD) : colonnes et cible de correspondance. */
  private async cible(demande: Inscription): Promise<{ donnees: Partial<ListeNoire>; cible: CibleInscription }> {
    switch (demande.typeCible) {
      case 'TELEPHONE': {
        if (!demande.telephone.startsWith('+') && demande.paysCode === undefined) {
          throw new UnprocessableEntityException('Numéro national : paysCode obligatoire (ou numéro au format +…)');
        }
        const telephone = normaliserTelephone(demande.telephone, demande.paysCode ?? 'CI');
        if (!telephone || telephone.length > LONGUEUR_TELEPHONE) throw new UnprocessableEntityException('Numéro de téléphone invalide');
        return { donnees: { telephone }, cible: { typeCible: 'TELEPHONE', telephone } };
      }
      case 'AGENCE': {
        const agence = await this.prisma.agence.findUnique({ where: { code: demande.agenceCode } });
        if (!agence) throw new UnprocessableEntityException('Agence inconnue');
        return { donnees: { agenceCode: agence.code }, cible: { typeCible: 'AGENCE', agenceCode: agence.code } };
      }
      case 'IDENTITE': {
        const nom = normaliserNom(demande.nom);
        const prenoms = normaliserNom(demande.prenom);
        if (!nom || !prenoms) throw new UnprocessableEntityException('Nom et prénom doivent contenir des lettres');
        if (nom.length > 50 || prenoms.length > 50) throw new UnprocessableEntityException('Nom ou prénom trop long');
        const numeroPiece = demande.numeroPiece === undefined ? null : normaliserPiece(demande.numeroPiece) || null;
        const date = dateFrancaise(demande.dateNaissance);
        return {
          donnees: { nom, prenoms, dateLieuNaissance: demande.lieuNaissance ? `${date}, ${demande.lieuNaissance}` : date, numeroPiece },
          cible: { typeCible: 'IDENTITE', nom, prenoms, date, numeroPiece },
        };
      }
    }
  }
}

function versReponse(ln: ListeNoire): InscriptionReponse {
  return {
    numero: ln.numero,
    typeCible: ln.typeCible,
    telephone: ln.telephone,
    agence: ln.agenceCode,
    nom: ln.nom,
    prenoms: ln.prenoms,
    dateLieuNaissance: ln.dateLieuNaissance,
    numeroPiece: ln.numeroPiece,
    service: ln.serviceCode,
    cause: ln.cause,
    description: ln.description,
    origine: ln.origine,
    dateInscription: ln.dateInscription.toISOString(),
    statut: ln.statut,
    validationLevee: ln.validationLevee,
    dateLevee: ln.dateLevee?.toISOString() ?? null,
  };
}

/** Nom trop long pour tracer la levée dans valLev_LN (50 caractères) : 422, jamais de troncature. */
function verifierNomLevee(nom: string): void {
  if (nom.length > LONGUEUR_NOM_LEVEE) {
    throw new UnprocessableEntityException(
      `Levée : nom de l'utilisateur limité à ${LONGUEUR_NOM_LEVEE} caractères (valLev_LN = « demandeur / validateur », 50 caractères)`,
    );
  }
}

function tronquer(texte: string, max: number): string {
  return texte.length <= max ? texte : `${texte.slice(0, max - 1)}…`;
}
