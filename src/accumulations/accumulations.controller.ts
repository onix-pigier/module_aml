import { BadRequestException, Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import type { TypeCible } from '../generated/prisma/enums.js';
import { Utilisateur } from '../auth/utilisateur.decorator.js';
import { AccumulationsService, type ResultatExpiration } from './accumulations.service.js';
import { CumulsService, type CumulsCible } from './cumuls.service.js';
import { reinitialisationSchema, type Reinitialisation } from './reinitialisation.schema.js';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Reponses, UtilisateurExploitation } from '../documentation/openapi.js';
import { ReinitialisationService, type ReponseReinitialisation } from './reinitialisation.service.js';

const TYPES_CIBLE: readonly TypeCible[] = ['TELEPHONE', 'AGENCE', 'PARTENAIRE'];

@ApiTags('Accumulations')
@UtilisateurExploitation()
@Controller('aml/v1/accumulations')
export class AccumulationsController {
  constructor(
    private readonly cumuls: CumulsService,
    private readonly reinitialisations: ReinitialisationService,
  ) {}

  /** BF9, scénario 16 — route d’exploitation : motif obligatoire (422), aperçu sans `confirmer: true`. */
  @Post('reinitialisation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Réinitialiser les accumulateurs', description: 'Motif obligatoire ; sans confirmer: true, aperçu avant / après seulement. Le confirmé est remis à zéro, les réservations provisoires restent comptées. Auteur = x-utilisateur.' })
  @Reponses({ status: 200, description: '{ apercu, compteurs: [{ cible, perimetre, periode, tranche, avant, apres }] }' }, 400, 422)
  reinitialiser(
    @Utilisateur() utilisateur: string,
    @Body({ schema: reinitialisationSchema }) corps: Reinitialisation,
  ): Promise<ReponseReinitialisation> {
    return this.reinitialisations.reinitialiser(utilisateur, corps);
  }

  /** BF9 — route d’exploitation : clé d'API + x-utilisateur. */
  @Get('cumuls')
  @ApiOperation({ summary: "Cumuls d'une cible et reste avant plafond", description: 'Heure, jour, semaine, mois × PAYIN / PAYOUT / TOUS ; une entrée par plafond de règle active.' })
  @ApiQuery({ name: 'paysCode', example: 'CI' })
  @ApiQuery({ name: 'typeCible', enum: TYPES_CIBLE })
  @ApiQuery({ name: 'valeurCible', description: 'Téléphone (national ou E.164), code agence ou code partenaire', example: '0505998877' })
  @Reponses({ status: 200, description: '{ pays, devise, cible, periodes, regles }' }, 400, 422)
  consulter(
    @Utilisateur() _utilisateur: string,
    @Query('paysCode') paysCode: unknown,
    @Query('typeCible') typeCible: unknown,
    @Query('valeurCible') valeurCible: unknown,
  ): Promise<CumulsCible> {
    if (typeof paysCode !== 'string' || paysCode.length === 0 || paysCode.length > 30) {
      throw new BadRequestException('paysCode obligatoire (code ISO du pays)');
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

@ApiTags('Accumulations')
@Controller('aml/v1/reservations')
export class ReservationsController {
  constructor(private readonly accumulations: AccumulationsService) {}

  /**
   * Libère les réservations jamais confirmées. Le module la déclenche lui-même (MinuteurExpiration,
   * EXPIRATION_INTERVALLE_SECONDES) ; la route reste pour un déclenchement manuel ou externe.
   */
  @Post('expirer')
  @HttpCode(200)
  @ApiOperation({ summary: 'Libérer les réservations jamais confirmées', description: 'Déclenchée aussi par le minuteur du module (EXPIRATION_INTERVALLE_SECONDES, 60 s par défaut) ; appel manuel ou externe possible.' })
  @Reponses({ status: 200, description: '{ liberees, references, echecs }' })
  expirer(): Promise<ResultatExpiration> {
    return this.accumulations.expirer();
  }
}
