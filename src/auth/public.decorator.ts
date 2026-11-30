import { SetMetadata } from '@nestjs/common';

export const ROUTE_PUBLIQUE = 'aml:route-publique';

/**
 * Route servie sans clé d'API : réservé aux fichiers statiques de l'interface /admin, qui ne
 * contiennent aucune donnée. Toute donnée passe par les routes de l'API, protégées par le guard.
 */
export const Public = () => SetMetadata(ROUTE_PUBLIQUE, true);
