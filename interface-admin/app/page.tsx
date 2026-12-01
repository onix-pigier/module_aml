'use client';

import { useState, type FormEvent } from 'react';
import { Cumuls } from '@/components/cumuls';
import { DialogueConfirmation } from '@/components/dialogue-confirmation';
import { ResultatReinitialisation } from '@/components/resultat-reinitialisation';
import { Bouton, Carte, Champ, Message, classeSaisie, type GenreMessage } from '@/components/ui';
import {
  ErreurApi,
  consulterCumuls,
  listerPays,
  reinitialiser,
  type CumulsCible,
  type Pays,
  type Periode,
  type Portee,
  type ResultatReinitialisation as Resultat,
  type TypeCible,
} from '@/lib/api';
import { LIBELLE_PERIODE, PERIODES } from '@/lib/format';

const TYPES: { valeur: TypeCible; libelle: string; exemple: string }[] = [
  { valeur: 'TELEPHONE', libelle: 'Téléphone', exemple: '0505998877 ou +2250505998877' },
  { valeur: 'AGENCE', libelle: 'Agence', exemple: 'AG_TOTAL_01' },
  { valeur: 'PARTENAIRE', libelle: 'Partenaire', exemple: 'TOTAL' },
];

type Action = 'connexion' | 'consultation' | 'apercu' | 'confirmation' | null;

export default function Administration() {
  const [cle, setCle] = useState('');
  const [utilisateur, setUtilisateur] = useState('');
  const [pays, setPays] = useState<Pays[]>([]);

  const [paysCode, setPaysCode] = useState('');
  const [typeCible, setTypeCible] = useState<TypeCible>('TELEPHONE');
  const [valeurCible, setValeurCible] = useState('');
  const [cumuls, setCumuls] = useState<CumulsCible | null>(null);
  const [cibleConsultee, setCibleConsultee] = useState<Omit<Portee, 'periode'> | null>(null);

  const [periode, setPeriode] = useState<Periode | ''>('');
  const [motif, setMotif] = useState('');
  /** Aperçu affiché : la confirmation n'est possible que pour exactement cette portée, ce motif et cet auteur. */
  const [apercu, setApercu] = useState<{ portee: Portee; motif: string; auteur: string; resultat: Resultat } | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [dialogue, setDialogue] = useState(false);

  const [action, setAction] = useState<Action>(null);
  const [message, setMessage] = useState<{ genre: GenreMessage; texte: string } | null>(null);

  const ids = { cle, utilisateur: utilisateur.trim() };
  const connecte = pays.length > 0;
  const identifie = connecte && ids.utilisateur.length > 0;

  async function executer(a: Exclude<Action, null>, travail: () => Promise<void>) {
    setAction(a);
    setMessage(null);
    try {
      await travail();
    } catch (e) {
      setMessage({ genre: 'erreur', texte: e instanceof ErreurApi ? e.message : 'Erreur inattendue.' });
    } finally {
      setAction(null);
    }
  }

  const invaliderApercu = () => {
    setApercu(null);
    setResultat(null);
  };

  function connecter(e: FormEvent) {
    e.preventDefault();
    void executer('connexion', async () => {
      const liste = await listerPays(ids);
      setPays(liste);
      if (!liste.some((p) => p.code === paysCode)) setPaysCode(liste[0]?.code ?? '');
    });
  }

  function consulter(e?: FormEvent) {
    e?.preventDefault();
    const cible = { paysCode, typeCible, valeurCible: valeurCible.trim() };
    void executer('consultation', async () => {
      setCumuls(await consulterCumuls(ids, cible));
      setCibleConsultee(cible);
      invaliderApercu();
    });
  }

  function voirApercu(e: FormEvent) {
    e.preventDefault();
    if (!cibleConsultee) return;
    const portee: Portee = { ...cibleConsultee, ...(periode ? { periode } : {}) };
    const demande = { portee, motif, auteur: ids.utilisateur };
    void executer('apercu', async () => {
      setResultat(null);
      const r = await reinitialiser(ids, portee, motif, false);
      setApercu({ ...demande, resultat: r });
      if (r.compteurs.length > 0) setMessage({ genre: 'info', texte: "Vérifiez l'aperçu avant / après, puis confirmez la réinitialisation." });
    });
  }

  function confirmer() {
    if (!apercu) return;
    void executer('confirmation', async () => {
      const r = await reinitialiser({ cle, utilisateur: apercu.auteur }, apercu.portee, apercu.motif, true);
      setDialogue(false);
      setApercu(null);
      setResultat(r);
      // Les tranches en cours sont recalculées à la confirmation : à cheval sur un changement d'heure
      // (ou de jour…), elles peuvent différer de l'aperçu. Le résultat affiché est la trace exacte.
      const tranches = (x: Resultat) => x.compteurs.map((c) => `${c.perimetre}|${c.periode}|${c.tranche}`).sort().join(',');
      const decalage = tranches(r) !== tranches(apercu.resultat);
      setMessage(
        decalage
          ? { genre: 'erreur', texte: `Réinitialisation enregistrée au nom de ${apercu.auteur}, mais les compteurs réinitialisés diffèrent de l'aperçu (changement d'heure ou de jour, ou nouveaux compteurs) : vérifiez le tableau avant / après ci-dessous.` }
          : { genre: 'succes', texte: `Réinitialisation enregistrée au nom de ${apercu.auteur}.` },
      );
      setCumuls(await consulterCumuls(ids, cibleConsultee!));
    }).finally(() => setDialogue(false));
  }

  const typeChoisi = TYPES.find((t) => t.valeur === typeCible)!;
  const devise = cumuls?.devise ?? pays.find((p) => p.code === paysCode)?.devise ?? '';

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-marque-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-marque-700 text-xs font-extrabold tracking-wider text-white">AML</span>
            <div>
              <p className="font-display text-base font-bold leading-tight">Module AML</p>
              <p className="text-xs text-slate-500">Administration des accumulateurs</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden rounded-full bg-marque-50 px-3 py-1 font-semibold text-marque-700 sm:inline">Service conformité</span>
            {identifie && (
              <span className="flex items-center gap-2 rounded-full border border-marque-200 px-3 py-1">
                <span className="size-2 rounded-full bg-succes" aria-hidden />
                {ids.utilisateur}
              </span>
            )}
          </div>
        </div>
      </header>

      <div className="bg-gradient-to-br from-marque-800 via-marque-700 to-marque-500 text-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-marque-200">Lutte contre le blanchiment</p>
          <h1 className="mt-2 max-w-2xl text-3xl font-bold sm:text-4xl">Cumuls par période et réinitialisation tracée</h1>
          <p className="mt-3 max-w-2xl text-marque-100">
            Consultez les cumuls d'un numéro, d'une agence ou d'un partenaire, et le reste avant chaque plafond. Une réinitialisation exige un motif, un aperçu et
            une confirmation ; son auteur est enregistré.
          </p>
        </div>
      </div>

      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[360px_1fr]">
        <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Carte titre="Identification" sousTitre="Clé d'API et nom de l'utilisateur, envoyés avec chaque appel. Rien n'est conservé par le navigateur.">
            <form onSubmit={connecter} className="space-y-4" autoComplete="off">
              <Champ libelle="Clé d'API">
                <input
                  type="password"
                  required
                  spellCheck={false}
                  value={cle}
                  onChange={(e) => {
                    setCle(e.target.value);
                    setPays([]);
                  }}
                  className={classeSaisie}
                />
              </Champ>
              <Champ libelle="Nom de l'utilisateur" aide="Enregistré comme auteur des réinitialisations.">
                <input
                  type="text"
                  required
                  maxLength={50}
                  spellCheck={false}
                  value={utilisateur}
                  onChange={(e) => {
                    setUtilisateur(e.target.value);
                    setApercu(null);
                  }}
                  className={classeSaisie}
                />
              </Champ>
              <Bouton type="submit" className="w-full" chargement={action === 'connexion'} variante={connecte ? 'secondaire' : 'primaire'}>
                {connecte ? 'Clé vérifiée ✓' : 'Se connecter'}
              </Bouton>
            </form>
          </Carte>

          <Carte titre="Cible" sousTitre="Pays, type de cible et valeur.">
            <form onSubmit={consulter} className="space-y-4" autoComplete="off">
              <fieldset disabled={!identifie} className="space-y-4 disabled:opacity-60">
                <Champ libelle="Pays">
                  <select required value={paysCode} onChange={(e) => setPaysCode(e.target.value)} className={classeSaisie}>
                    {!connecte && <option value="">Connectez-vous d'abord</option>}
                    {pays.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.libelle} ({p.devise})
                      </option>
                    ))}
                  </select>
                </Champ>
                <div>
                  <span className="mb-1.5 block text-sm font-semibold">Type de cible</span>
                  <div role="radiogroup" className="grid grid-cols-3 gap-1 rounded-xl bg-marque-50 p-1">
                    {TYPES.map((t) => (
                      <button
                        key={t.valeur}
                        type="button"
                        role="radio"
                        aria-checked={typeCible === t.valeur}
                        onClick={() => setTypeCible(t.valeur)}
                        className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${
                          typeCible === t.valeur ? 'bg-white text-marque-700 shadow-sm' : 'text-slate-500 hover:text-marque-700'
                        }`}
                      >
                        {t.libelle}
                      </button>
                    ))}
                  </div>
                </div>
                <Champ libelle="Valeur" aide={`Ex. ${typeChoisi.exemple}`}>
                  <input type="text" required maxLength={30} spellCheck={false} value={valeurCible} onChange={(e) => setValeurCible(e.target.value)} className={classeSaisie} />
                </Champ>
                <Bouton type="submit" className="w-full" chargement={action === 'consultation'}>
                  Consulter les cumuls
                </Bouton>
              </fieldset>
              {connecte && !identifie && <p className="text-xs text-vigilance">Saisissez votre nom pour consulter.</p>}
            </form>
          </Carte>
        </div>

        <div className="min-w-0 space-y-6">
          {message && <Message genre={message.genre}>{message.texte}</Message>}

          {!cumuls && (
            <div className="grid place-items-center rounded-2xl border-2 border-dashed border-marque-200 bg-white/60 px-6 py-20 text-center">
              <div className="max-w-sm">
                <p className="font-display text-lg font-bold">Aucune cible consultée</p>
                <p className="mt-2 text-sm text-slate-500">Identifiez-vous, choisissez un pays et une cible : les cumuls de l'heure, du jour, de la semaine et du mois en cours s'afficheront ici.</p>
              </div>
            </div>
          )}

          {cumuls && <Cumuls cumuls={cumuls} />}

          {cumuls && cibleConsultee && (
            <Carte titre="Réinitialisation" sousTitre={`${cibleConsultee.typeCible} ${cumuls.cible.split(' ').slice(1).join(' ')} · ${cibleConsultee.paysCode}`} accent="danger">
              <Message genre="info">
                La réinitialisation lève un plafond : elle est réservée aux erreurs avérées. Le confirmé est remis à zéro ; les transactions encore en réservation provisoire
                restent comptées.
              </Message>
              <form onSubmit={voirApercu} className="mt-5 grid gap-4 md:grid-cols-[220px_1fr]" autoComplete="off">
                <Champ libelle="Période">
                  <select
                    value={periode}
                    onChange={(e) => {
                      setPeriode(e.target.value as Periode | '');
                      invaliderApercu();
                    }}
                    className={classeSaisie}
                  >
                    <option value="">Toutes (en cours)</option>
                    {PERIODES.map((p) => (
                      <option key={p} value={p}>
                        {LIBELLE_PERIODE[p]} en cours
                      </option>
                    ))}
                  </select>
                </Champ>
                <Champ libelle="Motif (obligatoire)">
                  <textarea
                    required
                    rows={2}
                    maxLength={255}
                    value={motif}
                    onChange={(e) => {
                      setMotif(e.target.value);
                      invaliderApercu();
                    }}
                    placeholder="Ex. erreur de saisie avérée, transaction annulée hors délai…"
                    className={classeSaisie}
                  />
                </Champ>
                <div className="flex flex-wrap gap-3 md:col-span-2">
                  <Bouton type="submit" variante="secondaire" chargement={action === 'apercu'} disabled={motif.trim().length === 0}>
                    Voir l'aperçu
                  </Bouton>
                  <Bouton
                    type="button"
                    variante="danger"
                    disabled={!apercu || apercu.resultat.compteurs.length === 0 || apercu.auteur !== ids.utilisateur}
                    onClick={() => setDialogue(true)}
                  >
                    Confirmer la réinitialisation
                  </Bouton>
                </div>
              </form>
              {(apercu?.resultat ?? resultat) && <ResultatReinitialisation resultat={(apercu?.resultat ?? resultat)!} devise={devise} />}
            </Carte>
          )}
        </div>
      </main>

      {apercu && (
        <DialogueConfirmation
          ouvert={dialogue}
          portee={apercu.portee}
          motif={apercu.motif.trim()}
          auteur={apercu.auteur}
          nbCompteurs={apercu.resultat.compteurs.length}
          chargement={action === 'confirmation'}
          onConfirmer={confirmer}
          onAnnuler={() => setDialogue(false)}
        />
      )}

      <footer className="border-t border-marque-100 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-5 text-xs text-slate-500 sm:px-6">
          Module AML — interface du service conformité. Les données viennent de l'API (clé d'API obligatoire) ; la page ne conserve rien.
        </div>
      </footer>
    </>
  );
}
