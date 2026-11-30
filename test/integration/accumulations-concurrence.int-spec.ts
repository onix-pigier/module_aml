// Module 3 — preuve de concurrence AVANT le pipeline (AGENTS.md §8) :
// 25 réservations simultanées sur une agence plafonnée à 5 → exactement 5, 0 erreur, 0 interblocage,
// rejoué 20 fois. Pool PostgreSQL réel (DB_POOL_MAX par défaut = 10 < 25 requêtes).
import { AccumulationsService } from '../../src/accumulations/accumulations.service.js';
import { clesCompteurs, type CibleCompteur } from '../../src/accumulations/compteurs.js';
import { DEBUT_RECETTE, demarrerApp, remettreAZero, type Recette } from '../recette/support/app.js';
import { numeroCI } from '../recette/support/donnees.js';
import { creerTransaction, sousVerrouTenu } from './support.js';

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
      const compteurs = await svc.verrouiller(tx, clesCompteurs('CI', 'PAYIN', cibles, DEBUT_RECETTE));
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
          const compteurs = await svc.verrouiller(tx, clesCompteurs('CI', 'PAYIN', ordres[i % ordres.length], DEBUT_RECETTE));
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

  describe('libération et confirmation', () => {
    async function reserverUne(montant = 50_000n, dateEvaluation = DEBUT_RECETTE) {
      const numero = numeroCI().e164;
      const reference = `RES-${++sequence}`;
      await r.prisma.enTransaction(async (tx) => {
        const compteurs = await svc.verrouiller(tx, clesCompteurs('CI', 'PAYIN', [{ typeCible: 'TELEPHONE', valeurCible: numero }], DEBUT_RECETTE));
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

    it(`confirmation et libération simultanées : état final cohérent quel que soit l’ordre (× ${TOURS})`, async () => {
      for (let tour = 1; tour <= TOURS; tour++) {
        const { numero, reference, compteurs } = await reserverUne(30_000n);
        // Les deux opérations lisent PROVISOIRE avant que l'une ou l'autre ne valide.
        const resultats = await sousVerrouTenu<unknown>(r.prisma, numero, 2, () => [
          r.prisma.enTransaction((tx) => svc.confirmer(tx, reference)),
          r.prisma.enTransaction((tx) => svc.liberer(tx, reference)),
        ]);
        expect(resultats.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason)), `tour ${tour}`).toEqual([]);
        // Confirmer d'abord : la libération ne trouve plus rien. Libérer d'abord : la confirmation recompte.
        // Dans les deux cas : 8 réservations CONFIRMEE et le montant compté exactement une fois.
        expect(await r.prisma.alimenter.count({ where: { transactionRef: reference, etat: 'CONFIRMEE' } }), `tour ${tour}`).toBe(8);
        for (const c of await compteurs()) expect(c, `tour ${tour}`).toMatchObject({ nbTransactions: 1, cumul: 30_000n });
      }
    });

    it('expiration : libère seulement les réservations plus vieilles que le TTL (horloge du module)', async () => {
      const vieille = await reserverUne(10_000n, new Date(DEBUT_RECETTE.getTime() - 901_000)); // TTL 900 s
      const limite = await reserverUne(10_000n, new Date(DEBUT_RECETTE.getTime() - 900_000)); // pile au TTL : pas expirée
      const recente = await reserverUne(10_000n);
      r.horloge.regler(DEBUT_RECETTE);

      expect(await svc.expirer()).toEqual({ liberees: 1, references: [vieille.reference] });
      for (const c of await vieille.compteurs()) expect(c).toMatchObject({ nbTransactions: 0, cumul: 0n });
      for (const c of await limite.compteurs()) expect(c).toMatchObject({ nbTransactions: 1, cumul: 10_000n });
      for (const c of await recente.compteurs()) expect(c).toMatchObject({ nbTransactions: 1, cumul: 10_000n });
      expect(await svc.expirer()).toEqual({ liberees: 0, references: [] });
    });

    it('5 expirations simultanées : chaque réservation libérée une seule fois', async () => {
      const vieilles = await Promise.all(Array.from({ length: 3 }, () => reserverUne(10_000n, new Date(DEBUT_RECETTE.getTime() - 3_600_000))));
      const resultats = await Promise.allSettled(Array.from({ length: 5 }, () => svc.expirer()));
      expect(resultats.every((x) => x.status === 'fulfilled')).toBe(true);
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
          const compteurs = await svc.verrouiller(tx, clesCompteurs('CI', 'PAYIN', [{ typeCible: 'TELEPHONE', valeurCible: numero }, AGENCE], DEBUT_RECETTE));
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
        const [c] = await svc.verrouiller(tx, [{ paysCode: 'CI', typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03', perimetre: 'PAYIN', periode: 'HEURE', tranche: '2026113010' }]);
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
          const compteurs = await svc.verrouiller(tx, clesCompteurs('CI', 'PAYIN', cibles, date));
          await creerTransaction(tx, reference, { montant: 1_000n, ...champs, verdict, dateEvaluation: date });
          if (verdict === 'AUTORISEE') await svc.reserver(tx, reference, compteurs, 1_000n, 'PAYIN');
        });

      expect(await r.prisma.enTransaction((tx) => svc.derniereOperation(tx, numero))).toBeNull();
      await resa('D-1', t(0), { numeroOrigine: numero });
      await resa('D-2', t(20), { numeroOrigine: autre, numeroDestination: numero }); // en destination
      await resa('D-3', t(40), { numeroOrigine: numero }, 'BLOQUEE'); // bloquée : ignorée
      await resa('D-4', t(60), { numeroOrigine: numero });
      await r.prisma.enTransaction((tx) => svc.liberer(tx, 'D-4')); // libérée : ignorée

      expect(await r.prisma.enTransaction((tx) => svc.derniereOperation(tx, numero))).toEqual(t(20));
    });
  });
});
