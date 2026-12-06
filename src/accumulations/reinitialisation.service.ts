import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Horloge } from '../common/horloge.js';
import { verifierCodePays } from '../common/pays.js';
import { versNombre } from '../common/taux.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccumulationsService } from './accumulations.service.js';
import { PERIODES } from './compteurs.js';
import { CumulsService } from './cumuls.service.js';
import type { Reinitialisation } from './reinitialisation.schema.js';
import { cleTranche } from './tranche.js';

interface Grandeurs {
  nbTransactions: number;
  montantCumule: number;
}

export interface ReponseReinitialisation {
  apercu: boolean;
  compteurs: { cible: string; perimetre: string; periode: string; tranche: string; avant: Grandeurs; apres: Grandeurs }[];
}

/**
 * Réinitialisation des accumulateurs (BF9, P5, scénario 16) : portée = une cible d'un pays, tranches
 * en cours (heure, jour, semaine, mois, ou une seule période), tous périmètres. Motif obligatoire
 * (422) ; sans `confirmer: true`, aperçu avant / après sans rien écrire. L'auteur est l'utilisateur
 * de l'en-tête x-utilisateur, la date vient de l'horloge du module.
 */
@Injectable()
export class ReinitialisationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly horloge: Horloge,
    private readonly accumulations: AccumulationsService,
    private readonly cumuls: CumulsService,
  ) {}

  async reinitialiser(auteur: string, { portee, motif, confirmer }: Reinitialisation): Promise<ReponseReinitialisation> {
    const motifNet = motif?.trim() ?? '';
    if (motifNet.length === 0) throw new UnprocessableEntityException('Motif obligatoire : la réinitialisation lève un plafond');

    verifierCodePays(portee.paysCode);
    const pays = await this.prisma.pays.findUnique({ where: { code: portee.paysCode } });
    if (!pays || pays.statut !== 'ACTIF') throw new UnprocessableEntityException('Pays inconnu ou inactif');
    const valeurCible = await this.cumuls.normaliserCible(portee.paysCode, portee.typeCible, portee.valeurCible);

    const instant = this.horloge.maintenant();
    const periodes = portee.periode ? [portee.periode] : PERIODES;
    // Lecture hors verrou des identifiants ; les valeurs sont relues sous le verrou.
    const existants = await this.prisma.accumulation.findMany({
      where: {
        paysCode: portee.paysCode,
        typeCible: portee.typeCible,
        valeurCible,
        OR: periodes.map((p) => ({ periode: p, tranche: cleTranche(p, instant) })),
      },
      select: { numero: true },
    });

    const compteurs = await this.prisma.enTransaction((tx) =>
      this.accumulations.reinitialiser(
        tx,
        existants.map((c) => c.numero),
        confirmer === true ? { auteur, motif: motifNet, instant } : null,
      ),
    );
    return {
      apercu: confirmer !== true,
      compteurs: compteurs.map((c) => ({
        cible: `${c.typeCible} ${c.valeurCible}`,
        perimetre: c.perimetre,
        periode: c.periode,
        tranche: c.tranche,
        avant: { nbTransactions: c.avant.nbTransactions, montantCumule: versNombre(c.avant.cumul) },
        apres: { nbTransactions: c.apres.nbTransactions, montantCumule: versNombre(c.apres.cumul) },
      })),
    };
  }
}
