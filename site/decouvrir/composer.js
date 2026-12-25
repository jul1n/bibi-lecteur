// Composition des pages : où tombe chaque mot selon l'écran et les réglages. Aucun affichage ici.
// Repris de Bibi : marges (presets/default.js, item-padding-*), deux pages côte à côte (R.renderReflowableItem),
// position gardée en proportion du chapitre (I.PageObserver.getIIPP), tailles, interlignes et thèmes du panneau « Aa ».
export const ECRANS = { telephone: { l: 330, h: 600, nom: "Téléphone" }, tablette: { l: 540, h: 720, nom: "Tablette" }, ordinateur: { l: 960, h: 600, nom: "Ordinateur" } };
export const MARGES = { g: 24, d: 24, h: 48, b: 24 };
export const THEMES = { clair: { fond: "#ffffff", encre: "#1a1713" }, sepia: { fond: "#efe5cf", encre: "#382a1a" }, sombre: { fond: "#161513", encre: "#e6dfd3" }, noir: { fond: "#000000", encre: "#d8d2c6" } };
export const TAILLE = { min: 75, max: 175, pas: 10 }, INTERLIGNES = [0, 1.35, 1.6, 1.9];
export const COTE = 0.25; // « flipper-width » : le quart de l'écran où un appui tourne la page
const BASE = 16.5, CJC = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/;
const SUSPENDUS = new Set("、。，．」』）！？ー…っゃゅょッャュョ");

export const vertical = (livre) => /^(zh|ja|ko)/.test(livre.langue) && livre.sens === "rtl";

/** Découpe le texte en mots, ou en signes pour l'écriture d'Asie de l'Est. */
export function decouper(livre) {
  const mots = [];
  livre.texte.forEach((para, p) => {
    if (para[0] === "!") return mots.push({ t: "", p, image: true, debut: true });
    const titre = para.startsWith("# ");
    // Les espaces insécables de la ponctuation française restent collées au mot.
    (titre ? para.slice(2) : para).replace(/« /g, "«\u202f").replace(/ (?=[»;:!?])/g, "\u202f").split(/[ \t\r\n]+/).filter(Boolean).forEach((bloc, i) => {
      const morceaux = CJC.test(bloc) ? [...bloc] : [bloc];
      morceaux.forEach((t, k) => mots.push({ t, p, titre, debut: i === 0 && k === 0, colle: k > 0 }));
    });
  });
  return mots;
}

/** Règle de Bibi : deux pages côte à côte si l'écran est en largeur et si chaque moitié reste assez large. */
export function deuxPages(l, h, debout) {
  if (debout || l < h) return false;
  const gouttiere = MARGES.g + MARGES.d, contenuH = h - MARGES.h - MARGES.b;
  return Math.floor((l - gouttiere * 2) / 2) >= Math.floor(contenuH * (2 / 1.5) / 2);
}

/** Place chaque mot. mesure(mot) donne sa largeur pour une taille de 1. Coordonnées depuis le centre de l'écran. */
export function composer(mots, livre, ecran, reglages, mesure, ratio = 1) {
  const { l, h } = ECRANS[ecran], debout = vertical(livre), duo = deuxPages(l, h, debout), rtl = livre.sens === "rtl";
  const corps = BASE * reglages.taille / 100, pas = corps * (reglages.interligne || 1.5);
  const lc = duo ? Math.floor((l - (MARGES.g + MARGES.d) * 2) / 2) : l - MARGES.g - MARGES.d, hc = h - MARGES.h - MARGES.b;
  const places = new Array(mots.length);
  let page = 0;
  const poser = (i, page, x, y, taille, larg) => { // x depuis le bord de départ de la page, y depuis le haut du contenu
    const cote = duo ? page % 2 : 0, depart = MARGES.g + cote * (lc + MARGES.g + MARGES.d);
    const gauche = rtl ? l - depart - x - larg : depart + x;
    places[i] = { page, x: gauche + larg / 2 - l / 2, y: h / 2 - MARGES.h - y, taille };
  };
  if (debout) {
    let col = 0, y = 0;
    const cols = Math.max(1, Math.floor((lc + pas - corps) / pas));
    const neuve = () => { y = 0; if (++col >= cols) { col = 0; page++; } };
    mots.forEach((m, i) => {
      const t = corps * (m.titre ? 1.5 : 1);
      if (m.debut) { if (i) { neuve(); if (mots[i - 1].titre) neuve(); } y = m.titre ? corps * 2 : corps; }
      else if (y + t > hc && !(SUSPENDUS.has(m.t) && y + t <= hc + t * 1.05)) neuve();
      poser(i, page, col * pas + (corps - t) / 2, y + t / 2, t, t);
      y += t;
    });
  } else {
    let x = 0, y = 0, ligne = [], haut = pas;
    const finir = (centre) => { // pose la ligne, au centre pour un titre
      if (!ligne.length) return;
      if (y + haut > hc + 0.5) { page++; y = 0; }
      const larg = ligne[ligne.length - 1].fin, dec = centre ? Math.max(0, (lc - larg) / 2) : 0;
      for (const m of ligne) poser(m.i, page, m.x + dec, y + haut / 2, m.t, m.fin - m.x);
      y += haut; ligne = []; x = 0;
    };
    mots.forEach((m, i) => {
      if (m.image) { 
        finir(false); const H = Math.min(hc * 0.58, lc / ratio); // la feuille de style de l'EPUB : max-height: 58vh
        if (y && y + H > hc) { page++; y = 0; }
        const haut = y ? y + pas * 0.4 : 0; poser(i, page, (lc - H * ratio) / 2, haut + H / 2, H, H * ratio); y = haut + H + pas * 0.4; return;
      }
      const t = corps * (m.titre ? 1.35 : 1), larg = Math.min(mesure(m) * t, lc);
      if (m.debut) {
        finir(i && mots[i - 1].titre);
        if (i && mots[i - 1].titre) y += pas * 0.7;
        haut = m.titre ? t * 1.4 : pas; x = m.titre ? 0 : corps * 1.2;
      } else if (!m.colle) x += t * 0.26;
      if (x + larg > lc + 0.5 && ligne.length) { finir(m.titre); x = 0; }
      ligne.push({ i, x, fin: x + larg, t }); x += larg;
    });
    finir(false);
  }
  return { places, pages: page + 1, duo, l, h, corps, pas, dir: rtl ? -1 : 1, debout };
}

/** Un marque-page retient page / nombre de pages, comme Bibi ; la page est recalculée à chaque composition. */
export const position = (page, pages) => page / pages;
export const pageDe = (pos, pages) => Math.min(pages - 1, Math.floor(pos * pages + 1e-9));
