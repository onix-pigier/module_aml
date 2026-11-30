import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { confirmationSchema, referenceSchema, type Confirmation } from './confirmation.schema.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Reponses } from '../documentation/openapi.js';
import { ConfirmationsService, type ReponseConfirmation } from './confirmations.service.js';

@ApiTags('Confirmations')
@Controller('aml/v1/evaluations')
export class ConfirmationsController {
  constructor(private readonly confirmations: ConfirmationsService) {}

  /** Annexe 4 : 200 ; même statut rejoué = même réponse ; statut contradictoire ou transaction bloquée = 409. */
  @Post(':reference/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: "Compte rendu d'exécution (annexe 4)", description: 'REUSSIE confirme les cumuls réservés ; ECHOUEE ou ANNULEE les libère. Même statut rejoué = même réponse.' })
  @Reponses({ status: 200, description: '{ reference, statutOperationnel, reservations }' }, 400, 404, 409)
  confirmer(
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: confirmationSchema }) confirmation: Confirmation,
  ): Promise<ReponseConfirmation> {
    return this.confirmations.confirmer(reference, confirmation);
  }
}
