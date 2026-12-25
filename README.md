# Bibi · lecteur EPUB

Lecteur de livres EPUB dans le navigateur. Le livre s'ouvre depuis votre appareil, rien n'est envoyé. Aucun livre personnel inclus.

Site : https://jul1n.github.io/bibi-lecteur/

Ce dépôt sert seulement à publier. Le code source est dans [jul1n/bibi](https://github.com/jul1n/bibi), lui-même tiré de [Bibi](https://github.com/satorumurmur/bibi), de Satoru Matsushima. Licence MIT ; mentions des composants conservées.

## Contenu de `site/`

- Racine : version statique de `jul1n/bibi`, produite par sa construction. Ne pas la modifier à la main.
- `ancienne-version/` : le lecteur publié jusqu'au 24 décembre 2026, pour les navigateurs trop anciens (avant Chrome 103, Firefox 113 ou Safari 16.4). Deux retouches dans son `bibi.js` : il lit les mêmes marque-pages que la nouvelle version, et il peut rouvrir un livre déjà commencé malgré la protection contre les livres piégés.

## Reconstruire

Avec les deux dépôts côte à côte et Node 22.12 ou plus récent :

```bash
cd bibi
npm ci
node build/build.mjs --static --out=../bibi-lecteur/site
```

La commande remplace seulement ses propres fichiers. Les autres dossiers de `site/` restent en place.

**Ne pas changer l'adresse du site ni les chemins `resources/scripts/bibi.js` et `presets/default.js`** : les marque-pages des lecteurs sont rangés dans leur navigateur sous cette adresse.

## Publier

Déploiement automatique par GitHub Actions à chaque envoi sur `main`.
