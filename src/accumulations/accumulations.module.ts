import { Module } from '@nestjs/common';
import { AccumulationsController, ReservationsController } from './accumulations.controller.js';
import { AccumulationsService } from './accumulations.service.js';
import { CumulsService } from './cumuls.service.js';
import { MinuteurExpiration } from './expiration.minuteur.js';
import { ReinitialisationService } from './reinitialisation.service.js';

@Module({
  controllers: [AccumulationsController, ReservationsController],
  providers: [AccumulationsService, CumulsService, ReinitialisationService, MinuteurExpiration],
  exports: [AccumulationsService],
})
export class AccumulationsModule {}
