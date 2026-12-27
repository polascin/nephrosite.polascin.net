<!-- Polascin.Net SK Footer -->
<hr class="footer-rule">

<!-- Copyright Statement -->
<div>
	Návrh webovej lokality, vývoj, administrácia webového sídla a autorské práva
	<br>
	<strong>
		<a href="mailto:lubomir@polascin.net" title="Pošli e-mail">
			<span class="copyright-name">
				Ľubomír Polaščín
				&copy; <small>1998 - <?php echo(date("Y"));?></small>
			</span>
		</a>
	</strong>
	<br>
	<small><em>Všetky práva vyhradené!</em></small>
</div>
<!-- The End of the Copyright Statement -->

<br>

<!-- ClustrMaps: first-party SVG only. Vendor host currently resolves to
     127.0.0.1 / connection refused, so no outbound link until it recovers. -->
<figure class="centered visitor-map">
	<img src="<?php echo htmlspecialchars(nephrosite_asset_url('/pix/clustrmaps-visitor-map.svg'), ENT_QUOTES, 'UTF-8'); ?>" width="300" height="150" alt="Lokálny náhľad mapy návštev (snapshot ClustrMaps)">
	<figcaption class="meta-muted">Lokálny náhľad mapy návštev. Externá služba ClustrMaps nie je momentálne dostupná.</figcaption>
</figure>
<!-- The End of the ClustrMaps Code -->

<!-- Last modification date in PHP -->
<div class="meta-muted">
	<em>
		Táto stránka bola naposledy upravená
		<strong><?php echo htmlspecialchars(date("j. n. Y", getlastmod()), ENT_QUOTES, "UTF-8"); ?></strong>
		o
		<strong><?php echo htmlspecialchars(date("H:i:s T", getlastmod()), ENT_QUOTES, "UTF-8"); ?></strong>
		(UTC<?php echo htmlspecialchars(date("P", getlastmod()), ENT_QUOTES, "UTF-8"); ?>).
	</em>
</div>
<!-- The End of the Last modification date in PHP -->

<div class="meta-light">
	Vygenerované:
	<?php echo htmlspecialchars(date("j. n. Y H:i:s T", time()), ENT_QUOTES, "UTF-8"); ?>
</div>

<p class="privacy-links">
	<em>Obsah tejto stránky má vzdelávací a informačný charakter a nenahrádza odbornú lekársku starostlivosť ani konzultáciu s lekárom.</em>
</p>

<nav class="privacy-links" aria-label="Právne informácie">
	<a href="/privacy">Zásady ochrany súkromia</a>
	&nbsp;|&nbsp;
	<a href="/terms">Podmienky používania</a>
	&nbsp;|&nbsp;
	<a href="/privacy#legal-disclaimer">Právne upozornenie</a>
	&nbsp;|&nbsp;
	<button type="button" id="open-cookie-settings" class="cookie-settings-button">Nastavenie cookies</button>
</nav>

<hr class="footer-rule">

<br>

<p class="tools-muted">
	<small><i>Webstránky vytvárané aj pomocou</i></small>
	<br>
	<a href="https://bluefish.openoffice.nl/" target="_blank" rel="noopener noreferrer" title="Bluefish">
		<img src="/weblogo/bluefish_gb.png" alt="Bluefish">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
</p>
<div class="inline-table-box">
  <a href="https://www.w3schools.com/" target="_blank" rel="noopener noreferrer" title="W3 Schools">
    <img src="/weblogo/w3schools-logo.png" alt="W3 Schools" class="w3-logo">
    <span class="sr-only"> (otvorí sa v novom okne)</span>
  </a>
</div>
<p>
  <a href="https://validator.w3.org/" target="_blank" rel="noopener noreferrer" title="W3C Markup Validation Service">
    <img src="/weblogo/w3c_home_nb.png" alt="W3C Markup Validation Service">
    <span class="sr-only"> (otvorí sa v novom okne)</span>
  </a>
</p>
<br>

<div class="thanks-box">
	<div>Vďaka patrí aj tvorcom a prispievateľom FOSS komunity, medzi nimi aj:</div>
	<a href="https://opensuse.org/" target="_blank" rel="noopener noreferrer" title="openSUSE">
		<img src="/weblogo/OIP.jpg" alt="openSUSE" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<a href="https://manjaro.org/" target="_blank" rel="noopener noreferrer" title="Manjaro">
		<img src="/weblogo/Manjaro-logo.svg" alt="Manjaro" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<a href="https://mxlinux.org/" target="_blank" rel="noopener noreferrer" title="MX Linux OS">
		<img src="/weblogo/mx.svg" alt="MX Linux OS" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<a href="https://ubuntu.com/" target="_blank" rel="noopener noreferrer" title="Ubuntu">
		<img src="/weblogo/Canonical-Ubuntu.svg" alt="Ubuntu" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<a href="https://www.linuxmint.com/" target="_blank" rel="noopener noreferrer" title="Linux Mint">
		<img src="/weblogo/linuxmint-logo.png" alt="Linux Mint" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<a href="https://neon.kde.org/" target="_blank" rel="noopener noreferrer" title="KDE Neon">
		<img src="/weblogo/neon-logo.svg" alt="KDE Neon" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<a href="https://www.fedoraproject.org/" target="_blank" rel="noopener noreferrer" title="Fedora">
		<img src="/weblogo/fedora-logo.png" alt="Fedora" class="imgpromo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<br>
	<a href="https://www.distrowatch.com/" target="_blank" rel="noopener noreferrer" title="DistroWatch">
		<img src="/weblogo/dwbanner.png" alt="DistroWatch" class="dw-banner">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
	</a>
	<div>a mnohým ďalším. Ospravedlňujem sa, že ich nemôžem spomenúť všetkých.</div>
</div>

<br><br><br>

