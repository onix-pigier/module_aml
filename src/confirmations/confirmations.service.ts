import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AccumulationsService } from '../accumulations/accumulations.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Confirmation } from './confirmation.schema.js';

/** Réponse 200 d'une confirmation [proposé] : dérivée de l'état final, donc identique au rejeu. */
export interface ReponseConfirmation {
  reference: string;
  statutOperationnel: Confirmation['statut'];
  reservations: 'CONFIRMEE' | 'LIBEREE';
}

/**
 * Après l'exécution (AGENTS.md §6 niveau 6, §9, annexe 4) : REUSSIE confirme les cumuls réservés,
 * ECHOUEE ou ANNULEE les libèrent.
 *
 * Protocole (conditions d'usage du module 3) : dans une seule transaction SQL,
 *  1. transition conditionnelle `UPDATE … WHERE statOp = 'EN_ATTENTE' AND verdict = 'AUTORISEE'`
 *     **d'abord** : deux confirmations simultanées se sérialisent sur la ligne de TRANSACTION, et
 *     une seule fait la transition ;
 *  2. puis `confirmer` ou `liberer` (verrous des compteurs, transitions d'ALIMENTER conditionnelles).
 * `confirmer` recompte une réservation déjà libérée par expiration : sa sûreté repose sur la
 * transition 1, qui interdit de confirmer une transaction déjà ECHOUEE ou ANNULEE.
 * Ordre des verrous : ligne de TRANSACTION puis compteurs ; aucun autre chemin ne verrouille une
 * TRANSACTION existante après des compteurs (l'évaluation insère sa propre ligne, l'expiration
 * ne touche pas TRANSACTION) : pas d'interblocage.
 */
@Injectable()
export class ConfirmationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accumulations: AccumulationsService,
  ) {}

  confirmer(reference: string, { statut }: Confirmation): Promise<ReponseConfirmation> {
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
        if (t.statutOperationnel === statut) return reponse(reference, statut); // même statut rejoué
        throw new ConflictException(`Statut contradictoire : la transaction est déjà ${t.statutOperationnel}`);
      }

      if (statut === 'REUSSIE') await this.accumulations.confirmer(tx, reference);
      else await this.accumulations.liberer(tx, reference);
      return reponse(reference, statut);
    });
  }
}

function reponse(reference: string, statut: Confirmation['statut']): ReponseConfirmation {
  return { reference, statutOperationnel: statut, reservations: statut === 'REUSSIE' ? 'CONFIRMEE' : 'LIBEREE' };
}
