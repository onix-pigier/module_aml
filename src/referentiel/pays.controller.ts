import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Reponses } from '../documentation/openapi.js';
import { PaysService, type PaysActif } from './pays.service.js';

@ApiTags('Référentiel')
@Controller('aml/v1/pays')
export class PaysController {
  constructor(private readonly pays: PaysService) {}

  @Get()
  @ApiOperation({ summary: 'Pays actifs et devise des seuils' })
  @Reponses({ status: 200, description: '[{ code, libelle, devise }]' })
  lister(): Promise<PaysActif[]> {
    return this.pays.listerActifs();
  }
}
