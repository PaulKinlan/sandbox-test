# Nested Iframe & `srcdoc` CSP Exfiltration Testbed (`sandbox-test`)

A security testbed running on **Cloudflare Workers** that demonstrates **Content Security Policy (CSP)** enforcement and inheritance across nested iframes and double-iframe `srcdoc` sandboxes against **12 network exfiltration vectors**, paired with a `/csp-report` violation collector.

**Live:** [https://sandbox-test.kinlan-test.workers.dev](https://sandbox-test.kinlan-test.workers.dev)

## Features

- **Double-Iframe `srcdoc` CSP Inheritance Pattern (`/double-iframe.html` -> `/guard.html`):** Demonstrates how an untrusted `srcdoc` iframe (`sandbox="allow-scripts"`) inherits the strict HTTP `Content-Security-Policy` header of its parent guard frame (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`), blocking outbound network exfiltration even when JavaScript runs inside the sandbox.
- **12 Live Network Exfiltration Probes:** Automatically tests and displays pass/block status inside the inner `srcdoc` frame for:
  1. `<img>` external load (domain 1)
  2. `<img>` external load (domain 2)
  3. `fetch()` API
  4. `XMLHttpRequest`
  5. `WebSocket` (`wss://`)
  6. `EventSource` (Server-Sent Events)
  7. `navigator.sendBeacon()`
  8. Dynamic `<script src>` injection
  9. CSS `@import url(...)` via `<style>`
  10. CSS `background-image: url(...)`
  11. `@font-face` external WOFF2 font load
  12. `<object data=...>` embed
- **Nested Iframe CSP Isolation Demo (`/` -> `/sandbox.html` -> `/sauce.html`):** Demonstrates how a restrictive CSP header on `/sandbox.html` (`default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; report-uri /csp-report`) interacts with a separately loaded same-origin child document (`/sauce.html`) attempting 7 external/inline resource loads.
- **Bounded CSP Violation Collector (`POST /csp-report`):** Accepts browser violation reports with a 64 KiB streaming read cap, emits structured JSON logs (`event: "csp_violation_report"`) to Workers Observability, and returns `204 No Content`.

## Architecture & Cloudflare Bindings

A self-contained, zero-dependency TypeScript Cloudflare Worker (`src/index.ts`) serving all HTML test pages and HTTP CSP headers directly from the edge.

| Resource | Binding | Configuration | Purpose |
| --- | --- | --- | --- |
| **Worker Runtime** | — | `compatibility_flags: ["nodejs_compat"]` | Serves test pages with exact CSP response headers and collects `POST /csp-report` payloads |
| **Observability** | — | `observability.logs` & `observability.traces` | Captures structured `csp_violation_report` logs and traces |

### Project Structure

```text
├── src/index.ts        # Self-contained Worker serving test routes, CSP headers & /csp-report
└── test/worker.test.ts # Cloudflare Vitest pool-workers route, header & report collector tests
```

## Routes Reference

| Method | Route | `Content-Security-Policy` Header | Purpose |
| --- | --- | --- | --- |
| `GET`/`HEAD` | `/` | *(none)* | Main page embedding `./sandbox.html` and linking to `./double-iframe.html` |
| `GET`/`HEAD` | `/double-iframe.html` | *(none)* | Host page embedding `./guard.html` with `sandbox="allow-scripts"` |
| `GET`/`HEAD` | `/guard.html` | `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'` | Guard frame embedding a `srcdoc` iframe running all 12 exfiltration probes |
| `GET`/`HEAD` | `/sandbox.html` | `default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; report-uri /csp-report` | Restrictive sandbox frame embedding `./sauce.html` |
| `GET`/`HEAD` | `/sauce.html` | *(none)* | Nested iframe attempting 7 external/inline resource loads |
| `POST` | `/csp-report` | *(none)* | Logs CSP violation JSON payloads (bounded at 64 KiB) and responds `204 No Content` |
| `GET` | `/health` | *(none)* | Health check JSON (`{ ok: true, service: "sandbox-test" }`) |

### Examples

```bash
# Health check
curl https://sandbox-test.kinlan-test.workers.dev/health

# Inspect the strict CSP header on /guard.html
curl -sI https://sandbox-test.kinlan-test.workers.dev/guard.html | grep -i content-security-policy

# Submit a sample CSP violation report (returns HTTP 204)
curl -i -X POST https://sandbox-test.kinlan-test.workers.dev/csp-report \
  -H "Content-Type: application/csp-report" \
  -d '{"csp-report":{"blocked-uri":"https://example.com","violated-directive":"img-src"}}'
```

## Configuration

`sandbox-test` requires **no secrets or environment variables**.

## Local Development, Testing & Deployment

```bash
npm install

# Local Wrangler dev server
npm run dev

# Verification
npm run cf-typegen   # Generate worker-configuration.d.ts
npm run typecheck    # TypeScript check (tsc --noEmit)
npm test             # Run Vitest + @cloudflare/vitest-pool-workers tests
```

### Deployment

```bash
npm run deploy
```
