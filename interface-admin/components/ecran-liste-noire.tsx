'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Bouton, Carte, Champ, Dialogue, Message, Pastille, Tableau, classeSaisie, type GenreMessage, type Ton } from './ui';
import {
  ErreurApi,
  leverInscription,
  listerListeNoire,
  type Identifiants,
  type Inscription,
  type StatutInscription,
  type TypeCibleInscription,
} from '@/lib/api';
import { LIBELLE_STATUT_INSCRIPTION, LIBELLE_TYPE_CIBLE, cibleInscription, etapeLevee, formatCause, formatDateHeure, lireCause } from '@/lib/format';

type Filtre = { statut?: StatutInscription; typeCible?: TypeCibleInscription };
const texteErreur = (e: unknown) => (e instanceof ErreurApi ? e.message : 'Erreur inattendue.');
const TON_STATUT: Record<StatutInscription, Ton> = { ACTIVE: 'danger', LEVEE_DEMANDEE: 'avertissement', LEVEE: 'neutre' };

/** Cause d'une inscription : titre, règle qui a banni la cible (code puis intitulé), puis constat ou auteur. */
function CelluleCause({ inscription }: { inscription: Inscription }) {
  const c = lireCause(inscription);
  return (
    <>
      <span className="block">{c.titre}</span>
      {c.regle && (
        <span className="mt-0.5 block text-xs text-slate-600">
          <span className="break-all font-mono font-semibold text-encre">{c.regle.code}</span>
          {c.regle.intitule && ` · ${c.regle.intitule}`}
        </span>
      )}
      {c.details.map((d) => (
        <span key={d} className="block text-xs text-slate-600">
          {d}
        </span>
      ))}
    </>
  );
}

/**
 * Écran « Liste noire » (BF5, BF10, scénario 10) : inscriptions, plus récentes d'abord, et levée en
 * double validation : un utilisateur demande la levée, un second utilisateur la valide.
 */
export function EcranListeNoire({ ids }: { ids: Identifiants }) {
  const [statut, setStatut] = useState<StatutInscription | ''>('');
  const [typeCible, setTypeCible] = useState<TypeCibleInscription | ''>('');
  const [filtre, setFiltre] = useState<Filtre>({});
  const [lignes, setLignes] = useState<Inscription[] | null>(null);
  const [chargement, setChargement] = useState(true);
  const [retour, setRetour] = useState<{ genre: GenreMessage; texte: string } | null>(null);
  const [levee, setLevee] = useState<{ inscription: Inscription; etape: 'demande' | 'validation' } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function charger(f: Filtre, garderRetour = false) {
    setChargement(true);
    if (!garderRetour) setRetour(null);
    try {
      setLignes(await listerListeNoire(ids, f));
      setFiltre(f);
    } catch (err) {
      setRetour({ genre: 'erreur', texte: texteErreur(err) });
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    void charger({});
    // Première lecture seulement : les suivantes partent du formulaire ou d'une levée.
  }, []);

  const afficher = (e: FormEvent) => {
    e.preventDefault();
    void charger({ statut: statut || undefined, typeCible: typeCible || undefined });
  };

  async function lever() {
    if (!levee) return;
    setEnvoi(true);
    try {
      const r = await leverInscription(ids, levee.inscription.numero, levee.etape);
      setRetour(
        levee.etape === 'demande'
          ? { genre: 'succes', texte: `Levée de l'inscription n° ${r.numero} demandée par ${ids.utilisateur}. Elle reste active jusqu'à la validation par un second utilisateur.` }
          : { genre: 'succes', texte: `Inscription n° ${r.numero} levée (${r.validationLevee}).` },
      );
      setLevee(null);
      await charger(filtre, true);
    } catch (err) {
      setRetour({ genre: 'erreur', texte: `${texteErreur(err)} L'inscription n'a pas changé.` });
      setLevee(null);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Carte>
      <form onSubmit={afficher} className="grid gap-4 sm:grid-cols-[200px_200px_auto] sm:items-end sm:justify-start" autoComplete="off">
        <Champ libelle="Statut">
          <select value={statut} onChange={(e) => setStatut(e.target.value as StatutInscription | '')} className={classeSaisie}>
            <option value="">Tous</option>
            {Object.entries(LIBELLE_STATUT_INSCRIPTION).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Type de cible">
          <select value={typeCible} onChange={(e) => setTypeCible(e.target.value as TypeCibleInscription | '')} className={classeSaisie}>
            <option value="">Tous</option>
            {(['TELEPHONE', 'IDENTITE', 'AGENCE'] as const).map((t) => (
              <option key={t} value={t}>
                {LIBELLE_TYPE_CIBLE[t]}
              </option>
            ))}
          </select>
        </Champ>
        <Bouton type="submit" chargement={chargement}>
          Afficher la liste
        </Bouton>
      </form>

      {retour && (
        <div className="mt-4">
          <Message genre={retour.genre}>{retour.texte}</Message>
        </div>
      )}

      {lignes && (
        <>
          <p className="mb-3 mt-6 text-sm text-slate-600" role="status">
            {lignes.length} inscription{lignes.length > 1 ? 's' : ''}
          </p>
          <Tableau
            entetes={[{ libelle: 'N°' }, { libelle: 'Cible' }, { libelle: 'Cause' }, { libelle: 'Inscrite le (UTC)' }, { libelle: 'Statut' }, { libelle: 'Levée', masque: true }]}
            vide={lignes.length === 0 ? 'Aucune inscription pour ces filtres.' : undefined}
            largeurMin={900}
          >
            {lignes.map((i) => {
              const etape = etapeLevee(i, ids.utilisateur);
              return (
                <tr key={i.numero} className="align-top hover:bg-marque-50/50">
                  <td className="py-3 font-mono text-xs">{i.numero}</td>
                  <td className="py-3">
                    <span className="block text-xs text-slate-600">{LIBELLE_TYPE_CIBLE[i.typeCible]}</span>
                    <span className="block font-semibold">{cibleInscription(i)}</span>
                  </td>
                  <td className="min-w-64 py-3">
                    <CelluleCause inscription={i} />
                  </td>
                  <td className="whitespace-nowrap py-3 tabular-nums">{formatDateHeure(i.dateInscription)}</td>
                  <td className="py-3">
                    <Pastille ton={TON_STATUT[i.statut]}>{LIBELLE_STATUT_INSCRIPTION[i.statut]}</Pastille>
                    {i.statut === 'LEVEE_DEMANDEE' && <span className="mt-1 block text-xs text-slate-600">Demandée par {i.validationLevee}</span>}
                    {i.statut === 'LEVEE' && (
                      <span className="mt-1 block text-xs text-slate-600">
                        {i.validationLevee}
                        {i.dateLevee ? `, le ${formatDateHeure(i.dateLevee)}` : ''}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    {etape === 'demander' && (
                      <Bouton variante="secondaire" className="whitespace-nowrap" onClick={() => setLevee({ inscription: i, etape: 'demande' })}>
                        Demander la levée
                      </Bouton>
                    )}
                    {etape === 'valider' && (
                      <Bouton variante="danger" className="whitespace-nowrap" onClick={() => setLevee({ inscription: i, etape: 'validation' })}>
                        Valider la levée
                      </Bouton>
                    )}
                    {etape === 'attendre' && <span className="block max-w-44 text-left text-xs text-slate-600">Vous avez demandé cette levée : un second utilisateur doit la valider.</span>}
                  </td>
                </tr>
              );
            })}
          </Tableau>
        </>
      )}

      {levee && (
        <Dialogue
          ouvert
          titre={levee.etape === 'demande' ? 'Demander la levée' : 'Valider la levée'}
          chargement={envoi}
          onFermer={() => setLevee(null)}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 px-6 pt-5 text-sm">
            <dt className="text-slate-600">Inscription</dt>
            <dd className="font-mono font-semibold">{levee.inscription.numero}</dd>
            <dt className="text-slate-600">Cible</dt>
            <dd className="font-semibold">
              {LIBELLE_TYPE_CIBLE[levee.inscription.typeCible]} {cibleInscription(levee.inscription)}
            </dd>
            <dt className="text-slate-600">Cause</dt>
            <dd className="font-semibold">{formatCause(levee.inscription.cause)}</dd>
            {levee.etape === 'validation' && (
              <>
                <dt className="text-slate-600">Demandée par</dt>
                <dd className="font-semibold">{levee.inscription.validationLevee}</dd>
              </>
            )}
            <dt className="text-slate-600">{levee.etape === 'demande' ? 'Demandeur' : 'Validateur'}</dt>
            <dd className="font-semibold">{ids.utilisateur}</dd>
          </dl>
          <p className="mx-6 mt-5 rounded-xl bg-marque-50 px-4 py-3 text-xs text-marque-900">
            {levee.etape === 'demande'
              ? "Étape 1 sur 2 : l'inscription reste active et continue de bloquer la cible jusqu'à la validation par un second utilisateur."
              : "Étape 2 sur 2 : la cible n'est plus bloquée par cette inscription. Le demandeur et le validateur sont enregistrés avec la date de levée."}
          </p>
          <div className="flex justify-end gap-3 px-6 py-5">
            <Bouton variante="secondaire" onClick={() => setLevee(null)} disabled={envoi}>
              Annuler
            </Bouton>
            <Bouton variante={levee.etape === 'demande' ? 'primaire' : 'danger'} onClick={() => void lever()} chargement={envoi}>
              {levee.etape === 'demande' ? 'Demander la levée' : 'Valider la levée'}
            </Bouton>
          </div>
        </Dialogue>
      )}
    </Carte>
  );
}
