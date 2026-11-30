import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { confirmationSchema, referenceSchema, type Confirmation } from './confirmation.schema.js';
import { ConfirmationsService, type ReponseConfirmation } from './confirmations.service.js';

@Controller('aml/v1/evaluations')
export class ConfirmationsController {
  constructor(private readonly confirmations: ConfirmationsService) {}

  /** Annexe 4 : 200 ; même statut rejoué = même réponse ; statut contradictoire ou transaction bloquée = 409. */
  @Post(':reference/confirm')
  @HttpCode(200)
  confirmer(
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: confirmationSchema }) confirmation: Confirmation,
  ): Promise<ReponseConfirmation> {
    return this.confirmations.confirmer(reference, confirmation);
  }
}
