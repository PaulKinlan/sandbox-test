# Nested Iframe & `srcdoc` CSP Exfiltration Testbed (`sandbox-test`)

Tests CSP enforcement and inheritance across nested iframes and double-iframe `srcdoc` sandboxes against 12 network exfiltration vectors (`<img>`, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, dynamic `<script>`, CSS `@import`, CSS `background-image`, `@font-face`, `<object>`), plus a `/csp-report` violation collector. Migrated from Val Town (`paulkinlan/sandbox-test`) to Cloudflare Workers.

## Routes

| Route | `Content-Security-Policy` Header | Purpose |
| :--- | :--- | :--- |
| `/` | *(none)* | Main page embedding `./sandbox.html` + link to `./double-iframe.html` |
| `/double-iframe.html` | *(none)* | Host page embedding `./guard.html` with `sandbox="allow-scripts"` |
| `/guard.html` | `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'` | Guard page embedding `srcdoc` with 12 network exfiltration probes |
| `/sandbox.html` | `default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; report-uri /csp-report` | Restrictive sandbox iframe embedding `./sauce.html` |
| `/sauce.html` | *(none)* | Nested iframe attempting 7 external/inline resource loads |
| `/csp-report` | *(none)* | `POST` endpoint logging CSP violation reports (bounded 64 KiB read, returns `204`) |
| `/health` | *(none)* | Health check JSON |

## Development & Deployment

```bash
npm install
npm run cf-typegen
npm run typecheck
npm test
npm run dev
npm run deploy
```
