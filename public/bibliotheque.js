// Bibliothèque (onglet « Bibliothèque ») : tes films et séries rangés sur le PC, avec les infos TMDB,
// la rangée « Reprendre la lecture » de l'accueil et la fiche plein écran (versions, pistes, casting, épisodes).
/* global t, element, api, $, LANGUE, cadreAffiche, rangee, rangeeAttente, jetonProfil, profilActif, ouvrirLecteur, vueActive, rubriqueAccueil, afficherVue, modeClavier */
let catalogueBiblio = null;
let historiqueBiblio = {};
let filtreBiblio = 'tout';
let triBiblio = 'recent';
let rechercheBiblio = '';

// Les titres de la bibliothèque qui contiennent tous les mots cherchés (dans le titre, ses autres noms,
// et, avec « large », les genres et l'année), les titres qui commencent par ces mots d'abord.
function trouverDansBiblio(liste, texte, large = false) {
  const propre = (s) => sansAccents(String(s || '')).toLowerCase();
  const mots = propre(texte).split(/[^a-z0-9]+/).filter(Boolean);
  if (!mots.length) return [];
  const debut = mots.join(' ');
  return liste
    .map((x) => {
      const titres = propre([x.titre, ...(x.autresTitres || [])].join(' | '));
      const tout = large ? `${titres} ${propre([...(x.genres || []), x.annee || ''].join(' '))}` : titres;
      return mots.every((m) => tout.includes(m)) ? { x, rang: titres.startsWith(debut) ? 0 : titres.includes(debut) ? 1 : 2 } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.rang - b.rang || b.x.ajoute - a.x.ajoute)
    .map((r) => r.x);
}

// Recherche générale : les titres de la bibliothèque qui correspondent s'affichent en tête des résultats.
async function montrerBiblioRecherche(q) {
  let zone = $('#dansBiblio');
  if (!zone) {
    const apres = $('#versionsSources');
    if (!apres) return;
    zone = element('div', 'dans-biblio');
    zone.id = 'dansBiblio';
    apres.before(zone);
  }
  zone.dataset.q = q;
  if (!q) return void zone.replaceChildren();
  let cat = catalogueBiblio;
  try {
    cat ||= await chargerCatalogue();
  } catch {
    return;
  }
  if (zone.dataset.q !== q) return;
  const trouves = trouverDansBiblio([...cat.films, ...cat.series], q).slice(0, 30);
  if (!trouves.length) return void zone.replaceChildren();
  const ligne = rangee(t('Dans ta bibliothèque'), trouves.map(carteBiblio), { info: t(trouves.length > 1 ? '{n} que tu as déjà' : '{n} que tu as déjà', { n: trouves.length }) });
  ligne.classList.add('rangee-recherche');
  zone.replaceChildren(ligne);
}

const ICONE_LECTURE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg>';
const ICONE_FERMER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICONE_VU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
const ICONE_POUBELLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

// ---------- formats ----------

function dureeMinutes(min) {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h })) : t('{m} min', { m });
}
function horloge(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}
const resteTexte = (pos, duree) => t('Reste {temps}', { temps: dureeMinutes(Math.max(1, (duree - pos) / 60)) });
// Heure qu'il sera dans « secondes » (24 h en français, 12 h en anglais) : « Fin à 23:12 » sur la fiche et dans le lecteur.
const formatHeure = new Intl.DateTimeFormat(LANGUE === 'en' ? 'en-US' : 'fr-FR', { hour: 'numeric', minute: '2-digit' });
const heureDans = (secondes) => formatHeure.format(new Date(Date.now() + Math.max(0, secondes || 0) * 1000));
const texteFin = (secondes) => t('Fin à {heure}', { heure: heureDans(secondes) });
function finA(secondes) {
  const el = element('span', 'heure-fin', texteFin(secondes));
  el.dataset.reste = String(Math.round(secondes));
  return el;
}
// Une fiche peut rester ouverte longtemps : son heure de fin suit l'horloge (texte touché seulement s'il change).
setInterval(() => {
  for (const el of document.querySelectorAll('.heure-fin[data-reste]')) {
    const texte = texteFin(Number(el.dataset.reste));
    if (el.textContent !== texte) el.textContent = texte;
  }
}, 15_000);
const pourcent = (h) => (h?.duree ? Math.min(100, Math.max(2, (h.position / h.duree) * 100)) : 0);
function barreLecture(p) {
  const b = element('span', 'barre-lecture');
  const s = element('span');
  s.style.width = `${p}%`;
  b.append(s);
  return b;
}
const AGES = { TP: 'Tous publics', U: 'Tous publics' };

// ---------- données ----------

async function chargerCatalogue() {
  catalogueBiblio = await api(`/api/bibliotheque?langue=${LANGUE}`);
  return catalogueBiblio;
}
async function chargerHistorique() {
  if (!jetonProfil) return (historiqueBiblio = {});
  try {
    historiqueBiblio = (await api('/api/historique')).historique || {};
  } catch {
    historiqueBiblio = {};
  }
  return historiqueBiblio;
}
const reprendreListe = () => (jetonProfil ? api(`/api/reprendre?langue=${LANGUE}`).then((r) => r.elements || []).catch(() => []) : Promise.resolve([]));

function sousTitreItem(item) {
  if (item.type === 'serie') return [item.nbSaisons > 1 ? t('{n} saisons', { n: item.nbSaisons }) : t('{n} épisodes', { n: item.nbEpisodes }), item.annee].filter(Boolean).join(' · ');
  return [item.annee, dureeMinutes(item.duree)].filter(Boolean).join(' · ');
}

// ---------- cartes ----------

function carteBiblio(item) {
  const b = element('button', 'affiche');
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  const cadre = cadreAffiche(item.affiche, item.titre);
  if (item.type === 'film') {
    const h = historiqueBiblio[item.cle];
    if (h?.vu) cadre.append(element('span', 'affiche-vu', '✓'));
    else if (h?.position) cadre.append(barreLecture(pourcent(h)));
  } else {
    const prefixe = `e:${item.cle.slice(2)}:`;
    const eps = Object.entries(historiqueBiblio).filter(([k]) => k.startsWith(prefixe));
    if (eps.length && eps.filter(([, h]) => h.vu).length >= item.nbEpisodes) cadre.append(element('span', 'affiche-vu', '✓'));
  }
  const infos = element('span', 'affiche-infos');
  infos.append(element('span', 'affiche-titre', item.titre), element('span', 'affiche-sous', sousTitreItem(item)));
  b.append(cadre, infos);
  b.setAttribute('aria-label', `${item.titre}, ${sousTitreItem(item)}`);
  b.addEventListener('click', () => ouvrirFicheMedia(item.cle, b));
  return b;
}

function vignetteReprendre(e) {
  const b = element('button', 'vignette');
  b.type = 'button';
  const image = element('span', 'vignette-image');
  if (e.image) {
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.src = imageTele(e.image, 'vignette');
    image.append(img);
  }
  if (e.aSuivre) image.append(element('span', 'vignette-etiquette', t('Épisode suivant')));
  if (e.position && e.duree) image.append(barreLecture(pourcent(e)));
  const jouer = element('span', 'vignette-jouer');
  jouer.innerHTML = ICONE_LECTURE;
  image.append(jouer);
  b.append(image, element('span', 'vignette-titre', e.titre), element('span', 'vignette-sous', e.sousTitre || ''));
  if (e.position && e.duree) b.append(element('span', 'vignette-reste', resteTexte(e.position, e.duree)));
  b.setAttribute('aria-label', [e.titre, e.sousTitre, e.position ? resteTexte(e.position, e.duree) : ''].filter(Boolean).join(', '));
  b.addEventListener('click', () => lireDepuisFiche(e.cle, e.cleLecture, { depuis: b }));
  return b;
}

// ---------- rangées de l'accueil ----------

// Rangées propres au profil, en haut de l'accueil : « Reprendre la lecture » et ta bibliothèque.
async function rangeesPerso(rubrique) {
  const lignes = [];
  // Liste d'envies (public/envies.js) : demandée en même temps que le reste.
  const enviesPromis = !rubrique && typeof rangeeEnvies === 'function' ? rangeeEnvies().catch(() => null) : null;
  try {
    const [cat, reprise] = await Promise.all([chargerCatalogue(), reprendreListe(), chargerHistorique()]);
    const type = /film/i.test(rubrique || '') ? 'films' : /serie/i.test(rubrique || '') ? 'series' : /manga|anim/i.test(rubrique || '') ? 'mangas' : '';
    if (!rubrique && reprise.length) lignes.push(rangee(t('Reprendre la lecture'), reprise.map(vignetteReprendre), { info: profilActif ? profilActif.nom : '' }));
    const ligneEnvies = await enviesPromis;
    if (ligneEnvies) lignes.push(ligneEnvies);
    if (!rubrique) {
      const recents = [...cat.films, ...cat.series].sort((a, b) => b.ajoute - a.ajoute).slice(0, 24);
      if (recents.length) lignes.push(rangee(t('Dans ta bibliothèque'), recents.map(carteBiblio), { info: t('Ajoutés récemment') }));
    } else if (type === 'films' && cat.films.length) lignes.push(rangee(t('Tes films'), cat.films.map(carteBiblio), { info: t('Dans ta bibliothèque') }));
    else if (type === 'series' && cat.series.length) lignes.push(rangee(t('Tes séries'), cat.series.map(carteBiblio), { info: t('Dans ta bibliothèque') }));
  } catch {}
  // Dernières sorties des sources de recherche (public/sources.js).
  if (typeof rangeesSources === 'function') lignes.push(...(await rangeesSources(rubrique).catch(() => [])));
  for (const l of lignes) l.classList.add('rangee-perso');
  return lignes;
}

async function majRangeesPerso(place = null) {
  if (vueActive === 'bibliotheque') return construireBibliotheque({ place });
  const conteneur = $('#rangees');
  if (!conteneur) return;
  const lignes = await rangeesPerso(rubriqueAccueil ?? '');
  // On ne remplace que les rangées qui ont changé : à la fermeture d'une fiche, le plus souvent aucune. Les
  // reconstruire toutes faisait redessiner l'écran entier (un tiers de seconde sur une télé) pour la même image.
  const anciennes = [...conteneur.querySelectorAll(':scope > .rangee-perso')];
  const changees = anciennes.length !== lignes.length ? null : lignes.map((l, i) => !memeAffichage(anciennes[i], l));
  if (changees && !changees.includes(true)) return;
  // La sélection est peut-être sur une de ces rangées (retour du lecteur lancé depuis « Reprendre la lecture ») :
  // on note sa place avant de les remplacer, sinon elle se perd et l'appui suivant ne fait que la retrouver.
  const actif = document.activeElement;
  const garder = place || (actif?.closest?.('.rangee-perso') && conteneur.contains(actif) ? notePlace(actif) : null);
  if (changees) lignes.forEach((l, i) => changees[i] && anciennes[i].replaceWith(l));
  else {
    anciennes.forEach((x) => x.remove());
    conteneur.prepend(...lignes);
  }
  reprendrePlace(garder, conteneur);
}

// ---------- onglet Bibliothèque ----------

function heroBiblio(item, reprise) {
  const s = element('section', 'hero avec-fond');
  const fond = element('div', 'hero-fond');
  fond.style.backgroundImage = `url("${(item.fond || item.affiche || '').replace(/"/g, '%22')}")`;
  const contenu = element('div', 'hero-contenu');
  contenu.append(element('p', 'hero-sur-titre', reprise ? t('Reprendre la lecture') : t('Dans ta bibliothèque')));
  if (item.logo) {
    const logo = new Image();
    logo.className = 'fm-logo';
    logo.alt = item.titre;
    logo.src = item.logo;
    contenu.append(logo);
  } else contenu.append(element('h1', `hero-titre${item.titre.length > 30 ? ' long' : ''}`, item.titre));
  contenu.append(element('p', 'hero-meta', [item.annee, item.genres.slice(0, 2).join(', '), item.type === 'film' ? dureeMinutes(item.duree) : item.nbSaisons > 1 ? t('{n} saisons', { n: item.nbSaisons }) : t('{n} épisodes', { n: item.nbEpisodes })].filter(Boolean).join('  ·  ')));
  if (item.resume) contenu.append(element('p', 'hero-resume', item.resume));
  const actions = element('div', 'hero-actions');
  const lecture = element('button', 'bouton principal grand');
  lecture.type = 'button';
  lecture.innerHTML = ICONE_LECTURE;
  lecture.append(reprise?.position ? t('Reprendre') : t('Lecture'));
  lecture.addEventListener('click', () => (reprise ? lireDepuisFiche(reprise.cle, reprise.cleLecture, { depuis: lecture }) : lireDepuisFiche(item.cle, null, { depuis: lecture })));
  const infos = element('button', 'bouton grand verre', t('Plus d\'infos'));
  infos.type = 'button';
  infos.addEventListener('click', () => ouvrirFicheMedia(item.cle, infos));
  actions.append(lecture, infos);
  contenu.append(actions);
  s.append(fond, contenu);
  return s;
}

let constructionBiblio = null;
async function construireBibliotheque({ place = null } = {}) {
  const vue = $('#vueBibliotheque');
  const jeton = (constructionBiblio = Symbol('biblio'));
  if (!vue.children.length) vue.replaceChildren(rangeeAttente(), rangeeAttente());
  let cat;
  let reprise;
  try {
    [cat, reprise] = await Promise.all([chargerCatalogue(), reprendreListe(), chargerHistorique()]);
  } catch (e) {
    vue.replaceChildren(element('p', 'biblio-vide', e.message));
    return;
  }
  if (jeton !== constructionBiblio) return;
  const tout = [...cat.films, ...cat.series];
  const morceaux = [];

  // À la une : ce que tu regardes, sinon un titre récent avec une belle image de fond.
  const enCours = reprise.find((r) => r.position);
  const vedette = (enCours && tout.find((x) => x.cle === enCours.cle)) || tout.filter((x) => x.fond).sort((a, b) => b.ajoute - a.ajoute)[0];
  if (vedette && filtreBiblio === 'tout') morceaux.push(heroBiblio(vedette, enCours && enCours.cle === vedette.cle ? enCours : null));

  // Barre : Tout / Films / Séries, tri, actualiser.
  const tete = element('div', 'biblio-tete');
  const segments = element('div', 'segments');
  segments.setAttribute('role', 'radiogroup');
  for (const [v, texte] of [['tout', t('Tout')], ['films', t('Films')], ['series', t('Séries')]]) {
    const b = element('button', '', texte);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(filtreBiblio === v));
    b.addEventListener('click', () => {
      filtreBiblio = v;
      construireBibliotheque().then(() => $('#vueBibliotheque .biblio-tete [aria-checked="true"]')?.focus({ preventScroll: true }));
    });
    segments.append(b);
  }
  tete.append(segments);
  if (filtreBiblio !== 'tout') {
    const tri = element('select');
    tri.setAttribute('aria-label', t('Trier'));
    for (const [v, texte] of [['recent', t('Ajoutés récemment')], ['titre', t('Titre (A → Z)')], ['annee', t('Année de sortie')], ['note', t('Mieux notés')]]) {
      const o = element('option', '', texte);
      o.value = v;
      tri.append(o);
    }
    tri.value = triBiblio;
    tri.addEventListener('change', () => {
      triBiblio = tri.value;
      construireBibliotheque();
    });
    tete.append(tri);
  }
  // Recherche dans la bibliothèque : par titre, genre ou année ; les résultats remplacent les rangées.
  const champ = element('input', 'biblio-recherche');
  champ.type = 'search';
  champ.placeholder = t('Chercher dans ma bibliothèque…');
  champ.setAttribute('aria-label', t('Chercher dans ma bibliothèque'));
  champ.autocomplete = 'off';
  champ.spellcheck = false;
  champ.value = rechercheBiblio;
  const zoneTrouves = element('div', 'biblio-trouves');
  const appliquerRecherche = () => {
    const actif = rechercheBiblio.trim().length > 0;
    for (const m of morceaux) if (m !== tete && m !== zoneTrouves) m.hidden = actif;
    zoneTrouves.hidden = !actif;
    if (!actif) return void zoneTrouves.replaceChildren();
    const base = filtreBiblio === 'films' ? cat.films : filtreBiblio === 'series' ? cat.series : tout;
    const trouves = trouverDansBiblio(base, rechercheBiblio, true);
    const grille = element('div', 'biblio-grille');
    grille.append(...trouves.map(carteBiblio));
    zoneTrouves.replaceChildren(element('p', 'biblio-compte', trouves.length ? t(trouves.length > 1 ? '{n} titres trouvés dans ta bibliothèque' : '{n} titre trouvé dans ta bibliothèque', { n: trouves.length }) : t('Rien de ce nom dans ta bibliothèque. La recherche générale (la loupe, en haut) cherche aussi sur le site et tes sources.')), grille);
  };
  champ.addEventListener('input', () => {
    rechercheBiblio = champ.value;
    appliquerRecherche();
  });
  tete.append(champ);
  tete.append(element('span', 'espace'));
  const etat = element('span', 'biblio-etat', cat.scan.enCours ? t('Lecture des dossiers…') : `${t(cat.films.length > 1 ? '{n} films' : '{n} film', { n: cat.films.length })} · ${t(cat.series.length > 1 ? '{m} séries' : '{m} série', { m: cat.series.length })}`);
  const actualiser = element('button', 'bouton', t('Actualiser'));
  actualiser.type = 'button';
  actualiser.title = t('Relit les dossiers Films et Séries');
  actualiser.addEventListener('click', async () => {
    actualiser.disabled = true;
    etat.textContent = t('Lecture des dossiers…');
    await api('/api/bibliotheque/scanner', { method: 'POST', body: '{}' }).catch(() => {});
    setTimeout(() => construireBibliotheque(), 2500);
  });
  tete.append(etat, actualiser);
  morceaux.push(tete, zoneTrouves);

  if (!tout.length) {
    const vide = element('div', 'biblio-vide');
    vide.append(element('p', '', t('Ta bibliothèque est vide pour l\'instant : les films et séries téléchargés arrivent ici tout seuls.')));
    morceaux.push(vide);
  } else if (filtreBiblio === 'tout') {
    const rangees = element('div', 'rangees');
    if (reprise.length) rangees.append(rangee(t('Reprendre la lecture'), reprise.map(vignetteReprendre)));
    const recents = [...tout].sort((a, b) => b.ajoute - a.ajoute).slice(0, 24);
    rangees.append(rangee(t('Ajoutés récemment'), recents.map(carteBiblio)));
    if (cat.films.length) rangees.append(rangee(t('Films'), cat.films.map(carteBiblio), { info: String(cat.films.length) }));
    if (cat.series.length) rangees.append(rangee(t('Séries'), cat.series.map(carteBiblio), { info: String(cat.series.length) }));
    // Genres (au moins deux titres).
    const parGenre = new Map();
    for (const x of tout) for (const g of x.genres) parGenre.set(g, [...(parGenre.get(g) || []), x]);
    [...parGenre.entries()]
      .filter(([, l]) => l.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 8)
      .forEach(([g, l]) => rangees.append(rangee(g, l.map(carteBiblio))));
    const nonVus = cat.films.filter((x) => !historiqueBiblio[x.cle]?.vu);
    if (jetonProfil && nonVus.length && nonVus.length < cat.films.length) rangees.append(rangee(t('Pas encore vus'), nonVus.map(carteBiblio)));
    morceaux.push(rangees);
  } else {
    const liste = [...(filtreBiblio === 'films' ? cat.films : cat.series)];
    const comparer = {
      recent: (a, b) => b.ajoute - a.ajoute,
      titre: (a, b) => a.titre.localeCompare(b.titre, 'fr', { sensitivity: 'base' }),
      annee: (a, b) => (b.annee || 0) - (a.annee || 0),
      note: (a, b) => (b.note || 0) - (a.note || 0),
    }[triBiblio];
    const grille = element('div', 'biblio-grille');
    grille.append(...liste.sort(comparer).map(carteBiblio));
    morceaux.push(grille);
  }
  if (!cat.tmdb) {
    const aide = element('p', 'biblio-vide');
    aide.textContent = t('Ajoute ta clé TMDB dans les Réglages pour avoir les affiches, résumés et casting.');
    morceaux.push(aide);
  }
  // Reconstruite sous les pieds (retour d'une fiche, relecture des dossiers) : on garde la même place.
  const garder = place || (vue.contains(document.activeElement) ? notePlace(document.activeElement) : null);
  const dansLeChamp = document.activeElement?.classList?.contains('biblio-recherche');
  appliquerRecherche();
  // Reconstruite à l'identique (retour d'une fiche où rien n'a changé) : on garde l'ancienne, rien n'est redessiné.
  const actuels = [...vue.children];
  if (actuels.length === morceaux.length && actuels.every((a, i) => memeAffichage(a, morceaux[i]))) {
    if (cat.scan.enCours) setTimeout(() => vueActive === 'bibliotheque' && construireBibliotheque(), 4000);
    return void reprendrePlace(garder, vue);
  }
  vue.replaceChildren(...morceaux);
  if (dansLeChamp) return void champ.focus({ preventScroll: true });
  if (cat.scan.enCours) setTimeout(() => vueActive === 'bibliotheque' && construireBibliotheque(), 4000);
  if (reprendrePlace(garder, vue)) return;
  if (document.body.classList.contains('grand') && (!document.activeElement || document.activeElement === document.body)) vue.querySelector('.hero .principal, .affiche, .vignette')?.focus({ preventScroll: true });
}

// ---------- fiche plein écran ----------

let ficheMedia = null; // { cle, f, depuis, version, saison }
let ignorerRetourFiche = false;

function elementFiche() {
  let el = $('#ficheMedia');
  if (!el) {
    el = element('div', 'fiche-media modal-plein');
    el.id = 'ficheMedia';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.hidden = true;
    document.body.append(el);
  }
  return el;
}

async function ouvrirFicheMedia(cle, depuis = document.activeElement) {
  const el = elementFiche();
  const dejaOuverte = !!ficheMedia;
  const avant = ficheMedia;
  // D'une fiche à l'autre, le retour ramène toujours là d'où l'on était parti.
  ficheMedia = { cle, f: null, depuis: avant ? avant.depuis : depuis, place: avant ? avant.place : notePlace(depuis), version: null, saison: null };
  el.hidden = false;
  document.body.classList.add('fiche-ouverte');
  if (!dejaOuverte) history.pushState({ debrideur: 'fiche' }, '');
  el.replaceChildren(element('div', 'lc-attente'));
  try {
    const [f] = await Promise.all([api(`/api/bibliotheque/element?cle=${encodeURIComponent(cle)}&langue=${LANGUE}`), chargerHistorique()]);
    if (ficheMedia?.cle !== cle) return;
    ficheMedia.f = f;
    rendreFiche({ focus: true });
  } catch (e) {
    el.replaceChildren(element('p', 'biblio-vide', e.message));
  }
}

function fermerFicheMedia({ historique = true } = {}) {
  if (!ficheMedia) return;
  const { depuis, place } = ficheMedia;
  ficheMedia = null;
  elementFiche().hidden = true;
  elementFiche().replaceChildren();
  document.body.classList.remove('fiche-ouverte');
  if (historique && history.state?.debrideur === 'fiche') {
    ignorerRetourFiche = true;
    history.back();
  }
  if (!detailOuvert) revenirA(place, depuis);
  // La page se met à jour (vu, reprise) : la sélection reste sur la même affiche.
  majRangeesPerso(place);
}

// Prochain épisode à regarder : celui en cours, sinon le premier non vu après le dernier vu.
function episodeAProposer(f) {
  const eps = f.saisons.flatMap((s) => s.episodes.map((e) => ({ ...e, saison: s.numero })));
  const h = f.historique || {};
  const enCours = eps.filter((e) => h[e.cleLecture]?.position && !h[e.cleLecture]?.vu).sort((a, b) => h[b.cleLecture].maj - h[a.cleLecture].maj)[0];
  if (enCours) return enCours;
  let dernierVu = -1;
  eps.forEach((e, i) => h[e.cleLecture]?.vu && (dernierVu = i));
  return eps[dernierVu + 1] || eps[0];
}

function puce(texte, classe = '') {
  return element('span', `puce ${classe}`, texte);
}

function rendreFiche({ focus = false } = {}) {
  const el = elementFiche();
  const { f } = ficheMedia;
  const h = f.historique || {};
  const defil = element('div', 'fm-defilement');
  defil.tabIndex = -1;
  const fond = element('div', `fm-fond${f.fond ? '' : ' flou'}`);
  // Télé : pas de filtre de flou (elle se figerait plus d'une seconde), une petite copie floutée une fois pour toutes.
  if (!f.fond && f.affiche && grandAffichage()) poserFondFlou(fond, f.affiche, { flou: 40, teinte: 'brightness(.55) saturate(1.2)', zoom: 1.2, haut: 0.2 });
  else if (f.fond || f.affiche) fond.style.backgroundImage = `url("${(f.fond || f.affiche).replace(/"/g, '%22')}")`;
  const fermer = element('button', 'icone fm-fermer');
  fermer.type = 'button';
  fermer.title = t('Retour (Échap)');
  fermer.setAttribute('aria-label', t('Fermer la fiche'));
  fermer.innerHTML = ICONE_FERMER;
  fermer.addEventListener('click', () => fermerFicheMedia());

  // --- haut : titre, infos, résumé, boutons ---
  const haut = element('div', 'fm-haut');
  if (f.logo) {
    const logo = new Image();
    logo.className = 'fm-logo';
    logo.alt = f.titre;
    logo.src = f.logo;
    logo.addEventListener('error', () => logo.replaceWith(element('h1', 'fm-titre', f.titre)));
    haut.append(logo);
  } else haut.append(element('h1', 'fm-titre', f.titre));
  const meta = element('p', 'fm-meta');
  if (f.annee) meta.append(element('span', '', String(f.annee)));
  if (f.type === 'film' && f.duree) {
    meta.append(element('span', '', dureeMinutes(f.duree)));
    // Heure de fin en lançant maintenant depuis le début (en reprise, elle est sous la barre de progression).
    const hf = h[f.cleLecture];
    if (!(hf?.position && !hf.vu)) meta.append(finA(f.duree * 60));
  }
  if (f.type === 'serie') meta.append(element('span', '', f.saisons.length > 1 ? t('{n} saisons', { n: f.saisons.length }) : t('{n} épisodes', { n: f.saisons[0]?.episodes.length || 0 })));
  if (f.age) meta.append(element('span', 'age', t(AGES[f.age] || f.age)));
  if (f.note) meta.append(element('span', 'note', `★ ${f.note.toFixed(1)}`));
  if (f.genres?.length) meta.append(element('span', '', f.genres.join(', ')));
  haut.append(meta);
  if (f.slogan) haut.append(element('p', 'fm-slogan', f.slogan));
  if (f.resume) haut.append(element('p', 'fm-resume', f.resume));

  const actions = element('div', 'fm-actions');
  const bouton = (texte, classe, action, icone = '') => {
    const b = element('button', `bouton grand ${classe}`);
    b.type = 'button';
    if (icone) b.innerHTML = icone;
    b.append(texte);
    b.addEventListener('click', action);
    return b;
  };
  let progres = null;
  if (f.type === 'film') {
    const hf = h[f.cleLecture];
    const v = ficheMedia.version || f.versions[0]?.id;
    if (hf?.position && !hf.vu) {
      actions.append(bouton(t('Reprendre'), 'principal', () => lireFilm(f, v, hf.position), ICONE_LECTURE), bouton(t('Depuis le début'), 'verre', () => lireFilm(f, v, 0)));
      progres = element('div', 'fm-progres');
      const reste = element('span', '', `${resteTexte(hf.position, hf.duree)} · `);
      reste.append(finA(hf.duree - hf.position));
      progres.append(barreLecture(pourcent(hf)), reste);
    } else actions.append(bouton(t('Lecture'), 'principal', () => lireFilm(f, v, 0), ICONE_LECTURE));
    actions.append(
      bouton(hf?.vu ? t('Vu') : t('Marquer comme vu'), 'verre fm-vu', async () => {
        await api('/api/historique/vu', { method: 'POST', body: JSON.stringify({ cles: [f.cleLecture], vu: !hf?.vu }) });
        await rechargerFiche({ refocus: '.fm-vu' });
      }, ICONE_VU),
    );
  } else if (f.saisons.length) {
    const e = episodeAProposer(f);
    const he = h[e.cleLecture];
    const nomEp = t('S{s} É{e}', { s: e.saison, e: e.numero });
    actions.append(bouton(he?.position && !he.vu ? t('Reprendre {ep}', { ep: nomEp }) : t('Lecture {ep}', { ep: nomEp }), 'principal', () => lireEpisode(f, e.cleLecture, he?.vu ? 0 : he?.position || 0), ICONE_LECTURE));
    if (he?.position && !he.vu) {
      progres = element('div', 'fm-progres');
      const reste = element('span', '', `${nomEp} · ${resteTexte(he.position, he.duree)} · `);
      reste.append(finA(he.duree - he.position));
      progres.append(barreLecture(pourcent(he)), reste);
    }
  }
  // Mauvaise version, fichier abîmé… : l'effacer du PC (deux confirmations), donc de tous les appareils.
  if (f.versions?.length || f.saisons?.length) actions.append(bouton(t('Supprimer…'), 'verre fm-supprimer', () => demanderSuppression(f), ICONE_POUBELLE));
  haut.append(actions);
  if (progres) haut.append(progres);

  // --- corps : épisodes, versions et pistes, casting ---
  const corps = element('div', 'fm-corps');
  if (f.type === 'serie') corps.append(sectionEpisodes(f));
  else corps.append(sectionTechnique(f));
  if (f.casting?.length) {
    const s = element('section', 'fm-section');
    s.append(element('h2', '', t('Distribution')));
    const liste = element('div', 'fm-casting');
    for (const c of f.casting) {
      const a = element('div', 'fm-acteur');
      if (c.photo) {
        const img = new Image();
        img.className = 'photo';
        img.alt = '';
        img.loading = 'lazy';
        img.src = c.photo;
        a.append(img);
      } else a.append(element('span', 'photo', (c.nom[0] || '?').toUpperCase()));
      a.append(element('b', '', c.nom), element('span', '', c.role));
      liste.append(a);
    }
    s.append(liste);
    corps.append(s);
  }
  const credits = [];
  if (f.realisateurs?.length) credits.push(`${f.type === 'film' ? t('Réalisation') : t('Création')} : ${f.realisateurs.join(', ')}`);
  if (f.titreOriginal && f.titreOriginal !== f.titre) credits.push(`${t('Titre original')} : ${f.titreOriginal}`);
  if (f.source === 'tmdb') credits.push(t('Infos : TMDB'));
  if (credits.length) corps.append(element('p', 'aide', credits.join(' · ')));

  defil.append(fond, fermer, haut, corps);
  const ancien = el.querySelector('.fm-defilement');
  const position = ancien?.scrollTop || 0;
  el.replaceChildren(defil);
  if (!focus) defil.scrollTop = position;
  else
    requestAnimationFrame(() => {
      if (!modeClavier && !document.body.classList.contains('grand')) defil.focus({ preventScroll: true });
      else actions.querySelector('.principal')?.focus({ preventScroll: true });
    });
}

function sectionTechnique(f) {
  const s = element('section', 'fm-section');
  s.append(element('h2', '', f.versions.length > 1 ? t('Versions') : t('Détails techniques')));
  const tech = element('div', 'fm-technique');
  const v = f.versions.find((x) => x.id === ficheMedia.version) || f.versions[0];
  if (f.versions.length > 1) {
    const liste = element('div', 'fm-versions');
    for (const x of f.versions) {
      const b = element('button', 'fm-version');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(x.id === v.id));
      b.append(element('span', '', [x.resume, x.langue].filter(Boolean).join(' · ')), element('small', '', `${(x.taille / 1e9).toFixed(1)} ${t('Go')}`));
      b.addEventListener('click', () => {
        ficheMedia.version = x.id;
        rendreFiche();
      });
      liste.append(b);
    }
    tech.append(liste);
  }
  if (v) tech.append(...lignesPistes(v));
  s.append(tech);
  return s;
}

function lignesPistes(v) {
  const ligne = (titre, puces) => {
    const l = element('div', 'fm-ligne');
    l.append(element('b', '', titre), ...puces);
    return l;
  };
  const lignes = [];
  const video = [v.resume];
  if (v.video?.bits > 8) video.push(t('{n} bits', { n: v.video.bits }));
  if (v.video?.ips) video.push(`${v.video.ips} ${t('images/s')}`);
  lignes.push(ligne(t('Vidéo'), video.filter(Boolean).map((x) => puce(x))));
  if (v.audios.length) lignes.push(ligne(t('Audio'), v.audios.map((a) => puce(a.nom))));
  if (v.sousTitres.length) lignes.push(ligne(t('Sous-titres'), v.sousTitres.map((x) => puce(x.nom))));
  lignes.push(ligne(t('Fichier'), [puce(`${(v.taille / 1e9).toFixed(1)} ${t('Go')}`), puce(dureeMinutes(v.duree / 60)), puce(v.nom, 'fichier')]));
  return lignes;
}

function sectionEpisodes(f) {
  const s = element('section', 'fm-section');
  const h = f.historique || {};
  if (ficheMedia.saison == null || !f.saisons.some((x) => x.numero === ficheMedia.saison)) ficheMedia.saison = episodeAProposer(f)?.saison ?? f.saisons[0]?.numero;
  if (f.saisons.length > 1) {
    const onglets = element('div', 'saisons');
    onglets.setAttribute('role', 'tablist');
    for (const x of f.saisons) {
      const b = element('button', 'saison');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(x.numero === ficheMedia.saison));
      b.append(x.nom, element('span', 'saison-n', t('{n} épisodes', { n: x.episodes.length })));
      b.addEventListener('click', () => {
        ficheMedia.saison = x.numero;
        rendreFiche();
        requestAnimationFrame(() => elementFiche().querySelector('.saison[aria-selected="true"]')?.focus({ preventScroll: true }));
      });
      onglets.append(b);
    }
    s.append(onglets);
  } else s.append(element('h2', '', f.saisons[0]?.nom || t('Épisodes')));
  const saison = f.saisons.find((x) => x.numero === ficheMedia.saison);
  const tete = element('div', 'fm-actions');
  const tousVus = saison.episodes.every((e) => h[e.cleLecture]?.vu);
  const marquer = element('button', 'bouton petit fm-vu-saison', tousVus ? t('Marquer la saison comme non vue') : t('Marquer la saison comme vue'));
  marquer.type = 'button';
  marquer.addEventListener('click', async () => {
    await api('/api/historique/vu', { method: 'POST', body: JSON.stringify({ cles: saison.episodes.map((e) => e.cleLecture), vu: !tousVus }) });
    await rechargerFiche({ refocus: '.fm-vu-saison' });
  });
  tete.append(marquer);
  if (saison.nbEpisodesTotal && saison.nbEpisodesTotal > saison.episodes.length) tete.append(element('span', 'aide', t('{n} sur {m} épisodes téléchargés', { n: saison.episodes.length, m: saison.nbEpisodesTotal })));
  s.append(tete);
  const liste = element('div', 'fm-episodes');
  for (const e of saison.episodes) {
    const he = h[e.cleLecture];
    const b = element('button', 'fm-episode');
    b.type = 'button';
    const image = element('span', 'fm-ep-image');
    if (e.image) {
      const img = new Image();
      img.alt = '';
      img.loading = 'lazy';
      img.src = e.image;
      image.append(img);
    }
    if (he?.vu) image.append(element('span', 'affiche-vu', '✓'));
    else if (he?.position) image.append(barreLecture(pourcent(he)));
    const jouer = element('span', 'vignette-jouer');
    jouer.innerHTML = ICONE_LECTURE;
    image.append(jouer);
    const texte = element('span', 'fm-ep-texte');
    const titre = element('span', 'fm-ep-titre');
    titre.append(element('span', '', `${e.numero}. ${e.titre}`), element('span', 'duree', dureeMinutes(e.duree)));
    texte.append(titre);
    if (e.resume) texte.append(element('p', 'fm-ep-resume', e.resume));
    const bas = element('span', 'fm-ep-versions');
    for (const v of e.versions) bas.append(puce([v.resume, v.langue].filter(Boolean).join(' · ')));
    if (he?.vu) bas.append(element('span', 'fm-ep-vu', t('Vu')));
    else if (he?.position) bas.append(element('span', 'aide', resteTexte(he.position, he.duree)));
    texte.append(bas);
    b.append(image, texte);
    b.addEventListener('click', () => lireEpisode(f, e.cleLecture, he?.vu ? 0 : he?.position || 0));
    // Vu / pas vu, épisode par épisode : un rond à droite de la ligne (Droite y mène à la télécommande ; Haut et
    // Bas passent d'un rond à l'autre, et d'un épisode à l'autre).
    const coche = element('button', 'fm-ep-coche');
    coche.type = 'button';
    coche.dataset.cle = e.cleLecture;
    coche.innerHTML = ICONE_VU;
    coche.setAttribute('aria-pressed', String(!!he?.vu));
    coche.title = he?.vu ? t('Marquer comme non vu') : t('Marquer comme vu');
    coche.setAttribute('aria-label', `${coche.title} : ${t('Épisode {n}', { n: e.numero })}`);
    coche.addEventListener('click', async () => {
      coche.setAttribute('aria-pressed', String(!he?.vu)); // tout de suite, sans attendre le serveur
      try {
        await api('/api/historique/vu', { method: 'POST', body: JSON.stringify({ cles: [e.cleLecture], vu: !he?.vu }) });
      } catch {}
      await rechargerFiche({ refocus: `.fm-ep-coche[data-cle="${CSS.escape(e.cleLecture)}"]` });
    });
    const ligne = element('div', 'fm-ep-ligne');
    ligne.append(b, coche);
    liste.append(ligne);
  }
  s.append(liste);
  return s;
}

// refocus : ce qui avait la sélection (bouton « Vu », rond d'un épisode) la retrouve une fois la fiche redessinée.
async function rechargerFiche({ refocus = '' } = {}) {
  if (!ficheMedia) return;
  try {
    ficheMedia.f = await api(`/api/bibliotheque/element?cle=${encodeURIComponent(ficheMedia.cle)}&langue=${LANGUE}`);
    await chargerHistorique();
    rendreFiche();
    if (refocus) elementFiche().querySelector(refocus)?.focus({ preventScroll: true });
  } catch {}
}

// ---------- supprimer des fichiers : deux fenêtres de confirmation ----------

const enGo = (octets) => (octets >= 1e9 ? `${(octets / 1e9).toFixed(1)} ${t('Go')}` : `${Math.max(1, Math.round((octets || 0) / 1e6))} ${t('Mo')}`);
const nomVersion = (v) => [v.resume, v.langue].filter(Boolean).join(' · ') || v.nom;

// Ce qu'on peut effacer depuis la fiche : chaque version d'un film (et le film entier s'il en a plusieurs) ;
// pour une série, la saison affichée, la série entière, ou un épisode.
function choixSuppression(f) {
  const somme = (vs) => vs.reduce((n, v) => n + (v.taille || 0), 0);
  const choix = (titre, detail, versions, tout = false) => ({ titre, detail, ids: versions.map((v) => v.id), octets: somme(versions), tout });
  const liste = [];
  if (f.type === 'film') {
    for (const v of f.versions) liste.push(choix(f.versions.length > 1 ? t('Version {v}', { v: nomVersion(v) }) : f.titre, `${enGo(v.taille)} · ${v.nom}`, [v], f.versions.length === 1));
    if (f.versions.length > 1) liste.push(choix(t('Le film entier ({n} versions)', { n: f.versions.length }), enGo(somme(f.versions)), f.versions, true));
    return liste;
  }
  const saison = f.saisons.find((s) => s.numero === ficheMedia?.saison) || f.saisons[0];
  const deSaison = saison.episodes.flatMap((e) => e.versions);
  const nb = saison.episodes.length;
  liste.push(choix(t('Toute la saison : {nom}', { nom: saison.nom }), `${t(nb > 1 ? '{n} épisodes' : '{n} épisode', { n: nb })} · ${enGo(somme(deSaison))}`, deSaison, f.saisons.length === 1));
  if (f.saisons.length > 1) {
    const toutes = f.saisons.flatMap((s) => s.episodes.flatMap((e) => e.versions));
    liste.push(choix(t('Toute la série ({n} saisons)', { n: f.saisons.length }), enGo(somme(toutes)), toutes, true));
  }
  for (const e of saison.episodes) {
    const nom = /^Épisode \d+$/.test(e.titre) || !e.titre ? t('Épisode {n}', { n: e.numero }) : `${t('Épisode {n}', { n: e.numero })} · ${e.titre}`;
    const seul = f.saisons.length === 1 && saison.episodes.length === 1 && e.versions.length === 1;
    for (const v of e.versions) liste.push(choix(nom, `${e.versions.length > 1 ? `${nomVersion(v)} · ` : ''}${enGo(v.taille)}`, [v], seul));
  }
  return liste;
}

function fenetreSuppression() {
  let d = $('#dlgSupprimer');
  if (d) return d;
  d = element('dialog', 'dlg-supprimer');
  d.id = 'dlgSupprimer';
  const form = element('form');
  form.method = 'dialog';
  const tete = element('div', 'dlg-tete');
  tete.append(element('h2'));
  form.append(tete, element('div', 'dlg-corps'), element('div', 'dlg-pied'));
  d.append(form);
  document.body.append(d);
  return d;
}

function boutonFenetre(texte, classe, action) {
  const b = element('button', `bouton ${classe}`, texte);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

// Remplit la fenêtre ; « choisi » prend la sélection (jamais le bouton qui efface : deux appuis trop rapides
// sur OK ne doivent rien effacer).
function peindreSuppression(titre, corps, boutons, choisi) {
  const d = fenetreSuppression();
  d.querySelector('h2').textContent = titre;
  d.querySelector('.dlg-corps').replaceChildren(...corps);
  d.querySelector('.dlg-corps').scrollTop = 0;
  const msg = element('span', 'msg');
  d.querySelector('.dlg-pied').replaceChildren(msg, ...boutons);
  if (!d.open) d.showModal();
  (choisi || boutons[0]).focus({ preventScroll: true });
  return msg;
}

const EXPLICATION_SUPPRESSION = () => t('Le fichier est effacé du PC : il disparaît de la bibliothèque sur la télé, le téléphone et l’ordinateur.');

// Première fenêtre : quoi effacer (ou, s'il n'y a qu'un fichier, « Supprimer … ? »).
function demanderSuppression(f) {
  const choix = choixSuppression(f);
  const fermer = () => fenetreSuppression().close();
  if (choix.length === 1) {
    const c = choix[0];
    const annuler = boutonFenetre(t('Annuler'), '', fermer);
    peindreSuppression(
      t('Supprimer « {titre} » ?', { titre: f.titre }),
      [element('p', 'sup-quoi', c.detail), element('p', 'aide', EXPLICATION_SUPPRESSION())],
      [annuler, boutonFenetre(t('Supprimer…'), 'danger', () => confirmerSuppression(f, c))],
      annuler,
    );
    return;
  }
  const liste = element('div', 'sup-liste');
  for (const c of choix) {
    const b = element('button', `sup-choix${c.tout ? ' tout' : ''}`);
    b.type = 'button';
    b.append(element('span', 'sup-titre', c.titre), element('span', 'sup-detail', c.detail));
    b.addEventListener('click', () => confirmerSuppression(f, c));
    liste.append(b);
  }
  peindreSuppression(
    t('Que veux-tu supprimer ?'),
    [element('p', 'aide', EXPLICATION_SUPPRESSION()), liste],
    [boutonFenetre(t('Annuler'), '', fermer)],
    liste.firstChild,
  );
}

// Deuxième fenêtre : la confirmation définitive, « Non, garder » sélectionné.
function confirmerSuppression(f, c) {
  const d = fenetreSuppression();
  const garder = boutonFenetre(t('Non, garder'), '', () => d.close());
  const effacer = boutonFenetre(t('Oui, effacer'), 'danger confirmer', async () => {
    garder.disabled = effacer.disabled = true;
    msg.className = 'msg';
    msg.textContent = t('Suppression…');
    try {
      const r = await api('/api/bibliotheque/supprimer', { method: 'POST', body: JSON.stringify({ cle: f.cle, versions: c.ids }) });
      d.close();
      annoncer(t('Supprimé : {quoi} · {taille} libérés', { quoi: f.type === 'serie' && !c.titre.includes(f.titre) ? `${f.titre} · ${c.titre}` : c.titre, taille: enGo(r.octets) }));
      // Plus rien de ce film ou de cette série : la fiche se ferme, la bibliothèque se met à jour.
      const reste = c.tout ? null : await api(`/api/bibliotheque/element?cle=${encodeURIComponent(f.cle)}&langue=${LANGUE}`).catch(() => null);
      if (!ficheMedia || ficheMedia.cle !== f.cle) return;
      if (!reste) return fermerFicheMedia();
      ficheMedia.f = reste;
      await chargerHistorique();
      rendreFiche();
      elementFiche().querySelector('.fm-supprimer')?.focus({ preventScroll: true });
    } catch (e) {
      garder.disabled = effacer.disabled = false;
      msg.className = 'msg ko';
      msg.textContent = e.message;
      garder.focus({ preventScroll: true });
    }
  });
  const msg = peindreSuppression(
    t('Effacer définitivement ?'),
    [element('p', 'sup-quoi', `${c.titre} · ${c.detail}`), element('p', 'aide', t('Impossible de revenir en arrière : le fichier ne sera pas mis à la corbeille.'))],
    [garder, effacer],
    garder,
  );
}

function annoncer(texte) {
  const m = element('div', 'lc-message', texte);
  m.style.position = 'fixed';
  document.body.append(m);
  setTimeout(() => m.remove(), 5000);
}

// ---------- lancer la lecture ----------

function lireFilm(f, versionId, position) {
  ouvrirLecteur({ fiche: f, cleLecture: f.cleLecture, versions: f.versions, versionId, position, titre: f.titre, sousTitre: [f.annee, dureeMinutes(f.duree)].filter(Boolean).join(' · ') });
}

function lireEpisode(f, cleLecture, position) {
  const eps = f.saisons.flatMap((s) => s.episodes.map((e) => ({ ...e, saison: s.numero })));
  const e = eps.find((x) => x.cleLecture === cleLecture);
  if (!e) return;
  ouvrirLecteur({
    fiche: f,
    cleLecture,
    versions: e.versions,
    versionId: e.versions[0]?.id,
    position,
    titre: f.titre,
    sousTitre: `${t('S{s} É{e}', { s: e.saison, e: e.numero })} · ${e.titre}`,
    suivant: () => {
      const i = eps.indexOf(e);
      return eps[i + 1] ? { ...eps[i + 1], image: eps[i + 1].image || f.fond } : null;
    },
    lireSuivant: (suivant) => lireEpisode(f, suivant.cleLecture, 0),
  });
}

// Depuis une vignette « Reprendre » ou l'affiche à la une : on lit la fiche puis on lance.
async function lireDepuisFiche(cle, cleLecture, { depuis, versionId } = {}) {
  try {
    const [f] = await Promise.all([api(`/api/bibliotheque/element?cle=${encodeURIComponent(cle)}&langue=${LANGUE}`), chargerHistorique()]);
    const h = f.historique || {};
    // Version précise demandée (le fichier qu'on vient de télécharger), sinon la meilleure.
    const version = f.type === 'film' && f.versions.some((v) => v.id === versionId) ? versionId : f.versions?.[0]?.id;
    if (f.type === 'film') return lireFilm(f, version, h[f.cleLecture]?.vu ? 0 : h[f.cleLecture]?.position || 0);
    const cible = cleLecture || episodeAProposer(f)?.cleLecture;
    lireEpisode(f, cible, h[cible]?.vu ? 0 : h[cible]?.position || 0);
  } catch (e) {
    depuis?.focus();
    const m = element('div', 'lc-message ko', e.message);
    m.style.position = 'fixed';
    document.body.append(m);
    setTimeout(() => m.remove(), 6000);
  }
}

// Retour (télécommande, Échap, navigateur) : true si la fiche était ouverte.
function retourBiblio({ depuisHistorique = false } = {}) {
  if (depuisHistorique && ignorerRetourFiche) {
    ignorerRetourFiche = false;
    return true;
  }
  if (!ficheMedia) return false;
  fermerFicheMedia({ historique: !depuisHistorique });
  return true;
}
