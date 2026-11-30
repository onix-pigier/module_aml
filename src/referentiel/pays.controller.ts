import { Controller, Get } from '@nestjs/common';
import { PaysService, type PaysActif } from './pays.service.js';

@Controller('aml/v1/pays')
export class PaysController {
  constructor(private readonly pays: PaysService) {}

  @Get()
  lister(): Promise<PaysActif[]> {
    return this.pays.listerActifs();
  }
}
