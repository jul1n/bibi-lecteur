// Lit le début d'un fichier EPUB dans la page, sans réseau : zip, conteneur, sommaire, puis premiers textes.
const MOTS_MAX = 1100, FICHIER_MAX = 50 << 20, ENTREE_MAX = 6 << 20;
export class Refus extends Error {}

async function ouvrirZip(fichier) {
  const o = new Uint8Array(await fichier.arrayBuffer()), v = new DataView(o.buffer), entrees = new Map();
  let fin = o.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Refus("Ce fichier n’est pas un EPUB.");
  let p = v.getUint32(fin + 16, true);
  for (let n = v.getUint16(fin + 10, true); n-- > 0 && v.getUint32(p, true) === 0x02014b50;) {
    const ln = v.getUint16(p + 28, true), nom = new TextDecoder().decode(o.subarray(p + 46, p + 46 + ln));
    entrees.set(nom, { methode: v.getUint16(p + 10, true), serre: v.getUint32(p + 20, true), taille: v.getUint32(p + 24, true), debut: v.getUint32(p + 42, true) });
    p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (nom) => {
    const e = entrees.get(nom);
    if (!e) return null;
    if (e.taille > ENTREE_MAX) throw new Refus("Un chapitre de ce livre est trop gros pour cette maquette.");
    const d = e.debut + 30 + v.getUint16(e.debut + 26, true) + v.getUint16(e.debut + 28, true), brut = o.subarray(d, d + e.serre);
    if (e.methode === 0) return new TextDecoder().decode(brut);
    if (e.methode !== 8) throw new Refus("Ce fichier utilise une compression inconnue.");
    const lecteur = new Blob([brut]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), morceaux = [];
    for (let total = 0; ;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      if ((total += value.length) > ENTREE_MAX) throw new Refus("Un chapitre de ce livre est trop gros pour cette maquette.");
      morceaux.push(value);
    }
    return new Blob(morceaux).text();
  };
}
const xml = (t) => new DOMParser().parseFromString(t || "", "application/xml");
const tous = (doc, nom) => [...doc.getElementsByTagNameNS("*", nom)];

export async function lireEpub(fichier) {
  if (typeof DecompressionStream !== "function") throw new Refus("Votre navigateur est trop ancien pour ouvrir un livre ici.");
  if (!/\.epub$/i.test(fichier.name)) throw new Refus("Choisissez un fichier .epub.");
  if (fichier.size > FICHIER_MAX) throw new Refus("Ce livre dépasse 50 Mo, trop pour cette maquette. Essayez-le dans Bibi.");
  const lire = await ouvrirZip(fichier);
  const chiffre = tous(xml(await lire("META-INF/encryption.xml")), "EncryptionMethod").some((m) => !/obfuscation|RC$/i.test(m.getAttribute("Algorithm") || ""));
  if (chiffre) throw new Refus("Ce livre est protégé par des DRM : il ne se lit que dans l’application du vendeur.");
  const chemin = tous(xml(await lire("META-INF/container.xml")), "rootfile")[0]?.getAttribute("full-path");
  const opf = chemin && await lire(chemin);
  if (!opf) throw new Refus("Ce fichier n’est pas un EPUB complet.");
  const doc = xml(opf), une = (nom) => tous(doc, nom)[0]?.textContent.trim() || "";
  const spine = tous(doc, "spine")[0], items = new Map(tous(doc, "item").map((i) => [i.getAttribute("id"), i.getAttribute("href")]));
  const texte = [];
  let mots = 0;
  for (const ref of spine ? tous(spine, "itemref") : []) {
    if (mots >= MOTS_MAX) break;
    const href = items.get(ref.getAttribute("idref"));
    if (!href) continue;
    const nom = decodeURIComponent(new URL(href, "http://x/" + chemin).pathname.slice(1));
    const page = new DOMParser().parseFromString((await lire(nom)) || "", "text/html");
    for (const e of page.querySelectorAll("h1,h2,h3,p,blockquote:not(:has(p)),li:not(:has(p))")) {
      const t = e.textContent.replace(/\s+/g, " ").trim();
      if (!t || mots >= MOTS_MAX) continue;
      const n = /[\u3040-\u9fff]/.test(t) ? t.length : t.split(" ").length, titre = /^H/.test(e.tagName) && n < 20;
      const coupe = mots + n > MOTS_MAX ? (/[\u3040-\u9fff]/.test(t) ? t.slice(0, MOTS_MAX - mots) : t.split(" ").slice(0, MOTS_MAX - mots).join(" ")) + "…" : t;
      texte.push((titre ? "# " : "") + coupe); mots += n;
    }
  }
  if (mots < 5) throw new Refus("Ce livre n’a presque pas de texte au début (une bande dessinée ?). Essayez-le dans Bibi.");
  return { titre: une("title") || fichier.name, auteur: une("creator"), langue: une("language").toLowerCase() || "fr",
    sens: spine.getAttribute("page-progression-direction") === "rtl" ? "rtl" : "ltr", toile: "#504066", texte, perso: true };
}
