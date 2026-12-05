import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { AccumulationsService } from './accumulations.service.js';

/**
 * Libération automatique des réservations jamais confirmées : toutes les EXPIRATION_INTERVALLE_SECONDES
 * (60 s par défaut ; 0 = désactivé), le module appelle lui-même `AccumulationsService.expirer`, comme la
 * route POST /aml/v1/reservations/expirer, qui reste disponible. Sans dépendance de planification
 * (setInterval). Un passage qui n'est pas fini fait sauter le suivant. Plusieurs instances peuvent
 * tourner en même temps : chaque libération est une transition conditionnelle sous le verrou des
 * compteurs (une réservation n'est libérée qu'une fois). Une réservation expire donc entre
 * RESERVATION_TTL_SECONDES et RESERVATION_TTL_SECONDES + l'intervalle après son évaluation.
 */
@Injectable()
export class MinuteurExpiration implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MinuteurExpiration.name);
  private readonly intervalleSecondes: number;
  private minuteur: ReturnType<typeof setInterval> | null = null;
  private enCours = false;

  constructor(
    private readonly accumulations: AccumulationsService,
    config: ConfigService<Env, true>,
  ) {
    this.intervalleSecondes = config.get('EXPIRATION_INTERVALLE_SECONDES', { infer: true });
  }

  onApplicationBootstrap(): void {
    if (this.intervalleSecondes === 0) {
      this.logger.log('Minuteur d’expiration désactivé (EXPIRATION_INTERVALLE_SECONDES = 0)');
      return;
    }
    this.minuteur = setInterval(() => void this.passage(), this.intervalleSecondes * 1000);
    this.minuteur.unref(); // n'empêche pas l'arrêt du processus
  }

  onModuleDestroy(): void {
    if (this.minuteur) clearInterval(this.minuteur);
    this.minuteur = null;
  }

  /** Un passage d'expiration ; ne lève jamais (les erreurs sont journalisées, le passage suivant réessaie). */
  async passage(): Promise<void> {
    if (this.enCours) return;
    this.enCours = true;
    try {
      const { liberees, echecs } = await this.accumulations.expirer();
      if (liberees > 0 || echecs.length > 0) {
        this.logger.log(`Expiration : ${liberees} réservation(s) libérée(s), ${echecs.length} échec(s)`);
      }
    } catch (erreur) {
      const code = (erreur as { code?: string }).code ?? (erreur as Error).name;
      this.logger.error(`Passage d’expiration impossible (${code}) : retenté au prochain intervalle`);
    } finally {
      this.enCours = false;
    }
  }
}
