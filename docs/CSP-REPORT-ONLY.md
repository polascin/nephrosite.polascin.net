# NephroSite: CSP Report-Only

Stav 20. 12. 2026: vynucovaný `script-src` nemá `'unsafe-inline'` ani nonce.
`'unsafe-inline'` ostáva len v `style-src`.

Aktualizácia 5. 11. 2026 (loop #9): RO telemetria cez SSH bola príliš čerstvá
(2 riadky, oba smoke/test; žiadne reálne Clarity/GTM vzorky). V tom cykle
enforced `'unsafe-inline'` ostával aj v skriptoch. Pridaný
`tools/csp-report-summary.ps1`.
Loop #8: hybrid PHP/Apache CSP + Report-Only nonce. Loop #7: reporting
endpoint. Loop #6: ClustrMaps SVG. Loop #5: self-host fontov.

## Aktívny stav

Overené voči `blocks/csp-bootstrap.php` a `.htaccess` 20. 12. 2026.
Novembrová veta nižšie, že enforced ešte drží `'unsafe-inline'` v skriptoch,
už neplatí. Platí len pre štýly.

1. **Vynucovaná CSP (PHP + static)** – povoľuje súhlasom riadenú analytiku
   (Clarity, GTM, Fastbase) a pozorované GA/Clarity connect/img hosty.
   Fonty: `font-src 'self'`. Mapa návštev: same-origin SVG.
   `script-src` je `'self'` a hostitelia súhlasu. Nemá `'unsafe-inline'`
   ani `'nonce-…'`. `style-src` má `'self' 'unsafe-inline'`, lebo stránky
   majú inline štýly. Nonce do enforced nepridávať v tom istom kroku:
   CSP3 by po nonce alebo hashi `'unsafe-inline'` v štýloch ignorovalo.
   Reporting: `report-uri /csp-report.php; report-to csp`.
2. **Report-Only CSP**
   - Static (`.htaccess`): `script-src 'self'` (bez nonce, bez analytiky).
   - PHP (`csp-bootstrap.php`): `script-src 'self' 'nonce-…'` (meranie
     first-party nonced inline skriptov pred enforcement).
   - Spoločné: `connect-src 'self'`; `style-src 'self' 'unsafe-inline'`;
     `font-src 'self'`; `img-src 'self' https://polascin.net`;
     `media-src`/`frame-src 'self'`; rovnaký reporting endpoint.
3. **Reporting-Endpoints** – `csp="/csp-report.php"` (globálne v `.htaccess`).
4. **Endpoint** – `csp-report.php` (POST, max 8 KiB, JSONL v
   `private/csp-reports/`).

Zápis a rotácia používajú spoločný zámok `reports.jsonl.lock`. Ak by nový
zápis zväčšil aktívny `reports.jsonl` nad 512 KiB, presunie sa do
`reports.jsonl.previous` a zápis vytvorí nový aktívny súbor. Súhrnný skript
číta aktívny súbor. Záznamy aj zámok sú vylúčené z nasadenia.

Hybrid: Apache CSP len pre `FilesMatch` statických prípon; PHP dokumenty
volajú `nephrosite_csp_send_headers()` z `index.php` / `topic-page.php`.

Regresia: `php tools/test-csp.php`.

**Nepovýšiť Report-Only do vynucovanej CSP** bez samostatného schválenia a
RO telemetrie: zlomilo by to analytiku po súhlase (a CSP3 + nonce by vypol
`'unsafe-inline'`).

## Nonce + bootstrap (loop #7 → #8)

- `blocks/csp-nonce.php` – jeden nonce na request; markup v metatags /
  scripts / current.sk.
- `blocks/csp-bootstrap.php` – enforced `script-src` bez `'unsafe-inline'`
  a bez nonce, `style-src` s `'unsafe-inline'`. Report-Only nesie zhodný
  `'nonce-…'`.
- Ďalší krok: `'unsafe-inline'` ostáva v `style-src`, kým nezmiznú inline
  štýly. Nonce do enforced `script-src` nepresúvať bez samostatného schválenia.

## Meranie 5. 11. 2026

| Zdroj | Dôkaz | Záver |
| --- | --- | --- |
| Google Fonts | `css/fonts.css` + `/fonts/*.woff2` | Hosty odstránené |
| ClustrMaps | first-party SVG | Host odstránený |
| Clarity/GTM/Fastbase | `loadScript` ×3 po súhlase | Mimo RO allowlistu |
| report-uri / report-to | `/csp-report.php` + group `csp` | First-party sink |
| PHP nonce RO | `csp-bootstrap.php` | Meranie first-party inline |

## Telemetria 5. 11. 2026 (loop #9)

Čítané cez SSH z `private/csp-reports/reports.jsonl` (HTTP 403 zámerne).
Súhrn: `powershell -File .\tools\csp-report-summary.ps1`.

| ts (UTC) | blocked-uri | disposition | poznámka |
| --- | --- | --- | --- |
| 19:09:00 | `https://evil.example/x.js` | report | smoke POST z loop #7/#8 |
| 19:16:05 | `inline` | (prázdne) | bez `script-sample` / `source-file`; smoke marker |

**Záver k 5. 11. 2026:** žiadne reálne prehliadačové RO porušenia. V tom
cykle sa enforced `'unsafe-inline'` neodstraňoval. Neskôr zmizol zo
`script-src`. V `style-src` ostáva. Consent Clarity/GTM cesty ostávajú
mimo RO allowlistu a v tejto vzorke neboli overené živou telemetriou.

## Ďalšie kroky

1. Zbieraj RO telemetriu (`csp-report-summary.ps1`) → drop `'unsafe-inline'`
   len so strong evidence vrátane Clarity/GTM po súhlase.
2. Po schválení: cleanup remote-only (pozri `docs/REMOTE-ONLY-INVENTORY.md`).
3. Oficiálne uznať `deploy.ps1` / opraviť GH secrets.
