import { Injectable } from '@nestjs/common';
import type { TypeService } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ServiceActif {
  code: string;
  libelle: string;
  type: TypeService;
}

export interface PartenaireActif {
  code: string;
  libelle: string;
}

/** Services et partenaires réseau actifs : listes « code (libellé) » des filtres de suivi. */
@Injectable()
export class ReferentielService {
  constructor(private readonly prisma: PrismaService) {}

  listerServices(): Promise<ServiceActif[]> {
    return this.prisma.service.findMany({ where: { statut: 'ACTIF' }, select: { code: true, libelle: true, type: true }, orderBy: { code: 'asc' } });
  }

  async listerPartenaires(): Promise<PartenaireActif[]> {
    const lignes = await this.prisma.partenaireReseau.findMany({ where: { statut: 'ACTIF' }, select: { code: true, raisonSociale: true }, orderBy: { code: 'asc' } });
    return lignes.map((p) => ({ code: p.code, libelle: p.raisonSociale }));
  }
}
