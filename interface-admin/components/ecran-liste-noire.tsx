'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Bouton, Carte, Champ, Dialogue, Identifiant, Message, Pagination, Pastille, Tableau, classeSaisie, usePagination, type GenreMessage, type Ton } from './ui';
import {
  ErreurApi,
  leverInscription,
  listerListeNoire,
  type Identifiants,
  type Inscription,
  type StatutInscription,
  type TypeCibleInscription,
} from '@/lib/api';
import {
  LIBELLE_STATUT_INSCRIPTION,
  LIBELLE_TYPE_CIBLE,
  cibleInscription,
  codeLibelle,
  etapeLevee,
  formatCause,
  formatDateHeure,
  lireCause,
} from '@/lib/format';

type Filtre = { statut?: StatutInscription; typeCible?: TypeCibleInscription };
const texteErreur = (e: unknown) => (e instanceof ErreurApi ? e.message : 'Erreur inattendue.');
const TON_STATUT: Record<StatutInscription, Ton> = { ACTIVE: 'danger', LEVEE_DEMANDEE: 'avertissement', LEVEE: 'neutre' };

/** Cible : le nom ou la valeur en gras, puis (identité) naissance et pièce en ligne secondaire. */
function CelluleCible({ inscription }: { inscription: Inscription }) {
  const texte = cibleInscription(inscription);
  const point = texte.indexOf(' · ');
  return (
    <>
      <span className="block font-semibold">{point < 0 ? texte : texte.slice(0, point)}</span>
      {point >= 0 && <span className="block text-xs text-encre-doux">{texte.slice(point + 3)}</span>}
    </>
  );
}

/** Cause d'une inscription : titre, règle qui a banni la cible (code puis intitulé), puis constat ou auteur. */
function CelluleCause({ inscription }: { inscription: Inscription }) {
  const c = lireCause(inscription);
  return (
    <>
      <span className="block">{c.titre}</span>
      {c.regle && (
        <span className="mt-0.5 block text-xs text-encre-doux">
          <span className="break-all font-mono font-semibold text-encre">{c.regle.code}</span>
          {c.regle.intitule && ` · ${c.regle.intitule}`}
        </span>
      )}
      {c.details.map((d) => (
        <span key={d} className="block text-xs text-encre-doux">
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
  const pages = usePagination(lignes);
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
          ? {
              genre: 'succes',
              texte: 'Levée demandée. Un autre utilisateur doit la valider.',
            }
          : { genre: 'succes', texte: 'Inscription levée.' },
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
    <Carte flush={Boolean(lignes?.length)}>
      <form onSubmit={afficher} className="grid gap-4 sm:grid-cols-[200px_200px_auto] sm:items-end sm:justify-start" autoComplete="off">
        <Champ libelle="Etat">
          <select value={statut} onChange={(e) => setStatut(e.target.value as StatutInscription | '')} className={classeSaisie}>
            <option value="">Tous</option>
            {Object.entries(LIBELLE_STATUT_INSCRIPTION).map(([v, l]) => (
              <option key={v} value={v}>
                {codeLibelle(v, l)}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Type de cible">
          <select value={typeCible} onChange={(e) => setTypeCible(e.target.value as TypeCibleInscription | '')} className={classeSaisie}>
            <option value="">Tous</option>
            {(['TELEPHONE', 'IDENTITE', 'AGENCE'] as const).map((t) => (
              <option key={t} value={t}>
                {codeLibelle(t, LIBELLE_TYPE_CIBLE[t])}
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
          <p className="mb-3 mt-6 text-sm text-encre-doux" role="status">
            {lignes.length} inscription{lignes.length > 1 ? 's' : ''}
            {lignes.length >= 200 && <span className="text-ambre-texte"> · limite de 200 atteinte, affinez les filtres</span>}
          </p>
          <Tableau
            entetes={[
              { libelle: 'N°' },
              { libelle: 'Cible' },
              { libelle: 'Cause' },
              { libelle: 'Date' },
              { libelle: 'Etat' },
              { libelle: 'Levée', masque: true },
            ]}
            vide={lignes.length === 0 ? 'Aucune inscription pour ces filtres.' : undefined}
            largeurMin={900}
          >
            {pages.visibles.map((i) => {
              const etape = etapeLevee(i, ids.utilisateur);
              return (
                <tr key={i.numero} className="align-top hover:bg-perle/70">
                  <td className="py-3 text-encre-doux">
                    <Identifiant valeur={i.numero} />
                  </td>
                  <td className="py-3">
                    <span className="block text-xs text-encre-doux">{LIBELLE_TYPE_CIBLE[i.typeCible]}</span>
                    <CelluleCible inscription={i} />
                  </td>
                  <td className="min-w-52 py-3">
                    <CelluleCause inscription={i} />
                  </td>
                  <td className="py-3">
                    {/* Date et heure sur deux lignes : la colonne reste étroite. */}
                    <span className="block whitespace-nowrap tabular-nums">{formatDateHeure(i.dateInscription).split(' ')[0]}</span>
                    <span className="block text-xs tabular-nums text-encre-pale">{formatDateHeure(i.dateInscription).split(' ')[1]} UTC</span>
                  </td>
                  <td className="py-3">
                    <Pastille ton={TON_STATUT[i.statut]}>{LIBELLE_STATUT_INSCRIPTION[i.statut]}</Pastille>
                    {i.statut === 'LEVEE_DEMANDEE' && <span className="mt-1 block text-xs text-encre-doux">Demandée par {i.validationLevee}</span>}
                    {i.statut === 'LEVEE' && (
                      <span className="mt-1 block text-xs text-encre-doux">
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
                    {etape === 'attendre' && (
                      <span className="block max-w-44 text-left text-xs text-encre-doux">
                        En attente d'un autre validateur.
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </Tableau>
          {lignes.length > 0 && <Pagination p={pages} libelle="liste noire" />}
        </>
      )}

      {levee && (
        <Dialogue
          ouvert
          titre={levee.etape === 'demande' ? 'Demander la levée' : 'Valider la levée'}
          ton={levee.etape === 'demande' ? 'neutre' : 'danger'}
          chargement={envoi}
          onFermer={() => setLevee(null)}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 px-6 pt-5 text-sm">
            <dt className="text-encre-doux">Inscription</dt>
            <dd className="font-mono font-semibold">{levee.inscription.numero}</dd>
            <dt className="text-encre-doux">Cible</dt>
            <dd className="font-semibold">
              {LIBELLE_TYPE_CIBLE[levee.inscription.typeCible]} {cibleInscription(levee.inscription)}
            </dd>
            <dt className="text-encre-doux">Cause</dt>
            <dd className="font-semibold">{formatCause(levee.inscription.cause)}</dd>
            {levee.etape === 'validation' && (
              <>
                <dt className="text-encre-doux">Demandée par</dt>
                <dd className="font-semibold">{levee.inscription.validationLevee}</dd>
              </>
            )}
            <dt className="text-encre-doux">{levee.etape === 'demande' ? 'Demandeur' : 'Validateur'}</dt>
            <dd className="font-semibold">{ids.utilisateur}</dd>
          </dl>
          <p className="mx-6 mt-5 rounded-[10px] bg-violet-50 px-4 py-3 text-xs text-violet-800">
            {levee.etape === 'demande'
              ? 'Étape 1 sur 2 : la cible reste bloquée jusqu’à la validation.'
              : 'Étape 2 sur 2 : la cible est débloquée.'}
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
