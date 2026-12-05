'use client';

import { useState, type FormEvent } from 'react';
import { EcranCumuls } from '@/components/ecran-cumuls';
import { EcranListeNoire } from '@/components/ecran-liste-noire';
import { EcranAlertes, EcranSignalees } from '@/components/ecran-suivi';
import { Bouton, Carte, Champ, Message, classeSaisie } from '@/components/ui';
import { ErreurApi, listerPays, type Identifiants, type Pays } from '@/lib/api';

const ECRANS = [
  {
    id: 'cumuls',
    libelle: 'Cumuls',
    titre: 'Cumuls et réinitialisation',
    description: "Cumuls d'un numéro, d'une agence ou d'un partenaire par période, reste avant chaque plafond, et réinitialisation tracée.",
  },
  {
    id: 'alertes',
    libelle: 'Alertes',
    titre: 'Alertes',
    description: "Une alerte par règle violée et par cible, avant ou après l'exécution, plus récentes d'abord (200 au plus).",
  },
  {
    id: 'signalees',
    libelle: 'Transactions signalées',
    titre: 'Transactions signalées',
    description: "Transactions autorisées qui atteignent le seuil de signalement d'une règle ou violent une règle ALERTER, plus récentes d'abord (200 au plus).",
  },
  {
    id: 'liste-noire',
    libelle: 'Liste noire',
    titre: 'Liste noire',
    description: "Inscriptions manuelles et automatiques, plus récentes d'abord (200 au plus). Une levée exige deux utilisateurs : l'un la demande, l'autre la valide.",
  },
] as const;
type Ecran = (typeof ECRANS)[number]['id'];

/** Nom de l'utilisateur : 23 caractères au plus, pour que la trace d'une levée (« demandeur / validateur ») tienne dans valLev_LN. */
const NOM_MAX = 23;

export default function Exploitation() {
  const [session, setSession] = useState<{ ids: Identifiants; pays: Pays[] } | null>(null);
  const [ecran, setEcran] = useState<Ecran>('cumuls');
  const [cle, setCle] = useState('');

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-marque-100 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-marque-700 text-xs font-extrabold tracking-wider text-white" aria-hidden>
              AML
            </span>
            <p className="font-display text-base font-bold leading-tight">
              Module AML <span className="font-sans text-sm font-semibold text-marque-700">· Exploitation</span>
            </p>
          </div>
          {session && (
            <div className="flex items-center gap-1 text-sm">
              <span className="mr-1 flex items-center gap-2 rounded-full border border-marque-200 px-3 py-1 font-semibold">
                <span className="size-2 shrink-0 rounded-full bg-succes" aria-hidden />
                <span className="max-w-40 truncate">{session.ids.utilisateur}</span>
              </span>
              <Bouton variante="discret" className="whitespace-nowrap" onClick={() => setSession(null)}>
                <span>
                  Changer<span className="hidden sm:inline"> d'utilisateur</span>
                </span>
              </Bouton>
              <Bouton
                variante="discret"
                className="whitespace-nowrap"
                onClick={() => {
                  setSession(null);
                  setCle('');
                }}
              >
                Se déconnecter
              </Bouton>
            </div>
          )}
        </div>
        {session && (
          <nav aria-label="Écrans" className="mx-auto max-w-7xl overflow-x-auto px-4 sm:px-6">
            <ul className="flex gap-1">
              {ECRANS.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-current={ecran === e.id ? 'page' : undefined}
                    onClick={() => setEcran(e.id)}
                    className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marque-300 ${
                      ecran === e.id ? 'border-marque-700 text-marque-700' : 'border-transparent text-slate-600 hover:text-marque-700'
                    }`}
                  >
                    {e.libelle}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {session ? (
          <>
            <h1 className="text-2xl font-bold">{ECRANS.find((e) => e.id === ecran)!.titre}</h1>
            <p className="mb-6 mt-1 max-w-prose text-sm text-slate-600">{ECRANS.find((e) => e.id === ecran)!.description}</p>
            {/* Les écrans restent montés : changer d'onglet ne perd ni la cible consultée ni les filtres. */}
            <div hidden={ecran !== 'cumuls'}>
              <EcranCumuls ids={session.ids} pays={session.pays} />
            </div>
            <div hidden={ecran !== 'alertes'}>
              <EcranAlertes ids={session.ids} />
            </div>
            <div hidden={ecran !== 'signalees'}>
              <EcranSignalees ids={session.ids} pays={session.pays} />
            </div>
            <div hidden={ecran !== 'liste-noire'}>
              <EcranListeNoire ids={session.ids} />
            </div>
          </>
        ) : (
          <Identification cle={cle} setCle={setCle} onConnecte={setSession} />
        )}
      </main>
    </>
  );
}

/** Clé d'API et nom de l'utilisateur, vérifiés par un appel à GET /pays ; rien n'est conservé par le navigateur. */
function Identification({
  cle,
  setCle,
  onConnecte,
}: {
  cle: string;
  setCle: (c: string) => void;
  onConnecte: (s: { ids: Identifiants; pays: Pays[] }) => void;
}) {
  const [utilisateur, setUtilisateur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function connecter(e: FormEvent) {
    e.preventDefault();
    const ids = { cle, utilisateur: utilisateur.trim() };
    setEnCours(true);
    setErreur(null);
    try {
      onConnecte({ ids, pays: await listerPays(ids) });
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : 'Erreur inattendue.');
      setEnCours(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-2 text-2xl font-bold">Exploitation du module AML</h1>
      <p className="mb-6 text-sm text-slate-600">Cumuls et réinitialisation, alertes, transactions signalées et liste noire.</p>
      <Carte titre="Identification" sousTitre="Clé d'API et nom de l'utilisateur, envoyés avec chaque appel.">
        <form onSubmit={connecter} className="space-y-4" autoComplete="off">
          <Champ libelle="Clé d'API">
            <input type="password" required spellCheck={false} value={cle} onChange={(e) => setCle(e.target.value)} className={classeSaisie} />
          </Champ>
          <Champ libelle="Nom de l'utilisateur" aide={`Enregistré comme auteur des réinitialisations et des levées (${NOM_MAX} caractères au plus).`}>
            <input
              type="text"
              required
              maxLength={NOM_MAX}
              spellCheck={false}
              value={utilisateur}
              onChange={(e) => setUtilisateur(e.target.value)}
              className={classeSaisie}
            />
          </Champ>
          <Bouton type="submit" className="w-full" chargement={enCours} disabled={utilisateur.trim().length === 0}>
            Se connecter
          </Bouton>
          {erreur && <Message genre="erreur">{erreur}</Message>}
        </form>
      </Carte>
    </div>
  );
}
