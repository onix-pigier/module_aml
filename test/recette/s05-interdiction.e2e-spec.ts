// Scénario 5 : règle d'interdiction (2 500 000 F) → bloquée, numéro et identité inscrits en liste noire.
// R_INTERDICTION (BANNIR, 2 500 000/2 000 000 = 125) + R_CUMUL_JOUR_NUMERO (BLOQUER, 500) : deux motifs.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 5 — Règle d’interdiction (2 500 000 F)', () => {
  let r: Recette;
  const num = numeroCI();
  const identite = { nom: 'N’Guessan', prenom: 'Élise', dateNaissance: '1988-03-14', lieuNaissance: 'Bouaké', numeroPiece: 'CI0012345678' };

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('bloquée avec deux motifs et deux alertes (bannissement + blocage)', async () => {
    const d = demande(
      { serviceCode: 'MTN_CASHOUT', montant: 2_500_000, numeroOrigine: num.national, identiteDeclaree: identite },
      r.horloge.maintenant(),
    );

    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);

    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 500, niveau: 'DEPASSE', cumuls: [] });
    expect(motif(res.body, 'R_INTERDICTION')).toMatchObject({ resultat: 'VIOLEE', valeurMesuree: 2_500_000, seuil: 2_000_000, taux: 125 });
    expect(motif(res.body, 'R_CUMUL_JOUR_NUMERO')).toMatchObject({ resultat: 'VIOLEE', valeurMesuree: 2_500_000, seuil: 500_000, taux: 500 });
    expect(res.body.motifs).toHaveLength(2);
    // Une alerte par règle violée et par cible (AGENTS.md §6) : R_INTERDICTION et R_CUMUL sur le numéro.
    expect(res.body.alertes).toHaveLength(2);

    const bannissement = res.body.alertes.find((a: { consequence: string }) => a.consequence === 'BANNISSEMENT');
    const blocage = res.body.alertes.find((a: { consequence: string }) => a.consequence === 'BLOCAGE');
    expect(bannissement.motif).toContain('[R_INTERDICTION]');
    // RG 23 : l'alerte de bannissement porte l'inscription qu'elle provoque (champ présent et non nul).
    // Choix 2 : c'est l'inscription du numéro (TELEPHONE), pas celle de l'identité.
    const inscriptionNumero = await r.prisma.listeNoire.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', telephone: num.e164 } });
    expect(bannissement.listeNoire).toBe(inscriptionNumero.numero);
    expect(blocage.motif).toContain('[R_CUMUL_JOUR_NUMERO]');
    expect(blocage.listeNoire).toBeNull();
  });

  it('numéro et identité inscrits automatiquement en liste noire', async () => {
    const inscriptions = await r.prisma.listeNoire.findMany({ orderBy: { typeCible: 'asc' } });
    expect(inscriptions.map((i) => i.typeCible).sort()).toEqual(['IDENTITE', 'TELEPHONE']);
    for (const i of inscriptions) {
      expect(i).toMatchObject({ origine: 'AUTOMATIQUE', statut: 'ACTIVE', serviceCode: null });
      expect(i.cause).toBeTruthy();
    }
    expect(inscriptions.find((i) => i.typeCible === 'TELEPHONE')?.telephone).toBe(num.e164);
    const id = inscriptions.find((i) => i.typeCible === 'IDENTITE')!;
    // AGENTS.md §12 : NFKD, sans diacritiques, majuscules, lettres uniquement.
    expect(id.nom).toBe('NGUESSAN');
    expect(id.prenoms).toBe('ELISE');
    expect(id.dateLieuNaissance).toMatch(/^14\/03\/1988, /);
    expect(id.numeroPiece).toBe('CI0012345678');
  });

  it('le numéro banni est ensuite bloqué, même en destination et pour un petit montant', async () => {
    r.horloge.avancer(60);
    const autre = numeroCI();
    const d = demande(
      { serviceCode: 'MTN_CASHIN', montant: 1_000, numeroOrigine: autre.national, numeroDestination: num.national },
      r.horloge.maintenant(),
    );
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE', cumuls: [] });
    expect(motif(res.body, 'R_LISTE_NOIRE_CI')).toMatchObject({ resultat: 'VIOLEE' });
    // RG 23 : l'alerte porte l'inscription détectée, ici celle du numéro.
    const inscriptionTel = await r.prisma.listeNoire.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', telephone: num.e164 } });
    expect(res.body.alertes[0].listeNoire).toBe(inscriptionTel.numero);
  });

  it('l’identité bannie est reconnue sur un autre numéro (casse et accents normalisés)', async () => {
    r.horloge.avancer(60);
    const autre = numeroCI();
    const d = demande(
      {
        serviceCode: 'WAVE_PAIEMENT',
        montant: 1_000,
        numeroOrigine: autre.national,
        identiteDeclaree: { nom: "n'guessan", prenom: 'ELISE', dateNaissance: '1988-03-14' },
      },
      r.horloge.maintenant(),
    );
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE' });
    expect(motif(res.body, 'R_LISTE_NOIRE_CI')).toMatchObject({ resultat: 'VIOLEE', valeurMesuree: null, seuil: null, taux: null });
    expect(res.body.motifs).toHaveLength(1);
  });

  it('nom et prénom seuls ne suffisent pas : autre date de naissance → pas de correspondance', async () => {
    r.horloge.avancer(60);
    const autre = numeroCI();
    const d = demande(
      {
        serviceCode: 'WAVE_PAIEMENT',
        montant: 1_000,
        numeroOrigine: autre.national,
        identiteDeclaree: { nom: 'N’Guessan', prenom: 'Élise', dateNaissance: '1990-01-01' },
      },
      r.horloge.maintenant(),
    );
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
  });
});
