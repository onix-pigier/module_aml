import { Controller, Get, Query } from '@nestjs/common';
import { Utilisateur } from '../auth/utilisateur.decorator.js';
import { filtreAlertesSchema, filtreSignaleesSchema, type FiltreAlertes, type FiltreSignalees } from './alertes.schema.js';
import { AlertesService, type AlerteConsultee, type TransactionSignalee } from './alertes.service.js';

/** Routes de consultation du service conformité : clé d'API + x-utilisateur. */
@Controller('aml/v1')
export class AlertesController {
  constructor(private readonly alertes: AlertesService) {}

  @Get('alertes')
  lister(@Utilisateur() _utilisateur: string, @Query({ schema: filtreAlertesSchema }) filtre: FiltreAlertes): Promise<AlerteConsultee[]> {
    return this.alertes.alertes(filtre);
  }

  @Get('transactions-signalees')
  signalees(@Utilisateur() _utilisateur: string, @Query({ schema: filtreSignaleesSchema }) filtre: FiltreSignalees): Promise<TransactionSignalee[]> {
    return this.alertes.signalees(filtre);
  }
}
