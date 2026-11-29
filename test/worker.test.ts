import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("sandbox-test Worker", () => {
  it("serves /health", async () => {
    const res = await SELF.fetch("https://example.com/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: "sandbox-test" });
  });

  it("serves /, /double-iframe.html, and /sauce.html without CSP", async () => {
    for (const path of ["/", "/double-iframe.html", "/sauce.html"]) {
      const res = await SELF.fetch(`https://example.com${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("content-security-policy")).toBeNull();
    }
  });

  it("serves /guard.html with ultra-strict CSP and escaped srcdoc containing 12 vectors", async () => {
    const res = await SELF.fetch("https://example.com/guard.html");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe(
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
    );
    const body = await res.text();
    expect(body).toContain('sandbox="allow-scripts"');
    expect(body).toContain("12. Object/Embed Tag");
  });

  it("serves /sandbox.html with restrictive CSP and report-uri /csp-report", async () => {
    const res = await SELF.fetch("https://example.com/sandbox.html");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; report-uri /csp-report",
    );
    expect(await res.text()).toContain('src="./sauce.html"');
  });

  it("accepts POST /csp-report with 204 null body and rejects GET /csp-report", async () => {
    const postRes = await SELF.fetch("https://example.com/csp-report", {
      method: "POST",
      headers: { "Content-Type": "application/csp-report" },
      body: JSON.stringify({
        "csp-report": { "violated-directive": "img-src", "blocked-uri": "https://example.net/a.png" },
      }),
    });
    expect(postRes.status).toBe(204);
    expect(await postRes.text()).toBe("");

    const getRes = await SELF.fetch("https://example.com/csp-report");
    expect(getRes.status).toBe(405);
  });

  it("returns 404 for unknown routes", async () => {
    const res = await SELF.fetch("https://example.com/missing");
    expect(res.status).toBe(404);
  });
});
