// Complète l'accueil de Bibi sans modifier ses fichiers compilés : ouverture au clavier et texte en français.
(function () {
	'use strict';

	function completer(zone) {
		var tactile = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches;
		var texte = zone.querySelector('.pgroup');
		if (texte && /^fr/i.test(navigator.language)) {
			texte.lang = 'fr';
			texte.querySelector('strong').textContent = 'Ouvrir un livre EPUB';
			texte.querySelector('em').textContent = 'Lisez vos propres livres ici.';
			texte.querySelector('span').textContent = tactile ? 'Touchez l’écran pour choisir un fichier.' : 'Déposez le fichier ici, ou cliquez pour le choisir.';
			texte.querySelector('small').textContent = '(Le livre reste sur votre appareil, rien n’est envoyé.)';
			zone.title = 'Ouvrir un livre EPUB';
		}
		// Ces liens sont recouverts par la zone d'ouverture : le focus y serait invisible.
		document.querySelectorAll('#bibi-info a').forEach(function (a) { a.tabIndex = -1; });
		zone.tabIndex = 0;
		zone.setAttribute('role', 'button');
		zone.addEventListener('keydown', function (e) {
			if (e.target !== zone || (e.key !== 'Enter' && e.key !== ' ')) return;
			e.preventDefault();
			e.stopPropagation();
			zone.click();
		});
	}

	var zone = document.getElementById('bibi-catcher');
	if (zone) return completer(zone);
	var veille = new MutationObserver(function () {
		var zone = document.getElementById('bibi-catcher');
		if (!zone) return;
		veille.disconnect();
		completer(zone);
	});
	veille.observe(document.documentElement, { childList: true, subtree: true });
})();
