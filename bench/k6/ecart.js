// Pipeline complet sur le volume de référence (bench/volume.sh) : 10 évaluations par seconde pendant
// 60 s, retraits MTN_CASHOUT à AG_TOTAL_04 (règle d'écart R_ECART_PROFIL_DEMO) par les 100 numéros très
// actifs (~1 500 transactions chacun sur 30 jours) : chaque évaluation calcule leur profil sous verrou.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import { resume } from './charge.js';

const URL = __ENV.URL_API;
const CLE = __ENV.CLE_API;
const RUN = __ENV.RUN_ID;
const DEBIT = Number(__ENV.DEBIT || 10);
const DUREE = __ENV.DUREE || '60s';

export const options = {
  scenarios: {
    ecart: { executor: 'constant-arrival-rate', rate: DEBIT, timeUnit: '1s', duration: DUREE, preAllocatedVUs: 20, maxVUs: 100 },
  },
  summaryTrendStats: ['min', 'med', 'p(95)', 'p(99)', 'max'],
};

const resultats = new Counter('resultats_ecart');

export default function () {
  const ref = `E${RUN}-${__VU}-${__ITER}`;
  const demande = {
    reference: ref,
    cleIdempotence: ref,
    serviceCode: 'MTN_CASHOUT',
    paysCode: 'CI-TOUCH',
    natureOperation: 'CASHOUT',
    montant: 5_000 + Math.floor(Math.random() * 200) * 1_000,
    dateHeure: new Date().toISOString(),
    numeroOrigine: `07900000${String(Math.floor(Math.random() * 100)).padStart(2, '0')}`,
    agenceOrigine: 'AG_TOTAL_04',
  };
  const res = http.post(`${URL}/aml/v1/evaluations`, JSON.stringify(demande), {
    headers: { 'content-type': 'application/json', 'x-api-key': CLE },
  });
  check(res, { 'statut 200': (r) => r.status === 200 });
  if (res.status !== 200) return;
  const ecart = res.json('controles').find((c) => c.regle === 'R_ECART_PROFIL_DEMO');
  resultats.add(1, { resultat: ecart ? ecart.resultat : 'ABSENT', verdict: res.json('verdict') });
}

export function handleSummary(data) {
  return { '/resultats/ecart.json': JSON.stringify(data, null, 2), stdout: resume(data, 'Pipeline sur 10 millions de transactions (règle d’écart)') };
}
