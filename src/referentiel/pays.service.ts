import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface PaysActif {
  code: string;
  libelle: string;
  devise: string;
}

@Injectable()
export class PaysService {
  constructor(private readonly prisma: PrismaService) {}

  /** Pays actifs et leur devise, qui exprime les seuils des règles et des transactions du pays. */
  listerActifs(): Promise<PaysActif[]> {
    return this.prisma.pays.findMany({
      where: { statut: 'ACTIF' },
      select: { code: true, libelle: true, devise: true },
      orderBy: { code: 'asc' },
    });
  }
}
