// Charge normale : 10 évaluations par seconde pendant 60 s, numéros, agences et services variés.
// Lancé par bench/lancer.sh (client k6 dans son propre conteneur, application compilée dans un autre).
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const URL = __ENV.URL_API;
const CLE = __ENV.CLE_API;
const RUN = __ENV.RUN_ID; // préfixe unique par exécution : références jamais rejouées
const DEBIT = Number(__ENV.DEBIT || 10);
const DUREE = __ENV.DUREE || '60s';

export const options = {
  scenarios: {
    charge: { executor: 'constant-arrival-rate', rate: DEBIT, timeUnit: '1s', duration: DUREE, preAllocatedVUs: 20, maxVUs: 100 },
  },
  summaryTrendStats: ['min', 'med', 'p(95)', 'p(99)', 'max'],
};

const verdicts = new Counter('verdicts');

// Services du seed avec leur nature (AGENTS.md §9) ; agences CI actives du seed (ou aucune).
const SERVICES = [
  ['WAVE_PAIEMENT', 'PAIEMENT_MARCHAND'],
  ['MTN_CASHOUT', 'CASHOUT'],
  ['ORANGE_CASHOUT', 'CASHOUT'],
  ['MTN_CASHIN', 'CASHIN'],
  ['ORANGE_CASHIN', 'CASHIN'],
];
const AGENCES = [null, 'AG_TOTAL_01', 'AG_TOTAL_02', 'AG_TOTAL_03'];
const choisir = (t) => t[Math.floor(Math.random() * t.length)];
// 2 000 numéros ivoiriens valides (07 + 8 chiffres) : la plupart des cibles sont neuves, certaines reviennent.
const numero = () => `07${String(10_000_000 + Math.floor(Math.random() * 2000)).slice(0, 8)}`;

export default function () {
  const [serviceCode, natureOperation] = choisir(SERVICES);
  const ref = `B${RUN}-${__VU}-${__ITER}`;
  const demande = {
    reference: ref,
    cleIdempotence: ref,
    serviceCode,
    paysCode: 'CI-TOUCH',
    natureOperation,
    montant: 1_000 + Math.floor(Math.random() * 99) * 1_000,
    dateHeure: new Date().toISOString(),
    numeroOrigine: numero(),
  };
  if (Math.random() < 0.5) demande.numeroDestination = numero();
  const agence = choisir(AGENCES);
  if (agence) demande.agenceOrigine = agence;

  const res = http.post(`${URL}/aml/v1/evaluations`, JSON.stringify(demande), {
    headers: { 'content-type': 'application/json', 'x-api-key': CLE },
  });
  check(res, { 'statut 200': (r) => r.status === 200 });
  if (res.status === 200) verdicts.add(1, { verdict: res.json('verdict') });
}

export function handleSummary(data) {
  return { '/resultats/charge.json': JSON.stringify(data, null, 2), stdout: resume(data, 'Charge normale') };
}

export function resume(data, titre) {
  const d = data.metrics.http_req_duration.values;
  const echecs = data.metrics.checks ? data.metrics.checks.values.fails : 0;
  return `\n${titre} : ${data.metrics.http_reqs.values.count} requêtes, ${echecs} hors 200\n` +
    `  p50 ${d.med.toFixed(1)} ms · p95 ${d['p(95)'].toFixed(1)} ms · p99 ${d['p(99)'].toFixed(1)} ms · max ${d.max.toFixed(1)} ms\n`;
}
