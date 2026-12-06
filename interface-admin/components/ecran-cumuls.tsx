'use client';

import { useState, type FormEvent } from 'react';
import { Cumuls } from './cumuls';
import { DialogueConfirmation } from './dialogue-confirmation';
import { ResultatReinitialisation } from './resultat-reinitialisation';
import { Bouton, Carte, Champ, EtatVide, Message, classeSaisie, type GenreMessage } from './ui';
import {
  ErreurApi,
  consulterCumuls,
  reinitialiser,
  type CumulsCible,
  type Identifiants,
  type Pays,
  type Periode,
  type Portee,
  type ResultatReinitialisation as Resultat,
  type TypeCible,
} from '@/lib/api';
import { LIBELLE_PERIODE, LIBELLE_TYPE_CIBLE, PERIODES, formatCible } from '@/lib/format';

const TYPES: { valeur: TypeCible; aide: string }[] = [
  { valeur: 'TELEPHONE', aide: 'Ex. 0505998877 ou +2250505998877' },
  { valeur: 'AGENCE', aide: 'Ex. AG_TOTAL_01' },
  // Compteurs de partenaire tenus seulement si une règle active du pays cible les partenaires (AGENTS.md §12).
  { valeur: 'PARTENAIRE', aide: "Ex. PART_TOTAL. Cumuls tenus seulement si une règle active du pays cible les partenaires." },
];

type Retour = { genre: GenreMessage; texte: string } | null;
const texteErreur = (e: unknown) => (e instanceof ErreurApi ? e.message : 'Erreur inattendue.');

/** Écran « Cumuls » : consultation d'une cible (figure 16), puis réinitialisation tracée (figures 17 et 18). */
export function EcranCumuls({ ids, pays }: { ids: Identifiants; pays: Pays[] }) {
  const [paysCode, setPaysCode] = useState(pays[0]?.code ?? '');
  const [typeCible, setTypeCible] = useState<TypeCible>('TELEPHONE');
  const [valeur, setValeur] = useState('');
  const [cumuls, setCumuls] = useState<CumulsCible | null>(null);
  const [cibleConsultee, setCibleConsultee] = useState<Omit<Portee, 'periode'> | null>(null);
  const [consultation, setConsultation] = useState<{ enCours: boolean; retour: Retour }>({ enCours: false, retour: null });

  const [periode, setPeriode] = useState<Periode | ''>('');
  const [motif, setMotif] = useState('');
  /** Aperçu affiché : la confirmation n'est possible que pour exactement cette portée et ce motif. */
  const [apercu, setApercu] = useState<{ portee: Portee; motif: string; resultat: Resultat } | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [dialogue, setDialogue] = useState(false);
  const [reinit, setReinit] = useState<{ action: 'apercu' | 'confirmation' | null; retour: Retour }>({ action: null, retour: null });

  const invaliderApercu = () => {
    setApercu(null);
    setResultat(null);
    setReinit({ action: null, retour: null });
  };

  async function consulter(e: FormEvent) {
    e.preventDefault();
    const cible = { paysCode, typeCible, valeurCible: valeur.trim() };
    setConsultation({ enCours: true, retour: null });
    try {
      setCumuls(await consulterCumuls(ids, cible));
      setCibleConsultee(cible);
      invaliderApercu();
      setConsultation({ enCours: false, retour: null });
    } catch (err) {
      setConsultation({ enCours: false, retour: { genre: 'erreur', texte: texteErreur(err) } });
    }
  }

  async function voirApercu(e: FormEvent) {
    e.preventDefault();
    if (!cibleConsultee) return;
    const portee: Portee = { ...cibleConsultee, ...(periode ? { periode } : {}) };
    setResultat(null);
    setReinit({ action: 'apercu', retour: null });
    try {
      const r = await reinitialiser(ids, portee, motif, false);
      setApercu({ portee, motif, resultat: r });
      setReinit({ action: null, retour: r.compteurs.length > 0 ? { genre: 'info', texte: "Vérifiez l'aperçu avant / après, puis confirmez la réinitialisation." } : null });
    } catch (err) {
      setReinit({ action: null, retour: { genre: 'erreur', texte: texteErreur(err) } });
    }
  }

  async function confirmer() {
    if (!apercu || !cibleConsultee) return;
    setReinit({ action: 'confirmation', retour: null });
    try {
      const r = await reinitialiser(ids, apercu.portee, apercu.motif, true);
      setApercu(null);
      setResultat(r);
      // Les tranches en cours sont recalculées à la confirmation : à cheval sur un changement d'heure
      // (ou de jour…), elles peuvent différer de l'aperçu. Le résultat affiché est la trace exacte.
      const tranches = (x: Resultat) => x.compteurs.map((c) => `${c.perimetre}|${c.periode}|${c.tranche}`).sort().join(',');
      const decalage = tranches(r) !== tranches(apercu.resultat);
      setReinit({
        action: null,
        retour: decalage
          ? {
              genre: 'avertissement',
              texte: `Réinitialisation enregistrée au nom de ${ids.utilisateur}. Les compteurs réinitialisés diffèrent de l'aperçu (changement d'heure ou de jour, ou nouveaux compteurs) : le tableau ci-dessous est la trace exacte.`,
            }
          : { genre: 'succes', texte: `Réinitialisation enregistrée au nom de ${ids.utilisateur}.` },
      });
      setCumuls(await consulterCumuls(ids, cibleConsultee));
    } catch (err) {
      setReinit({ action: null, retour: { genre: 'erreur', texte: `${texteErreur(err)} Rien n'a été modifié.` } });
    } finally {
      setDialogue(false);
    }
  }

  const aide = TYPES.find((t) => t.valeur === typeCible)!.aide;
  const devise = cumuls?.devise ?? pays.find((p) => p.code === paysCode)?.devise ?? '';
  const affiche = apercu?.resultat ?? resultat;

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <div className="lg:sticky lg:top-32 lg:self-start">
        <Carte titre="Cible" sousTitre="Pays, type de cible et valeur.">
          <form onSubmit={consulter} className="space-y-4" autoComplete="off">
            <Champ libelle="Pays">
              <select required value={paysCode} onChange={(e) => setPaysCode(e.target.value)} className={classeSaisie}>
                {pays.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.libelle} ({p.devise})
                  </option>
                ))}
              </select>
            </Champ>
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold">Type de cible</legend>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-marque-50 p-1">
                {TYPES.map((t) => (
                  <label
                    key={t.valeur}
                    className="cursor-pointer rounded-lg px-2 py-2 text-center text-sm font-semibold text-slate-600 transition hover:text-marque-700 has-[:checked]:bg-white has-[:checked]:text-marque-700 has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-marque-300"
                  >
                    <input type="radio" name="type-cible" className="sr-only" checked={typeCible === t.valeur} onChange={() => setTypeCible(t.valeur)} />
                    {LIBELLE_TYPE_CIBLE[t.valeur]}
                  </label>
                ))}
              </div>
            </fieldset>
            <Champ libelle="Valeur" aide={aide}>
              <input type="text" required maxLength={30} spellCheck={false} value={valeur} onChange={(e) => setValeur(e.target.value)} className={classeSaisie} />
            </Champ>
            <Bouton type="submit" className="w-full" chargement={consultation.enCours}>
              Consulter les cumuls
            </Bouton>
            {consultation.retour && <Message genre={consultation.retour.genre}>{consultation.retour.texte}</Message>}
          </form>
        </Carte>
      </div>

      <div className="min-w-0 space-y-6">
        {!cumuls && (
          <EtatVide titre="Aucune cible consultée">
            Choisissez un pays et une cible : les cumuls de l'heure, du jour, de la semaine et du mois en cours s'afficheront ici.
          </EtatVide>
        )}

        {cumuls && <Cumuls cumuls={cumuls} />}

        {cumuls && cibleConsultee && (
          <Carte titre="Réinitialisation" sousTitre={`${formatCible(cumuls.cible)} · ${cumuls.pays}`} accent="danger">
            <p className="mb-5 max-w-prose text-sm text-slate-600">
              Réservée aux erreurs avérées : elle lève un plafond. Un motif, un aperçu et une confirmation sont exigés ; l'auteur est enregistré sur chaque compteur.
            </p>
            <form onSubmit={voirApercu} className="grid gap-4 md:grid-cols-[220px_1fr]" autoComplete="off">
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
                <Bouton type="submit" variante="secondaire" chargement={reinit.action === 'apercu'} disabled={motif.trim().length === 0}>
                  Voir l'aperçu
                </Bouton>
                <Bouton variante="danger" disabled={!apercu || apercu.resultat.compteurs.length === 0} onClick={() => setDialogue(true)}>
                  Confirmer la réinitialisation
                </Bouton>
              </div>
            </form>
            {reinit.retour && (
              <div className="mt-5">
                <Message genre={reinit.retour.genre}>{reinit.retour.texte}</Message>
              </div>
            )}
            {affiche && <ResultatReinitialisation resultat={affiche} devise={devise} />}
          </Carte>
        )}
      </div>

      {apercu && cumuls && (
        <DialogueConfirmation
          ouvert={dialogue}
          cible={cumuls.cible}
          pays={cumuls.pays}
          devise={devise}
          portee={apercu.portee}
          motif={apercu.motif.trim()}
          auteur={ids.utilisateur}
          apercu={apercu.resultat}
          chargement={reinit.action === 'confirmation'}
          onConfirmer={() => void confirmer()}
          onAnnuler={() => setDialogue(false)}
        />
      )}
    </div>
  );
}
