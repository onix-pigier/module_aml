import { Controller, Get, Query } from '@nestjs/common';
import { Utilisateur } from '../auth/utilisateur.decorator.js';
import { filtreAlertesSchema, filtreSignaleesSchema, type FiltreAlertes, type FiltreSignalees } from './alertes.schema.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Reponses, UtilisateurConformite } from '../documentation/openapi.js';
import { AlertesService, type AlerteConsultee, type TransactionSignalee } from './alertes.service.js';

/** Routes de consultation du service conformité : clé d'API + x-utilisateur. */
@ApiTags('Alertes')
@UtilisateurConformite()
@Controller('aml/v1')
export class AlertesController {
  constructor(private readonly alertes: AlertesService) {}

  @Get('alertes')
  @ApiOperation({ summary: 'Alertes (filtres statut, agence)' })
  @Reponses({ status: 200, description: 'Alertes, plus récentes d’abord' }, 400, 422)
  lister(@Utilisateur() _utilisateur: string, @Query({ schema: filtreAlertesSchema }) filtre: FiltreAlertes): Promise<AlerteConsultee[]> {
    return this.alertes.alertes(filtre);
  }

  @Get('transactions-signalees')
  @ApiOperation({ summary: 'Transactions autorisées proches des plafonds' })
  @Reponses({ status: 200, description: 'Transactions signalées, plus récentes d’abord' }, 400)
  signalees(@Utilisateur() _utilisateur: string, @Query({ schema: filtreSignaleesSchema }) filtre: FiltreSignalees): Promise<TransactionSignalee[]> {
    return this.alertes.signalees(filtre);
  }
}
