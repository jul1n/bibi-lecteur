import { LIVRES } from "./livres.js";
import { TAILLE, ECRANS } from "./composer.js";

const $ = (s) => document.querySelector(s), racine = document.documentElement, CLE = "bibi-lecteur-decouvrir-theme", calme = matchMedia("(prefers-reduced-motion: reduce)");
const ETAPES = { ferme: 0, telephone: 1.25, tablette: 2.35, ordinateur: 3.6, image: 5.1 }; // en hauteurs d'écran
let scene = null, etat = {}, livre = LIVRES.fr;

function theme(sombre) {
  if (sombre) racine.dataset.theme = "sombre"; else delete racine.dataset.theme;
  $("#theme").setAttribute("aria-pressed", sombre); scene?.sombre(sombre);
}
theme(racine.dataset.theme === "sombre");
$("#theme").addEventListener("click", () => { const s = racine.dataset.theme !== "sombre"; theme(s); try { localStorage.setItem(CLE, s ? "sombre" : "clair"); } catch {} });

// ---------- Le défilement commande la scène ; les boutons ne font que défiler ----------
const recit = $("#recit"), hauteur = () => $("#plateau").clientHeight, avancee = () => (scrollY - recit.offsetTop) / hauteur();
let marche = 0;
function aller(etape) {
  cancelAnimationFrame(marche); const de = scrollY, a = recit.offsetTop + ETAPES[etape] * hauteur(), ms = calme.matches ? 0 : Math.min(3200, 900 + Math.abs(a - de) / hauteur() * 1100); let debut = 0;
  const pas = (t) => { debut ||= t; const k = ms ? Math.min(1, (t - debut) / ms) : 1; scrollTo({ top: de + (a - de) * (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2), behavior: "instant" }); marche = k < 1 ? requestAnimationFrame(pas) : 0; };
  marche = requestAnimationFrame(pas);
}
for (const e of ["wheel", "touchstart", "keydown"]) addEventListener(e, () => { cancelAnimationFrame(marche); marche = 0; }, { passive: true, capture: true }); // le visiteur garde la main

const pluriel = (n, mot) => `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;
function surEtat(e) {
  etat = e; const { vues, marques } = e, actif = document.activeElement === $("#deposer");
  $("#barre").hidden = !e.pret; $("#deposer").hidden = e.pret; if (actif && e.pret) $("#ruban").focus({ preventScroll: true });
  $(`[name="ecran"][value="${e.ecran}"]`).checked = true;
  $("#surimage").textContent = e.image ? texteImage : "Ce livre-ci n’a pas d’image dans la maquette. Reprenez Perrault dans les réglages pour voir la gravure de Gustave Doré prendre du relief.";
  if (!e.pret) { $("#etat").textContent = ""; return; }
  const rtl = e.dir < 0, avant = vues[0] === 0, apres = vues[vues.length - 1] >= e.pages - 1, g = $("#gauche"), d = $("#droite");
  g.setAttribute("aria-label", rtl ? "Page suivante" : "Page précédente"); d.setAttribute("aria-label", rtl ? "Page précédente" : "Page suivante");
  g.setAttribute("aria-disabled", rtl ? apres : avant); d.setAttribute("aria-disabled", rtl ? avant : apres);
  const ici = marques.some((m) => vues.includes(m)), plein = marques.length >= 3 && !ici, r = $("#ruban");
  r.setAttribute("aria-pressed", ici); r.setAttribute("aria-disabled", plein); r.textContent = ici ? "Retirer le marque-page" : plein ? "Trois marque-pages posés" : "Poser un marque-page";
  const num = vues.length > 1 ? `pages ${vues[0] + 1} et ${vues[1] + 1}` : `page ${vues[0] + 1}`, loin = marques.filter((m) => !vues.includes(m)).map((m) => m + 1);
  $("#etat").textContent = `${ECRANS[e.ecran].nom} : ${num} sur ${e.pages}, ${pluriel(e.mots, /^(ja|zh)/.test(livre.langue) ? "signe" : "mot")}.` + (loin.length ? ` Marque-page : page ${loin.join(", ")}.` : "");
}
const texteImage = $("#surimage").textContent;

function lancer() {
  addEventListener("scroll", () => scene.avancer(avancee()), { passive: true }); addEventListener("resize", () => scene.avancer(avancee()));
  $("#deposer").addEventListener("click", () => aller("telephone"));
  const pret = (f) => () => { if (scene.pose) f(); else if (etat.pret) aller(etat.ecran); }; // hors d'une étape, on y revient d'abord
  const tourner = (cote) => pret(() => scene.tourner(cote * (etat.dir || 1)))();
  $("#gauche").addEventListener("click", () => tourner(-1)); $("#droite").addEventListener("click", () => tourner(1)); $("#ruban").addEventListener("click", pret(() => scene.marquer()));
  $("#aa").addEventListener("click", () => { const o = $("#reglages").classList.toggle("ouvert"); $("#aa").setAttribute("aria-expanded", o); });
  $("#scene").addEventListener("keydown", (e) => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const cote = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (cote) { e.preventDefault(); scene.pose ? tourner(cote) : scene.pivoter(0, cote * 0.2); } else if (e.key === "Enter" && !etat.pret) { e.preventDefault(); aller("telephone"); }
  });
  $("#reglages").addEventListener("submit", (e) => e.preventDefault());
  $("#reglages").addEventListener("change", ({ target: { name, value } }) => {
    if (name === "ecran") aller(value); else if (name === "interligne") scene.regler({ interligne: +value }); else if (name === "page") scene.regler({ theme: value }); else if (name === "police") scene.regler({ police: value }); else if (name === "livre") prendre(LIVRES[value]);
  });
  const taille = (d) => { const t = Math.min(TAILLE.max, Math.max(TAILLE.min, scene.reglages.taille + d * TAILLE.pas)); $("#taille").textContent = `${t} %`; $("#moins").setAttribute("aria-disabled", t <= TAILLE.min); $("#plus").setAttribute("aria-disabled", t >= TAILLE.max); if (t !== scene.reglages.taille) scene.regler({ taille: t }); };
  $("#moins").addEventListener("click", () => taille(-1)); $("#plus").addEventListener("click", () => taille(1));

  // Le livre du visiteur : lu ici, jamais envoyé.
  async function ouvrir(fichier) {
    const alerte = $("#erreur"); alerte.textContent = ""; if (!fichier) return;
    const { lireEpub, Refus } = await import("./epub.js");
    try { const l = await lireEpub(fichier); document.querySelectorAll('[name="livre"]').forEach((i) => { i.checked = false; }); prendre(l); aller("telephone"); }
    catch (e) { alerte.textContent = e instanceof Refus ? e.message : "Ce fichier n’a pas pu être lu."; $("#depot").scrollIntoView({ block: "center" }); }
  }
  $("#mien").addEventListener("click", () => $("#fichier").click());
  $("#fichier").addEventListener("change", (e) => { ouvrir(e.target.files[0]); e.target.value = ""; });
  const fichiers = (e) => e.dataTransfer?.types.includes("Files"), marque = (o) => $("#plateau").classList.toggle("depot", o); let dessus = 0;
  addEventListener("dragenter", (e) => { if (fichiers(e)) { dessus++; marque(true); } }); addEventListener("dragleave", (e) => { if (fichiers(e) && --dessus <= 0) { dessus = 0; marque(false); } });
  addEventListener("dragover", (e) => { if (fichiers(e)) e.preventDefault(); }); addEventListener("drop", (e) => { if (!fichiers(e)) return; e.preventDefault(); dessus = 0; marque(false); ouvrir(e.dataTransfer.files[0]); });
}
function prendre(l) { livre = l; scene.livre(l); }

// ---------- La moralité : surligner, citer, écouter ----------
{
  const vers = [...document.querySelectorAll(".vers")].map((v) => { const b = document.createElement("button"); b.type = "button"; b.className = "vers"; b.textContent = v.textContent; b.setAttribute("aria-pressed", "false"); v.replaceWith(b); return b; });
  let couleur = "#fef08a", citation = "";
  document.querySelectorAll("[data-c]").forEach((b, _, tous) => b.addEventListener("click", () => { couleur = b.dataset.c; tous.forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
  const maj = () => { const pris = vers.filter((v) => v.dataset.couleur); citation = pris.length ? `« ${pris.map((v) => v.textContent).join(" ")} » — Le petit chaperon rouge, Charles Perrault` : ""; $("#citation").textContent = citation || "Rien de surligné."; $("#copier").disabled = !citation; };
  $("#vers").addEventListener("click", ({ target: v }) => { if (!v.matches("button.vers")) return; const oter = v.dataset.couleur === couleur; if (oter) { delete v.dataset.couleur; v.removeAttribute("style"); } else { v.dataset.couleur = couleur; v.style.background = couleur; } v.setAttribute("aria-pressed", !oter); maj(); });
  $("#copier").addEventListener("click", async () => { try { await navigator.clipboard.writeText(citation); $("#copier").textContent = "Citation copiée"; } catch { $("#copier").textContent = "Copie refusée par le navigateur"; } setTimeout(() => { $("#copier").textContent = "Copier la citation"; }, 1800); });
  // Voix de l'appareil, à la vitesse par défaut de Bibi (1,3).
  const bouton = $("#ecouter"), voix = window.speechSynthesis; let lit = 0;
  const finir = () => { lit++; vers.forEach((v) => v.classList.remove("dit")); bouton.textContent = "Écouter la moralité"; };
  if (!voix) bouton.hidden = true;
  bouton.addEventListener("click", () => {
    if (bouton.textContent === "Arrêter") { finir(); voix.cancel(); return; }
    voix.cancel(); const tour = ++lit; bouton.textContent = "Arrêter";
    const locale = voix.getVoices().find((x) => /^fr/i.test(x.lang) && x.localService);
    vers.forEach((v, i) => { const m = new SpeechSynthesisUtterance(v.textContent.replace(/&/g, "et")); m.lang = "fr-FR"; m.rate = 1.3; if (locale) m.voice = locale; m.onstart = () => { if (tour === lit) vers.forEach((x) => x.classList.toggle("dit", x === v)); }; m.onend = m.onerror = () => { if (tour === lit && i === vers.length - 1) finir(); }; voix.speak(m); });
  });
  addEventListener("pagehide", () => voix?.cancel());
}

try {
  const [{ creerScene }] = await Promise.all([import("./scene.js"), ...[400, 700].map((g) => document.fonts.load(`${g} 40px "Atkinson Hyperlegible"`).catch(() => {}))]);
  $("#reglages").reset(); // le navigateur peut garder d'anciens choix après un rechargement
  scene = creerScene($("#scene"), { calme: () => calme.matches, surEtat, surGeste: (g) => aller(g === "image" ? "image" : "telephone") });
  lancer(); scene.sombre(racine.dataset.theme === "sombre"); scene.avancer(avancee()); scene.demarrer(livre); $("#plateau").classList.add("prete");
} catch (e) { racine.classList.add("sans3d"); $("#scene").removeAttribute("tabindex"); }
