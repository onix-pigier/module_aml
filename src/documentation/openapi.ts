import { applyDecorators, type INestApplication } from '@nestjs/common';
import { ApiHeader, ApiResponse, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Schéma de sécurité : en-tête x-api-key exigé par le guard global (AGENTS.md §9). */
export const SECURITE_CLE_API = 'cle-api';

const DESCRIPTIONS: Record<number, string> = {
  200: 'Réponse rendue',
  201: 'Ressource créée',
  400: 'Requête mal formée (champ manquant, type ou format invalide)',
  401: "Clé d'API absente ou invalide",
  404: 'Ressource inconnue',
  409: "Conflit d'idempotence ou de statut",
  422: 'Donnée métier invalide (pays, devise, nature, agence, partenaire, téléphone…)',
  500: 'Erreur interne, sans verdict (fail-closed)',
  503: 'Base indisponible, sans verdict (fail-closed)',
};

/** Codes de réponse documentés d'une route (AGENTS.md §10) ; 401, 500 et 503 valent pour toutes. */
export function Reponses(succes: { status: 200 | 201; description: string }, ...erreurs: (400 | 404 | 409 | 422)[]) {
  return applyDecorators(
    ApiResponse(succes),
    ...[...erreurs, 401, 500, 503].map((status) => ApiResponse({ status, description: DESCRIPTIONS[status] })),
  );
}

/** Routes d’exploitation : nom de l’utilisateur, enregistré comme auteur (AGENTS.md §12). */
export const UtilisateurExploitation = () =>
  ApiHeader({
    name: 'x-utilisateur',
    required: true,
    description: "Nom de l'utilisateur (Exploitation ; absent = 400), enregistré comme auteur",
    // Prérempli par Swagger, Postman et Insomnia : sans exemple, l'auteur enregistré devenait « string ».
    example: 'awa.kone',
  });

/**
 * Documentation OpenAPI générée depuis le code et publiée sur /docs (docs/api.md, figure 12).
 * La page et le document (/docs-json) ne contiennent aucune donnée : ils sont servis sans clé ;
 * chaque route documentée exige la clé d'API.
 */
export function publierDocumentation(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Module AML InTouch')
    .setDescription(
      "Module AML indépendant appelé par API avant chaque transaction : il rend un verdict motivé " +
        "(AUTORISEE ou BLOQUEE), la plateforme garde la maîtrise de l'exécution. " +
        'Un verdict BLOQUEE est une réponse 200 : le verdict est dans le corps. ' +
        "Une erreur (500, 503) ne produit jamais d'autorisation.",
    )
    .setVersion('1.0')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, SECURITE_CLE_API)
    .addSecurityRequirements(SECURITE_CLE_API)
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
    customSiteTitle: 'Module AML — API',
  });
}
