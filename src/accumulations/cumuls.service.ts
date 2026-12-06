import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Perimetre, Periode, TypeCible } from '../generated/prisma/enums.js';
import { Horloge } from '../common/horloge.js';
import { verifierCodePays } from '../common/pays.js';
import { normaliserTelephone } from '../common/telephone.js';
import { taux, versNombre } from '../common/taux.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PERIODES } from './compteurs.js';
import { cleTranche } from './tranche.js';

const PERIMETRES: readonly Perimetre[] = ['PAYIN', 'PAYOUT', 'TOUS'];

export interface CumulPeriode {
  periode: Periode;
  tranche: string;
  perimetre: Perimetre;
  nbTransactions: number;
  montantCumule: number;
}

export interface CumulRegle {
  regle: string;
  periode: Periode;
  /** Nature du plafond (ajout compatible du 05/12/2026) : NOMBRE (nbMax, en transactions) ou CUMUL (cumMax, en montant). */
  mesure: 'NOMBRE' | 'CUMUL';
  cumul: number;
  maximum: number;
  reste: number;
  taux: number;
}

export interface CumulsCible {
  pays: string;
  devise: string;
  cible: string;
  periodes: CumulPeriode[];
  regles: CumulRegle[];
}

/**
 * Consultation des cumuls d'une cible (BF9, scénario 14, format [validé] AGENTS.md §12) :
 * compteurs des tranches en cours (heure, jour, semaine, mois, heure du module) et, pour chaque
 * règle de cumul ou de nombre applicable à la cible, nature du plafond (`mesure`), cumul, maximum, reste et taux.
 * Les réservations provisoires sont comptées (elles sont dans les compteurs).
 */
@Injectable()
export class CumulsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly horloge: Horloge,
  ) {}

  async consulter(paysCode: string, typeCible: TypeCible, valeurSaisie: string): Promise<CumulsCible> {
    verifierCodePays(paysCode);
    const pays = await this.prisma.pays.findUnique({ where: { code: paysCode } });
    if (!pays || pays.statut !== 'ACTIF') throw new UnprocessableEntityException('Pays inconnu ou inactif');

    const valeurCible = await this.normaliserCible(paysCode, typeCible, valeurSaisie);
    const instant = this.horloge.maintenant();
    const tranches = new Map(PERIODES.map((p) => [p, cleTranche(p, instant)]));

    const lignes = await this.prisma.accumulation.findMany({
      where: { paysCode, typeCible, valeurCible, OR: PERIODES.map((p) => ({ periode: p, tranche: tranches.get(p)! })) },
    });
    const compteur = (perimetre: Perimetre, periode: Periode) =>
      lignes.find((l) => l.perimetre === perimetre && l.periode === periode);

    const periodes: CumulPeriode[] = [];
    for (const periode of PERIODES) {
      for (const perimetre of PERIMETRES) {
        const c = compteur(perimetre, periode);
        periodes.push({
          periode,
          tranche: tranches.get(periode)!,
          perimetre,
          nbTransactions: c?.nbTransactions ?? 0,
          montantCumule: versNombre(c?.cumul ?? 0n),
        });
      }
    }

    const regles: CumulRegle[] = [];
    for (const regle of await this.reglesApplicables(paysCode, typeCible, valeurCible)) {
      const periode = regle.periode!;
      const c = compteur(regle.perimetre, periode);
      const mesures: [CumulRegle['mesure'], bigint, bigint | null][] = [
        ['CUMUL', c?.cumul ?? 0n, regle.cumulMax],
        ['NOMBRE', BigInt(c?.nbTransactions ?? 0), regle.nbMax === null ? null : BigInt(regle.nbMax)],
      ];
      for (const [mesure, valeur, maximum] of mesures) {
        if (maximum === null) continue;
        regles.push({
          regle: regle.code,
          periode,
          mesure,
          cumul: versNombre(valeur),
          maximum: versNombre(maximum),
          reste: versNombre(maximum > valeur ? maximum - valeur : 0n),
          taux: taux(valeur, maximum),
        });
      }
    }

    return { pays: pays.code, devise: pays.devise, cible: `${typeCible} ${valeurCible}`, periodes, regles };
  }

  /** Valeur de cible normalisée (téléphone en E.164) ; agence ou partenaire inconnu = 422. */
  async normaliserCible(paysCode: string, typeCible: TypeCible, saisie: string): Promise<string> {
    if (typeCible === 'TELEPHONE') {
      const tel = normaliserTelephone(saisie, paysCode);
      if (!tel) throw new UnprocessableEntityException('Numéro de téléphone invalide');
      return tel;
    }
    const existe =
      typeCible === 'AGENCE'
        ? await this.prisma.agence.findUnique({ where: { code: saisie } })
        : await this.prisma.partenaireReseau.findUnique({ where: { code: saisie } });
    if (!existe) throw new UnprocessableEntityException(typeCible === 'AGENCE' ? 'Agence inconnue' : 'Partenaire inconnu');
    return saisie;
  }

  /**
   * Règles actives du pays, contrôlées avant exécution, de cette cible, avec un plafond de cumul
   * ou de nombre par période. VISER / ENCADRER restreignent une règle d'agence ou de partenaire
   * (aucune ligne = toutes). Pour un téléphone, l'agence dépend de chaque transaction : pas de filtre.
   */
  private async reglesApplicables(paysCode: string, typeCible: TypeCible, valeurCible: string) {
    const regles = await this.prisma.regleAml.findMany({
      where: {
        paysCode,
        statut: 'ACTIF',
        moment: 'AVANT',
        cible: typeCible,
        periode: { not: null },
        OR: [{ cumulMax: { not: null } }, { nbMax: { not: null } }],
      },
      include: { viser: true, encadrer: true },
      orderBy: { code: 'asc' },
    });
    if (typeCible === 'TELEPHONE') return regles;

    const partenaireCode =
      typeCible === 'AGENCE'
        ? (await this.prisma.agence.findUniqueOrThrow({ where: { code: valeurCible } })).partenaireCode
        : valeurCible;
    return regles.filter(
      (r) =>
        (typeCible !== 'AGENCE' || r.viser.length === 0 || r.viser.some((v) => v.agenceCode === valeurCible)) &&
        (r.encadrer.length === 0 || r.encadrer.some((e) => e.partenaireCode === partenaireCode)),
    );
  }
}
