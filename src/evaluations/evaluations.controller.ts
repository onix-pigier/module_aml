import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { demandeEvaluationSchema, type DemandeEvaluation } from './demande.schema.js';
import { EvaluationsService } from './evaluations.service.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Reponses } from '../documentation/openapi.js';
import type { ReponseEvaluation } from './reponse.js';

@ApiTags('Évaluations')
@Controller('aml/v1/evaluations')
export class EvaluationsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  /** BF1 : 200 quand l'évaluation est rendue, que la transaction soit autorisée ou bloquée. */
  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Évaluer une transaction avant exécution', description: 'Verdict, score, niveau, motifs, contrôles, alertes et réservation provisoire des cumuls (annexes 1 à 3).' })
  @Reponses({ status: 200, description: 'Évaluation rendue, autorisée ou bloquée (annexes 2 et 3)' }, 400, 409, 422)
  evaluer(@Body({ schema: demandeEvaluationSchema }) demande: DemandeEvaluation): Promise<ReponseEvaluation> {
    return this.evaluations.evaluer(demande);
  }

  /** BF8 : même contrôle, rien n'est enregistré. */
  @Post('simulation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Simuler une évaluation', description: "Même contrôle, rien n'est enregistré : cumuls inchangés, aucune alerte." })
  @Reponses({ status: 200, description: 'Verdict simulé, alertes: []' }, 400, 422)
  simuler(@Body({ schema: demandeEvaluationSchema }) demande: DemandeEvaluation): Promise<ReponseEvaluation> {
    return this.evaluations.simuler(demande);
  }
}

@ApiTags('Évaluations')
@Controller('aml/v1/transactions')
export class TransactionsController {
  constructor(private readonly evaluations: EvaluationsService) {}

  /** Rejoue la réponse figée d'une évaluation ; référence inconnue = 404. */
  @Get(':reference')
  @ApiOperation({ summary: "Rejouer la réponse d'une évaluation" })
  @Reponses({ status: 200, description: "Réponse figée de l'évaluation" }, 404)
  rejouer(@Param('reference') reference: string): Promise<ReponseEvaluation> {
    return this.evaluations.rejouer(reference);
  }
}
