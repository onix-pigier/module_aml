import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Reponses } from '../documentation/openapi.js';
import { ReferentielService, type PartenaireActif, type ServiceActif } from './referentiel.service.js';

@ApiTags('Référentiel')
@Controller('aml/v1')
export class ReferentielController {
  constructor(private readonly referentiel: ReferentielService) {}

  @Get('services')
  @ApiOperation({ summary: 'Services actifs (code, libellé, type PAYIN / PAYOUT)' })
  @Reponses({ status: 200, description: '[{ code, libelle, type }]' })
  services(): Promise<ServiceActif[]> {
    return this.referentiel.listerServices();
  }

  @Get('partenaires')
  @ApiOperation({ summary: 'Partenaires réseau actifs (code, raison sociale)' })
  @Reponses({ status: 200, description: '[{ code, libelle }]' })
  partenaires(): Promise<PartenaireActif[]> {
    return this.referentiel.listerPartenaires();
  }
}
