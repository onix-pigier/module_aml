// Scénario 19 (évolution du 04/12/2026) : règle APRÈS de conséquence BANNIR, appliquée à la
// confirmation REUSSIE. R_NB_CONFIRME_DEMO : au plus 2 retraits réussis par heure pour un numéro,
// à l'agence AG_TOTAL_06 (VISER). En APRÈS, BANNIR n'empêche pas l'opération (déjà exécutée) : elle
// inscrit le numéro et l'identité déclarée en liste noire, ce qui bloque les opérations suivantes.
import { controle, demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

const REGLE = 'R_NB_CONFIRME_DEMO';
const INTITULE = 'Un numéro ne doit pas dépasser 2 retraits réussis par heure';
const identiteDeclaree = { nom: 'Koné', prenom: 'Awa', dateNaissance: '1990-04-12', lieuNaissance: 'Bouaké', numeroPiece: 'CI00112233' };

describe('Scénario 19 — Règle APRÈS (BANNIR) : inscription en liste noire à la confirmation', () => {
  let r: Recette;
  const num = numeroCI();
  const refs: string[] = [];
  const confirmer = (i: number) => plateforme(r.app).post(`/aml/v1/evaluations/${refs[i]}/confirm`, { statut: 'REUSSIE' }).expect(200);
  const journal = (i: number) => r.prisma.evaluer.findUnique({ where: { transactionRef_regleCode: { transactionRef: refs[i]!, regleCode: REGLE } } });

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
    // Trois retraits autorisés (la règle APRÈS n'intervient pas à l'évaluation), montants distincts.
    for (const montant of [10_000, 11_000, 12_000]) {
      r.horloge.avancer(15);
      const res = await plateforme(r.app)
        .post(
          '/aml/v1/evaluations',
          demande({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, agenceOrigine: 'AG_TOTAL_06', identiteDeclaree }, r.horloge.maintenant()),
        )
        .expect(200);
      expect(res.body.verdict).toBe('AUTORISEE');
      expect(controle(res.body, REGLE)).toBeUndefined();
      refs.push(res.body.reference);
    }
  });
  afterAll(() => r.app.close());

  it('1re et 2e réussites : 1 puis 2 retraits confirmés pour un maximum de 2 → conformes, aucune inscription', async () => {
    expect((await confirmer(0)).body.alertes).toEqual([]);
    expect(await journal(0)).toMatchObject({ valeurMesuree: 1n, seuil: 2n, taux: 50, resultat: 'CONFORME' });
    expect((await confirmer(1)).body.alertes).toEqual([]);
    expect(await journal(1)).toMatchObject({ valeurMesuree: 2n, taux: 100, resultat: 'CONFORME' });
    expect(await r.prisma.listeNoire.count()).toBe(0);
  });

  it('3e réussite : 3 pour un maximum de 2 → alerte BANNISSEMENT, numéro et identité inscrits, réservations tout de même confirmées', async () => {
    const res = await confirmer(2);
    const inscriptionNumero = await r.prisma.listeNoire.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', telephone: num.e164 } });
    expect(res.body).toEqual({
      reference: refs[2],
      statutOperationnel: 'REUSSIE',
      reservations: 'CONFIRMEE',
      alertes: [
        {
          numero: expect.any(String),
          consequence: 'BANNISSEMENT',
          motif: `[${REGLE}] ${INTITULE} — TELEPHONE ${num.e164} — Nombre de transactions : 3 pour un maximum de 2`,
          listeNoire: inscriptionNumero.numero,
        },
      ],
    });
    expect(await journal(2)).toMatchObject({ valeurMesuree: 3n, seuil: 2n, taux: 150, resultat: 'VIOLEE' });
    expect(inscriptionNumero).toMatchObject({ origine: 'AUTOMATIQUE', statut: 'ACTIVE', cause: `Règle ${REGLE} : bannissement automatique` });
    expect(await r.prisma.listeNoire.findFirstOrThrow({ where: { typeCible: 'IDENTITE' } })).toMatchObject({
      nom: 'KONE', prenoms: 'AWA', dateLieuNaissance: '12/04/1990, Bouaké', numeroPiece: 'CI00112233', origine: 'AUTOMATIQUE', statut: 'ACTIVE',
    });
    expect(await r.prisma.listeNoire.count()).toBe(2);
    const reservations = await r.prisma.alimenter.findMany({ where: { transactionRef: refs[2] } });
    expect(reservations.every((a) => a.etat === 'CONFIRMEE')).toBe(true);
    expect(await r.prisma.transaction.findUniqueOrThrow({ where: { reference: refs[2] } })).toMatchObject({ verdict: 'AUTORISEE', statutOperationnel: 'REUSSIE' });
  });

  it('rejeu de la 3e confirmation : même corps, aucune inscription en double', async () => {
    const premiere = await r.prisma.alerte.findFirstOrThrow({ where: { transactionRef: refs[2] } });
    const rejeu = await confirmer(2);
    expect(rejeu.body.alertes).toEqual([expect.objectContaining({ numero: premiere.numero, consequence: 'BANNISSEMENT', listeNoire: premiere.listeNoireNumero })]);
    expect(await r.prisma.listeNoire.count()).toBe(2);
    expect(await r.prisma.alerte.count({ where: { transactionRef: refs[2] } })).toBe(1);
  });

  it('opération suivante du numéro : BLOQUEE par la liste noire (R_LISTE_NOIRE_CI), score 100', async () => {
    r.horloge.avancer(15);
    const res = await plateforme(r.app)
      .post('/aml/v1/evaluations', demande({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: num.national }, r.horloge.maintenant()))
      .expect(200);
    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE' });
    expect(motif(res.body, 'R_LISTE_NOIRE_CI')).toBeDefined();
  });
});
