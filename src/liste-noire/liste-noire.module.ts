import { Module } from '@nestjs/common';
import { ListeNoireController } from './liste-noire.controller.js';
import { ListeNoireService } from './liste-noire.service.js';

@Module({
  controllers: [ListeNoireController],
  providers: [ListeNoireService],
})
export class ListeNoireModule {}
