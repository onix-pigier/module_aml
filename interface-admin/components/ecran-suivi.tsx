'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Bouton, Carte, Champ, Identifiant, Message, Pagination, Pastille, Tableau, classeSaisie, usePagination, type Ton } from './ui';
import {
  ErreurApi,
  listerAlertes,
  listerSignalees,
  type Alerte,
  type DonneesTransaction,
  type FiltreTransaction,
  type Identifiants,
  type Referentiel,
  type StatutAlerte,
  type StatutOperationnel,
  type TransactionSignalee,
} from '@/lib/api';
import {
  LIBELLE_CONSEQUENCE,
  LIBELLE_STATUT_ALERTE,
  LIBELLE_STATUT_OPERATIONNEL,
  LIBELLE_VERDICT,
  codeLibelle,
  formatDateHeure,
  formatMontant,
  lireMotif,
} from '@/lib/format';

const texteErreur = (e: unknown) => (e instanceof ErreurApi ? e.message : 'Erreur inattendue.');
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Chargement d'une liste filtrée : première lecture à l'ouverture de l'écran, puis à chaque « Afficher ». */
function useListe<T, F>(lire: (filtre: F) => Promise<T[]>, initial: F) {
  const [etat, setEtat] = useState<{ lignes: T[] | null; enCours: boolean; erreur: string | null }>({ lignes: null, enCours: true, erreur: null });
  const charger = async (filtre: F) => {
    setEtat((e) => ({ ...e, enCours: true, erreur: null }));
    try {
      setEtat({ lignes: await lire(filtre), enCours: false, erreur: null });
    } catch (err) {
      setEtat((e) => ({ ...e, enCours: false, erreur: texteErreur(err) }));
    }
  };
  useEffect(() => {
    void charger(initial);
    // Première lecture seulement : les suivantes partent du formulaire.
  }, []);
  return { ...etat, charger };
}

const TON_CONSEQUENCE: Record<Alerte['consequence'], Ton> = { ALERTE: 'avertissement', BLOCAGE: 'danger', BANNISSEMENT: 'encre' };
const TON_ETAT: Record<StatutOperationnel, Ton> = { EN_ATTENTE: 'info', REUSSIE: 'succes', ECHOUEE: 'neutre', ANNULEE: 'neutre' };

/** Filtres saisis : chaînes vides = filtre absent (jamais envoyé). */
type Saisie = Required<{ [K in keyof FiltreTransaction]: string }>;
const SAISIE_VIDE: Saisie = { dateDebut: '', dateFin: '', etat: '', paysCode: '', agence: '', serviceCode: '', partenaireCode: '', destinataire: '' };
const versFiltre = (s: Saisie): FiltreTransaction => ({
  ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.trim() || undefined])),
  etat: (s.etat || undefined) as StatutOperationnel | undefined,
});

/**
 * Filtres du back-office, dans son ordre : date de transaction, état, pays, agence, service, réseau (partenaire),
 * destinataire. Listes au format « code (libellé) ». `apres` : filtres propres à l'écran, placés après.
 */
function FiltresTransaction({
  saisie,
  modifier,
  referentiel,
  apres,
  enCours,
  action,
  onSubmit,
}: {
  saisie: Saisie;
  modifier: (s: Saisie) => void;
  referentiel: Referentiel;
  apres?: ReactNode;
  enCours: boolean;
  action: string;
  onSubmit: (e: FormEvent) => void;
}) {
  const champ = (cle: keyof Saisie) => ({ value: saisie[cle], onChange: (e: { target: { value: string } }) => modifier({ ...saisie, [cle]: e.target.value }) });
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0" autoComplete="off">
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-semibold text-encre">Date de transaction</legend>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
          <span className="text-sm text-encre-doux">du</span>
          <input type="date" aria-label="Date de transaction : du" max={saisie.dateFin || undefined} {...champ('dateDebut')} className={classeSaisie} />
          <span className="text-sm text-encre-doux">au</span>
          <input type="date" aria-label="Date de transaction : au" min={saisie.dateDebut || undefined} {...champ('dateFin')} className={classeSaisie} />
        </div>
      </fieldset>
      <Champ libelle="Etat">
        <select {...champ('etat')} className={classeSaisie}>
          <option value="">Tous</option>
          {Object.entries(LIBELLE_STATUT_OPERATIONNEL).map(([code, libelle]) => (
            <option key={code} value={code}>
              {codeLibelle(code, libelle)}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Pays">
        <select {...champ('paysCode')} className={classeSaisie}>
          <option value="">Tous</option>
          {referentiel.pays.map((p) => (
            <option key={p.code} value={p.code}>
              {codeLibelle(p.code, p.libelle)}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Agence">
        <input type="text" maxLength={15} spellCheck={false} placeholder="Code agence, ex. AG_TOTAL_05" {...champ('agence')} className={classeSaisie} />
      </Champ>
      <Champ libelle="Service">
        <select {...champ('serviceCode')} className={classeSaisie}>
          <option value="">Tous</option>
          {referentiel.services.map((s) => (
            <option key={s.code} value={s.code}>
              {codeLibelle(s.code, s.libelle)}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Réseau">
        <select {...champ('partenaireCode')} className={classeSaisie}>
          <option value="">Tous</option>
          {referentiel.partenaires.map((p) => (
            <option key={p.code} value={p.code}>
              {codeLibelle(p.code, p.libelle)}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Destinataire" aide="National : choisir le pays.">
        <input
          type="text"
          inputMode="tel"
          maxLength={30}
          spellCheck={false}
          placeholder="Ex. +2250505998877"
          {...champ('destinataire')}
          className={classeSaisie}
        />
      </Champ>
      {apres}
      <div className="flex flex-wrap items-end gap-3 sm:col-span-2 lg:col-span-4">
        <Bouton type="submit" chargement={enCours}>
          {action}
        </Bouton>
        <Bouton type="button" variante="discret" onClick={() => modifier(SAISIE_VIDE)}>
          Effacer les filtres
        </Bouton>
      </div>
    </form>
  );
}

/** Colonnes du back-office, dans son ordre, puis verdict et score de l'AML. */
const ENTETES_TRANSACTION = [
  { libelle: 'Destinataire' },
  { libelle: 'Montant', nombre: true },
  { libelle: 'Code service' },
  { libelle: 'Nom agence' },
  { libelle: 'Réseau' },
  { libelle: 'Pays' },
  { libelle: 'Date' },
  { libelle: 'Etat' },
  { libelle: 'Verdict' },
  { libelle: 'Score', nombre: true },
];

/** Valeur principale, et précision en petit dessous (libellé, code) ; tiret si la donnée est absente. */
function Double({ haut, bas, mono }: { haut: string | null; bas?: string | null; mono?: boolean }) {
  if (!haut) return <span className="text-encre-pale">—</span>;
  return (
    <>
      {/* Le libellé passe à la ligne dans la largeur de sa colonne : jamais coupé. */}
      <span className={`block ${mono ? 'whitespace-nowrap font-mono text-[13px] font-medium' : 'font-medium'} text-encre`}>{haut}</span>
      {bas && <span className="block text-xs text-encre-doux">{bas}</span>}
    </>
  );
}

/** Date et heure UTC sur deux lignes : la colonne reste étroite. */
function DateHeure({ iso }: { iso: string }) {
  const [date, heure] = formatDateHeure(iso).split(' ');
  return (
    <>
      <span className="block whitespace-nowrap tabular-nums">{date}</span>
      <span className="block text-xs tabular-nums text-encre-pale">{heure} UTC</span>
    </>
  );
}

function CellulesTransaction({ t, date, referentiel }: { t: DonneesTransaction; date: string; referentiel: Referentiel }) {
  const devise = referentiel.pays.find((p) => p.code === t.pays)?.devise ?? '';
  return (
    <>
      <td className="py-3">
        {/* Destinataire = numéro de destination, sinon numéro d'origine (signalé dessous). */}
        <Double haut={t.numeroDestination ?? t.numeroOrigine} bas={t.numeroDestination ? null : t.numeroOrigine ? "Numéro d'origine" : null} />
      </td>
      <td className="whitespace-nowrap py-3 text-right font-semibold tabular-nums">{formatMontant(t.montant, devise)}</td>
      <td className="max-w-36 py-3">
        <Double haut={t.service} bas={t.libelleService} mono />
      </td>
      <td className="min-w-28 max-w-40 py-3">
        <Double haut={t.nomAgence} bas={t.agence} />
      </td>
      <td className="min-w-28 max-w-36 py-3">
        <Double haut={t.partenaire} bas={t.libellePartenaire} mono />
      </td>
      <td className="py-3">
        {/* Code ISO seul ; le nom du pays en infobulle et pour les lecteurs d'écran. */}
        <abbr title={t.libellePays} className="font-mono text-[13px] font-medium text-encre no-underline">
          {t.pays}
        </abbr>
        <span className="sr-only"> ({t.libellePays})</span>
      </td>
      <td className="py-3">
        <DateHeure iso={date} />
      </td>
      <td className="py-3">
        <Pastille ton={TON_ETAT[t.statutOperationnel]}>{LIBELLE_STATUT_OPERATIONNEL[t.statutOperationnel]}</Pastille>
      </td>
      <td className="py-3">
        <Pastille ton={t.verdict === 'BLOQUEE' ? 'danger' : 'succes'}>{LIBELLE_VERDICT[t.verdict]}</Pastille>
      </td>
      {/* Rouge réservé au blocage ; ambre pour une autorisée qui a franchi un seuil (règle ALERTER). */}
      <td className={`py-3 text-right font-semibold tabular-nums ${t.verdict === 'BLOQUEE' ? 'text-danger' : t.score >= 100 ? 'text-ambre-texte' : 'text-encre'}`}>{t.score}</td>
    </>
  );
}

/** Motif de l'alerte découpé en règle, cible et constat ; un motif hors format (tronqué à 255 caractères) est affiché tel quel. */
function CelluleMotif({ a }: { a: Alerte }) {
  const lu = lireMotif(a.motif);
  if (!lu) {
    return (
      <>
        <span className="block break-all font-mono text-xs font-semibold text-encre">{a.regle}</span>
        <span className="block leading-relaxed">{a.motif}</span>
      </>
    );
  }
  const espace = lu.cible.indexOf(' ');
  return (
    <>
      {/* Règle et cible, puis le constat, puis l'intitulé et la précision en une ligne secondaire. */}
      <span className="block">
        <span className="font-mono text-xs font-semibold text-encre">{lu.regle}</span>
        <span className="text-encre-pale"> · </span>
        <span className="text-xs text-encre-doux">{espace < 0 ? '' : `${lu.cible.slice(0, espace)} `}</span>
        <span className="whitespace-nowrap font-medium">{espace < 0 ? lu.cible : lu.cible.slice(espace + 1)}</span>
      </span>
      <span className="block">{lu.constat}</span>
      <span className="block text-xs text-encre-pale">
        {lu.intitule}
        {lu.precision && ` · ${lu.precision}`}
      </span>
    </>
  );
}

/** Référence de la transaction, en entier sur une ligne (30 caractères au plus) : dernière colonne, elle prend le débordement. */
const CelluleReference = ({ reference, children }: { reference: string; children?: ReactNode }) => (
  <td className="py-3">
    <span className="block whitespace-nowrap font-mono text-xs">{reference}</span>
    {children}
  </td>
);

/** Écran « Alertes » (BF11) : alertes, plus récentes d'abord, avec les données de leur transaction. */
export function EcranAlertes({ ids, referentiel }: { ids: Identifiants; referentiel: Referentiel }) {
  const [saisie, setSaisie] = useState<Saisie>(SAISIE_VIDE);
  const [statut, setStatut] = useState<StatutAlerte | ''>('');
  const liste = useListe((f: FiltreTransaction & { statut?: StatutAlerte }) => listerAlertes(ids, f), {});
  const pages = usePagination(liste.lignes);

  const afficher = (e: FormEvent) => {
    e.preventDefault();
    void liste.charger({ ...versFiltre(saisie), statut: statut || undefined });
  };

  return (
    <Carte flush={Boolean(liste.lignes?.length)}>
      <FiltresTransaction
        saisie={saisie}
        modifier={(s) => {
          setSaisie(s);
          if (s === SAISIE_VIDE) setStatut('');
        }}
        referentiel={referentiel}
        enCours={liste.enCours}
        action="Afficher les alertes"
        onSubmit={afficher}
        apres={
          <Champ libelle="Statut de l'alerte">
            <select value={statut} onChange={(e) => setStatut(e.target.value as StatutAlerte | '')} className={classeSaisie}>
              <option value="">Tous</option>
              {Object.entries(LIBELLE_STATUT_ALERTE).map(([code, libelle]) => (
                <option key={code} value={code}>
                  {codeLibelle(code, libelle)}
                </option>
              ))}
            </select>
          </Champ>
        }
      />
      {liste.erreur && (
        <div className="mt-4">
          <Message genre="erreur">{liste.erreur}</Message>
        </div>
      )}
      {liste.lignes && (
        <>
          <p className="mb-3 mt-6 text-sm text-encre-doux" role="status">
            {pluriel(liste.lignes.length, 'alerte')}
            {liste.lignes.length >= 200 && <span className="text-ambre-texte"> · limite de 200 atteinte, affinez les filtres</span>}
          </p>
          <Tableau
            entetes={[...ENTETES_TRANSACTION, { libelle: 'Alerte' }, { libelle: 'Motif' }, { libelle: 'Référence' }]}
            serre
            vide={liste.lignes.length === 0 ? 'Aucune alerte pour ces filtres.' : undefined}
            largeurMin={1540}
          >
            {pages.visibles.map((a) => (
              <tr key={a.numero} className="align-top hover:bg-perle/70">
                <CellulesTransaction t={a} date={a.dateHeure} referentiel={referentiel} />
                <td className="py-3">
                  <Pastille ton={TON_CONSEQUENCE[a.consequence]}>{LIBELLE_CONSEQUENCE[a.consequence]}</Pastille>
                  <span className="mt-1.5 block text-xs text-encre-pale">{LIBELLE_STATUT_ALERTE[a.statut]}</span>
                </td>
                <td className="min-w-96 py-3">
                  <CelluleMotif a={a} />
                </td>
                <CelluleReference reference={a.transaction}>
                  {/* Inscription créée par un bannissement ; celle d'une partie déjà listée est dans le motif. */}
                  {a.listeNoire && (a.consequence === 'BANNISSEMENT' || !lireMotif(a.motif)) && (
                    <span className="mt-1 block text-xs text-encre-doux">
                      Inscription n° <Identifiant valeur={a.listeNoire} />
                    </span>
                  )}
                </CelluleReference>
              </tr>
            ))}
          </Tableau>
          {liste.lignes.length > 0 && <Pagination p={pages} libelle="alertes" />}
        </>
      )}
    </Carte>
  );
}

/** Écran « Transactions signalées » : autorisées mais proches d'un plafond, ou ayant violé une règle ALERTER. */
export function EcranSignalees({ ids, referentiel }: { ids: Identifiants; referentiel: Referentiel }) {
  const [saisie, setSaisie] = useState<Saisie>(SAISIE_VIDE);
  const liste = useListe((f: FiltreTransaction) => listerSignalees(ids, f), {});
  const pages = usePagination(liste.lignes);

  const afficher = (e: FormEvent) => {
    e.preventDefault();
    void liste.charger(versFiltre(saisie));
  };

  return (
    <Carte flush={Boolean(liste.lignes?.length)}>
      <FiltresTransaction
        saisie={saisie}
        modifier={setSaisie}
        referentiel={referentiel}
        enCours={liste.enCours}
        action="Afficher les transactions"
        onSubmit={afficher}
      />
      {liste.erreur && (
        <div className="mt-4">
          <Message genre="erreur">{liste.erreur}</Message>
        </div>
      )}
      {liste.lignes && (
        <>
          <p className="mb-3 mt-6 text-sm text-encre-doux" role="status">
            {liste.lignes.length} transaction{liste.lignes.length > 1 ? 's signalées' : ' signalée'}
            {liste.lignes.length >= 200 && <span className="text-ambre-texte"> · limite de 200 atteinte, affinez les filtres</span>}
          </p>
          <Tableau
            entetes={[...ENTETES_TRANSACTION, { libelle: 'Référence' }]}
            serre
            vide={liste.lignes.length === 0 ? 'Aucune transaction signalée pour ces filtres.' : undefined}
            largeurMin={1000}
          >
            {pages.visibles.map((t: TransactionSignalee) => (
              <tr key={t.reference} className="align-top hover:bg-perle/70">
                <CellulesTransaction t={t} date={t.dateEvaluation} referentiel={referentiel} />
                <CelluleReference reference={t.reference} />
              </tr>
            ))}
          </Tableau>
          {liste.lignes.length > 0 && <Pagination p={pages} libelle="transactions signalées" />}
        </>
      )}
    </Carte>
  );
}
