<?php

declare(strict_types=1);

/**
 * Per-request CSP nonce helpers.
 *
 * Markup emits nonce="…" on the JSON-LD script. Enforced script-src does not
 * list that nonce and does not use 'unsafe-inline'. Do not add the nonce to
 * the enforced policy in the same change as style-src: CSP3 ignores
 * 'unsafe-inline' once a nonce or hash is present, and inline styles still
 * need it. Report-Only on PHP pages includes the matching nonce so the inline
 * script can be measured before any enforcement change.
 */

/**
 * Cryptographically random base64 nonce, stable for the current request.
 */
function nephrosite_csp_nonce(): string
{
    static $nonce = null;
    if ($nonce === null) {
        $nonce = rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=');
    }

    return $nonce;
}

/**
 * HTML attribute fragment: nonce="…" (already escaped).
 */
function nephrosite_csp_nonce_attr(): string
{
    return 'nonce="' . htmlspecialchars(nephrosite_csp_nonce(), ENT_QUOTES, 'UTF-8') . '"';
}
