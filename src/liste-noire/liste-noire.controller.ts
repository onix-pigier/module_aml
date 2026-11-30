import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Utilisateur } from '../auth/utilisateur.decorator.js';
import { filtreListeNoireSchema, inscriptionSchema, numeroSchema, type FiltreListeNoire, type Inscription } from './liste-noire.schema.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Reponses, UtilisateurConformite } from '../documentation/openapi.js';
import { ListeNoireService, type InscriptionReponse } from './liste-noire.service.js';

/** Routes du service conformité : clé d'API + x-utilisateur (AGENTS.md §12). */
@ApiTags('Liste noire')
@UtilisateurConformite()
@Controller('aml/v1/liste-noire')
export class ListeNoireController {
  constructor(private readonly listeNoire: ListeNoireService) {}

  @Get()
  @ApiOperation({ summary: 'Lister les inscriptions' })
  @Reponses({ status: 200, description: 'Inscriptions, plus récentes d’abord (200 au plus)' }, 400)
  lister(@Utilisateur() _utilisateur: string, @Query({ schema: filtreListeNoireSchema }) filtre: FiltreListeNoire): Promise<InscriptionReponse[]> {
    return this.listeNoire.lister(filtre);
  }

  /** 201 ; cible invalide ou inconnue = 422 ; cible déjà inscrite = 409. */
  @Post()
  @ApiOperation({ summary: 'Inscrire manuellement une cible' })
  @Reponses({ status: 201, description: '{ numero, typeCible, telephone, origine, statut, … }' }, 400, 409, 422)
  inscrire(@Utilisateur() utilisateur: string, @Body({ schema: inscriptionSchema }) inscription: Inscription): Promise<InscriptionReponse> {
    return this.listeNoire.inscrire(utilisateur, inscription);
  }

  @Post(':numero/levee/demande')
  @HttpCode(200)
  @ApiOperation({ summary: 'Levée, étape 1 : demande' })
  @Reponses({ status: 200, description: 'Inscription en LEVEE_DEMANDEE' }, 404, 409, 422)
  demanderLevee(@Utilisateur() utilisateur: string, @Param('numero', { schema: numeroSchema }) numero: string): Promise<InscriptionReponse> {
    return this.listeNoire.demanderLevee(utilisateur, numero);
  }

  @Post(':numero/levee/validation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Levée, étape 2 : validation par un second utilisateur' })
  @Reponses({ status: 200, description: 'Inscription LEVEE' }, 404, 409, 422)
  validerLevee(@Utilisateur() utilisateur: string, @Param('numero', { schema: numeroSchema }) numero: string): Promise<InscriptionReponse> {
    return this.listeNoire.validerLevee(utilisateur, numero);
  }
}
