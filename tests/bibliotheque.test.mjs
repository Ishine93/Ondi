import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titreDeFichier } from '../src/bibliotheque.mjs';
import { lireSonde, resumeVideo } from '../src/video.mjs';

test('bibliothèque : titre et année tirés du nom de fichier', () => {
  const cas = [
    ['Avengers.Endgame.2019.1080p.BluRay.x264-[YTS.LT].mp4', 'Avengers Endgame', 2019],
    ['Bagarre.2026.FRENCH.HDR.2160p.WEB.H265-SUPPLY.mkv', 'Bagarre', 2026],
    ['Hunger games - La révolte - Part 2 (2015) Blu-ray UHD 2160p 4KLightHi-Res 10bits HDR Multi DTS HD-MA Dolby Atmos x265.mkv', 'Hunger games - La révolte - Part 2', 2015],
    ["Le_livre_d'Eli_2010_Multi_VFF_Bluray_1080p_DTS_HDMA_x264.mkv", "Le livre d'Eli", 2010],
    ['The.Odyssey.2026.MULTI.VFQ.2160p.BluRay.4KLight.DV.HDR10_.DTS-HD.MA.5.1.x265-SpK79.mkv', 'The Odyssey', 2026],
  ];
  for (const [nom, titre, annee] of cas) assert.deepEqual(titreDeFichier(nom), { titre, annee }, nom);
});

test('vidéo : pistes lues depuis ffprobe (Dolby Vision, sous-titres forcés, image)', () => {
  const s = lireSonde({
    format: { duration: '6587.1', bit_rate: '26553665', format_name: 'matroska,webm' },
    streams: [
      { index: 0, codec_type: 'video', codec_name: 'hevc', profile: 'Main 10', width: 3840, height: 1608, pix_fmt: 'yuv420p10le', color_transfer: 'smpte2084', avg_frame_rate: '24000/1001', side_data_list: [{ side_data_type: 'DOVI configuration record', dv_profile: 8 }] },
      { index: 1, codec_type: 'audio', codec_name: 'eac3', profile: 'Dolby Digital Plus + Dolby Atmos', channels: 6, tags: { language: 'fre', title: 'French' }, disposition: { default: 1 } },
      { index: 2, codec_type: 'audio', codec_name: 'dts', profile: 'DTS-HD MA', channels: 8, tags: { language: 'eng' } },
      { index: 3, codec_type: 'subtitle', codec_name: 'subrip', tags: { language: 'fre', title: 'French Forced' } },
      { index: 4, codec_type: 'subtitle', codec_name: 'hdmv_pgs_subtitle', tags: { language: 'eng', title: 'English SDH' } },
      { index: 5, codec_type: 'video', codec_name: 'mjpeg', disposition: { attached_pic: 1 } },
    ],
  });
  assert.equal(s.video.hdr, 'Dolby Vision');
  assert.equal(s.video.dvProfil, 8);
  assert.equal(s.video.bits, 10);
  assert.equal(s.video.ips, 23.98);
  assert.equal(resumeVideo(s.video), '4K · Dolby Vision · HEVC');
  assert.deepEqual(s.audios.map((a) => [a.ordre, a.nom]), [[0, 'Français · Atmos · 5.1'], [1, 'Anglais · DTS-HD MA · 7.1']]);
  assert.deepEqual(s.sousTitres.map((x) => [x.ordre, x.nom, x.texte, x.force]), [[0, 'Français · forcés', true, true], [1, 'Anglais · SDH · image', false, false]]);
  assert.equal(Math.round(s.duree), 6587);
});

test('bibliothèque : effacer une version, une saison (dossiers vidés, sous-titres compris), rien hors de la bibliothèque', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { Bibliotheque } = await import('../src/bibliotheque.mjs');
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'ondi-suppr-'));
  const films = path.join(racine, 'Films');
  const series = path.join(racine, 'Séries');
  const ecrire = (rel, n = 10) => {
    const c = path.join(racine, rel);
    fs.mkdirSync(path.dirname(c), { recursive: true });
    fs.writeFileSync(c, Buffer.alloc(n));
    return c;
  };
  ecrire('Films/Dune (2021)/Dune (2021) 2160p.mkv', 40);
  ecrire('Films/Dune (2021)/Dune (2021) 2160p.fr.srt', 3);
  ecrire('Films/Dune (2021) 1080p.mkv', 20);
  ecrire('Séries/Les Gardiens/Saison 1/Les Gardiens S01E01.mkv');
  ecrire('Séries/Les Gardiens/Saison 1/Les Gardiens S01E02.mkv');
  ecrire('Séries/Les Gardiens/Saison 2/Les Gardiens S02E01.mkv');
  const b = new Bibliotheque({ config: { dossiers: { films, series, mangas: '' } }, dossierDonnees: path.join(racine, 'donnees') });
  b.fichiers = b.lister();
  const { films: f } = b.regrouper();
  const dune = f.get('f:dune:2021');
  assert.equal(dune.fichiers.length, 2);
  const quatreK = dune.fichiers.find((id) => /2160p/.test(b.fichiers[id].rel));
  // Une version du film : le fichier, son .srt et son dossier vidé partent ; l'autre version reste.
  const r = b.supprimer('f:dune:2021', [quatreK]);
  assert.equal(r.octets, 40);
  assert.ok(!fs.existsSync(path.join(films, 'Dune (2021)')));
  assert.ok(fs.existsSync(path.join(films, 'Dune (2021) 1080p.mkv')));
  assert.equal(b.regrouper().films.get('f:dune:2021').fichiers.length, 1);
  // Un identifiant d'un autre contenu est ignoré.
  const saison1 = [...b.regrouper().series.get('s:les gardiens').saisons.get(1).values()].flat();
  assert.throws(() => b.supprimer('f:dune:2021', saison1), /Rien à supprimer/);
  // La saison 1 : ses épisodes et son dossier ; la saison 2 et le dossier de la série restent, Films et Séries aussi.
  b.supprimer('s:les gardiens', saison1);
  assert.ok(!fs.existsSync(path.join(series, 'Les Gardiens', 'Saison 1')));
  assert.ok(fs.existsSync(path.join(series, 'Les Gardiens', 'Saison 2', 'Les Gardiens S02E01.mkv')));
  // Fichier rangé hors des dossiers de la bibliothèque (réglages changés depuis) : refusé, rien n'est effacé.
  const ailleurs = ecrire('Ailleurs/Dune (2021) 720p.mkv');
  const id = Object.keys(b.fichiers).find((k) => b.fichiers[k].type === 'films');
  b.fichiers[id].chemin = ailleurs;
  assert.throws(() => b.supprimer('f:dune:2021', [id]), /pas dans un dossier de la bibliothèque/);
  assert.ok(fs.existsSync(ailleurs));
  assert.ok(fs.existsSync(films) && fs.existsSync(series));
  fs.rmSync(racine, { recursive: true, force: true });
});
