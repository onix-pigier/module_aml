import { Module } from '@nestjs/common';
import { AccumulationsModule } from '../accumulations/accumulations.module.js';
import { EvaluationsController, TransactionsController } from './evaluations.controller.js';
import { EvaluationsService } from './evaluations.service.js';

@Module({
  imports: [AccumulationsModule],
  controllers: [EvaluationsController, TransactionsController],
  providers: [EvaluationsService],
})
export class EvaluationsModule {}
