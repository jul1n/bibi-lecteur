// La maquette en 3D : un livre fermé, un écran, et chaque mot du texte en relief.
// Unité : le pixel de l'écran dessiné. L'image n'est recalculée que lorsqu'une chose bouge.
import * as THREE from "./vendor/three.module.min.js";
import { ECRANS, THEMES, COTE, decouper, composer, vertical, position, pageDe } from "./composer.js";

const COUCHES = 8, SEGMENTS = 4, FOCALE = 26, LIVRE = { l: 275, h: 376, e: 50 }, RATIO = 900 / 1131;
const POLICES = { livre: 'Georgia, "Iowan Old Style", "Palatino Linotype", serif', accessible: '"Atkinson Hyperlegible", Verdana, sans-serif' };
const POLICE_CJC = '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", "MS Mincho", serif';
const COUCHES_DE_COTE = new Set("ー—…（）「」『』"), PETITS = new Set("、。");
const doux = (k) => k * k * (3 - 2 * k), sortie = (k) => 1 - (1 - k) ** 3, borne = (v, a, b) => Math.min(b, Math.max(a, v));
const toile = (l, h) => Object.assign(document.createElement("canvas"), { width: l, height: h });
const alea = (i) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

const PLI = `
uniform float uAngle, uLarg, uDos, uDir;
// Une feuille souple qui tourne autour de uDos : arc de courbure constante. f vaut 1 au recto, -1 au verso.
vec3 plier(vec2 p, float leve, float f, out float cap) {
  float d = f * (p.x - uDos) * uDir, b = 1.5 * sin(uAngle), k = -b / uLarg, c0 = uAngle + .5 * b;
  cap = c0 + k * d;
  vec2 q = abs(k) < 1e-5 ? d * vec2(cos(c0), sin(c0)) : vec2(sin(cap) - sin(c0), cos(c0) - cos(cap)) / k;
  q += vec2(-sin(cap), cos(cap)) * leve * f;
  return vec3(uDos + uDir * q.x, p.y, q.y + 2.);
}`;
const GRAIN = `
uniform float uFondu;
float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }`;
const MOT_V = `
attribute vec4 aDe; attribute vec3 aVers; attribute vec4 aCase; attribute vec2 aBoite; attribute float aFeuille;
uniform float uT, uVol, uRelief, uSurvol; uniform vec2 uSouris;
varying vec2 vUv; varying float vCouche, vFlou, vFeuille;
${PLI}
void main() {
  float k = clamp(uT * 1.6 - aDe.w * .6, 0., 1.); k = k * k * (3. - 2. * k);
  vec2 c = mix(aDe.xy, aVers.xy, k); float s = mix(aDe.z, aVers.z, k);
  float trajet = clamp((distance(aDe.xy, aVers.xy) + 6. * abs(aDe.z - aVers.z)) / 260., 0., 1.), arc = sin(3.14159 * k) * trajet;
  vec2 e = c - uSouris; float bosse = exp(-dot(e, e) / 5200.) * uSurvol * (1. - abs(aFeuille));
  float haut = .5 + arc * uVol + bosse * 20., a = arc * (aDe.w - .5) * 2.2;
  vec2 o = position.xy * aBoite * s * (1. + bosse * .12); o = mat2(cos(a), sin(a), -sin(a), cos(a)) * o;
  float epais = uRelief * s / 16. * (1. + bosse * .8), z = haut + position.z * epais; vec2 p = c + o;
  #ifdef OMBRE
    z = .3; p += vec2(.34, -.5) * (haut + epais); vFlou = log2(1. + haut * .22) + .6;
  #endif
  float cap; vec3 q = abs(aFeuille) > .5 ? plier(p, z, sign(aFeuille), cap) : vec3(p, z);
  vUv = mix(aCase.xy, aCase.zw, position.xy + .5); vCouche = position.z; vFeuille = abs(aFeuille);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.);
}`;
const MOT_F = `
uniform sampler2D uAtlas; uniform vec3 uEncre, uTranche; uniform float uOmbre;
varying vec2 vUv; varying float vCouche, vFlou, vFeuille;
${GRAIN}
void main() {
  if (vFeuille > .5 && grain() > uFondu) discard;
  #ifdef OMBRE
    float a = texture2D(uAtlas, vUv, vFlou).a * uOmbre / (1. + vFlou * .35);
    if (a < .01) discard; gl_FragColor = vec4(0., 0., 0., a);
  #else
    float t = texture2D(uAtlas, vUv, -.6).a, a = clamp((t - .42) / max(fwidth(t), .001) + .5, 0., 1.);
    if (a < .1) discard;
    vec3 c = vCouche > .99 ? uEncre : uTranche * (.62 + .5 * vCouche);
    gl_FragColor = vec4(c, a);
  #endif
  #include <colorspace_fragment>
}`;

export function creerScene(hote, { calme, surEtat, surGeste }) {
  const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  rendu.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  rendu.localClippingEnabled = true; rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.PCFShadowMap;
  hote.append(rendu.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOCALE, 1, 100, 9000);
  const ciel = new THREE.HemisphereLight("#ffffff", "#cbb8a4", 1.9), soleil = new THREE.DirectionalLight("#fff4e2", 2.3);
  soleil.position.set(-620, 1100, 1300); soleil.castShadow = true; soleil.shadow.mapSize.set(1024, 1024); soleil.shadow.radius = 7; soleil.shadow.bias = -0.002;
  Object.assign(soleil.shadow.camera, { left: -950, right: 950, top: 950, bottom: -950, near: 100, far: 3600 });
  scene.add(ciel, soleil);
  const solMat = new THREE.ShadowMaterial({ opacity: 0.2 }), sol = new THREE.Mesh(new THREE.PlaneGeometry(6000, 4000), solMat);
  sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; scene.add(sol);
  const monde = new THREE.Group(); scene.add(monde);

  // ---------- Animations ----------
  let demande = 0, visible = true; const cours = new Set();
  const reveiller = () => { if (!demande && visible) demande = requestAnimationFrame(image); };
  function animer(ms, maj, fin, courbe = doux) {
    const a = { debut: 0, maj, fin, ms: calme() ? 0 : ms, courbe }; cours.add(a); reveiller();
    a.finir = () => { if (cours.delete(a)) { maj(courbe(1)); fin?.(); } }; a.oter = () => cours.delete(a);
    return a;
  }
  const uns = new Map(); // une seule animation à la fois pour chaque sujet
  function versement(cle, o, but, ms, maj, fin, courbe) {
    uns.get(cle)?.oter(); const de = {}; for (const n in but) de[n] = o[n];
    uns.set(cle, animer(ms, (k) => { for (const n in but) o[n] = de[n] + (but[n] - de[n]) * k; maj?.(); }, fin, courbe));
  }

  // ---------- Boîte arrondie, dont on peut changer la taille ----------
  function boite(l, h, e, r, b, mats) {
    const N = 32, A = 5, pos = [], nor = [], ind = [], g = new THREE.BufferGeometry(), quart = (i) => Math.floor(i / (N / 4)), ang = (i) => (quart(i) + (i % (N / 4)) / (N / 4 - 1)) * Math.PI / 2;
    const anneaux = []; for (let i = 0; i < A; i++) anneaux.push([-1, Math.PI / 2 * (1 - i / (A - 1))]); for (let i = 0; i < A; i++) anneaux.push([1, Math.PI / 2 * i / (A - 1)]);
    const T = anneaux.length * N, total = T + 2 * (N + 1);
    pos.length = nor.length = total * 3;
    for (let a = 0; a < anneaux.length - 1; a++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, p = a * N + i, q = a * N + j; ind.push(p, q, q + N, p, q + N, p + N); }
    const cote = ind.length;
    for (let i = 0; i < N; i++) ind.push(T, T + 1 + (i + 1) % N, T + 1 + i);
    const dos = ind.length; for (let i = 0; i < N; i++) ind.push(T + N + 1, T + N + 2 + i, T + N + 2 + (i + 1) % N);
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(total * 3), 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(total * 3), 3));
    g.setIndex(ind); g.addGroup(0, dos, 0); g.addGroup(dos, ind.length - dos, 1);
    const m = new THREE.Mesh(g, mats); m.castShadow = true; m.frustumCulled = false;
    m.tailler = (l, h, r) => {
      const P = g.attributes.position, M = g.attributes.normal;
      const point = (n, i, dedans, z, nx, ny, nz) => { const q = quart(i), sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1, c = Math.cos(ang(i)), s = Math.sin(ang(i)); P.setXYZ(n, sx * (l / 2 - r) + c * (r - dedans), sy * (h / 2 - r) + s * (r - dedans), z); M.setXYZ(n, nx * c, nx * s, nz); };
      anneaux.forEach(([s, t], a) => { for (let i = 0; i < N; i++) point(a * N + i, i, b * (1 - Math.cos(t)), s * (e / 2 - b + b * Math.sin(t)), Math.cos(t), 0, s * Math.sin(t)); });
      for (const [d, s] of [[T, -1], [T + N + 1, 1]]) { P.setXYZ(d, 0, 0, s * e / 2); M.setXYZ(d, 0, 0, s); for (let i = 0; i < N; i++) point(d + 1 + i, i, b, s * e / 2, 0, 0, s); }
      P.needsUpdate = M.needsUpdate = true;
    };
    m.tailler(l, h, r); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1500);
    return m;
  }

  // ---------- L'appareil ----------
  const metal = new THREE.MeshStandardMaterial({ color: "#b9b2a8", roughness: 0.42, metalness: 0.35 }), verre = new THREE.MeshStandardMaterial({ color: "#1b1917", roughness: 0.5 });
  const corps = boite(330, 600, 20, 34, 7, [metal, verre]); corps.position.z = -11.5; monde.add(corps);
  const clavier = new THREE.Group(), touches = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#2b2826", roughness: 0.7 }), 65), pave = new THREE.Mesh(new THREE.PlaneGeometry(250, 130), new THREE.MeshStandardMaterial({ color: "#a59e94", roughness: 0.6 }));
  const socle = boite(984, 400, 18, 26, 6, [metal, metal]); socle.position.set(0, -200, -9); socle.receiveShadow = true;
  { const m = new THREE.Matrix4(); for (let i = 0; i < 65; i++) { const r = Math.floor(i / 13), c = i % 13; m.makeScale(58, 34, 6).setPosition((c - 6) * 66, -48 - r * 42, 2); touches.setMatrixAt(i, m); } }
  pave.position.set(0, -318, 0.6); clavier.add(socle, touches, pave); clavier.rotation.x = -1.32; monde.add(clavier);

  const u = { uAngle: { value: 0 }, uLarg: { value: 300 }, uDos: { value: 0 }, uDir: { value: 1 }, uFondu: { value: 1 }, uT: { value: 1 }, uVol: { value: 150 }, uRelief: { value: 4.2 }, uSurvol: { value: 0 }, uSouris: { value: new THREE.Vector2(9999, 0) },
    uAtlas: { value: null }, uEncre: { value: new THREE.Color() }, uTranche: { value: new THREE.Color() }, uFond: { value: new THREE.Color() }, uOmbre: { value: 0.34 }, uTailleE: { value: new THREE.Vector2(330, 600) }, uRayon: { value: 24 }, uOnde: { value: 2 }, uDuo: { value: 0 } };
  const ecranMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `uniform vec2 uTailleE; varying vec2 vP; void main() { vP = position.xy * uTailleE; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0., 1.); }`,
    fragmentShader: `uniform vec2 uTailleE; uniform vec3 uFond, uTranche; uniform float uRayon, uOnde, uAngle, uLarg, uDos, uDuo; varying vec2 vP;
      void main() { vec2 q = abs(vP) - uTailleE * .5 + uRayon; if (length(max(q, 0.)) > uRayon) discard;
        vec3 c = uFond; float d = max(abs(vP.x) * 1.35, abs(vP.y)) - uOnde * 620.;
        c = mix(c, uTranche, exp(-d * d / 900.) * (1. - smoothstep(.3, 1., uOnde)) * .75);
        c *= 1. - .3 * sin(uAngle) * exp(-abs(vP.x - uDos) / (.55 * uLarg));
        c *= 1. - uDuo * .1 * exp(-abs(vP.x) / 9.);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }` }));
  ecranMesh.frustumCulled = false; monde.add(ecranMesh);
  const feuille = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 48, 1).translate(0.5, 0, 0), new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide,
    vertexShader: `uniform vec2 uTailleE; varying float vCap; ${PLI} void main() { vec3 q = plier(vec2(uDos + uDir * position.x * uLarg, position.y * uTailleE.y), 0., 1., vCap); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); }`,
    fragmentShader: `uniform vec3 uFond, uEncre; varying float vCap; ${GRAIN} void main() { if (grain() > uFondu) discard; float o = 1. - abs(cos(vCap)); gl_FragColor = vec4(mix(uFond, uEncre, .03 + .16 * o), 1.);
      #include <colorspace_fragment>
    }` }));
  feuille.frustumCulled = false; feuille.visible = false; monde.add(feuille);

  // Cadre « déposez ici », dessiné sur l'écran vide.
  const cadre = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); cadre.position.z = 1; monde.add(cadre);
  function dessinerCadre() {
    const { l, h } = ECRANS.telephone, c = toile(l * 2, h * 2), x = c.getContext("2d"), m = 28; x.scale(2, 2);
    const t = THEMES[reglages.theme]; x.strokeStyle = x.fillStyle = t.encre; x.lineWidth = 2.5; x.setLineDash([11, 9]); x.beginPath(); x.roundRect(m, m, l - 2 * m, h - 2 * m, 16); x.stroke(); x.setLineDash([]);
    x.textAlign = "center"; x.font = `700 25px ${POLICES.accessible}`; x.fillText("Déposez le livre ici", l / 2, h / 2 + 46);
    x.font = `400 18px ${POLICES.accessible}`; x.fillText("Il reste sur l’appareil.", l / 2, h / 2 + 76);
    x.lineWidth = 4; x.lineCap = x.lineJoin = "round"; x.beginPath(); x.moveTo(l / 2, h / 2 - 62); x.lineTo(l / 2, h / 2 - 8); x.moveTo(l / 2 - 20, h / 2 - 28); x.lineTo(l / 2, h / 2 - 8); x.lineTo(l / 2 + 20, h / 2 - 28); x.stroke();
    cadre.material.map?.dispose(); cadre.material.map = new THREE.CanvasTexture(c); cadre.material.map.colorSpace = THREE.SRGBColorSpace; cadre.material.map.anisotropy = 8; cadre.material.needsUpdate = true;
  }

  // ---------- Le livre fermé, avec sa vraie reliure ----------
  const plan = new THREE.Plane(), coupe = [plan], livre3 = new THREE.Group(), std = (c, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r, clippingPlanes: coupe });
  const toileM = std("#b3170f"), papierM = std("#efe4cb", 0.95), papier2M = std("#d9caa8", 0.95);
  const { l: LL, h: LH, e: LE } = LIVRE, plat = () => boite(LL, LH, 7, 6, 2.5, [toileM, toileM]), dessus = plat(), dessous = plat(), dos = boite(LE, LH, 9, 4, 2.5, [toileM, toileM]);
  dessus.position.z = LE / 2 - 3.5; dessous.position.z = -LE / 2 + 3.5; dos.rotation.y = -Math.PI / 2; dos.position.x = -LL / 2 + 4; livre3.add(dessus, dessous, dos);
  for (let i = 0; i < 13; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(LL - 14 - (i % 2) * 2, LH - 14 - (i % 2) * 2, (LE - 14) / 13), i % 2 ? papier2M : papierM); p.position.set(-2, 0, (i - 6) * (LE - 14) / 13); p.castShadow = true; livre3.add(p); }
  const titreM = new THREE.MeshStandardMaterial({ roughness: 0.62, clippingPlanes: coupe }), titreP = new THREE.Mesh(new THREE.PlaneGeometry(LL - 3, LH - 3), titreM); titreP.position.z = LE / 2 + 0.6; livre3.add(titreP); monde.add(livre3);
  const images = new THREE.TextureLoader();
  function habiller(t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = rendu.capabilities.getMaxAnisotropy(); titreM.map?.dispose(); titreM.map = t; titreM.needsUpdate = true; reveiller(); }
  async function relier() {
    const pour = livre; toileM.color.set(livre.toile);
    if (livre.image) { const t = await images.loadAsync(livre.image).catch(() => null); if (t && pour === livre) return habiller(t); if (pour !== livre) return; }
    // Pas de photo de la reliure : une toile unie et le titre, rien d'inventé de plus.
    const c = toile(548, 750), x = c.getContext("2d"), L = 548, or = "#f0d9a4", fam = vertical(livre) ? POLICE_CJC : POLICES.livre; x.fillStyle = livre.toile; x.fillRect(0, 0, L, 750);
    x.strokeStyle = x.fillStyle = or; x.lineWidth = 3; x.strokeRect(26, 26, L - 52, 698); x.textAlign = "center"; x.direction = livre.sens; x.font = `400 32px ${fam}`; x.fillText(livre.auteur, L / 2, 110, L - 100);
    let T = 68; const lignes = () => { x.font = `700 ${T}px ${fam}`; const r = [""]; for (const m of livre.titre.split(" ")) { const e = (r[r.length - 1] + " " + m).trim(); if (x.measureText(e).width > L - 110 && r[r.length - 1]) r.push(m); else r[r.length - 1] = e; } return r; };
    let r = lignes(); while (T > 24 && (r.length > 5 || r.some((t) => x.measureText(t).width > L - 100))) { T -= 4; r = lignes(); }
    r.forEach((t, i) => x.fillText(t, L / 2, 390 + (i - (r.length - 1) / 2) * T * 1.2)); habiller(new THREE.CanvasTexture(c));
  }

  // ---------- Marque-page ----------
  const ruban = new THREE.Mesh(new THREE.PlaneGeometry(30, 1, 2, 24), new THREE.MeshStandardMaterial({ color: "#d3281b", roughness: 0.55, side: THREE.DoubleSide })); ruban.castShadow = true; ruban.visible = false; ruban.frustumCulled = false; monde.add(ruban);
  { const P = ruban.geometry.attributes.position; for (let i = 0; i < P.count; i++) { const k = 0.5 - P.getY(i), s = k * 175; let y, z;
      if (s < 40) { y = -30 + s; z = -26; } else if (s < 80) { const a = (s - 40) / 40 * Math.PI; y = 10 + Math.sin(a) * 15; z = -8 - Math.cos(a) * 18; } else { y = 10 - (s - 80); z = 10 - Math.min(1, (s - 80) / 60) * 5; }
      if (k > 0.99 && Math.abs(P.getX(i)) < 1) y += 15; P.setY(i, y); P.setZ(i, z); } ruban.geometry.computeVertexNormals(); }
  const rub = { k: 0 };

  // ---------- Les mots ----------
  const geo = new THREE.InstancedBufferGeometry(), MAX = 3600, tab = {};
  { const p = [], ind = []; for (let c = 0; c < COUCHES; c++) for (let i = 0; i <= SEGMENTS; i++) { const n = p.length / 3; p.push(i / SEGMENTS - 0.5, -0.5, c / (COUCHES - 1), i / SEGMENTS - 0.5, 0.5, c / (COUCHES - 1)); if (i < SEGMENTS) ind.push(n, n + 2, n + 3, n, n + 3, n + 1); }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ind); }
  const geoO = new THREE.InstancedBufferGeometry(); { const p = geo.attributes.position.array.slice(0, (SEGMENTS + 1) * 6); geoO.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); geoO.setIndex([...geo.index.array.slice(0, SEGMENTS * 6)]); }
  for (const [n, t] of [["aDe", 4], ["aVers", 3], ["aCase", 4], ["aBoite", 2], ["aFeuille", 1]]) { tab[n] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * t), t).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, tab[n]); geoO.setAttribute(n, tab[n]); }
  const motsM = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: MOT_V, fragmentShader: MOT_F, alphaToCoverage: true }));
  const ombreM = new THREE.Mesh(geoO, new THREE.ShaderMaterial({ uniforms: u, vertexShader: MOT_V, fragmentShader: MOT_F, defines: { OMBRE: 1 }, transparent: true, depthWrite: false }));
  motsM.frustumCulled = ombreM.frustumCulled = false; ombreM.renderOrder = 1; monde.add(motsM, ombreM);

  // ---------- La gravure de Doré, mise en relief ----------
  const ug = { ...u, uImage: { value: null }, uProf: { value: null }, uPose: { value: new THREE.Vector4(0, 0, 0, 1) }, uFeuille: { value: 0 }, uCreux: { value: 0 }, uLampe: { value: new THREE.Vector2() }, uLueur: { value: 0 }, uNuit: { value: 1 } };
  const gravure = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.05, 170, 210), new THREE.ShaderMaterial({ uniforms: ug,
    vertexShader: `uniform sampler2D uProf; uniform vec4 uPose; uniform float uFeuille, uCreux; varying vec2 vI; ${PLI}
      void main() { vI = position.xy + .5; vec2 b = smoothstep(vec2(0.), vec2(.05), vI) * smoothstep(vec2(0.), vec2(.05), 1. - vI);
        float z = texture2D(uProf, clamp(vI, 0., 1.)).r * b.x * b.y * uCreux + .9; vec2 p = uPose.xy + position.xy * vec2(uPose.z * ${RATIO.toFixed(4)}, uPose.z);
        float cap; vec3 q = abs(uFeuille) > .5 ? plier(p, z, uFeuille, cap) : vec3(p, z + uPose.w); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); }`,
    fragmentShader: `uniform sampler2D uImage, uProf; uniform vec2 uLampe; uniform float uLueur, uFeuille, uNuit; varying vec2 vI; ${GRAIN}
      void main() { if (abs(uFeuille) > .5 && grain() > uFondu) discard; vec3 papier = vec3(.93, .87, .75);
        vec2 e = step(vec2(0.), vI) * step(vI, vec2(1.)); float g = mix(1., smoothstep(.04, .9, texture2D(uImage, vI, -.7).r), e.x * e.y); vec3 c = mix(vec3(.012, .01, .008), papier, g);
        float d = 2. / 320.; vec2 n = vec2(texture2D(uProf, vI - vec2(d, 0.)).r - texture2D(uProf, vI + vec2(d, 0.)).r, texture2D(uProf, vI - vec2(0., d)).r - texture2D(uProf, vI + vec2(0., d)).r);
        vec2 v = uLampe - vI; float l = length(v * vec2(${RATIO.toFixed(4)}, 1.)); float lum = .62 + .95 * exp(-l * l * 5.) + 3.2 * dot(n, normalize(v + 1e-4)) * exp(-l * 1.6);
        gl_FragColor = vec4(c * mix(1., clamp(lum, .28, 1.8), uLueur) * uNuit, 1.);
        #include <colorspace_fragment>
      }` })); gravure.frustumCulled = false; gravure.visible = false; monde.add(gravure);
  for (const [n, f] of [["uImage", "images/chaperon.webp"], ["uProf", "images/profondeur.webp"]]) images.load(f, (t) => { t.anisotropy = 8; ug[n].value = t; reveiller(); });

  // ---------- État ----------
  let livre, mots = [], cases = [], mises = {}, places = [], grav = null, rangImage = -1, mesures = new Map();
  const reglages = { taille: 100, interligne: 0, theme: "clair", police: "livre" };
  let ecran = "telephone", cle = "", page = 0, pos = 0, marques = [], p = 0, trajet = null, tour = null; const jeu = { q: 1 }, tire = { x: 0, y: 0, r: 0 }, app = { l: 330, h: 600, r: 36, c: 0 };
  const lin = (v, a, b) => borne((v - a) / (b - a), 0, 1);
  const deposeK = () => Math.min(lin(p, 0.12, 1), jeu.q), zoomK = () => rangImage < 0 || deposeK() < 1 ? 0 : doux(lin(p, 3.9, 4.9));
  const pose = () => deposeK() >= 1 && !cle.includes("→") && zoomK() === 0;
  const miseDe = (e) => mises[e] ||= composer(mots, livre, e, reglages, (m) => mesures.get(m), RATIO);
  const mise = () => miseDe(ecran);

  function graver() { // un seul dessin par mot différent, partagé par toutes ses apparitions
    const debout = vertical(livre), fam = /^(ja|zh|ko)/.test(livre.langue) ? POLICE_CJC : POLICES[reglages.police], nom = (m) => (m.titre ? "T" : "t") + m.t, uniques = new Map(mots.filter((m) => !m.image).map((m) => [nom(m), m]));
    let F = 46, l = 2048, h = 2048, boites; const c = toile(l, h), x = c.getContext("2d");
    const ranger = () => { boites = new Map(); let px = 0, py = 0; const H = Math.ceil(F * 1.8); for (const [k, m] of uniques) { x.font = `${m.titre ? 700 : 400} ${F}px ${fam}`; const w = x.measureText(m.t).width, L = Math.min(l, Math.ceil(w + F * 0.4)); if (px + L > l) { px = 0; py += H; } boites.set(k, { px, py, L, H, w }); px += L; } return py + H <= h; };
    while (!ranger() && F > 14) { if (l < 4096) { l = 4096; if (uniques.size > 900) h = 4096; } else F -= 3; }
    c.width = l; c.height = h; x.fillStyle = "#fff"; x.direction = livre.sens; x.textAlign = "center"; x.textBaseline = debout ? "middle" : "alphabetic";
    for (const [k, m] of uniques) { const b = boites.get(k); x.font = `${m.titre ? 700 : 400} ${F}px ${fam}`; x.save(); x.translate(b.px + b.L / 2, b.py + b.H * (debout ? 0.5 : 0.64));
      if (debout && COUCHES_DE_COTE.has(m.t)) x.rotate(Math.PI / 2); if (debout && PETITS.has(m.t)) x.translate(F * 0.6, -F * 0.6); x.fillText(m.t, 0, 0); x.restore(); }
    u.uAtlas.value?.dispose(); const t = new THREE.CanvasTexture(c); t.anisotropy = rendu.capabilities.getMaxAnisotropy(); t.minFilter = THREE.LinearMipmapLinearFilter; u.uAtlas.value = t;
    cases = mots.map((m) => { const b = boites.get(nom(m)); return b ? { uv: [b.px / l, 1 - (b.py + b.H) / h, (b.px + b.L) / l, 1 - b.py / h], boite: [b.L / F, b.H / F], w: b.w / F } : { w: 0 }; });
    mesures = new Map(mots.map((m, i) => [m, cases[i].w])); mises = {};
  }
  function remplir(liste) {
    grav = liste.find((e) => e.i === rangImage) || null; liste = liste.filter((e) => e.i !== rangImage).slice(0, MAX);
    const { aDe, aVers, aCase, aBoite, aFeuille } = tab;
    liste.forEach((e, j) => { const c = cases[e.i]; aDe.setXYZW(j, e.x0, e.y0, e.s0, e.d || 0); aVers.setXYZ(j, e.x1, e.y1, e.s1); aCase.setXYZW(j, ...c.uv); aBoite.setXY(j, ...c.boite); aFeuille.setX(j, e.f || 0); });
    for (const a of Object.values(tab)) a.needsUpdate = true; geo.instanceCount = geoO.instanceCount = liste.length; places = grav ? [...liste, grav] : liste; motsM.visible = ombreM.visible = liste.length > 0;
  }
  const pagesVues = (m, n) => m.duo ? [n - n % 2, n - n % 2 + 1] : [n];
  const pageSur = (m) => { const n = pageDe(pos, m.pages); return m.duo ? n - n % 2 : n; };
  const surPages = (m, ps, f = 0) => m.places.flatMap((e, i) => ps.includes(e.page) ? [{ i, x0: e.x, y0: e.y, s0: e.taille, x1: e.x, y1: e.y, s1: e.taille, f }] : []);
  const avance = (e) => doux(borne(u.uT.value * 1.6 - (e.d || 0) * 0.6, 0, 1));
  const actuelles = () => new Map(places.map((e) => { const k = avance(e); return [e.i, { x: e.x0 + (e.x1 - e.x0) * k, y: e.y0 + (e.y1 - e.y0) * k, s: e.s0 + (e.s1 - e.s0) * k }]; }));
  function trajets(avant, m, duLivre) { // de la place d'avant à la place d'après, mot par mot
    const vues = surPages(m, pagesVues(m, pageSur(m))), liste = [], neufs = new Set(vues.map((e) => e.i)), premier = vues[0]?.i ?? 0;
    for (const e of vues) { const a = avant.get(e.i); e.d = borne(0.5 + (e.x1 * m.dir - e.y1) / (m.l + m.h), 0, 1);
      Object.assign(e, a ? { x0: a.x, y0: a.y, s0: a.s } : duLivre ? { x0: (alea(e.i) - 0.5) * LL, y0: (alea(e.i + 999) - 0.5) * LH, s0: 0 } : { x0: e.x1 + m.dir * m.l * 0.35, y0: e.y1 - 60, s0: 0 }); liste.push(e); }
    for (const [i, a] of avant) if (!neufs.has(i)) liste.push({ i, x0: a.x, y0: a.y, s0: a.s, x1: a.x + (i < premier ? -1 : 1) * m.dir * 160, y1: a.y - 40, s1: 0, d: alea(i) * 0.5 });
    return liste;
  }
  const calmer = () => { u.uT.value = 1; feuille.visible = false; u.uAngle.value = 0; u.uFondu.value = 1; };
  function poser() { calmer(); remplir(surPages(mise(), pagesVues(mise(), page))); }

  /** Tout découle de p, l'avancée du défilement, en hauteurs d'écran. */
  function suivre() {
    const d = deposeK(); let a = "telephone", b = a, f = 0;
    if (p >= 1.5) { b = "tablette"; f = lin(p, 1.5, 2.1); if (f === 1) a = b; } if (p >= 2.6) { a = "tablette"; b = "ordinateur"; f = lin(p, 2.6, 3.3); if (f === 1) a = b; }
    const g = doux(f), A = ECRANS[a], B = ECRANS[b], v = { l: A.l + (B.l - A.l) * g, h: A.h + (B.h - A.h) * g, r: RAYONS[a] + (RAYONS[b] - RAYONS[a]) * g, c: (a === "ordinateur" ? 1 : b === "ordinateur" ? g : 0) };
    if (v.l !== app.l || v.h !== app.h || v.c !== app.c) { Object.assign(app, v); majApp(); }
    const proche = f > 0.5 ? b : a; let n;
    if (d < 1) n = "livre→" + proche; else if (f > 0 && f < 1) n = a + "→" + b; else n = b === a || f === 0 ? a : b;
    if (n !== cle) {
      if (tour) conclure(true); trajet?.oter(); trajet = null; const avant = cle; cle = n; if (orbite.x || orbite.y) versement("orb", orbite, { x: 0, y: 0 }, 600); ecran = proche; page = pageSur(mise()); calmer();
      if (d < 1) { u.uVol.value = 250; remplir(trajets(new Map(), mise(), true)); if (!avant.startsWith("livre")) marquesDites = ""; }
      else if (n.includes("→")) { u.uVol.value = 150; const m = miseDe(a); remplir(trajets(new Map(surPages(m, pagesVues(m, pageSur(m))).map((e) => [e.i, { x: e.x1, y: e.y1, s: e.s1 }])), miseDe(b))); }
      else poser();
    } else if (n.includes("→") && proche !== ecran) { ecran = proche; page = pageSur(mise()); }
    if (d < 1) u.uT.value = lin(d, 0.55, 1); else if (cle.includes("→")) u.uT.value = f;
    u.uDuo.value = mise().duo ? 1 : 0; u.uOnde.value = d > 0.5 && d < 1 ? lin(d, 0.5, 1) : 2;
    cadre.visible = d < 0.55; cadre.material.opacity = 1 - lin(d, 0.32, 0.55); cadre.scale.set(app.l, app.h, 1);
    livre3.visible = d < 0.8; if (livre3.visible) { const o = placeLivre(), k = doux(lin(d, 0, 0.4)), t = lin(d, 0.4, 0.78), m = (x, y) => x + (y - x) * k; livre3.position.set(m(o.x, 0) + tire.x, m(o.y, 0) + tire.y, m(o.z, 190) - t * t * 262); livre3.rotation.set(m(o.rx, 0), m(o.ry, 0) + tire.r, m(o.rz, 0)); livre3.scale.setScalar(m(o.e, 1)); }
    const z = zoomK();
    gravure.visible = !!(grav && ug.uImage.value && ug.uProf.value) || z > 0; ug.uLueur.value = z; corps.position.z = -11.5 - z * 60;
    if (gravure.visible) { const e = grav, k = e ? avance(e) : 0, x = e ? e.x0 + (e.x1 - e.x0) * k : 0, y = e ? e.y0 + (e.y1 - e.y0) * k : 0, s = e ? e.s0 + (e.s1 - e.s0) * k : 1, H = 640; ug.uFeuille.value = z ? 0 : e?.f || 0; ug.uCreux.value = s * 0.045 + z * 105; ug.uPose.value.set(x * (1 - z), y * (1 - z), s + (H - s) * z, Math.sin(k * Math.PI) * 90 * (e && (e.x0 !== e.x1 || e.s0 !== e.s1) ? 1 : 0) + z * 150); }
    majRuban(); cadrer(d, a, b, g, z); dire();
  }
  let marquesDites = "";

  function refaire(change) { // un réglage a changé : les mots vont à leur nouvelle place
    if (tour) conclure(true); trajet?.oter(); trajet = null; const avant = actuelles(); if (change) change(); mises = {}; page = pageSur(mise());
    if (!pose() && !(deposeK() >= 1 && !cle.includes("→"))) { cle = ""; return reveiller(); }
    remplir(trajets(avant, mise())); u.uT.value = 0; u.uVol.value = 130; trajet = animer(1050, (k) => { u.uT.value = k; }, () => { trajet = null; poser(); }, (k) => k); reveiller();
  }

  // ---------- Tourner ----------
  function preparer(but) {
    const m = mise(); if (!pose() || tour || but < 0 || but >= m.pages || but === page) return false;
    trajet?.finir(); const avance = but > page, bas = Math.min(page, but), haut = Math.max(page, but);
    u.uDir.value = m.dir; u.uDos.value = m.duo ? 0 : -m.dir * m.l / 2; u.uLarg.value = m.duo ? m.l / 2 : m.l;
    remplir(m.duo ? [...surPages(m, [bas, haut + 1]), ...surPages(m, [bas + 1], 1), ...surPages(m, [haut], -1)] : [...surPages(m, [haut]), ...surPages(m, [bas], 1)]);
    feuille.visible = true; tour = { but, avance, t: 0 }; incliner(0); return true;
  }
  function incliner(t) { tour.t = t; const k = tour.avance ? t : 1 - t; u.uAngle.value = Math.PI * k; u.uFondu.value = mise().duo ? 1 : 1 - THREE.MathUtils.smoothstep(k, 0.5, 0.92); }
  function conclure(oui) { const b = tour.but; uns.get("tour")?.oter(); tour = null; if (oui) { page = b; pos = position(page, mise().pages); } poser(); }
  function lacher(oui, ms = 850) { const o = { t: tour.t }; versement("tour", o, { t: oui ? 1 : 0 }, ms * Math.max(0.35, oui ? 1 - o.t : o.t), () => tour && incliner(o.t), () => tour && conclure(oui), sortie); }
  const saut = () => (mise().duo ? 2 : 1);
  function aller(but) { if (tour) conclure(true); if (preparer(but)) lacher(true); }

  let rubanLa = false;
  function majRuban() {
    const m = mise(), la = deposeK() >= 1 && !tour && zoomK() < 0.3 && marques.some((x) => pagesVues(m, page).includes(pageDe(x, m.pages)));
    if (la !== rubanLa) { rubanLa = la; if (la) ruban.visible = true; versement("ruban", rub, { k: la ? 1 : 0 }, la ? 750 : 260, null, () => { ruban.visible = rubanLa; }, la ? sortie : doux); }
    if (ruban.visible) { ruban.position.set(m.dir * (app.l / 2 - 44), app.h / 2 + (1 - rub.k) * 260, (1 - rub.k) * 120); ruban.scale.setScalar(Math.max(0.001, Math.min(1, rub.k * 1.6))); }
  }

  // ---------- Vue ----------
  const vue = { l: 700, h: 760, x: 0, y: 0 }, angle = { x: 0.1, y: 0.3 }; let large = true;
  const RAYONS = { telephone: 36, tablette: 30, ordinateur: 18 };
  const placeLivre = () => large ? { x: -(app.l / 2 + LL / 2 + 78), y: -20, z: 110, rx: 0.02, ry: 0.32, rz: 0.04, e: 1.12 } : { x: -app.l / 2 + 62, y: -app.h / 2 + 118, z: 200, rx: -0.05, ry: 0.24, rz: 0.06, e: 0.86 };
  // Ce que la caméra doit contenir (l, h) et le point visé, pour chaque étape.
  const vueDe = (e) => { const { l, h } = ECRANS[e], pc = e === "ordinateur"; return large ? { l: l * 1.12 + 660, h: h + (pc ? 420 : 250), x: -235, y: pc ? -135 : -78, ax: pc ? 0.17 : 0.09, ay: pc ? -0.16 : -0.3 } : { l: l * 1.1 + 60, h: (h + (pc ? 260 : 60)) * 1.56, x: 0, y: (pc ? -40 : 0) + h * 0.12, ax: pc ? 0.2 : 0.08, ay: -0.2 }; };
  function cadrer(d, a, b, g, z) {
    const m = (A, B, k) => { const r = {}; for (const n in A) r[n] = A[n] + (B[n] - A[n]) * k; return r; };
    let v = m(vueDe(a), vueDe(b), g); const ferme = large ? { l: 1000, h: 1000, x: -190, y: 118, ax: 0.07, ay: -0.24 } : { l: 450, h: 1090, x: -34, y: 118, ax: 0.05, ay: -0.2 }; if (d < 1) v = m(ferme, v, doux(d));
    if (z > 0) v = m(v, { l: large ? 1050 : 620, h: large ? 900 : 1260, x: large ? -300 : 0, y: large ? -62 : 90, ax: 0.05, ay: 0.42 - lin(p, 4.6, 5.7) * 0.95 }, z);
    Object.assign(vue, v); angle.x = v.ax; angle.y = v.ay;
  }
  function majApp() { const { l, h, r, c } = app; corps.tailler(l + 24, h + 24, r); u.uTailleE.value.set(l, h); u.uRayon.value = Math.max(4, r - 12); clavier.visible = c > 0.01; clavier.position.set(0, -h / 2 - 12, -6); clavier.scale.set((l + 24) / 984, Math.max(0.001, c), 1); }
  function image(t) {
    demande = 0; let encore = false;
    for (const a of [...cours]) { a.debut ||= t; const k = a.ms ? Math.min(1, (t - a.debut) / a.ms) : 1; a.maj(a.courbe(k)); if (k >= 1 && cours.delete(a)) a.fin?.(); }
    if (livre) suivre();
    const glisse = (o, n, v, f) => { const d = v - o[n]; if (Math.abs(d) > f) { o[n] += d * 0.16; encore = true; } else o[n] = v; };
    glisse(u.uSurvol, "value", survol && pose() && !tour ? 1 : 0, 0.004); glisse(u.uSouris.value, "x", souris.x, 0.3); glisse(u.uSouris.value, "y", souris.y, 0.3); glisse(penche, "x", but.x, 0.0006); glisse(penche, "y", but.y, 0.0006);
    ug.uLampe.value.set(0.62 + penche.y * 5 + orbite.y * 0.4, 0.62 - penche.x * 8 - orbite.x * 0.4);
    monde.rotation.set(angle.x + penche.x + orbite.x, angle.y + penche.y + orbite.y, 0); monde.updateMatrixWorld(true);
    plan.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(monde.matrixWorld), new THREE.Vector3(0, 0, 0.5).applyMatrix4(monde.matrixWorld));
    const tan = Math.tan(FOCALE * Math.PI / 360), D = Math.max(vue.h / 2 / tan, vue.l / 2 / tan / camera.aspect);
    camera.position.set(vue.x, vue.y + D * 0.07, D); camera.lookAt(vue.x, vue.y, 0); sol.position.y = -app.h / 2 - 48 - app.c * 95;
    rendu.render(scene, camera);
    if (cours.size || encore || prise) reveiller();
  }

  // ---------- Gestes ----------
  const rayon = new THREE.Raycaster(), souris = new THREE.Vector2(9999, 0), but = { x: 0, y: 0 }, penche = { x: 0, y: 0 }, orbite = { x: 0, y: 0 }; let survol = false, prise = null;
  function viser(e, z = 0) { const c = rendu.domElement.getBoundingClientRect(), n = new THREE.Vector2((e.clientX - c.left) / c.width * 2 - 1, 1 - (e.clientY - c.top) / c.height * 2); rayon.setFromCamera(n, camera);
    const r = rayon.ray.clone().applyMatrix4(monde.matrixWorld.clone().invert()), k = (z - r.origin.z) / r.direction.z; return { n, p: r.at(k, new THREE.Vector3()) }; }
  const dansEcran = (q) => Math.abs(q.x) < app.l / 2 && Math.abs(q.y) < app.h / 2, toucheLivre = () => deposeK() < 0.2 && livre3.visible && rayon.intersectObject(livre3, true).length > 0;
  const surImage = (q) => { const g = ug.uPose.value; return gravure.visible && Math.abs(q.x - g.x) < g.z * RATIO / 2 && Math.abs(q.y - g.y) < g.z / 2; };
  const el = rendu.domElement;
  el.addEventListener("pointerdown", (e) => {
    if (e.button) return; const { p: q } = viser(e); let mode = "orbite"; if (toucheLivre()) mode = "livre"; else if (pose() && dansEcran(q)) mode = "page";
    prise = { mode, id: e.pointerId, x: e.clientX, y: e.clientY, p: q, ox: orbite.x, oy: orbite.y, t: performance.now(), loin: false, z: livre3.position.z, tx: tire.x, ty: tire.y }; if (mode === "livre") { uns.get("tire")?.oter(); prise.q = viser(e, prise.z).p; }
    el.setPointerCapture(e.pointerId); el.style.cursor = "grabbing"; reveiller();
  });
  el.addEventListener("pointermove", (e) => {
    const { n, p: q } = viser(e); if (e.pointerType === "mouse") { but.x = calme() ? 0 : -n.y * 0.05; but.y = calme() ? 0 : n.x * 0.09; } survol = dansEcran(q); if (survol) { if (u.uSurvol.value < 0.02) u.uSouris.value.set(q.x, q.y); souris.set(q.x, q.y); } reveiller();
    if (!prise) { el.style.cursor = toucheLivre() ? "grab" : pose() && surImage(q) ? "zoom-in" : pose() && survol ? "ew-resize" : "grab"; return; }
    const dx = e.clientX - prise.x, dy = e.clientY - prise.y; if (Math.hypot(dx, dy) > 6) prise.loin = true;
    if (prise.mode === "livre") { const v = viser(e, prise.z).p; tire.x = prise.tx + v.x - prise.q.x; tire.y = prise.ty + v.y - prise.q.y; }
    else if (prise.mode === "orbite") { orbite.y = borne(prise.oy + dx * 0.006, -0.9, 0.9); orbite.x = borne(prise.ox + dy * 0.004, -0.4, 0.5); }
    else if (prise.loin) { const m = mise(), d = (q.x - prise.p.x) * -m.dir; if (!tour && Math.abs(d) > 8) { prise.tire = preparer(page + Math.sign(d) * saut()); prise.s = Math.sign(d); if (!prise.tire) prise.mode = "rien"; } if (tour && prise.tire) incliner(borne(d * prise.s / (u.uLarg.value * (m.duo ? 1.7 : 1)), 0, 1)); }
  });
  function finGeste(e) {
    if (!prise || e.pointerId !== prise.id) return; const g = prise; prise = null; el.style.cursor = ""; if (e.pointerType !== "mouse") survol = false;
    if (g.mode === "livre") { const la = Math.abs(livre3.position.x) < app.l / 2 + 80 && Math.abs(livre3.position.y) < app.h / 2 + 90; versement("tire", tire, { x: 0, y: 0, r: 0 }, 900, null, null, sortie); if (e.type !== "pointercancel" && (!g.loin || la)) surGeste("deposer"); }
    else if (g.tire && tour) lacher(e.type !== "pointercancel" && (tour.t > 0.28 || tour.t > 0.06 && performance.now() - g.t < 350));
    else if (g.mode === "page" && !g.loin && e.type !== "pointercancel") { const c = g.p.x / app.l + 0.5; if (surImage(g.p)) surGeste("image"); else if (c < COTE || c > 1 - COTE) aller(page + (c < COTE ? -1 : 1) * mise().dir * saut()); }
    reveiller();
  }
  el.addEventListener("pointerup", finGeste); el.addEventListener("pointercancel", finGeste);
  el.addEventListener("pointerleave", () => { survol = false; but.x = but.y = 0; reveiller(); });

  function dire() {
    const m = mise(), pret = deposeK() >= 1, vues = pret ? pagesVues(m, page).filter((n) => n < m.pages) : [];
    const e = { pret, pose: pose() && !tour, ecran, pages: m.pages, vues, dir: m.dir, image: rangImage >= 0, mots: m.places.filter((x, i) => i !== rangImage && vues.includes(x.page)).length, marques: marques.map((x) => pageDe(x, m.pages)) }, t = JSON.stringify(e);
    if (t !== marquesDites) { marquesDites = t; surEtat(e); }
  }
  function teindre(ms = 600) {
    const t = THEMES[reglages.theme], de = [u.uFond, u.uEncre, u.uTranche].map((c) => c.value.clone()), clair = /sombre|noir/.test(reglages.theme), vers = [new THREE.Color(t.fond), new THREE.Color(t.encre), new THREE.Color(clair ? "#e0664d" : "#c4261a")];
    uns.get("teinte")?.oter(); uns.set("teinte", animer(ms, (k) => [u.uFond, u.uEncre, u.uTranche].forEach((c, i) => c.value.lerpColors(de[i], vers[i], k)))); u.uOmbre.value = clair ? 0.7 : 0.34; ug.uNuit.value = clair ? 0.92 : 1; dessinerCadre();
  }
  function changerLivre(l) { livre = l; mots = decouper(l); rangImage = mots.findIndex((m) => m.image); pos = 0; page = 0; marques = []; graver(); relier(); teindre(); cle = ""; places = []; grav = null; }

  const api = {
    reglages, avancer(v) { p = calme() ? [0, 1.25, 2.35, 3.6, 5.2].reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a) : v; reveiller(); },
    // Changer de livre : l'écran rend le premier, puis reçoit le second.
    livre(l) { const sortir = deposeK() > 0; versement("jeu", jeu, { q: 0 }, sortir ? 900 : 1, null, () => { changerLivre(l); versement("jeu", jeu, { q: 1 }, 2000, null, null, (k) => k); }, (k) => k); },
    regler(r) { Object.assign(reglages, r); if (r.theme) teindre(); if (r.police) refaire(graver); else if (r.taille || r.interligne !== undefined) refaire(); },
    tourner(sens) { aller(page + sens * saut()); }, get pose() { return pose(); },
    allerA(n) { aller(mise().duo ? n - n % 2 : n); },
    marquer() { const m = mise(), i = marques.findIndex((x) => pagesVues(m, page).includes(pageDe(x, m.pages))); if (i >= 0) marques.splice(i, 1); else if (marques.length < 3) marques.push(position(page, m.pages)); reveiller(); },
    pivoter(x, y) { versement("orb", orbite, { x: borne(orbite.x + x, -0.4, 0.5), y: borne(orbite.y + y, -0.9, 0.9) }, 300); },
    sombre(oui) { ciel.intensity = oui ? 1.4 : 2.1; solMat.opacity = oui ? 0.5 : 0.22; metal.color.set(oui ? "#8f887e" : "#b9b2a8"); reveiller(); },
    demarrer(l) {
      changerLivre(l); u.uFond.value.set(THEMES.clair.fond); majApp(); mesurer(); tire.x = -500; tire.r = -1.6;
      versement("tire", tire, { x: 0, r: 0 }, 1300, null, () => { if (!calme() && p < 0.1 && !prise) versement("tire", tire, { x: 80 }, 520, null, () => !prise && versement("tire", tire, { x: 0 }, 700)); }, sortie); // il montre une fois où aller
    }
  };
  function mesurer() { const { clientWidth: l, clientHeight: h } = hote; if (!l || !h) return; rendu.setSize(l, h, false); camera.aspect = l / h; camera.updateProjectionMatrix(); large = l / h > 1.05; reveiller(); }
  new ResizeObserver(mesurer).observe(hote);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) reveiller(); else if (demande) { cancelAnimationFrame(demande); demande = 0; } }).observe(hote);
  return api;
}
