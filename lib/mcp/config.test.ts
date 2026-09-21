/**
 * config.test.ts — la PUERTA del servidor MCP.
 *
 * Lo que se verifica aquí no es "que lea bien unas variables": es que el
 * endpoint no pueda quedarse a medio configurar sirviendo datos, y que el
 * token no se pueda adivinar. Concretamente:
 *
 * (a) Falta cualquiera de las 4 variables → la config NO es válida y dice
 *     exactamente cuáles faltan (el 503 de la ruta se construye con eso).
 * (b) Un token corto y un MCP_COACH_USER_ID que no es uuid cuentan como
 *     "falta" — configurado a medias es peor que sin configurar.
 * (c) `isAuthorized` solo acepta el token exacto: ni prefijos, ni el header
 *     sin `Bearer`, ni — el caso peligroso — un `expectedToken` vacío que
 *     dejaría pasar a cualquiera.
 * (d) La comparación es de tiempo constante y NO lanza con longitudes
 *     distintas (lanzar es en sí un canal lateral que revela la longitud).
 */

import { describe, it, expect } from "vitest";

import {
  MCP_ENV_KEYS,
  MIN_TOKEN_LENGTH,
  describeMcpConfig,
  isAuthorized,
  parseBearer,
  readMcpConfig,
  timingSafeEqualString,
} from "./config";

const TOKEN = "t".repeat(MIN_TOKEN_LENGTH + 8);
const COACH = "a328f334-d204-41c7-9eef-56a3ebe3bf2e";

function env(overrides: Record<string, string | undefined> = {}) {
  return {
    [MCP_ENV_KEYS.supabaseUrl]: "https://proj.supabase.co",
    [MCP_ENV_KEYS.supabaseKey]: "sb_secret_xxx",
    [MCP_ENV_KEYS.token]: TOKEN,
    [MCP_ENV_KEYS.coach]: COACH,
    ...overrides,
  };
}

describe("readMcpConfig", () => {
  it("acepta un entorno completo", () => {
    const res = readMcpConfig(env());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.config.coachUserId).toBe(COACH);
      expect(res.config.apiToken).toBe(TOKEN);
    }
  });

  it("sin ninguna variable, enumera las cuatro que faltan", () => {
    const res = readMcpConfig({});
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.missing.sort()).toEqual(
        [
          MCP_ENV_KEYS.coach,
          MCP_ENV_KEYS.supabaseKey,
          MCP_ENV_KEYS.supabaseUrl,
          MCP_ENV_KEYS.token,
        ].sort(),
      );
    }
  });

  it.each([
    [MCP_ENV_KEYS.supabaseUrl],
    [MCP_ENV_KEYS.supabaseKey],
    [MCP_ENV_KEYS.token],
    [MCP_ENV_KEYS.coach],
  ])("falta %s → no válida", (key) => {
    const res = readMcpConfig(env({ [key]: undefined }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.missing).toContain(key);
  });

  it("un token demasiado corto cuenta como que falta", () => {
    const res = readMcpConfig(env({ [MCP_ENV_KEYS.token]: "corto" }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.missing).toEqual([MCP_ENV_KEYS.token]);
  });

  it("un coach que no es uuid cuenta como que falta", () => {
    const res = readMcpConfig(env({ [MCP_ENV_KEYS.coach]: "el-coach" }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.missing).toEqual([MCP_ENV_KEYS.coach]);
  });

  it("los espacios sobrantes no cuelan como valor", () => {
    const res = readMcpConfig(env({ [MCP_ENV_KEYS.supabaseUrl]: "   " }));
    expect(res.ok).toBe(false);
  });
});

/**
 * `describeMcpConfig` es lo que pinta la pantalla `/agentes`. Su contrato es
 * estrecho a propósito: NOMBRES y un booleano. Lo que se fija aquí es que por
 * ese camino no pueda salir jamás un valor, ni ahora ni cuando alguien lo
 * amplíe — se comprueba sobre el JSON entero del resultado, no sobre campos.
 */
describe("describeMcpConfig", () => {
  it("con el entorno completo, configurado y sin lista", () => {
    expect(describeMcpConfig(env())).toEqual({ configurado: true, faltan: [] });
  });

  it("sin nada, enumera las cuatro que faltan", () => {
    const estado = describeMcpConfig({});
    expect(estado.configurado).toBe(false);
    expect(estado.faltan.sort()).toEqual(
      [
        MCP_ENV_KEYS.coach,
        MCP_ENV_KEYS.supabaseKey,
        MCP_ENV_KEYS.supabaseUrl,
        MCP_ENV_KEYS.token,
      ].sort(),
    );
  });

  it("NUNCA devuelve un valor, ni el token ni la clave", () => {
    const entorno = env();
    const secretos = Object.values(entorno);

    for (const estado of [describeMcpConfig(entorno), describeMcpConfig({})]) {
      const serializado = JSON.stringify(estado);
      for (const secreto of secretos) expect(serializado).not.toContain(secreto);
    }
  });

  it("un token corto sale como que falta, sin decir cuánto medía", () => {
    const estado = describeMcpConfig(env({ [MCP_ENV_KEYS.token]: "corto" }));
    expect(estado.faltan).toEqual([MCP_ENV_KEYS.token]);
    expect(JSON.stringify(estado)).not.toContain("corto");
  });
});

describe("parseBearer", () => {
  it("extrae el token del header", () => {
    expect(parseBearer(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(parseBearer(`bearer ${TOKEN}`)).toBe(TOKEN);
    expect(parseBearer(`  Bearer   ${TOKEN}  `)).toBe(TOKEN);
  });

  it("devuelve null si no hay header o no es Bearer", () => {
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer("")).toBeNull();
    expect(parseBearer(TOKEN)).toBeNull();
    expect(parseBearer(`Basic ${TOKEN}`)).toBeNull();
  });
});

describe("isAuthorized", () => {
  it("acepta el token exacto", () => {
    expect(isAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
  });

  it("rechaza token distinto, prefijo, sufijo y header ausente", () => {
    expect(isAuthorized(`Bearer ${TOKEN}x`, TOKEN)).toBe(false);
    expect(isAuthorized(`Bearer ${TOKEN.slice(0, -1)}`, TOKEN)).toBe(false);
    expect(isAuthorized(`Bearer ${TOKEN.toUpperCase()}`, TOKEN)).toBe(false);
    expect(isAuthorized(null, TOKEN)).toBe(false);
    expect(isAuthorized(undefined, TOKEN)).toBe(false);
  });

  it("con expectedToken vacío NO autoriza a nadie (ni con header vacío)", () => {
    // El caso degenerado que dejaría el endpoint abierto si la config se
    // colara a medias. La ruta ya no llega aquí sin config, pero la función
    // debe ser segura por sí misma.
    expect(isAuthorized("Bearer ", "")).toBe(false);
    expect(isAuthorized("Bearer x", "")).toBe(false);
    expect(isAuthorized(null, "")).toBe(false);
  });
});

describe("timingSafeEqualString", () => {
  it("compara por valor", () => {
    expect(timingSafeEqualString("abc", "abc")).toBe(true);
    expect(timingSafeEqualString("abc", "abd")).toBe(false);
  });

  it("no lanza con longitudes distintas (el throw sería un canal lateral)", () => {
    expect(() => timingSafeEqualString("a", "abcdefghij")).not.toThrow();
    expect(timingSafeEqualString("a", "abcdefghij")).toBe(false);
    expect(timingSafeEqualString("", "x")).toBe(false);
    expect(timingSafeEqualString("", "")).toBe(true);
  });
});
