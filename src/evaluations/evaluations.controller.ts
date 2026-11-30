import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { demandeEvaluationSchema, type DemandeEvaluation } from './demande.schema.js';
import { EvaluationsService } from './evaluations.service.js';
import type { ReponseEvaluation } from './reponse.js';

@Controller('aml/v1/evaluations')
export class EvaluationsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  /** BF1 : 200 quand l'évaluation est rendue, que la transaction soit autorisée ou bloquée. */
  @Post()
  @HttpCode(200)
  evaluer(@Body({ schema: demandeEvaluationSchema }) demande: DemandeEvaluation): Promise<ReponseEvaluation> {
    return this.evaluations.evaluer(demande);
  }

  /** BF8 : même contrôle, rien n'est enregistré. */
  @Post('simulation')
  @HttpCode(200)
  simuler(@Body({ schema: demandeEvaluationSchema }) demande: DemandeEvaluation): Promise<ReponseEvaluation> {
    return this.evaluations.simuler(demande);
  }
}

@Controller('aml/v1/transactions')
export class TransactionsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  /** Rejoue la réponse figée d'une évaluation ; référence inconnue = 404. */
  @Get(':reference')
  rejouer(@Param('reference') reference: string): Promise<ReponseEvaluation> {
    return this.evaluations.rejouer(reference);
  }
}
