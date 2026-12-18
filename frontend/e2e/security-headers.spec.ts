import { expect, test } from "@playwright/test";

// Reviewed policy and exceptions: docs/security/release-assurance.md.
for (const path of ["/", "/verify", "/explore", "/privacy", "/api/health"]) {
  test(`security baseline: ${path}`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), `Unexpected response from ${path}`).toBe(200);
    const h = response.headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
    expect(h["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=(), payment=()");
    const csp = h["content-security-policy"] ?? "";
    const directives = new Map(csp.split(";").map(part => {
      const [key, ...values] = part.trim().split(/\s+/);
      return [key, values.join(" ")];
    }));
    for (const [key, value] of Object.entries({
      "default-src": "'self'", "object-src": "'none'", "base-uri": "'self'",
      "frame-ancestors": "'none'", "form-action": "'self'",
      "script-src": "'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
      "style-src": "'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://fonts.googleapis.com",
    })) expect(directives.get(key), key).toBe(value);
    for (const cookie of response.headersArray().filter(header => header.name.toLowerCase() === "set-cookie")) {
      // No cookies are expected on these anonymous routes. If introduced, they
      // must meet the session baseline before a separate exception is reviewed.
      expect(cookie.value).toMatch(/;\s*HttpOnly(?:;|$)/i);
      expect(cookie.value).toMatch(/;\s*Secure(?:;|$)/i);
      expect(cookie.value).toMatch(/;\s*SameSite=(?:Lax|Strict)(?:;|$)/i);
      expect(cookie.value).toMatch(/;\s*Path=\/(?:;|$)/i);
      expect(cookie.value).not.toMatch(/;\s*Domain=/i);
    }
  });
}
