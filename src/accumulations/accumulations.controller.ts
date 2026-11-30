import { BadRequestException, Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import type { TypeCible } from '../generated/prisma/enums.js';
import { Utilisateur } from '../auth/utilisateur.decorator.js';
import { AccumulationsService, type ResultatExpiration } from './accumulations.service.js';
import { CumulsService, type CumulsCible } from './cumuls.service.js';
import { reinitialisationSchema, type Reinitialisation } from './reinitialisation.schema.js';
import { ReinitialisationService, type ReponseReinitialisation } from './reinitialisation.service.js';

const TYPES_CIBLE: readonly TypeCible[] = ['TELEPHONE', 'AGENCE', 'PARTENAIRE'];

@Controller('aml/v1/accumulations')
export class AccumulationsController {
  constructor(
    private readonly cumuls: CumulsService,
    private readonly reinitialisations: ReinitialisationService,
  ) {}

  /** BF9, scénario 16 — route du service conformité : motif obligatoire (422), aperçu sans `confirmer: true`. */
  @Post('reinitialisation')
  @HttpCode(200)
  reinitialiser(
    @Utilisateur() utilisateur: string,
    @Body({ schema: reinitialisationSchema }) corps: Reinitialisation,
  ): Promise<ReponseReinitialisation> {
    return this.reinitialisations.reinitialiser(utilisateur, corps);
  }

  /** BF9 — route du service conformité : clé d'API + x-utilisateur. */
  @Get('cumuls')
  consulter(
    @Utilisateur() _utilisateur: string,
    @Query('paysCode') paysCode: unknown,
    @Query('typeCible') typeCible: unknown,
    @Query('valeurCible') valeurCible: unknown,
  ): Promise<CumulsCible> {
    if (typeof paysCode !== 'string' || !/^[A-Z]{2}$/.test(paysCode)) {
      throw new BadRequestException('paysCode : code pays ISO à 2 lettres obligatoire');
    }
    if (typeof typeCible !== 'string' || !TYPES_CIBLE.includes(typeCible as TypeCible)) {
      throw new BadRequestException(`typeCible : ${TYPES_CIBLE.join(', ')}`);
    }
    if (typeof valeurCible !== 'string' || valeurCible.trim().length === 0 || valeurCible.length > 30) {
      throw new BadRequestException('valeurCible obligatoire (30 caractères au plus)');
    }
    return this.cumuls.consulter(paysCode, typeCible as TypeCible, valeurCible.trim());
  }
}

@Controller('aml/v1/reservations')
export class ReservationsController {
  constructor(private readonly accumulations: AccumulationsService) {}

  /** Libère les réservations jamais confirmées (tâche planifiée, appelée par un ordonnanceur externe). */
  @Post('expirer')
  @HttpCode(200)
  expirer(): Promise<ResultatExpiration> {
    return this.accumulations.expirer();
  }
}
