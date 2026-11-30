// Scénario 3 : plafond journalier dépassé (510 000 / 500 000 F) → bloquée, motif et alerte.
// 450 000 F puis, 15 s plus tard (délai de 10 s respecté), 60 000 F sur le même numéro.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 3 — Plafond journalier dépassé (510 000 / 500 000 F)', () => {
  let r: Recette;
  const num = numeroCI();
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('bloquée avec motif, alerte de blocage, aucun cumul réservé', async () => {
    const api = plateforme(r.app);
    const d1 = demande({ serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: num.national }, r.horloge.maintenant());
    await api.post('/aml/v1/evaluations', d1).expect(200).expect((res) => expect(res.body.verdict).toBe('AUTORISEE'));

    r.horloge.avancer(15);
    const d2 = demande({ serviceCode: 'MTN_CASHOUT', montant: 60_000, numeroOrigine: num.national }, r.horloge.maintenant());
    const res = await api.post('/aml/v1/evaluations', d2).expect(200);

    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 102, niveau: 'DEPASSE', signalee: false, statutOperationnel: 'EN_ATTENTE', cumuls: [] });
    expect(motif(res.body, 'R_CUMUL_JOUR_NUMERO')).toEqual({
      regle: 'R_CUMUL_JOUR_NUMERO',
      famille: 'REGLEMENTAIRE',
      intitule: 'Un numéro ne doit pas dépasser 500 000 F cumulés par jour',
      resultat: 'VIOLEE',
      valeurMesuree: 510_000,
      seuil: 500_000,
      taux: 102,
    });
    expect(res.body.alertes).toHaveLength(1);
    expect(res.body.alertes[0]).toMatchObject({ consequence: 'BLOCAGE', listeNoire: null });
    expect(res.body.alertes[0].motif).toContain('[R_CUMUL_JOUR_NUMERO]');
    expect(res.body.alertes[0].motif).toContain(`TELEPHONE ${num.e164}`);
  });

  it('la transaction bloquée ne gonfle pas le cumul et l’alerte est enregistrée', async () => {
    const compteur = await r.prisma.accumulation.findFirstOrThrow({
      where: { typeCible: 'TELEPHONE', valeurCible: num.e164, periode: 'JOUR', perimetre: 'TOUS' },
    });
    expect(compteur.cumul).toBe(450_000n);
    expect(compteur.nbTransactions).toBe(1);
    const alertes = await r.prisma.alerte.findMany();
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toMatchObject({ regleCode: 'R_CUMUL_JOUR_NUMERO', consequence: 'BLOCAGE', statutTraitement: 'NOUVELLE' });
  });
});
