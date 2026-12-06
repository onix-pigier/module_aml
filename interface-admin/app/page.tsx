'use client';

import { useState, type FormEvent } from 'react';
import { EcranCumuls } from '@/components/ecran-cumuls';
import { EcranListeNoire } from '@/components/ecran-liste-noire';
import { EcranAlertes, EcranSignalees } from '@/components/ecran-suivi';
import { IconeAlertes, IconeChanger, IconeCumuls, IconeListeNoire, IconeSignalees, IconeSortie } from '@/components/icones';
import { Bouton, Champ, Message, classeSaisie } from '@/components/ui';
import { ErreurApi, chargerReferentiel, type Identifiants, type Referentiel } from '@/lib/api';

const ECRANS = [
  {
    id: 'cumuls',
    Icone: IconeCumuls,
    libelle: 'Cumuls',
    titre: 'Cumuls et réinitialisation',
    description: 'Cumuls par période et reste avant plafond.',
  },
  {
    id: 'alertes',
    Icone: IconeAlertes,
    libelle: 'Alertes',
    titre: 'Alertes',
    description: 'Une alerte par règle violée et par cible.',
  },
  {
    id: 'signalees',
    Icone: IconeSignalees,
    libelle: 'Transactions signalées',
    titre: 'Transactions signalées',
    description: "Autorisées, mais proches d'un plafond ou en alerte.",
  },
  {
    id: 'liste-noire',
    Icone: IconeListeNoire,
    libelle: 'Liste noire',
    titre: 'Liste noire',
    description: 'Une levée exige deux utilisateurs.',
  },
] as const;
type Ecran = (typeof ECRANS)[number]['id'];

/** Nom de l'utilisateur : 23 caractères au plus, pour que la trace d'une levée (« demandeur / validateur ») tienne dans valLev_LN. */
const NOM_MAX = 23;

export default function Exploitation() {
  const [session, setSession] = useState<{
    ids: Identifiants;
    referentiel: Referentiel;
  } | null>(null);
  const [ecran, setEcran] = useState<Ecran>('cumuls');
  const [cle, setCle] = useState('');

  if (!session) return <Identification cle={cle} setCle={setCle} onConnecte={setSession} />;
  const actif = ECRANS.find((e) => e.id === ecran)!;
  const deconnecter = () => {
    setSession(null);
    setCle('');
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Barre latérale blanche (bande en haut sous 1024 px) : l'écran actif est en pilule teintée violet. */}
      <aside className="flex flex-col border-b border-bord bg-white lg:sticky lg:top-0 lg:h-dvh lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-4 px-5 pb-3 pt-5 lg:pb-7">
          <Marque />
        </div>
        {/* Sous 1024 px, la bande défile : un fondu à droite (masque CSS) indique les écrans hors champ. */}
        <nav
          aria-label="Écrans"
          className="overflow-x-auto px-3 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] lg:overflow-visible lg:[mask-image:none]"
        >
          <ul className="flex gap-1 pb-3 lg:flex-col lg:pb-0">
            {ECRANS.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  aria-current={ecran === e.id ? 'page' : undefined}
                  onClick={() => setEcran(e.id)}
                  className={`flex h-10 w-full items-center gap-3 whitespace-nowrap rounded-[10px] px-3 text-left text-sm font-medium transition ${
                    ecran === e.id ? 'bg-violet-50 text-violet-700' : 'text-encre-doux hover:bg-perle hover:text-encre'
                  }`}
                >
                  <e.Icone />
                  {e.libelle}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto p-3 max-lg:hidden">
          <div className="rounded-[12px] border border-bord p-3">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-violet-100 text-sm font-semibold uppercase text-violet-700" aria-hidden>
                {session.ids.utilisateur.slice(0, 2)}
              </span>
              <p className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold text-encre">{session.ids.utilisateur}</span>
                <span className="block text-xs text-encre-pale">Connecté</span>
              </p>
              <button
                type="button"
                aria-label="Se déconnecter"
                title="Se déconnecter"
                onClick={deconnecter}
                className="grid size-8 place-items-center rounded-full text-encre-pale transition hover:bg-perle hover:text-encre"
              >
                <IconeSortie />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSession(null)}
              className="mt-3 flex h-8 w-full items-center justify-center gap-2 rounded-full text-xs font-semibold text-violet-700 ring-1 ring-inset ring-violet-200 transition hover:bg-violet-50"
            >
              <IconeChanger />
              Changer d'utilisateur
            </button>
          </div>
        </div>
        {/* Bande haute : utilisateur et actions en icônes. */}
        <div className="flex items-center justify-between gap-3 border-t border-filet px-5 py-2 lg:hidden">
          <span className="truncate text-sm font-semibold">{session.ids.utilisateur}</span>
          <div className="flex gap-1">
            <button type="button" aria-label="Changer d'utilisateur" onClick={() => setSession(null)} className="grid size-9 place-items-center rounded-full text-encre-doux hover:bg-perle">
              <IconeChanger />
            </button>
            <button type="button" aria-label="Se déconnecter" onClick={deconnecter} className="grid size-9 place-items-center rounded-full text-encre-doux hover:bg-perle">
              <IconeSortie />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 px-5 py-6 sm:px-8 lg:py-8">
        <div className="mx-auto max-w-[1680px]">
          <h1 className="text-2xl font-semibold tracking-tight text-encre">{actif.titre}</h1>
          <p className="mb-6 mt-1 max-w-prose text-sm text-encre-doux">{actif.description}</p>
          {/* Les écrans restent montés : changer d'écran ne perd ni la cible consultée ni les filtres. */}
          <div hidden={ecran !== 'cumuls'} className="entree-ecran">
            <EcranCumuls ids={session.ids} pays={session.referentiel.pays} />
          </div>
          <div hidden={ecran !== 'alertes'} className="entree-ecran">
            <EcranAlertes ids={session.ids} referentiel={session.referentiel} />
          </div>
          <div hidden={ecran !== 'signalees'} className="entree-ecran">
            <EcranSignalees ids={session.ids} referentiel={session.referentiel} />
          </div>
          <div hidden={ecran !== 'liste-noire'} className="entree-ecran">
            <EcranListeNoire ids={session.ids} />
          </div>
        </div>
      </main>
    </div>
  );
}

/** Tuile AML violette et nom de l'outil. */
function Marque() {
  return (
    <p className="flex items-center gap-3">
      <span className="relative grid size-9 place-items-center rounded-[10px] bg-violet-600 text-[13px] font-semibold tracking-wide text-white" aria-hidden>
        AML
        <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-ambre" />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold text-encre">Module AML</span>
        <span className="block text-xs text-encre-pale">Exploitation</span>
      </span>
    </p>
  );
}

/** Clé d'API et nom de l'utilisateur, vérifiés par le chargement du référentiel (GET /pays, /services, /partenaires) ; rien n'est conservé par le navigateur. */
function Identification({
  cle,
  setCle,
  onConnecte,
}: {
  cle: string;
  setCle: (c: string) => void;
  onConnecte: (s: { ids: Identifiants; referentiel: Referentiel }) => void;
}) {
  const [utilisateur, setUtilisateur] = useState('');
  const [cleVisible, setCleVisible] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function connecter(e: FormEvent) {
    e.preventDefault();
    // Champs vides : refusés par le navigateur (required). Un nom fait d'espaces passe cette vérification.
    const ids = { cle, utilisateur: utilisateur.trim() };
    if (ids.utilisateur.length === 0) {
      setErreur("Nom de l'utilisateur obligatoire.");
      return;
    }
    setEnCours(true);
    setErreur(null);
    try {
      onConnecte({ ids, referentiel: await chargerReferentiel(ids) });
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : 'Erreur inattendue.');
      setEnCours(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex justify-center">
          <Marque />
        </div>
        <div className="rounded-[16px] border border-bord bg-white p-6 shadow-[0_12px_32px_-12px_rgba(24,24,27,0.12)] sm:p-8">
          <h1 className="mb-6 text-xl font-semibold tracking-tight">Identification</h1>
          <form onSubmit={connecter} className="space-y-5" autoComplete="off">
            {/* Hors de Champ (label englobant) : le texte du bouton Afficher entrerait dans le nom accessible du champ. */}
            <div>
              <label htmlFor="cle-api" className="mb-1.5 block text-sm font-medium text-encre">
                Clé d'API
              </label>
              <div className="relative">
                <input
                  id="cle-api"
                  type={cleVisible ? 'text' : 'password'}
                  required
                  autoFocus={!cle}
                  spellCheck={false}
                  value={cle}
                  onChange={(e) => setCle(e.target.value)}
                  className={`${classeSaisie} pr-24`}
                />
                <button
                  type="button"
                  aria-controls="cle-api"
                  aria-label={cleVisible ? 'Masquer la clé' : 'Afficher la clé'}
                  onClick={() => setCleVisible((v) => !v)}
                  className="absolute inset-y-1.5 right-1.5 rounded-full px-3 text-xs font-semibold text-violet-700 transition hover:bg-violet-50"
                >
                  {cleVisible ? 'Masquer' : 'Afficher'}
                </button>
              </div>
            </div>
            <Champ libelle="Nom de l'utilisateur" aide={`${NOM_MAX} caractères au plus.`}>
              <input
                type="text"
                required
                autoFocus={Boolean(cle)}
                maxLength={NOM_MAX}
                spellCheck={false}
                value={utilisateur}
                onChange={(e) => setUtilisateur(e.target.value)}
                className={classeSaisie}
              />
            </Champ>
            <Bouton type="submit" className="w-full" chargement={enCours}>
              Se connecter
            </Bouton>
            {erreur && <Message genre="erreur">{erreur}</Message>}
          </form>
        </div>
        <p className="mt-6 text-center text-xs text-encre-pale">Rien n'est conservé par le navigateur.</p>
      </div>
    </main>
  );
}
