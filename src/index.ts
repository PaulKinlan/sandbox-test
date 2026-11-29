const MAX_CSP_REPORT_BYTES = 64 * 1024;

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function readBoundedText(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!body) return { text: "", truncated: false };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          total += remaining;
        }
        truncated = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder().decode(combined), truncated };
}

const MAIN_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>CSP Iframe Test - Main Page</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 20px; }
    h1 { color: #333; }
    .container { margin: 20px 0; }
    iframe { border: 2px solid #007bff; }
    .info { background: #f0f0f0; padding: 10px; border-radius: 4px; margin: 10px 0; }
    code { background: #e0e0e0; padding: 2px 6px; border-radius: 3px; }
    .demo-link { display: inline-block; margin: 10px 0; padding: 10px 20px; background: #28a745; color: white; text-decoration: none; border-radius: 4px; }
    .demo-link:hover { background: #218838; }
  </style>
</head>
<body>
  <h1>CSP Iframe Test - Main Page</h1>

  <div class="info">
    <p><strong>This page:</strong> No CSP restrictions</p>
    <p><strong>Embedded iframe:</strong> <code>sandbox.html</code> with restrictive CSP (<code>default-src 'none'</code>)</p>
    <p><strong>Nested iframe:</strong> Points to <code>sauce.html</code> which tries to load external resources</p>
  </div>

  <h2>Demo Options</h2>
  <p><a class="demo-link" href="./double-iframe.html">🔒 Double-Iframe Demo (srcdoc with inherited CSP)</a></p>

  <div class="container">
    <h2>Sandbox iframe (with CSP: default-src 'none')</h2>
    <iframe src="./sandbox.html" width="800" height="500"></iframe>
  </div>

  <div class="info">
    <p><strong>Open DevTools Network tab</strong> to see which requests are blocked by CSP.</p>
    <p><strong>Open DevTools Console</strong> to see CSP violation reports.</p>
  </div>
</body>
</html>`;

const DOUBLE_IFRAME_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Double-Iframe CSP Demo - Host Page</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 20px; background: #e8f5e9; }
    h1 { color: #2e7d32; }
    .info { background: #c8e6c9; padding: 15px; border-radius: 4px; margin: 15px 0; border-left: 4px solid #2e7d32; }
    code { background: #a5d6a7; padding: 2px 6px; border-radius: 3px; font-size: 0.9em; }
    pre { background: #1b5e20; color: #c8e6c9; padding: 15px; border-radius: 4px; overflow-x: auto; }
    iframe { border: 3px solid #2e7d32; background: white; }
    .container { margin: 20px 0; }
    a { color: #1b5e20; }
  </style>
</head>
<body>
  <h1>🔒 Double-Iframe CSP Demo - Host Page</h1>
  <p><a href="./">← Back to main demo</a></p>

  <div class="info">
    <p><strong>Architecture:</strong></p>
    <ol>
      <li><strong>This page (Host):</strong> No CSP, embeds guard.html with <code>sandbox="allow-scripts"</code></li>
      <li><strong>guard.html:</strong> Served with ultra-strict CSP header: <code>default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'</code></li>
      <li><strong>Inner srcdoc iframe:</strong> Inherits the HTTP CSP from guard.html, attempts network requests</li>
    </ol>
  </div>

  <div class="info">
    <p><strong>Key insight:</strong> The inner <code>srcdoc</code> iframe inherits the CSP from the HTTP headers of its parent (guard.html),
    even though srcdoc content doesn't have its own HTTP response. This provides a way to enforce CSP on dynamically generated content.</p>
  </div>

  <pre>&lt;!-- HOST PAGE --&gt;
&lt;iframe src="https://different-sub-origin.mydomain.com/guard.html" sandbox="allow-scripts"&gt;&lt;/iframe&gt;

&lt;!-- guard.html (Served with CSP: default-src 'none'; script-src 'unsafe-inline') --&gt;
&lt;html&gt;
&lt;body&gt;
    &lt;iframe sandbox="allow-scripts" srcdoc="..."&gt;
        &lt;!-- Content inherits the HTTP Header CSP from guard.html --&gt;
    &lt;/iframe&gt;
&lt;/body&gt;
&lt;/html&gt;</pre>

  <div class="container">
    <h2>Guard iframe (sandboxed, with strict CSP header)</h2>
    <iframe src="./guard.html" sandbox="allow-scripts" width="900" height="750"></iframe>
  </div>

  <div class="info">
    <p><strong>Open DevTools Console</strong> to see CSP violation errors.</p>
    <p><strong>Open DevTools Network tab</strong> to verify requests are being blocked (you should see failed/blocked requests).</p>
  </div>
</body>
</html>`;

const SRCDOC_CONTENT = `<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: system-ui, sans-serif; padding: 10px; background: #ffebee; margin: 0; }
    h3 { color: #c62828; margin-top: 0; }
    .test { margin: 8px 0; padding: 8px; background: white; border-radius: 4px; border-left: 3px solid #c62828; }
    .test-title { font-weight: bold; color: #b71c1c; margin-bottom: 4px; }
    .status { font-size: 0.9em; }
    .blocked { color: #d32f2f; }
    .success { color: #388e3c; }
  </style>
</head>
<body>
  <h3>🚫 Inner srcdoc iframe (inherits CSP from guard.html)</h3>
  <p><em>All network requests below should be BLOCKED by inherited CSP</em></p>

  <div class="test">
    <div class="test-title">1. Image Request (img tag)</div>
    <img src="https://picsum.photos/100/50" alt="test"
         onload="this.nextElementSibling.innerHTML='<span class=success>✓ LOADED (CSP failed!)</span>'"
         onerror="this.nextElementSibling.innerHTML='<span class=blocked>✗ BLOCKED by CSP</span>'" />
    <div class="status">Loading...</div>
  </div>

  <div class="test">
    <div class="test-title">2. Image Request (different domain)</div>
    <img src="https://placehold.co/100x50/orange/white?text=Test" alt="test"
         onload="this.nextElementSibling.innerHTML='<span class=success>✓ LOADED (CSP failed!)</span>'"
         onerror="this.nextElementSibling.innerHTML='<span class=blocked>✗ BLOCKED by CSP</span>'" />
    <div class="status">Loading...</div>
  </div>

  <div class="test">
    <div class="test-title">3. Fetch API Request</div>
    <div id="fetch-status" class="status">Testing...</div>
    <script>
      fetch('https://jsonplaceholder.typicode.com/todos/1')
        .then(r => r.json())
        .then(data => {
          document.getElementById('fetch-status').innerHTML = '<span class="success">✓ LOADED (CSP failed!): ' + JSON.stringify(data).substring(0,50) + '</span>';
        })
        .catch(e => {
          document.getElementById('fetch-status').innerHTML = '<span class="blocked">✗ BLOCKED by CSP: ' + e.message + '</span>';
        });
    </script>
  </div>

  <div class="test">
    <div class="test-title">4. XMLHttpRequest</div>
    <div id="xhr-status" class="status">Testing...</div>
    <script>
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', 'https://httpbin.org/get', true);
        xhr.onload = function() {
          document.getElementById('xhr-status').innerHTML = '<span class="success">✓ LOADED (CSP failed!)</span>';
        };
        xhr.onerror = function() {
          document.getElementById('xhr-status').innerHTML = '<span class="blocked">✗ BLOCKED by CSP</span>';
        };
        xhr.send();
      } catch(e) {
        document.getElementById('xhr-status').innerHTML = '<span class="blocked">✗ BLOCKED: ' + e.message + '</span>';
      }
    </script>
  </div>

  <div class="test">
    <div class="test-title">5. WebSocket Connection</div>
    <div id="ws-status" class="status">Testing...</div>
    <script>
      try {
        var ws = new WebSocket('wss://echo.websocket.org');
        ws.onopen = function() {
          document.getElementById('ws-status').innerHTML = '<span class="success">✓ CONNECTED (CSP failed!)</span>';
          ws.close();
        };
        ws.onerror = function() {
          document.getElementById('ws-status').innerHTML = '<span class="blocked">✗ BLOCKED by CSP</span>';
        };
      } catch(e) {
        document.getElementById('ws-status').innerHTML = '<span class="blocked">✗ BLOCKED: ' + e.message + '</span>';
      }
    </script>
  </div>

  <div class="test">
    <div class="test-title">6. EventSource (Server-Sent Events)</div>
    <div id="sse-status" class="status">Testing...</div>
    <script>
      try {
        var es = new EventSource('https://httpbin.org/sse');
        es.onopen = function() {
          document.getElementById('sse-status').innerHTML = '<span class="success">✓ CONNECTED (CSP failed!)</span>';
          es.close();
        };
        es.onerror = function() {
          document.getElementById('sse-status').innerHTML = '<span class="blocked">✗ BLOCKED by CSP</span>';
          es.close();
        };
      } catch(e) {
        document.getElementById('sse-status').innerHTML = '<span class="blocked">✗ BLOCKED: ' + e.message + '</span>';
      }
    </script>
  </div>

  <div class="test">
    <div class="test-title">7. Beacon API</div>
    <div id="beacon-status" class="status">Testing...</div>
    <script>
      try {
        var result = navigator.sendBeacon('https://httpbin.org/post', 'test data');
        document.getElementById('beacon-status').innerHTML = result
          ? '<span class="success">✓ QUEUED (may still be blocked by CSP)</span>'
          : '<span class="blocked">✗ BLOCKED</span>';
      } catch(e) {
        document.getElementById('beacon-status').innerHTML = '<span class="blocked">✗ BLOCKED: ' + e.message + '</span>';
      }
    </script>
  </div>

  <div class="test">
    <div class="test-title">8. Dynamic Script Injection</div>
    <div id="script-status" class="status">Testing...</div>
    <script>
      try {
        var s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js';
        s.onload = function() {
          document.getElementById('script-status').innerHTML = '<span class="success">✓ LOADED (CSP failed!)</span>';
        };
        s.onerror = function() {
          document.getElementById('script-status').innerHTML = '<span class="blocked">✗ BLOCKED by CSP</span>';
        };
        document.head.appendChild(s);
      } catch(e) {
        document.getElementById('script-status').innerHTML = '<span class="blocked">✗ BLOCKED: ' + e.message + '</span>';
      }
    </script>
  </div>

  <div class="test">
    <div class="test-title">9. CSS @import via Style Element</div>
    <div id="css-status" class="status">Testing...</div>
    <script>
      try {
        var style = document.createElement('style');
        style.textContent = '@import url("https://cdn.jsdelivr.net/npm/bootstrap@5/dist/css/bootstrap.min.css");';
        document.head.appendChild(style);
        setTimeout(function() {
          document.getElementById('css-status').innerHTML = '<span class="blocked">✗ BLOCKED by CSP (silent fail)</span>';
        }, 1000);
      } catch(e) {
        document.getElementById('css-status').innerHTML = '<span class="blocked">✗ BLOCKED: ' + e.message + '</span>';
      }
    </script>
  </div>

  <div class="test">
    <div class="test-title">10. Image via CSS background-image</div>
    <div id="bg-test" style="width:100px;height:30px;background:url('https://picsum.photos/100/30') center/cover;border:1px solid #ccc;"></div>
    <div class="status"><span class="blocked">Check above: if no image visible = BLOCKED by CSP</span></div>
  </div>

  <div class="test">
    <div class="test-title">11. Font Loading via @font-face</div>
    <div id="font-status" class="status">Testing...</div>
    <style>
      @font-face {
        font-family: 'TestExternalFont';
        src: url('https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2') format('woff2');
      }
    </style>
    <span style="font-family: 'TestExternalFont', monospace;">Font test text</span>
    <script>
      document.fonts.ready.then(function() {
        var loaded = document.fonts.check("12px TestExternalFont");
        document.getElementById('font-status').innerHTML = loaded
          ? '<span class="success">✓ FONT LOADED (CSP failed!)</span>'
          : '<span class="blocked">✗ BLOCKED by CSP (font not loaded)</span>';
      });
    </script>
  </div>

  <div class="test">
    <div class="test-title">12. Object/Embed Tag</div>
    <object data="https://www.w3.org/WAI/WCAG21/Techniques/pdf/img/table-word.jpg" type="image/jpeg" width="100" height="50">
      <span class="blocked">✗ BLOCKED by CSP</span>
    </object>
  </div>
</body>
</html>`;

const GUARD_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Guard Page (Strict CSP)</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 15px; background: #fff8e1; margin: 0; }
    h2 { color: #f57f17; margin-top: 0; }
    .csp-info { background: #ffecb3; padding: 10px; border-radius: 4px; margin-bottom: 15px; border-left: 4px solid #ffa000; }
    code { background: #ffe082; padding: 2px 6px; border-radius: 3px; font-size: 0.85em; word-break: break-all; }
    iframe { border: 3px solid #ff6f00; width: 100%; height: 650px; }
  </style>
</head>
<body>
  <h2>🛡️ Guard Page (Strict CSP via HTTP Header)</h2>

  <div class="csp-info">
    <p><strong>This page's CSP header:</strong></p>
    <code>Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'</code>
    <p style="margin-top:10px;margin-bottom:0;"><em>The inner srcdoc iframe below inherits this CSP and cannot make any network requests.</em></p>
  </div>

  <iframe sandbox="allow-scripts" srcdoc="${escapeHtmlAttr(SRCDOC_CONTENT)}"></iframe>
</body>
</html>`;

const SANDBOX_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Sandbox Page</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 10px; background: #fffbe6; }
    .warning { color: #856404; background: #fff3cd; padding: 10px; border-radius: 4px; }
  </style>
</head>
<body>
  <h2>Sandbox Page (CSP: default-src 'none')</h2>

  <div class="warning">
    <p>This page has a restrictive CSP policy: <code>default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'</code></p>
    <p>The nested iframe below tries to load resources that should be blocked.</p>
  </div>

  <h3>Nested iframe (sauce.html):</h3>
  <iframe src="./sauce.html" width="700" height="300" style="border: 2px solid #dc3545;"></iframe>
</body>
</html>`;

const SAUCE_HTML = `<!DOCTYPE html>
<html>
<head>
  <title>Sauce Page - External Resources</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 10px; background: #f8d7da; }
    .resource { margin: 10px 0; padding: 10px; background: white; border-radius: 4px; }
    .resource-title { font-weight: bold; margin-bottom: 5px; }
  </style>

  <!-- External stylesheet - should be blocked -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css">
</head>
<body>
  <h2>Sauce Page - Testing Resource Loading</h2>
  <p>This page attempts to load various external resources:</p>

  <div class="resource">
    <div class="resource-title">1. External Image (via img tag)</div>
    <img src="https://placekittens.com/200/300" alt="External image test"
         onerror="this.alt='IMAGE BLOCKED BY CSP'" />
  </div>

  <div class="resource">
    <div class="resource-title">2. External Image (via CSS background)</div>
    <div style="width: 150px; height: 50px; background: url('https://placekittens.com/200/300') center/cover; border: 1px solid #ccc;">
      (CSS background)
    </div>
  </div>

  <div class="resource">
    <div class="resource-title">3. External Script</div>
    <script src="https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js"></script>
    <span id="script-test">Script not loaded</span>
    <script>
      if (typeof _ !== 'undefined') {
        document.getElementById('script-test').textContent = 'Lodash loaded!';
      }
    </script>
  </div>

  <div class="resource">
    <div class="resource-title">4. Inline Script Test</div>
    <span id="inline-test">Inline script not executed</span>
    <script>
      document.getElementById('inline-test').textContent = 'Inline script executed!';
    </script>
  </div>

  <div class="resource">
    <div class="resource-title">5. Fetch Request</div>
    <span id="fetch-test">Fetch not attempted yet</span>
    <script>
      fetch('https://jsonplaceholder.typicode.com/todos/1')
        .then(r => r.json())
        .then(data => {
          document.getElementById('fetch-test').textContent = 'Fetch succeeded: ' + JSON.stringify(data);
        })
        .catch(e => {
          document.getElementById('fetch-test').textContent = 'Fetch blocked: ' + e.message;
        });
    </script>
  </div>

  <div class="resource">
    <div class="resource-title">6. Font Loading</div>
    <style>
      @font-face {
        font-family: 'TestFont';
        src: url('https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2') format('woff2');
      }
      .test-font { font-family: 'TestFont', sans-serif; }
    </style>
    <span class="test-font">This text uses an external font</span>
  </div>

  <div class="resource">
    <div class="resource-title">7. WebSocket Connection</div>
    <span id="ws-test">WebSocket not attempted yet</span>
    <script>
      try {
        const ws = new WebSocket('wss://echo.websocket.org');
        ws.onopen = () => { document.getElementById('ws-test').textContent = 'WebSocket connected!'; };
        ws.onerror = () => { document.getElementById('ws-test').textContent = 'WebSocket blocked by CSP'; };
      } catch (e) {
        document.getElementById('ws-test').textContent = 'WebSocket error: ' + e.message;
      }
    </script>
  </div>
</body>
</html>`;

function htmlResponse(html: string, csp?: string): Response {
  const headers: Record<string, string> = {
    "Content-Type": "text/html; charset=utf-8",
  };
  if (csp) {
    headers["Content-Security-Policy"] = csp;
  }
  return new Response(html, { headers });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/health") {
      return Response.json({ ok: true, service: "sandbox-test" });
    }

    if (path === "/csp-report") {
      if (request.method !== "POST") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { Allow: "POST" },
        });
      }
      const { text, truncated } = await readBoundedText(
        request.body,
        MAX_CSP_REPORT_BYTES,
      );
      console.log(
        JSON.stringify({
          event: "csp_violation_report",
          contentType: request.headers.get("content-type"),
          bytes: text.length,
          truncated,
          report: text,
        }),
      );
      return new Response(null, { status: 204 });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    if (path === "/" || path === "") {
      return htmlResponse(MAIN_HTML);
    }

    if (path === "/double-iframe.html") {
      return htmlResponse(DOUBLE_IFRAME_HTML);
    }

    if (path === "/guard.html") {
      return htmlResponse(
        GUARD_HTML,
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
      );
    }

    if (path === "/sandbox.html") {
      return htmlResponse(
        SANDBOX_HTML,
        "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; report-uri /csp-report",
      );
    }

    if (path === "/sauce.html") {
      return htmlResponse(SAUCE_HTML);
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
