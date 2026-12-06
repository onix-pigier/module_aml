// Module 3 — preuve de concurrence AVANT le pipeline (AGENTS.md §8) :
// 25 réservations simultanées sur une agence plafonnée à 5 → exactement 5, 0 erreur, 0 interblocage,
// rejoué 20 fois. Pool PostgreSQL réel (DB_POOL_MAX par défaut = 10 < 25 requêtes).
import { AccumulationsService } from '../../src/accumulations/accumulations.service.js';
import { clesCompteurs, type CibleCompteur } from '../../src/accumulations/compteurs.js';
import { DEBUT_RECETTE, demarrerApp, remettreAZero, type Recette } from '../recette/support/app.js';
import { numeroCI } from '../recette/support/donnees.js';
import { creerTransaction, sousVerrouTenu, sousVerrouTenuDansLOrdre } from './support.js';

const AGENCE: CibleCompteur = { typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03' };
const PLAFOND = 5;
const TOURS = 20;

describe('Accumulations — concurrence (PostgreSQL réel)', () => {
  let r: Recette;
  let svc: AccumulationsService;
  let sequence = 0;

  beforeAll(async () => {
    r = await demarrerApp();
    svc = r.app.get(AccumulationsService);
  });
  afterAll(() => r.app.close());

  /** Noyau du futur niveau 3 : verrouiller, mesurer sous verrou, décider, réserver. */
  function retrait(numero: string, montant: bigint, cibles: CibleCompteur[] = [{ typeCible: 'TELEPHONE', valeurCible: numero }, AGENCE]) {
    const reference = `INT-${++sequence}`;
    return r.prisma.enTransaction(async (tx) => {
      const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', 'PAYIN', cibles, DEBUT_RECETTE));
      const agence = compteurs.find((c) => c.typeCible === 'AGENCE' && c.perimetre === 'PAYIN' && c.periode === 'HEURE')!;
      const autorisee = agence.nbTransactions + 1 <= PLAFOND;
      await creerTransaction(tx, reference, {
        montant,
        numeroOrigine: numero,
        verdict: autorisee ? 'AUTORISEE' : 'BLOQUEE',
        dateEvaluation: DEBUT_RECETTE,
      });
      if (autorisee) await svc.reserver(tx, reference, compteurs, montant, 'PAYIN');
      return { reference, autorisee };
    });
  }

  it(`25 réservations simultanées → exactement ${PLAFOND}, 0 erreur, 0 interblocage (× ${TOURS})`, async () => {
    for (let tour = 1; tour <= TOURS; tour++) {
      await remettreAZero(r);
      const numeros = Array.from({ length: 25 }, () => numeroCI().e164);

      const resultats = await Promise.allSettled(numeros.map((n, i) => retrait(n, 10_001n + BigInt(i))));

      const erreurs = resultats.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason));
      expect(erreurs, `tour ${tour} : erreurs`).toEqual([]);
      const ok = resultats.map((x) => (x as PromiseFulfilledResult<{ autorisee: boolean; reference: string }>).value);
      const autorisees = ok.filter((x) => x.autorisee);
      expect(autorisees, `tour ${tour}`).toHaveLength(PLAFOND);

      // Compteurs exacts : les 8 compteurs de l'agence valent 5 et la somme des montants réservés.
      const transactionsAutorisees = await r.prisma.transaction.findMany({ where: { verdict: 'AUTORISEE' } });
      expect(transactionsAutorisees.map((t) => t.reference).sort()).toEqual(autorisees.map((x) => x.reference).sort());
      const montantAttendu = transactionsAutorisees.reduce((s, t) => s + t.montant, 0n);
      const agence = await r.prisma.accumulation.findMany({ where: { typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03' } });
      expect(agence, `tour ${tour}`).toHaveLength(8);
      for (const c of agence) {
        expect(c.nbTransactions, `tour ${tour} ${c.perimetre} ${c.periode}`).toBe(PLAFOND);
        expect(c.cumul, `tour ${tour} ${c.perimetre} ${c.periode}`).toBe(montantAttendu);
      }
      // 5 transactions × 16 compteurs (téléphone 8 + agence 8), toutes PROVISOIRE.
      expect(await r.prisma.alimenter.count({ where: { etat: 'PROVISOIRE' } })).toBe(PLAFOND * 16);
      expect(await r.prisma.alimenter.count()).toBe(PLAFOND * 16);
    }
  });

  it('transactions croisées (A→B pendant B→A, cibles dans un ordre quelconque) : aucun interblocage', async () => {
    await remettreAZero(r);
    const a = numeroCI().e164;
    const b = numeroCI().e164;
    const telA: CibleCompteur = { typeCible: 'TELEPHONE', valeurCible: a };
    const telB: CibleCompteur = { typeCible: 'TELEPHONE', valeurCible: b };
    const ordres = [[telA, telB, AGENCE], [AGENCE, telB, telA], [telB, AGENCE, telA], [telA, AGENCE, telB]];

    const resultats = await Promise.allSettled(
      Array.from({ length: 40 }, (_, i) =>
        r.prisma.enTransaction(async (tx) => {
          const ref = `CROISE-${++sequence}`;
          const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', 'PAYIN', ordres[i % ordres.length], DEBUT_RECETTE));
          await creerTransaction(tx, ref, { montant: 1_000n, numeroOrigine: a, numeroDestination: b, dateEvaluation: DEBUT_RECETTE });
          await svc.reserver(tx, ref, compteurs, 1_000n, 'PAYIN');
        }),
      ),
    );

    expect(resultats.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason))).toEqual([]);
    for (const valeur of [a, b, 'AG_TOTAL_03']) {
      const compteurs = await r.prisma.accumulation.findMany({ where: { valeurCible: valeur } });
      expect(compteurs).toHaveLength(8);
      for (const c of compteurs) expect(c).toMatchObject({ nbTransactions: 40, cumul: 40_000n });
    }
  });

  it('évaluations et libérations mêlées sur des compteurs partagés : aucun interblocage, compteurs exacts', async () => {
    await remettreAZero(r);
    const a = numeroCI().e164;
    const b = numeroCI().e164;
    const telA: CibleCompteur = { typeCible: 'TELEPHONE', valeurCible: a };
    const telB: CibleCompteur = { typeCible: 'TELEPHONE', valeurCible: b };
    const reserver = (ref: string, cibles: CibleCompteur[]) =>
      r.prisma.enTransaction(async (tx) => {
        const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', 'PAYIN', cibles, DEBUT_RECETTE));
        await creerTransaction(tx, ref, { montant: 1_000n, numeroOrigine: a, numeroDestination: b, dateEvaluation: DEBUT_RECETTE });
        await svc.reserver(tx, ref, compteurs, 1_000n, 'PAYIN');
      });
    const anciennes = Array.from({ length: 10 }, (_, i) => `MELE-A-${++sequence}-${i}`);
    for (const ref of anciennes) await reserver(ref, [telA, telB, AGENCE]);

    const ordres = [[telB, AGENCE, telA], [AGENCE, telA, telB], [telA, telB, AGENCE]];
    const resultats = await Promise.allSettled([
      ...anciennes.map((ref) => r.prisma.enTransaction((tx) => svc.liberer(tx, ref))),
      ...Array.from({ length: 10 }, (_, i) => reserver(`MELE-N-${++sequence}`, ordres[i % ordres.length])),
    ]);

    expect(resultats.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason))).toEqual([]);
    for (const valeur of [a, b, 'AG_TOTAL_03']) {
      for (const c of await r.prisma.accumulation.findMany({ where: { valeurCible: valeur } })) {
        expect(c).toMatchObject({ nbTransactions: 10, cumul: 10_000n });
      }
    }
  });

  describe('libération et confirmation', () => {
    async function reserverUne(montant = 50_000n, dateEvaluation = DEBUT_RECETTE) {
      const numero = numeroCI().e164;
      const reference = `RES-${++sequence}`;
      await r.prisma.enTransaction(async (tx) => {
        const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', 'PAYIN', [{ typeCible: 'TELEPHONE', valeurCible: numero }], DEBUT_RECETTE));
        await creerTransaction(tx, reference, { montant, numeroOrigine: numero, dateEvaluation });
        await svc.reserver(tx, reference, compteurs, montant, 'PAYIN');
      });
      const compteurs = () => r.prisma.accumulation.findMany({ where: { valeurCible: numero } });
      return { numero, reference, compteurs };
    }

    beforeEach(() => remettreAZero(r));

    it('8 libérations simultanées de la même transaction (toutes ont lu PROVISOIRE) : une seule effective', async () => {
      const { numero, reference, compteurs } = await reserverUne();
      // Pool de 10 : 1 connexion pour le bloqueur, 1 pour l'observation, 8 libérations.
      const resultats = await sousVerrouTenu(r.prisma, numero, 8, () =>
        Array.from({ length: 8 }, () => r.prisma.enTransaction((tx) => svc.liberer(tx, reference))),
      );

      expect(resultats.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason))).toEqual([]);
      const liberees = resultats.map((x) => (x as PromiseFulfilledResult<number>).value);
      expect(liberees.reduce((s, n) => s + n, 0)).toBe(8); // 8 réservations libérées une seule fois au total
      expect(liberees.filter((n) => n > 0)).toHaveLength(1);
      for (const c of await compteurs()) expect(c).toMatchObject({ nbTransactions: 0, cumul: 0n, solde: 0n });
      expect(await r.prisma.alimenter.count({ where: { transactionRef: reference, etat: 'LIBEREE' } })).toBe(8);
    });

    it('libération puis nouvelle libération : idempotente (0)', async () => {
      const { reference } = await reserverUne();
      expect(await r.prisma.enTransaction((tx) => svc.liberer(tx, reference))).toBe(8);
      expect(await r.prisma.enTransaction((tx) => svc.liberer(tx, reference))).toBe(0);
    });

    it('confirmation : PROVISOIRE → CONFIRMEE, compteurs inchangés ; reconfirmer ne recompte pas', async () => {
      const { reference, compteurs } = await reserverUne(70_000n);
      expect(await r.prisma.enTransaction((tx) => svc.confirmer(tx, reference))).toEqual({ confirmees: 8, recomptees: 0 });
      expect(await r.prisma.enTransaction((tx) => svc.confirmer(tx, reference))).toEqual({ confirmees: 0, recomptees: 0 });
      for (const c of await compteurs()) expect(c).toMatchObject({ nbTransactions: 1, cumul: 70_000n });
      // Une réservation confirmée n'est plus libérable.
      expect(await r.prisma.enTransaction((tx) => svc.liberer(tx, reference))).toBe(0);
    });

    it('confirmation après expiration : recomptée une seule fois (AGENTS.md §12)', async () => {
      const { reference, compteurs } = await reserverUne(70_000n);
      await r.prisma.enTransaction((tx) => svc.liberer(tx, reference));
      expect(await r.prisma.enTransaction((tx) => svc.confirmer(tx, reference))).toEqual({ confirmees: 0, recomptees: 8 });
      expect(await r.prisma.enTransaction((tx) => svc.confirmer(tx, reference))).toEqual({ confirmees: 0, recomptees: 0 });
      for (const c of await compteurs()) expect(c).toMatchObject({ nbTransactions: 1, cumul: 70_000n });
    });

    it.each([
      ['confirmer puis libérer', ['confirmer', 'liberer'] as const, { confirmees: 8, recomptees: 0 }, 0],
      ['libérer puis confirmer (recomptage)', ['liberer', 'confirmer'] as const, { confirmees: 0, recomptees: 8 }, 8],
    ])('confirmation et libération concurrentes, ordre imposé : %s (× 10)', async (_cas, ordre, confirmationAttendue, liberationAttendue) => {
      for (let tour = 1; tour <= 10; tour++) {
        const { numero, reference, compteurs } = await reserverUne(30_000n);
        // Les deux opérations lisent PROVISOIRE avant le verrou ; la file des verrous impose l'ordre.
        const operations = {
          confirmer: () => r.prisma.enTransaction((tx) => svc.confirmer(tx, reference)),
          liberer: () => r.prisma.enTransaction((tx) => svc.liberer(tx, reference)),
        };
        const resultats = await sousVerrouTenuDansLOrdre<unknown>(r.prisma, numero, ordre.map((o) => operations[o]));
        expect(resultats.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason)), `tour ${tour}`).toEqual([]);
        const valeurs = Object.fromEntries(ordre.map((o, k) => [o, (resultats[k] as PromiseFulfilledResult<unknown>).value]));
        expect(valeurs.confirmer, `tour ${tour}`).toEqual(confirmationAttendue);
        expect(valeurs.liberer, `tour ${tour}`).toBe(liberationAttendue);
        // État final identique dans les deux ordres : 8 CONFIRMEE, montant compté exactement une fois.
        expect(await r.prisma.alimenter.count({ where: { transactionRef: reference, etat: 'CONFIRMEE' } }), `tour ${tour}`).toBe(8);
        for (const c of await compteurs()) expect(c, `tour ${tour}`).toMatchObject({ nbTransactions: 1, cumul: 30_000n });
      }
    });

    it('expiration : libère seulement les réservations plus vieilles que le TTL (horloge du module)', async () => {
      const vieille = await reserverUne(10_000n, new Date(DEBUT_RECETTE.getTime() - 901_000)); // TTL 900 s
      const limite = await reserverUne(10_000n, new Date(DEBUT_RECETTE.getTime() - 900_000)); // pile au TTL : pas expirée
      const recente = await reserverUne(10_000n);
      r.horloge.regler(DEBUT_RECETTE);

      expect(await svc.expirer()).toEqual({ liberees: 1, references: [vieille.reference], echecs: [] });
      for (const c of await vieille.compteurs()) expect(c).toMatchObject({ nbTransactions: 0, cumul: 0n });
      for (const c of await limite.compteurs()) expect(c).toMatchObject({ nbTransactions: 1, cumul: 10_000n });
      for (const c of await recente.compteurs()) expect(c).toMatchObject({ nbTransactions: 1, cumul: 10_000n });
      expect(await svc.expirer()).toEqual({ liberees: 0, references: [], echecs: [] });
    });

    it('expiration : une référence en échec n’empêche pas de libérer les suivantes', async () => {
      const ancien = new Date(DEBUT_RECETTE.getTime() - 3_600_000);
      const empoisonnee = await reserverUne(10_000n, ancien); // référence triée en premier
      const saine = await reserverUne(10_000n, ancien);
      // Compteur incohérent (cumul déjà à 0) : la libération violerait l'invariant et échoue.
      await r.prisma.$executeRaw`UPDATE accumulation SET "cumul_Acc" = 0 WHERE "valCib_Acc" = ${empoisonnee.numero} AND "period_Acc" = 'JOUR' AND "perim_Acc" = 'TOUS'`;

      expect(await svc.expirer()).toEqual({ liberees: 1, references: [saine.reference], echecs: [empoisonnee.reference] });
      for (const c of await saine.compteurs()) expect(c).toMatchObject({ nbTransactions: 0, cumul: 0n });
      expect(await r.prisma.alimenter.count({ where: { transactionRef: empoisonnee.reference, etat: 'PROVISOIRE' } })).toBe(8);
    });

    it('5 expirations simultanées : chaque réservation libérée une seule fois', async () => {
      const vieilles = await Promise.all(Array.from({ length: 3 }, () => reserverUne(10_000n, new Date(DEBUT_RECETTE.getTime() - 3_600_000))));
      const premiere = [...vieilles].sort((a, b) => (a.reference < b.reference ? -1 : 1))[0];
      // Les 5 expirations lisent les mêmes candidates puis attendent toutes le verrou de la première.
      const resultats = await sousVerrouTenu(r.prisma, premiere.numero, 5, () => Array.from({ length: 5 }, () => svc.expirer()));
      expect(resultats.every((x) => x.status === 'fulfilled')).toBe(true);
      // Aucun échec : une double libération tentée serait rejetée par le CHECK puis rangée dans `echecs`.
      for (const x of resultats) expect((x as PromiseFulfilledResult<{ echecs: string[] }>).value.echecs).toEqual([]);
      const total = resultats.reduce((s, x) => s + (x as PromiseFulfilledResult<{ liberees: number }>).value.liberees, 0);
      expect(total).toBe(3);
      for (const v of vieilles) for (const c of await v.compteurs()) expect(c).toMatchObject({ nbTransactions: 0, cumul: 0n });
    });

    it('invariant SQL : un compteur ne peut pas devenir négatif', async () => {
      const { numero } = await reserverUne(10_000n);
      await expect(
        r.prisma.$executeRaw`UPDATE accumulation SET "cumul_Acc" = "cumul_Acc" - 20000 WHERE "valCib_Acc" = ${numero}`,
      ).rejects.toThrow(/accumulation_compteurs_positifs/);
    });
  });

  describe('série et délai, calculés depuis TRANSACTION sous le verrou', () => {
    beforeEach(() => remettreAZero(r));

    it('série : compte les transactions non libérées du compteur pour ce montant', async () => {
      const resa = async (numero: string, montant: bigint, verdict: 'AUTORISEE' | 'BLOQUEE' = 'AUTORISEE') => {
        const reference = `SER-${++sequence}`;
        await r.prisma.enTransaction(async (tx) => {
          const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', 'PAYIN', [{ typeCible: 'TELEPHONE', valeurCible: numero }, AGENCE], DEBUT_RECETTE));
          await creerTransaction(tx, reference, { montant, numeroOrigine: numero, verdict, dateEvaluation: DEBUT_RECETTE });
          if (verdict === 'AUTORISEE') await svc.reserver(tx, reference, compteurs, montant, 'PAYIN');
        });
        return reference;
      };
      await resa(numeroCI().e164, 10_000n);
      const aLiberer = await resa(numeroCI().e164, 10_000n);
      await resa(numeroCI().e164, 10_000n, 'BLOQUEE'); // pas de réservation : ne compte pas
      await resa(numeroCI().e164, 20_000n); // autre montant
      await r.prisma.enTransaction((tx) => svc.liberer(tx, aLiberer));

      const serie = await r.prisma.enTransaction(async (tx) => {
        const [c] = await svc.verrouiller(tx, [{ paysCode: 'CI-TOUCH', typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03', perimetre: 'PAYIN', periode: 'HEURE', tranche: '2026113010' }]);
        return { dix: await svc.serie(tx, c.numero, 10_000n), vingt: await svc.serie(tx, c.numero, 20_000n), trente: await svc.serie(tx, c.numero, 30_000n) };
      });
      expect(serie).toEqual({ dix: 1, vingt: 1, trente: 0 });
    });

    it('délai : dernière transaction autorisée et non libérée du numéro, en origine ou en destination', async () => {
      const numero = numeroCI().e164;
      const autre = numeroCI().e164;
      const t = (s: number) => new Date(DEBUT_RECETTE.getTime() + s * 1000);
      const resa = async (reference: string, date: Date, champs: { numeroOrigine?: string; numeroDestination?: string }, verdict: 'AUTORISEE' | 'BLOQUEE' = 'AUTORISEE') =>
        r.prisma.enTransaction(async (tx) => {
          const cibles = [champs.numeroOrigine, champs.numeroDestination].filter((n): n is string => !!n).map((v) => ({ typeCible: 'TELEPHONE' as const, valeurCible: v }));
          const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', 'PAYIN', cibles, date));
          await creerTransaction(tx, reference, { montant: 1_000n, ...champs, verdict, dateEvaluation: date });
          if (verdict === 'AUTORISEE') await svc.reserver(tx, reference, compteurs, 1_000n, 'PAYIN');
        });

      expect(await r.prisma.enTransaction((tx) => svc.derniereOperation(tx, 'CI-TOUCH', numero))).toBeNull();
      await resa('D-1', t(0), { numeroOrigine: numero });
      await resa('D-2', t(20), { numeroOrigine: autre, numeroDestination: numero }); // en destination
      await resa('D-3', t(40), { numeroOrigine: numero }, 'BLOQUEE'); // bloquée : ignorée
      await resa('D-4', t(60), { numeroOrigine: numero });
      await r.prisma.enTransaction((tx) => svc.liberer(tx, 'D-4')); // libérée : ignorée

      expect(await r.prisma.enTransaction((tx) => svc.derniereOperation(tx, 'CI-TOUCH', numero))).toEqual(t(20));
    });

    it('délai : limité au pays, comme les compteurs qui le protègent', async () => {
      const numero = numeroCI().e164;
      const t = (s: number) => new Date(DEBUT_RECETTE.getTime() + s * 1000);
      const resa = (reference: string, paysCode: string, date: Date) =>
        r.prisma.enTransaction(async (tx) => {
          const compteurs = await svc.verrouiller(tx, clesCompteurs(paysCode, 'PAYIN', [{ typeCible: 'TELEPHONE', valeurCible: numero }], date));
          await creerTransaction(tx, reference, { montant: 1_000n, numeroOrigine: numero, paysCode, dateEvaluation: date });
          await svc.reserver(tx, reference, compteurs, 1_000n, 'PAYIN');
        });
      await resa('P-CI', 'CI-TOUCH', t(0));
      await resa('P-GN', 'GN-TOUCH', t(30));
      expect(await r.prisma.enTransaction((tx) => svc.derniereOperation(tx, 'CI-TOUCH', numero))).toEqual(t(0));
      expect(await r.prisma.enTransaction((tx) => svc.derniereOperation(tx, 'GN-TOUCH', numero))).toEqual(t(30));
    });
  });
});
