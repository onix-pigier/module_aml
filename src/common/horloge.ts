import { Global, Injectable, Module } from '@nestjs/common';

/**
 * Heure de référence du module (AGENTS.md §12) : heure du serveur, en UTC.
 * Choisit la tranche des compteurs, mesure le délai minimal et l'expiration des réservations.
 * Remplacée par une horloge simulée dans la recette (scénarios 3, 6, 9, 12).
 */
@Injectable()
export class Horloge {
  maintenant(): Date {
    return new Date();
  }
}

@Global()
@Module({ providers: [Horloge], exports: [Horloge] })
export class HorlogeModule {}
