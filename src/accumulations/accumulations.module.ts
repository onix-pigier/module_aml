import { Module } from '@nestjs/common';
import { AccumulationsController, ReservationsController } from './accumulations.controller.js';
import { AccumulationsService } from './accumulations.service.js';
import { CumulsService } from './cumuls.service.js';
import { ReinitialisationService } from './reinitialisation.service.js';

@Module({
  controllers: [AccumulationsController, ReservationsController],
  providers: [AccumulationsService, CumulsService, ReinitialisationService],
  exports: [AccumulationsService],
})
export class AccumulationsModule {}
