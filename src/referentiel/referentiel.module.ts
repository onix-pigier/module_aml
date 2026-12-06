import { Module } from '@nestjs/common';
import { PaysController } from './pays.controller.js';
import { PaysService } from './pays.service.js';
import { ReferentielController } from './referentiel.controller.js';
import { ReferentielService } from './referentiel.service.js';

@Module({
  controllers: [PaysController, ReferentielController],
  providers: [PaysService, ReferentielService],
  exports: [PaysService],
})
export class ReferentielModule {}
