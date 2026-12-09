// Touches du lecteur (public/lecteur.js), sans navigateur : OK en double ou tenu pendant qu'une vidéo démarre.
// Sur la télé Samsung, une vidéo mise en pause avant sa première image ne l'affichait jamais : après « Oui » de
// « Voulez-vous continuer à regarder ? », un second OK laissait la roue tourner sans fin.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SOURCE = fs.readFileSync(new URL('../public/lecteur.js', import.meta.url), 'utf8');
const classes = () => {
  const s = new Set();
  return { add: (...c) => c.forEach((x) => s.add(x)), remove: (...c) => c.forEach((x) => s.delete(x)), contains: (c) => s.has(c) };
};

// Charge lecteur.js dans un contexte à part (juste ce que ses touches utilisent) et installe un lecteur ouvert.
function ouvrir(etat = {}) {
  let surTouche = null;
  let maintenant = 10_000;
  const ctx = {
    document: { addEventListener: (type, f) => type === 'keydown' && (surTouche = f), body: { classList: classes() }, activeElement: null },
    performance: { now: () => maintenant },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    matchMedia: () => ({ matches: false }),
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  const video = {
    paused: false,
    pauses: 0,
    lectures: 0,
    pause() {
      this.paused = true;
      this.pauses++;
    },
    play() {
      this.paused = false;
      this.lectures++;
      return Promise.resolve();
    },
  };
  const bouton = { focus: () => {} };
  ctx.__L = { video, el: { classList: classes(), contains: () => false }, lecture: bouton, barre: bouton, touches: 0, aJoue: false, session: { mode: 'remux' }, ...etat };
  vm.runInContext('L = __L', ctx);
  const touche = (key, { repeat = false, keyCode } = {}) => {
    const e = { key, keyCode, repeat, bloquee: false, preventDefault() { this.bloquee = true; }, stopPropagation() {} };
    surTouche(e);
    return e;
  };
  return { video, touche, attendre: (ms) => (maintenant += ms), lecteur: () => vm.runInContext('L', ctx) };
}

test('OK pendant que la vidéo démarre (pas encore d’image) : pas de pause, elle continue de démarrer', () => {
  const { video, touche } = ouvrir();
  touche('Enter');
  touche('Enter');
  assert.equal(video.pauses, 0);
  assert.equal(video.paused, false);
});

test('OK moins d’une seconde après la première image : ignoré ; ensuite OK met en pause et relance', () => {
  const { video, touche, attendre, lecteur } = ouvrir({ aJoue: true });
  lecteur().premiereImage = 10_000;
  attendre(600);
  touche('Enter');
  assert.equal(video.pauses, 0, 'second OK juste après le démarrage');
  attendre(600);
  touche('Enter');
  assert.equal(video.pauses, 1, 'pause voulue, la vidéo joue depuis plus d’une seconde');
  touche('Enter');
  assert.equal(video.lectures, 1, 'reprise');
});

test('OK tenu (la télécommande répète la touche) : un seul appui compte', () => {
  const { video, touche } = ouvrir({ aJoue: true, premiereImage: 0 });
  touche('Enter');
  for (let i = 0; i < 6; i++) assert.equal(touche('Enter', { repeat: true }).bloquee, true);
  assert.equal(video.pauses, 1);
  assert.equal(video.lectures, 0);
});

test('touche Pause de la télécommande pendant le démarrage : ignorée', () => {
  const { video, touche } = ouvrir();
  touche('MediaPause', { keyCode: 19 });
  touche('MediaPlayPause', { keyCode: 10252 });
  assert.equal(video.pauses, 0);
});

test('vidéo arrêtée avant de démarrer (lecture automatique refusée) : OK la lance', () => {
  const { video, touche } = ouvrir();
  video.paused = true;
  touche('Enter');
  assert.equal(video.lectures, 1);
});

// Lecteur réellement construit (ouvrirLecteur), sur de faux éléments qui gardent leurs écouteurs. Les appels au
// serveur sont notés : « /api/historique/position » (positions enregistrées), « /api/lecture » (flux demandés).
function lecteurConstruit() {
  const appels = [];
  const faux = (tag) => {
    const ecouteurs = {};
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      dataset: {},
      hidden: false,
      textContent: '',
      innerHTML: '',
      classList: classes(),
      addEventListener: (type, f) => (ecouteurs[type] ||= []).push(f),
      emettre: (type) => (ecouteurs[type] || []).forEach((f) => f({ type, target: el, stopPropagation() {}, preventDefault() {} })),
      append() {},
      replaceChildren() {},
      remove() {},
      setAttribute() {},
      focus() {},
      blur() {},
      contains: () => false,
      querySelector: () => null,
      getBoundingClientRect: () => ({ left: 0, width: 100 }),
    };
    if (tag === 'video') {
      Object.assign(el, { paused: true, ended: false, currentTime: 0, readyState: 0, playbackRate: 1, buffered: { length: 0 }, error: null, canPlayType: () => '', load() {}, removeAttribute() {} });
      el.play = () => ((el.paused = false), Promise.resolve());
      el.pause = () => (el.paused = true);
    }
    return el;
  };
  const ctx = {
    window: {},
    document: { addEventListener() {}, createElement: faux, body: { append() {}, classList: classes() }, activeElement: null, fullscreenEnabled: false, fullscreenElement: null },
    history: { state: null, pushState(s) { this.state = s; }, back() {} },
    performance: { now: () => 10_000 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    matchMedia: () => ({ matches: false }),
    element: (tag, classe, texte) => Object.assign(faux(tag), { className: classe || '', textContent: typeof texte === 'string' ? texte : '' }),
    t: (s) => s,
    horloge: (s) => String(Math.round(s)),
    heureDans: () => '21:00',
    texteFin: () => '',
    lirePreference: (cle, defaut) => defaut,
    ecrirePreference: () => {},
    profilActif: { id: 'p' },
    jetonProfil: 'jeton',
    estTele: () => true,
    api: (url, o = {}) => {
      appels.push({ url, corps: o.body ? JSON.parse(o.body) : null });
      return Promise.resolve(url === '/api/lecture' ? { url: '/api/flux/x.mp4', mode: 'remux', debut: 0, duree: 1300 } : {});
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  const episode = (cle, id) => ({
    cleLecture: cle,
    versions: [{ id, audios: [{ ordre: 1, langue: 'fre', defaut: true }], sousTitres: [], duree: 1300 }],
    versionId: id,
    position: 0,
    titre: 'Série',
    suivant: () => ({ saison: 1, numero: 2, cleLecture: 'e2' }),
    lireSuivant: (s) => ctx.ouvrirLecteur(episode(s.cleLecture, 'f2')),
  });
  ctx.ouvrirLecteur(episode('e1', 'f1'));
  return { ctx, appels, lecteur: () => vm.runInContext('L', ctx) };
}
const attendreTaches = () => new Promise((r) => setImmediate(r));

test('épisode suivant : l’ancienne vidéo ne touche plus au nouveau lecteur (position, historique, flux)', async () => {
  const { ctx, appels, lecteur } = lecteurConstruit();
  await attendreTaches();
  const ancienne = lecteur().video;
  ancienne.emettre('playing');
  assert.equal(lecteur().aJoue, true, 'les événements de la vidéo en cours comptent');
  vm.runInContext('lireSuivant()', ctx);
  await attendreTaches();
  const nouvelle = lecteur().video;
  assert.equal(lecteur().cleLecture, 'e2');
  assert.notEqual(nouvelle, ancienne);
  appels.length = 0;
  // Ce que l'ancienne vidéo envoie encore une fois arrêtée (pause), ou plus tard (fin, erreur, reprise).
  for (const type of ['pause', 'timeupdate', 'playing', 'waiting', 'ended', 'error']) ancienne.emettre(type);
  await attendreTaches();
  assert.deepEqual(appels.map((a) => `${a.url} ${a.corps?.cle ?? ''}`.trim()), [], 'aucun appel au serveur pour le nouvel épisode');
  assert.equal(lecteur().aJoue, false, 'le nouvel épisode n’a pas encore joué');
  assert.equal(lecteur().cleLecture, 'e2');
  // La nouvelle vidéo, elle, est bien écoutée.
  nouvelle.emettre('playing');
  nouvelle.emettre('pause');
  assert.equal(lecteur().aJoue, true);
  assert.deepEqual(appels.map((a) => `${a.url} ${a.corps?.cle}`), ['/api/historique/position e2']);
});

test('« Voulez-vous continuer à regarder ? » : OK tenu ne choisit « Oui » qu’une fois', () => {
  let oui = 0;
  const presence = { oui: { click: () => oui++, focus: () => {} }, non: { click: () => assert.fail('Non choisi'), focus: () => {} } };
  const { touche } = ouvrir({ aJoue: true, presence });
  touche('Enter');
  touche('Enter', { repeat: true });
  touche('Enter', { repeat: true });
  assert.equal(oui, 1);
});
