import { Module } from '@nestjs/common';
import { AlertesController } from './alertes.controller.js';
import { AlertesService } from './alertes.service.js';

@Module({
  controllers: [AlertesController],
  providers: [AlertesService],
})
export class AlertesModule {}
