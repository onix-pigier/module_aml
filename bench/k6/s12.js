// Scénario 12 mesuré hors recette : 25 retraits simultanés à AG_TOTAL_03 (R_NB_AGENCE_HEURE, nbMax 5).
// Les 25 évaluations verrouillent les mêmes compteurs d'agence : elles passent l'une après l'autre,
// par construction (AGENTS.md §8). La latence de la dernière mesure cette file d'attente voulue.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import { resume } from './charge.js';

const URL = __ENV.URL_API;
const CLE = __ENV.CLE_API;
const RUN = __ENV.RUN_ID;

export const options = {
  scenarios: { s12: { executor: 'per-vu-iterations', vus: 25, iterations: 1, maxDuration: '30s' } },
  summaryTrendStats: ['min', 'med', 'p(95)', 'p(99)', 'max'],
};

const autorisees = new Counter('autorisees');
const bloquees = new Counter('bloquees');

export default function () {
  const ref = `S${RUN}-${__VU}`;
  const demande = {
    reference: ref,
    cleIdempotence: ref,
    serviceCode: 'MTN_CASHOUT',
    paysCode: 'CI-TOUCH',
    natureOperation: 'CASHOUT',
    montant: 10_000 + __VU, // montants distincts : seule R_NB_AGENCE_HEURE joue (comme la recette)
    dateHeure: new Date().toISOString(),
    numeroOrigine: `0790${String(100000 + __VU).slice(0, 6)}`,
    agenceOrigine: 'AG_TOTAL_03',
  };
  const res = http.post(`${URL}/aml/v1/evaluations`, JSON.stringify(demande), {
    headers: { 'content-type': 'application/json', 'x-api-key': CLE },
  });
  check(res, { 'statut 200': (r) => r.status === 200 });
  if (res.status === 200) (res.json('verdict') === 'AUTORISEE' ? autorisees : bloquees).add(1);
}

export function handleSummary(data) {
  const a = data.metrics.autorisees ? data.metrics.autorisees.values.count : 0;
  const b = data.metrics.bloquees ? data.metrics.bloquees.values.count : 0;
  return {
    '/resultats/s12.json': JSON.stringify(data, null, 2),
    stdout: resume(data, 'Scénario 12') + `  autorisées ${a} · bloquées ${b} (attendu : 5 · 20)\n`,
  };
}
