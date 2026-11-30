// Module 4 — tests demandés par la revue de fin de module (code-reviewer) : M1, M2, M4, L2, L4,
// L10 et choix 22 (AGENTS.md §12). Chaque test échoue sur le code d'avant la correction.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI, reference } from '../recette/support/donnees.js';
import { sousVerrouTenu } from './support.js';

const AG_B2B = 'AG_B2B_T1'; // agence d'un autre partenaire que PART_TOTAL (créée pour ce fichier)
const AG_PART_INACTIF = 'AG_PINACT_T1'; // agence active d'un partenaire inactif
const PART_INACTIF = 'PART_INACT_T1';

describe('Pipeline — corrections de la revue du module 4', () => {
  let r: Recette;

  beforeAll(async () => {
    r = await demarrerApp();
    await r.prisma.partenaireReseau.upsert({
      where: { code: PART_INACTIF },
      create: { code: PART_INACTIF, type: 'DISTRIBUTEUR', raisonSociale: 'Partenaire inactif (test)', statut: 'INACTIF' },
      update: { statut: 'INACTIF' },
    });
    for (const [code, partenaireCode] of [
      [AG_B2B, 'PART_B2B_01'],
      [AG_PART_INACTIF, PART_INACTIF],
    ]) {
      await r.prisma.agence.upsert({
        where: { code },
        create: { code, libelle: `${code} (test)`, partenaireCode, statut: 'ACTIF' },
        update: { partenaireCode, statut: 'ACTIF' },
      });
    }
  });
  afterAll(async () => {
    await remettreAZero(r); // IMPLIQUER et LISTE_NOIRE référencent ces agences
    await r.prisma.agence.deleteMany({ where: { code: { in: [AG_B2B, AG_PART_INACTIF] } } });
    await r.prisma.partenaireReseau.deleteMany({ where: { code: PART_INACTIF } });
    await r.app.close();
  });
  beforeEach(() => remettreAZero(r));

  const evaluer = (champs: Parameters<typeof demande>[0]) => plateforme(r.app).post('/aml/v1/evaluations', demande(champs, r.horloge.maintenant()));
  const simuler = (champs: Parameters<typeof demande>[0]) =>
    plateforme(r.app).post('/aml/v1/evaluations/simulation', demande(champs, r.horloge.maintenant()));
  const inscrireTelephone = (telephone: string, serviceCode: string | null = null) =>
    r.prisma.listeNoire.create({ data: { typeCible: 'TELEPHONE', telephone, cause: 'test', origine: 'MANUELLE', serviceCode } });

  describe('choix 22 — partenaire de la transaction', () => {
    it('deux agences de partenaires différents : le partenaire de l’agence d’origine porte la transaction', async () => {
      const d = { serviceCode: 'MTN_CASHOUT', montant: 10_000, agenceOrigine: 'AG_TOTAL_01', agenceDestination: AG_B2B };
      const res = await evaluer({ ...d, reference: reference('P22') }).expect(200);
      const t = await r.prisma.transaction.findUniqueOrThrow({ where: { reference: res.body.reference } });
      expect(t.partenaireCode).toBe('PART_TOTAL');
    });

    it('partenaireCode = partenaire de l’agence de destination seulement → 422', async () => {
      await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, agenceOrigine: 'AG_TOTAL_01', agenceDestination: AG_B2B, partenaireCode: 'PART_B2B_01' }).expect(422);
      expect(await r.prisma.transaction.count()).toBe(0);
    });

    it('partenaireCode = partenaire de l’agence d’origine → accepté', async () => {
      await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, agenceOrigine: 'AG_TOTAL_01', agenceDestination: AG_B2B, partenaireCode: 'PART_TOTAL' }).expect(200);
    });

    it('agence de destination active dont le partenaire est inactif → 422 (revue L4)', async () => {
      await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, agenceOrigine: 'AG_TOTAL_01', agenceDestination: AG_PART_INACTIF }).expect(422);
      expect(await r.prisma.transaction.count()).toBe(0);
    });
  });

  it('M1 — VISER : l’agence non visée présente dans la transaction n’est pas mesurée par la règle', async () => {
    // 5 retraits à AG_TOTAL_01 seule (montants distincts : pas de série) : R_NB_AGENCE_HEURE vise AG_TOTAL_03 seule.
    for (let i = 0; i < 5; i++) {
      await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000 + i, agenceOrigine: 'AG_TOTAL_01' }).expect(200);
    }
    // 6e opération à AG_TOTAL_01 avec AG_TOTAL_03 en destination : AG_TOTAL_03 en est à 1/5.
    const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_100, agenceOrigine: 'AG_TOTAL_01', agenceDestination: 'AG_TOTAL_03' }).expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
    const nb = res.body.controles.filter((c: { regle: string }) => c.regle === 'R_NB_AGENCE_HEURE');
    expect(nb).toEqual([expect.objectContaining({ resultat: 'CONFORME', valeurMesuree: 1, seuil: 5 })]);
    const comparer = await r.prisma.comparer.findMany({ where: { regleCode: 'R_NB_AGENCE_HEURE' }, include: { accumulation: true } });
    expect(new Set(comparer.map((c) => c.accumulation.valeurCible))).toEqual(new Set(['AG_TOTAL_03']));
  });

  describe('M2 — liste noire relue sous le verrou des compteurs', () => {
    it('une inscription validée pendant l’attente du verrou bloque l’évaluation (au lieu de l’autoriser)', async () => {
      const num = numeroCI();
      await evaluer({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }).expect(200); // crée les compteurs
      r.horloge.avancer(60);
      let inscription = '';
      const [res] = await sousVerrouTenu(
        r.prisma,
        num.e164,
        1,
        () => [evaluer({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }).then((x) => x)],
        async () => (inscription = (await inscrireTelephone(num.e164)).numero),
      );
      if (res.status !== 'fulfilled') throw res.reason;
      expect(res.value.status).toBe(200);
      expect(res.value.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, cumuls: [] });
      expect(motif(res.value.body, 'R_LISTE_NOIRE_CI')).toBeDefined();
      expect(res.value.body.alertes).toEqual([expect.objectContaining({ consequence: 'BLOCAGE', listeNoire: inscription })]);
    });

    it('deux BANNIR simultanés sur le même numéro : une seule inscription TELEPHONE (× 3)', async () => {
      for (let tour = 1; tour <= 3; tour++) {
        await remettreAZero(r);
        const num = numeroCI();
        await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 1_000, numeroOrigine: num.national }).expect(200);
        r.horloge.avancer(60);
        const resultats = await sousVerrouTenu(r.prisma, num.e164, 2, () =>
          [1, 2].map(() => evaluer({ serviceCode: 'MTN_CASHOUT', montant: 2_500_000, numeroOrigine: num.national }).then((x) => x)),
        );
        const reponses = resultats.map((x) => {
          if (x.status !== 'fulfilled') throw x.reason;
          return x.value;
        });
        expect(reponses.map((x) => [x.status, x.body.verdict]), `tour ${tour}`).toEqual([
          [200, 'BLOQUEE'],
          [200, 'BLOQUEE'],
        ]);
        expect(await r.prisma.listeNoire.count({ where: { typeCible: 'TELEPHONE', telephone: num.e164 } }), `tour ${tour}`).toBe(1);
        // L'une a banni (R_INTERDICTION), l'autre a été bloquée par l'inscription de la première.
        expect(reponses.map((x) => (motif(x.body, 'R_INTERDICTION') ? 'BANNIR' : motif(x.body, 'R_LISTE_NOIRE_CI') ? 'LISTEE' : '?')).sort()).toEqual([
          'BANNIR',
          'LISTEE',
        ]);
      }
    });
  });

  describe('M4 — idempotence sur le chemin « partie listée » (sans verrou de compteur)', () => {
    it('deux envois simultanés identiques : même réponse, une seule transaction (× 10)', async () => {
      const num = numeroCI();
      await inscrireTelephone(num.e164);
      for (let tour = 1; tour <= 10; tour++) {
        const d = demande({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }, r.horloge.maintenant());
        const [a, b] = await Promise.all([1, 2].map(() => plateforme(r.app).post('/aml/v1/evaluations', d)));
        expect([a.status, b.status], `tour ${tour}`).toEqual([200, 200]);
        expect(a.body, `tour ${tour}`).toEqual(b.body);
        expect(await r.prisma.transaction.count({ where: { reference: d.reference } })).toBe(1);
      }
    });

    it('même référence, autre clé : 409 en séquentiel', async () => {
      const num = numeroCI();
      await inscrireTelephone(num.e164);
      const d = demande({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }, r.horloge.maintenant());
      await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
      await plateforme(r.app).post('/aml/v1/evaluations', { ...d, cleIdempotence: `${d.cleIdempotence}-B` }).expect(409);
    });

    it('même référence, deux clés, envois simultanés : un 200 et un 409 (× 10)', async () => {
      const num = numeroCI();
      await inscrireTelephone(num.e164);
      for (let tour = 1; tour <= 10; tour++) {
        const d = demande({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }, r.horloge.maintenant());
        const statuts = (
          await Promise.all([d, { ...d, cleIdempotence: `${d.cleIdempotence}-B` }].map((x) => plateforme(r.app).post('/aml/v1/evaluations', x)))
        ).map((x) => x.status);
        expect(statuts.sort((a, b) => a - b), `tour ${tour}`).toEqual([200, 409]);
      }
    });
  });

  describe('M4 — simulation sans effet', () => {
    it('simulation d’un BANNIR (2 500 000 F, identité) : bloquée, aucune inscription, alerte, transaction ni compteur', async () => {
      const num = numeroCI();
      const res = await simuler({
        serviceCode: 'MTN_CASHOUT',
        montant: 2_500_000,
        numeroOrigine: num.national,
        identiteDeclaree: { nom: 'Koné', prenom: 'Awa', dateNaissance: '1990-01-01' },
      }).expect(200);
      expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 500, alertes: [] });
      expect(motif(res.body, 'R_INTERDICTION')).toBeDefined();
      expect(await r.prisma.listeNoire.count()).toBe(0);
      expect(await r.prisma.alerte.count()).toBe(0);
      expect(await r.prisma.transaction.count()).toBe(0);
      expect(await r.prisma.accumulation.count()).toBe(0);
    });

    it('simulation sur une partie listée : bloquée, aucune alerte ni transaction', async () => {
      const num = numeroCI();
      await inscrireTelephone(num.e164);
      const res = await simuler({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }).expect(200);
      expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, alertes: [] });
      expect(motif(res.body, 'R_LISTE_NOIRE_CI')).toBeDefined();
      expect(await r.prisma.alerte.count()).toBe(0);
      expect(await r.prisma.transaction.count()).toBe(0);
    });
  });

  describe('M4 — correspondances en liste noire', () => {
    it('identité retrouvée par le numéro de pièce, saisi avec espaces et tiret (L10)', async () => {
      await r.prisma.listeNoire.create({
        data: { typeCible: 'IDENTITE', nom: 'KONE', prenoms: 'AWA', dateLieuNaissance: '01/01/1990', numeroPiece: 'CI0099887', cause: 'test', origine: 'MANUELLE' },
      });
      const res = await evaluer({
        serviceCode: 'WAVE_PAIEMENT',
        montant: 1_000,
        numeroOrigine: numeroCI().national,
        identiteDeclaree: { nom: 'Diallo', prenom: 'Mamadou', dateNaissance: '1985-05-05', numeroPiece: 'ci 0099-887' },
      }).expect(200);
      expect(res.body.verdict).toBe('BLOQUEE');
      expect(motif(res.body, 'R_LISTE_NOIRE_CI')).toBeDefined();
    });

    it('inscription limitée à un service : bloque ce service seulement', async () => {
      const num = numeroCI();
      await inscrireTelephone(num.e164, 'MTN_CASHOUT');
      const autre = await evaluer({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }).expect(200);
      expect(autre.body.verdict).toBe('AUTORISEE');
      r.horloge.avancer(60);
      const vise = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 1_000, numeroOrigine: num.national }).expect(200);
      expect(vise.body.verdict).toBe('BLOQUEE');
      expect(motif(vise.body, 'R_LISTE_NOIRE_CI')).toBeDefined();
    });

    it('agence inscrite : bloque aussi en destination', async () => {
      await r.prisma.listeNoire.create({ data: { typeCible: 'AGENCE', agenceCode: 'AG_TOTAL_02', cause: 'test', origine: 'MANUELLE' } });
      const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 1_000, numeroOrigine: numeroCI().national, agenceDestination: 'AG_TOTAL_02' }).expect(200);
      expect(res.body.verdict).toBe('BLOQUEE');
      expect(res.body.alertes[0].motif).toContain('AGENCE AG_TOTAL_02');
    });

    it('deux parties listées : un seul contrôle R_LISTE_NOIRE, une alerte par inscription (L2)', async () => {
      const num = numeroCI();
      await inscrireTelephone(num.e164);
      await r.prisma.listeNoire.create({
        data: { typeCible: 'IDENTITE', nom: 'KONE', prenoms: 'AWA', dateLieuNaissance: '01/01/1990', cause: 'test', origine: 'MANUELLE' },
      });
      const res = await evaluer({
        serviceCode: 'WAVE_PAIEMENT',
        montant: 1_000,
        numeroOrigine: num.national,
        identiteDeclaree: { nom: 'Koné', prenom: 'Awa', dateNaissance: '1990-01-01' },
      }).expect(200);
      expect(res.body.controles).toHaveLength(1);
      expect(res.body.motifs).toHaveLength(1);
      expect(res.body.alertes).toHaveLength(2);
    });
  });

  it('rejeu : GET /transactions/{ref} rend la réponse avec les clés dans le même ordre (L1, colonne json)', async () => {
    const res = await evaluer({ serviceCode: 'WAVE_PAIEMENT', montant: 15_000, numeroOrigine: numeroCI().national }).expect(200);
    const rejeu = await plateforme(r.app).get(`/aml/v1/transactions/${res.body.reference}`).expect(200);
    expect(rejeu.text).toBe(res.text);
  });
});
