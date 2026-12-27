<div class="clearfix intro-wrap">
  <div class="intro-left">
    <div>
    	<a href="https://nephrosite.polascin.net/" target="_top" title="NephroSite - Ľubomír Polaščín">
				<h2 class="title-sc">Ľubomír Polaščín</h2>
      <img src="/pix/elpi.jpg" alt="Ľubomír Polaščín - fotografia" class="intro-portrait">
			</a>
		</div>
    <div>
    	<a href="https://sk.wikipedia.org/wiki/Dospelos%C5%A5" target="_blank" rel="noopener noreferrer" title="Vek v rokoch">
				<?php
        	$vek = (time() - mktime(8,30,0,3,4,1971)) / (60 * 60 * 24 * 365.25) ;
				$vekCely = floor($vek);
				$vekDesatinnaCast = strstr((string) round($vek, 3), ".");
				?>
				<span class="age-main"><?php echo htmlspecialchars((string) $vekCely, ENT_QUOTES, "UTF-8"); ?></span>
				<br>(<?php echo htmlspecialchars((string) $vekCely, ENT_QUOTES, "UTF-8"); ?><small><?php echo htmlspecialchars(($vekDesatinnaCast !== false) ? $vekDesatinnaCast : ".0", ENT_QUOTES, "UTF-8"); ?></small>)<br>
				<span class="sr-only"> (otvorí sa v novom okne)</span>
			</a>
		</div>
  </div>
	<div class="intro-right top-gap">
  	  	<a href="https://www.linkedin.com/in/lubomirpolascin/" target="_blank" rel="noopener noreferrer" title="LinkedIn profil Ľubomíra Polaščína">
		<img src="/weblogo/LinkedIn-logo.png" alt="LinkedIn profil Ľubomíra Polaščína" class="linkedin-logo">
		<span class="sr-only"> (otvorí sa v novom okne)</span>
  	</a>
		<br><br><br>
    <!--<a href="https://nemocnica-bory.sk/ambulancia/nefrologicka/" target="_blank" rel="noopener noreferrer" title="Nefrologická ambulancia Nemocnice Bory">-->
	    <div class="doctor-card">
  			<strong>MUDr. Ľubomír POLAŠČÍN</strong>
				<br>
 				Nefrológ
				<br>
				<strong>A64482063</strong>
			</div>
		<!--</a>-->
		<br><br>
		<a href="https://www.amazon.com/stores/Lubomir-Polascin/author/B07PN436VJ?store_ref=ap_rdr&amp;isDramIntegrated=true&amp;shoppingPortalEnabled=true&amp;linkCode=ll2&amp;tag=mobile0f21130-20&amp;linkId=857497f66a358285c30f667879e75f8e&amp;language=en_US&amp;ref_=as_li_ss_tl" target="_blank" rel="noopener noreferrer" title="Moje knihy na Amazone">
			<h3 class="amazon-box">
				Moje knihy na Amazone
			</h3>
			<span class="sr-only"> (otvorí sa v novom okne)</span>
		</a>
		<br>
		<!--<div style="border-style: solid; border-width: thin; border-color: gray; padding: 0.3em;">
			<a href="https://nemocnica-bory.sk/pacient/ambulancie/#objednanie" target="_blank" rel="noopener noreferrer" title="Nefrologická ambulancia Nemocnice Bory - OBJEDNANIE">
				<small><em>Nájdete ma v Nemocnici novej generácie Bory</em></small>
			</a>
			<br>
			<a href="https://nemocnica-bory.sk/" target="_blank" rel="noopener noreferrer" title="Nemocnica Bory - Penta Hospitals">
				<img src="/weblogo/nngb-logo.svg" height="50" alt="Nemocnica Bory - Penta Hospitals">
			</a>
			<a href="https://nemocnica-bory.sk/pacient/ambulancie/#objednanie" target="_blank" rel="noopener noreferrer" title="Ako sa objednať?">
				<div style="font-weight: bold;"><hr class="promohr">0950 105 510<hr class="promohr"></div>
			</a>
			<div style="font-size: small; font-style: italic;">
				<a href="https://nemocnica-bory.sk/pracovisko/dialyza/" target="_blank" rel="noopener noreferrer" title="Dialyzačný stacionár Nemocnice Bory">
					Dialýza (Dialyzačný stacionár)
				</a>
				&nbsp;&nbsp;&nbsp;
				<a href="https://nemocnica-bory.sk/ambulancia/nefrologicka/" target="_blank" rel="noopener noreferrer" title="Nefrologická ambulancia Nemocnice Bory">
					Nefrologická ambulancia
				</a>
			</div>
			<hr class="promohr"><br>
			<div style="font-size: small;">
				Recepcia D : +421 <strong>2 5977 7118</strong> &nbsp;&nbsp;|&nbsp;&nbsp; Dialýza : +421 <strong>2 5977 7181</strong>
			</div>
		</div>-->
		<br><br><br>
	</div>
</div>
