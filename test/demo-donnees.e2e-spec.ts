import type { AddressInfo } from 'node:net';
import { rejouerDemo, verifierUrlLocale, type BilanDemo } from '../scripts/demo-donnees.js';
import { conformite, demarrerApp, remettreAZero, type Recette } from './recette/support/app.js';
import { CLE_API_TEST } from '../vitest.config.e2e.js';

/**
 * Script de données de démonstration (`npm run demo:donnees`) : rejoué par HTTP contre l'application
 * complète, avec l'horloge simulée de la recette à la place des pauses réelles (délai minimal de 10 s).
 * Il doit produire ce que /admin et les figures du mémoire montrent : cumuls non nuls, transaction
 * signalée (s17), alerte après exécution (s18), numéro et identité bannis (s19), et pouvoir être relancé.
 */
describe('Données de démonstration (npm run demo:donnees)', () => {
  let r: Recette;
  let url: string;
  const bilans: BilanDemo[] = [];

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
    await r.app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(r.app.getHttpServer().address() as AddressInfo).port}`;
    for (let i = 0; i < 2; i++) {
      bilans.push(await rejouerDemo({ url, cle: CLE_API_TEST, attendre: (s) => r.horloge.avancer(s) }));
    }
  });
  afterAll(() => r.app.close());

  it('refuse une API qui n’est pas locale (le script écrit des transactions et des inscriptions)', () => {
    expect(() => verifierUrlLocale('https://aml.example.com')).toThrow(/API locale seulement/);
    expect(() => verifierUrlLocale('http://localhost:3000')).not.toThrow();
    expect(() => verifierUrlLocale('http://127.0.0.1:3100')).not.toThrow();
  });

  it('peut être relancé : chaque passage utilise des numéros, des références et une identité neufs', () => {
    const [a, b] = bilans;
    expect(new Set([a!.procheDuPlafond.numero, b!.procheDuPlafond.numero, a!.bannissement.numero, b!.bannissement.numero]).size).toBe(4);
    expect(a!.ecartProfil.reference).not.toBe(b!.ecartProfil.reference);
  });

  it('cumuls non nuls : 465 000 / 500 000 F par jour pour le numéro proche du plafond (93 %)', async () => {
    const { numero } = bilans[0]!.procheDuPlafond;
    const res = await conformite(r.app, 'demo').get(`/aml/v1/accumulations/cumuls?paysCode=CI-TOUCH&typeCible=TELEPHONE&valeurCible=${encodeURIComponent(numero)}`).expect(200);
    expect(res.body.periodes).toContainEqual(expect.objectContaining({ periode: 'JOUR', perimetre: 'TOUS', nbTransactions: 2, montantCumule: 465_000 }));
    expect(res.body.regles).toContainEqual(expect.objectContaining({ regle: 'R_CUMUL_JOUR_NUMERO', cumul: 465_000, maximum: 500_000, taux: 93 }));
  });

  it('transactions signalées : le retrait à 90 % du plafond et l’écart au profil (score 101)', async () => {
    const res = await conformite(r.app, 'demo').get('/aml/v1/transactions-signalees').expect(200);
    const refs = (res.body as { reference: string; score: number }[]).map((t) => [t.reference, t.score]);
    expect(refs).toContainEqual([bilans[0]!.ecartProfil.reference, 101]);
    expect(refs).toContainEqual([bilans[0]!.procheDuPlafond.references[0], 90]);
  });

  it('alerte après exécution (R_CUMUL_CONFIRME_DEMO), trouvée par le filtre agence AG_TOTAL_05', async () => {
    const res = await conformite(r.app, 'demo').get('/aml/v1/alertes?agence=AG_TOTAL_05').expect(200);
    expect(res.body).toContainEqual(
      expect.objectContaining({ numero: bilans[0]!.alerteApres.alerte, consequence: 'ALERTE', regle: 'R_CUMUL_CONFIRME_DEMO', transaction: bilans[0]!.alerteApres.reference }),
    );
  });

  it('bannissement : numéro et identité inscrits (actifs), puis opération suivante bloquée par la liste noire', async () => {
    const { numero, inscription, referenceBloquee } = bilans[0]!.bannissement;
    const liste = (await conformite(r.app, 'demo').get('/aml/v1/liste-noire?statut=ACTIVE').expect(200)).body as { numero: string; typeCible: string; telephone: string | null; cause: string }[];
    expect(liste).toContainEqual(expect.objectContaining({ numero: inscription, typeCible: 'TELEPHONE', telephone: numero, cause: 'Règle R_NB_CONFIRME_DEMO : bannissement automatique' }));
    expect(liste.filter((i) => i.typeCible === 'IDENTITE')).toHaveLength(2); // une identité par passage
    const bloquee = await r.prisma.transaction.findUniqueOrThrow({ where: { reference: referenceBloquee } });
    expect(bloquee.verdict).toBe('BLOQUEE');
    expect(await r.prisma.alerte.count({ where: { transactionRef: referenceBloquee, regleCode: 'R_LISTE_NOIRE_CI' } })).toBeGreaterThan(0);
  });
});
