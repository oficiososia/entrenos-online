/**
 * La CSP de scripts con nonce (auditoría 13-dic-2026): la política, el modo
 * (Report-Only por defecto) y que el proxy la pasa a Next en la PETICIÓN.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: null, error: null }) } }),
}));

import {
  modoCspScripts,
  nombreDeLaCabeceraCsp,
  nonceNuevo,
  politicaDeScripts,
} from "@/lib/seguridad/csp-scripts";
import { proxy } from "@/proxy";

describe("politicaDeScripts", () => {
  it("nonce + strict-dynamic, sin unsafe-inline; unsafe-eval solo en desarrollo", () => {
    const p = politicaDeScripts("YWJj");
    expect(p).toContain("script-src 'self' 'nonce-YWJj' 'strict-dynamic'");
    expect(p).not.toContain("unsafe-inline");
    expect(p).not.toContain("unsafe-eval");
    expect(politicaDeScripts("YWJj", { dev: true })).toContain("'unsafe-eval'");
    // Lo que ya imponía cabeceras.ts va también, por si una pisa a la otra.
    expect(p).toContain("frame-ancestors 'none'");
    expect(p).toContain("object-src 'none'");
  });

  it("un nonce raro no entra en la cabecera", () => {
    expect(() => politicaDeScripts("a'; script-src *")).toThrow();
  });

  it("nonces nuevos: base64 de 128 bits y distintos", () => {
    const a = nonceNuevo();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(nonceNuevo()).not.toBe(a);
  });
});

describe("modo", () => {
  it("Report-Only por defecto; estricta solo con CSP_SCRIPTS=estricta", () => {
    expect(modoCspScripts({})).toBe("apagada");
    expect(modoCspScripts({ CSP_SCRIPTS: "otra" })).toBe("apagada");
    expect(modoCspScripts({ CSP_SCRIPTS: "report-only" })).toBe("report-only");
    expect(modoCspScripts({ CSP_SCRIPTS: "estricta" })).toBe("estricta");
    expect(nombreDeLaCabeceraCsp("report-only")).toBe("Content-Security-Policy-Report-Only");
    expect(nombreDeLaCabeceraCsp("estricta")).toBe("Content-Security-Policy");
  });
});

describe("proxy", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("apagada por defecto: ni política ni nonce", async () => {
    vi.stubEnv("CSP_SCRIPTS", "");
    const r = await proxy(new NextRequest("https://app.test/athletes"));
    expect(r.headers.get("Content-Security-Policy-Report-Only")).toBeNull();
    expect(r.headers.get("x-middleware-request-x-nonce")).toBeNull();
  });

  it("pone la política en la respuesta y el MISMO nonce en la petición que ve Next", async () => {
    vi.stubEnv("CSP_SCRIPTS", "report-only");
    const r = await proxy(new NextRequest("https://app.test/athletes"));
    const politica = r.headers.get("Content-Security-Policy-Report-Only")!;
    const nonce = /'nonce-([^']+)'/.exec(politica)?.[1];
    expect(nonce).toBeTruthy();
    // NextResponse.next({ request: { headers } }) las reenvía como x-middleware-request-*.
    expect(r.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(r.headers.get("x-middleware-request-content-security-policy-report-only")).toBe(politica);
  });
});
