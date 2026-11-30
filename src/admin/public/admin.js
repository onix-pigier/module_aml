// Interface /admin du service conformité (docs/api.md chap. V) : JavaScript sans framework.
// N'appelle que des routes existantes de l'API, avec la clé d'API et le nom de l'utilisateur :
//   GET  /aml/v1/pays
//   GET  /aml/v1/accumulations/cumuls
//   POST /aml/v1/accumulations/reinitialisation
// Les données reçues sont insérées avec textContent uniquement (jamais innerHTML).

const $ = (id) => document.getElementById(id);
const champs = {
  cle: $('cle'),
  utilisateur: $('utilisateur'),
  pays: $('pays'),
  typeCible: $('type-cible'),
  valeurCible: $('valeur-cible'),
  periode: $('periode'),
  motif: $('motif'),
};
const boutonConfirmer = $('confirmer');
const formatNombre = new Intl.NumberFormat('fr-FR');
const LIBELLES_PERIODE = { HEURE: 'Heure', JOUR: 'Jour', SEMAINE: 'Semaine', MOIS: 'Mois' };

/** Aperçu affiché : la confirmation n'est possible que pour exactement cette portée et ce motif. */
let apercuValide = null;
let devise = '';

// --- Appels à l'API ------------------------------------------------------------

async function appeler(methode, route, corps) {
  const cle = champs.cle.value;
  const utilisateur = champs.utilisateur.value.trim();
  if (!cle || !utilisateur) throw new Error("Saisissez la clé d'API et votre nom.");
  const reponse = await fetch(route, {
    method: methode,
    headers: { 'x-api-key': cle, 'x-utilisateur': utilisateur, ...(corps ? { 'content-type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
    cache: 'no-store',
  });
  const donnees = await reponse.json().catch(() => null);
  if (!reponse.ok) {
    const detail = donnees && donnees.message ? [].concat(donnees.message).map(texteErreur).join(' ; ') : reponse.statusText;
    throw new Error(`${reponse.status} — ${detail}`);
  }
  return donnees;
}

function texteErreur(m) {
  return typeof m === 'string' ? m : m && m.message ? `${(m.path || []).join('.')} : ${m.message}` : JSON.stringify(m);
}

// --- Affichage -------------------------------------------------------------------

function afficherMessage(texte, genre = 'info') {
  const m = $('message');
  m.textContent = texte;
  m.className = `message message--${genre}`;
  m.hidden = !texte;
}

function cellule(ligne, texte, classe) {
  const td = document.createElement('td');
  td.textContent = texte;
  if (classe) td.className = classe;
  ligne.append(td);
  return td;
}

function vider(corpsTable, colonnes, texte) {
  corpsTable.replaceChildren();
  if (texte) {
    const tr = corpsTable.insertRow();
    const td = cellule(tr, texte, 'vide');
    td.colSpan = colonnes;
  }
}

const montant = (n) => `${formatNombre.format(n)}${devise ? ` ${devise}` : ''}`;
const grandeurs = (g) => `${g.nbTransactions} · ${montant(g.montantCumule)}`;

function jauge(taux) {
  const conteneur = document.createElement('div');
  conteneur.className = 'jauge';
  const piste = document.createElement('div');
  piste.className = 'jauge__piste';
  const valeur = document.createElement('div');
  valeur.className = `jauge__valeur${taux >= 100 ? ' jauge__valeur--plein' : taux >= 80 ? ' jauge__valeur--haut' : ''}`;
  valeur.style.width = `${Math.min(100, Math.max(0, taux))}%`;
  piste.append(valeur);
  const texte = document.createElement('span');
  texte.className = 'jauge__texte';
  texte.textContent = `${taux} %`;
  conteneur.append(piste, texte);
  return conteneur;
}

function afficherCumuls(c) {
  devise = c.devise;
  $('cumuls-cible').textContent = `${c.cible} · ${c.pays} (${c.devise})`;

  const periodes = $('table-periodes').tBodies[0];
  vider(periodes);
  for (const periode of ['HEURE', 'JOUR', 'SEMAINE', 'MOIS']) {
    const lignes = c.periodes.filter((p) => p.periode === periode);
    if (lignes.length === 0) continue;
    const tr = periodes.insertRow();
    cellule(tr, LIBELLES_PERIODE[periode]);
    cellule(tr, lignes[0].tranche);
    for (const perimetre of ['PAYIN', 'PAYOUT', 'TOUS']) {
      const p = lignes.find((l) => l.perimetre === perimetre);
      cellule(tr, p ? grandeurs(p) : '—', 'nombre');
    }
  }

  const regles = $('table-regles').tBodies[0];
  vider(regles, 6, c.regles.length === 0 ? 'Aucune règle de cumul ou de nombre pour cette cible.' : '');
  for (const r of c.regles) {
    const tr = regles.insertRow();
    cellule(tr, r.regle);
    cellule(tr, LIBELLES_PERIODE[r.periode] ?? r.periode);
    // Une règle de nombre a un maximum en transactions, une règle de cumul en montant.
    const enMontant = r.maximum >= 1000;
    const f = (n) => (enMontant ? montant(n) : formatNombre.format(n));
    cellule(tr, f(r.cumul), 'nombre');
    cellule(tr, f(r.maximum), 'nombre');
    cellule(tr, f(r.reste), 'nombre');
    cellule(tr, '').append(jauge(r.taux));
  }
  $('cumuls').hidden = false;
}

function afficherReinitialisation(resultat) {
  $('titre-resultat').textContent = resultat.apercu
    ? 'Aperçu : rien n\'a encore été modifié'
    : 'Réinitialisation effectuée et tracée';
  const corps = $('table-reinit').tBodies[0];
  vider(corps, 5, resultat.compteurs.length === 0 ? 'Aucun compteur en cours pour cette cible : rien à réinitialiser.' : '');
  const ordre = Object.keys(LIBELLES_PERIODE);
  const compteurs = [...resultat.compteurs].sort(
    (a, b) => a.perimetre.localeCompare(b.perimetre) || ordre.indexOf(a.periode) - ordre.indexOf(b.periode),
  );
  for (const c of compteurs) {
    const tr = corps.insertRow();
    cellule(tr, LIBELLES_PERIODE[c.periode] ?? c.periode);
    cellule(tr, c.tranche);
    cellule(tr, c.perimetre);
    cellule(tr, grandeurs(c.avant), 'nombre');
    const change = c.avant.nbTransactions !== c.apres.nbTransactions || c.avant.montantCumule !== c.apres.montantCumule;
    cellule(tr, grandeurs(c.apres), change ? 'nombre change' : 'nombre');
  }
  $('resultat-reinit').hidden = false;
}

// --- Actions ---------------------------------------------------------------------

function cible() {
  return { paysCode: champs.pays.value, typeCible: champs.typeCible.value, valeurCible: champs.valeurCible.value.trim() };
}

function portee() {
  return { ...cible(), ...(champs.periode.value ? { periode: champs.periode.value } : {}) };
}

async function chargerPays() {
  if (!champs.cle.value) return;
  try {
    const pays = await fetch('/aml/v1/pays', { headers: { 'x-api-key': champs.cle.value }, cache: 'no-store' });
    if (!pays.ok) throw new Error(pays.status === 401 ? "401 — Clé d'API invalide" : `${pays.status}`);
    const liste = await pays.json();
    const choix = champs.pays.value;
    champs.pays.replaceChildren(
      ...liste.map((p) => {
        const option = document.createElement('option');
        option.value = p.code;
        option.textContent = `${p.libelle} (${p.devise})`;
        return option;
      }),
    );
    if (liste.some((p) => p.code === choix)) champs.pays.value = choix;
    afficherMessage('');
  } catch (erreur) {
    afficherMessage(`Pays indisponibles : ${erreur.message}`, 'erreur');
  }
}

async function consulter() {
  const { paysCode, typeCible, valeurCible } = cible();
  const parametres = new URLSearchParams({ paysCode, typeCible, valeurCible });
  afficherCumuls(await appeler('GET', `/aml/v1/accumulations/cumuls?${parametres}`));
}

function invaliderApercu() {
  apercuValide = null;
  boutonConfirmer.disabled = true;
}

async function apercu() {
  invaliderApercu();
  const demande = { portee: portee(), motif: champs.motif.value };
  const resultat = await appeler('POST', '/aml/v1/accumulations/reinitialisation', demande);
  afficherReinitialisation(resultat);
  if (resultat.compteurs.length > 0) {
    apercuValide = demande;
    boutonConfirmer.disabled = false;
    afficherMessage('Vérifiez l\'aperçu, puis confirmez la réinitialisation.', 'info');
  }
}

async function confirmer() {
  if (!apercuValide) return;
  const demande = apercuValide;
  const p = demande.portee;
  const question = `Réinitialiser les compteurs ${p.periode ? LIBELLES_PERIODE[p.periode].toLowerCase() : 'de toutes les périodes'} de ${p.typeCible} ${p.valeurCible} (${p.paysCode}) ?\n\nMotif : ${demande.motif.trim()}`;
  if (!window.confirm(question)) return;
  invaliderApercu();
  const resultat = await appeler('POST', '/aml/v1/accumulations/reinitialisation', { ...demande, confirmer: true });
  afficherReinitialisation(resultat);
  afficherMessage(`Réinitialisation enregistrée au nom de ${champs.utilisateur.value.trim()}.`, 'succes');
  await consulter().catch(() => {});
}

function avecMessage(action) {
  return async (evenement) => {
    evenement?.preventDefault();
    try {
      await action();
    } catch (erreur) {
      afficherMessage(erreur.message, 'erreur');
    }
  };
}

$('formulaire-cible').addEventListener('submit', avecMessage(consulter));
$('formulaire-reinit').addEventListener('submit', avecMessage(apercu));
boutonConfirmer.addEventListener('click', avecMessage(confirmer));
champs.cle.addEventListener('change', chargerPays);
// Toute modification de la portée ou du motif impose un nouvel aperçu avant de confirmer.
for (const champ of [champs.pays, champs.typeCible, champs.valeurCible, champs.periode, champs.motif, champs.utilisateur]) {
  champ.addEventListener('input', invaliderApercu);
}
