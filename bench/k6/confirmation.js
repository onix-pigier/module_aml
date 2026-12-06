// Évaluer puis confirmer (évolution du 04/12/2026, étape 4) : 10 opérations par seconde pendant 60 s.
// Chaque opération est évaluée, puis confirmée REUSSIE si elle est autorisée : la confirmation applique
// les règles APRÈS (R_CUMUL_CONFIRME_DEMO à AG_TOTAL_05, R_NB_CONFIRME_DEMO à AG_TOTAL_06). Un petit
// groupe de numéros revient souvent à AG_TOTAL_06 : la règle BANNIR y est franchie (alertes et
// inscriptions en liste noire mesurées avec le reste). Latences de l'évaluation et de la confirmation séparées.
import http from 'k6/http';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const URL = __ENV.URL_API;
const CLE = __ENV.CLE_API;
const RUN = __ENV.RUN_ID;
const DEBIT = Number(__ENV.DEBIT || 10);
const DUREE = __ENV.DUREE || '60s';

export const options = {
  scenarios: {
    confirmation: { executor: 'constant-arrival-rate', rate: DEBIT, timeUnit: '1s', duration: DUREE, preAllocatedVUs: 20, maxVUs: 100 },
  },
  summaryTrendStats: ['min', 'med', 'p(95)', 'p(99)', 'max'],
};

const dureeEvaluation = new Trend('duree_evaluation', true);
const dureeConfirmation = new Trend('duree_confirmation', true);
const verdicts = new Counter('verdicts');
const alertesApres = new Counter('alertes_apres');

const ENTETES = { headers: { 'content-type': 'application/json', 'x-api-key': CLE } };
const choisir = (t) => t[Math.floor(Math.random() * t.length)];
// AG_TOTAL_06 : 40 numéros qui reviennent (franchissent « 2 retraits réussis par heure ») ;
// ailleurs : 2 000 numéros, la plupart neufs.
const numero = (agence) =>
  agence === 'AG_TOTAL_06'
    ? `0791${String(100_000 + Math.floor(Math.random() * 40)).slice(0, 6)}`
    : `07${String(20_000_000 + Math.floor(Math.random() * 2000)).slice(0, 8)}`;

export default function () {
  const agence = choisir(['AG_TOTAL_05', 'AG_TOTAL_06', 'AG_TOTAL_01', null]);
  const serviceCode = choisir(['MTN_CASHOUT', 'ORANGE_CASHOUT']);
  const ref = `C${RUN}-${__VU}-${__ITER}`;
  const demande = {
    reference: ref,
    cleIdempotence: ref,
    serviceCode,
    paysCode: 'CI-TOUCH',
    natureOperation: 'CASHOUT',
    montant: 1_000 + Math.floor(Math.random() * 99) * 1_000,
    dateHeure: new Date().toISOString(),
    numeroOrigine: numero(agence),
  };
  if (agence) demande.agenceOrigine = agence;

  const evaluation = http.post(`${URL}/aml/v1/evaluations`, JSON.stringify(demande), ENTETES);
  check(evaluation, { 'évaluation 200': (r) => r.status === 200 });
  if (evaluation.status !== 200) return;
  dureeEvaluation.add(evaluation.timings.duration);
  const verdict = evaluation.json('verdict');
  verdicts.add(1, { verdict });
  if (verdict !== 'AUTORISEE') return;

  const confirmation = http.post(`${URL}/aml/v1/evaluations/${ref}/confirm`, JSON.stringify({ statut: 'REUSSIE' }), ENTETES);
  check(confirmation, { 'confirmation 200': (r) => r.status === 200 });
  if (confirmation.status !== 200) return;
  dureeConfirmation.add(confirmation.timings.duration);
  for (const a of confirmation.json('alertes')) alertesApres.add(1, { consequence: a.consequence });
}

const ligne = (titre, t) =>
  t ? `  ${titre} : p50 ${t.values.med.toFixed(1)} ms · p95 ${t.values['p(95)'].toFixed(1)} ms · p99 ${t.values['p(99)'].toFixed(1)} ms · max ${t.values.max.toFixed(1)} ms (${t.values.count ?? '—'})\n` : '';

export function handleSummary(data) {
  const m = data.metrics;
  const echecs = m.checks ? m.checks.values.fails : 0;
  const nb = (nom) => (m[nom] ? m[nom].values.count : 0);
  return {
    '/resultats/confirmation.json': JSON.stringify(data, null, 2),
    stdout:
      `\nÉvaluer puis confirmer : ${nb('verdicts')} évaluations, ${echecs} réponses hors 200, ${nb('alertes_apres')} alertes des règles APRÈS\n` +
      ligne('évaluation', m.duree_evaluation) +
      ligne('confirmation', m.duree_confirmation),
  };
}
