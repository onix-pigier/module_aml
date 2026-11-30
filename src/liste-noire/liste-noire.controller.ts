import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Utilisateur } from '../auth/utilisateur.decorator.js';
import { filtreListeNoireSchema, inscriptionSchema, numeroSchema, type FiltreListeNoire, type Inscription } from './liste-noire.schema.js';
import { ListeNoireService, type InscriptionReponse } from './liste-noire.service.js';

/** Routes du service conformité : clé d'API + x-utilisateur (AGENTS.md §12). */
@Controller('aml/v1/liste-noire')
export class ListeNoireController {
  constructor(private readonly listeNoire: ListeNoireService) {}

  @Get()
  lister(@Utilisateur() _utilisateur: string, @Query({ schema: filtreListeNoireSchema }) filtre: FiltreListeNoire): Promise<InscriptionReponse[]> {
    return this.listeNoire.lister(filtre);
  }

  /** 201 ; cible invalide ou inconnue = 422 ; cible déjà inscrite = 409. */
  @Post()
  inscrire(@Utilisateur() utilisateur: string, @Body({ schema: inscriptionSchema }) inscription: Inscription): Promise<InscriptionReponse> {
    return this.listeNoire.inscrire(utilisateur, inscription);
  }

  @Post(':numero/levee/demande')
  @HttpCode(200)
  demanderLevee(@Utilisateur() utilisateur: string, @Param('numero', { schema: numeroSchema }) numero: string): Promise<InscriptionReponse> {
    return this.listeNoire.demanderLevee(utilisateur, numero);
  }

  @Post(':numero/levee/validation')
  @HttpCode(200)
  validerLevee(@Utilisateur() utilisateur: string, @Param('numero', { schema: numeroSchema }) numero: string): Promise<InscriptionReponse> {
    return this.listeNoire.validerLevee(utilisateur, numero);
  }
}
