/**
 * route.test.ts — el 503 de "no configurado", visto desde fuera.
 *
 * Este test existe por un fallo MEDIDO: el 2026-09-21 `/api/mcp` en producción
 * respondía 503 a todo, y el cuerpo que devolvía a CUALQUIERA, sin autenticar,
 * era la lista de variables de configuración que le faltaban. Nadie lo había
 * comprobado nunca contra producción porque no había ningún test que mirase la
 * RESPUESTA (los de `lib/mcp/*` miran la config y el transporte, no el cuerpo
 * que sale por el cable).
 *
 * Lo que se fija aquí, que es contrato y no detalle:
 *
 * (a) Falte la que falte de las cuatro → 503 con un CÓDIGO estable.
 * (b) El cuerpo no nombra NINGUNA variable de entorno y no contiene NINGÚN
 *     valor. Se comprueba sobre el texto crudo de la respuesta, no sobre
 *     campos concretos: si alguien añade mañana un campo "pista" con el
 *     nombre dentro, este test lo caza igual.
 * (c) El detalle SÍ está — en el log del servidor, que es el canal del dueño.
 *     Con nombres; tampoco ahí valores.
 * (d) El 401 no nombra `MCP_API_TOKEN`: quien llega ahí aún no ha probado ser
 *     el dueño.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { GET, POST } from "./route";
import {
  MCP_ENV_KEYS,
  MCP_NOT_CONFIGURED_CODE,
  MIN_TOKEN_LENGTH,
} from "@/lib/mcp/config";

/* -------------------------------------------------------------------------- */
/* Entorno de mentira                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Valores que NO deben aparecer jamás en una respuesta. Se eligen distinguibles
 * a propósito (nada de "x" o "test") para que buscarlos en el cuerpo no dé
 * falsos positivos contra palabras sueltas del mensaje.
 */
const VALORES = {
  [MCP_ENV_KEYS.supabaseUrl]: "https://proyectofalso.supabase.co",
  [MCP_ENV_KEYS.supabaseKey]: "sb_secret_valordementira_nunca_visible",
  [MCP_ENV_KEYS.token]: "K".repeat(MIN_TOKEN_LENGTH + 8),
  [MCP_ENV_KEYS.coach]: "a328f334-d204-41c7-9eef-56a3ebe3bf2e",
} as const;

const TODAS = Object.keys(VALORES) as (keyof typeof VALORES)[];

const ENV_ORIGINAL = { ...process.env };

/** Pone las cuatro variables, menos la que se pida quitar. */
function ponEntorno(quitar?: string) {
  for (const clave of TODAS) {
    if (clave === quitar) delete process.env[clave];
    else process.env[clave] = VALORES[clave];
  }
}

function peticion(method: "GET" | "POST", headers: HeadersInit = {}) {
  return new Request("https://ejemplo.test/api/mcp", {
    method,
    headers,
    ...(method === "POST"
      ? {
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/list",
            params: {},
          }),
        }
      : {}),
  });
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
  process.env = { ...ENV_ORIGINAL };
});

/** Todas las líneas que `logEvent` escribió como warn, ya parseadas. */
function lineasDeLog(): Record<string, unknown>[] {
  const llamadas = warn.mock.calls as unknown as unknown[][];
  return llamadas
    .map((args) => {
      try {
        return JSON.parse(String(args[0])) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((x): x is Record<string, unknown> => x !== null);
}

/* -------------------------------------------------------------------------- */
/* (a) + (b) El cuerpo del 503                                                 */
/* -------------------------------------------------------------------------- */

describe("503 sin configurar: dice que no está configurado y NADA más", () => {
  it.each(TODAS)("falta %s → 503 con código estable", async (clave) => {
    ponEntorno(clave);

    const res = await GET(peticion("GET"));
    expect(res.status).toBe(503);

    const crudo = await res.text();
    const cuerpo = JSON.parse(crudo) as Record<string, unknown>;
    expect(cuerpo.codigo).toBe(MCP_NOT_CONFIGURED_CODE);

    // El nombre de la variable que falta NO sale. Ni el de ninguna otra.
    for (const nombre of TODAS) expect(crudo).not.toContain(nombre);
    // Y desde luego ningún valor.
    for (const valor of Object.values(VALORES)) expect(crudo).not.toContain(valor);
    // El campo viejo, el que lo publicaba, no vuelve por la puerta de atrás.
    expect(cuerpo).not.toHaveProperty("faltan");
  });

  it("sin ninguna de las cuatro, el cuerpo sigue siendo el mismo", async () => {
    for (const clave of TODAS) delete process.env[clave];

    const res = await POST(peticion("POST", { "content-type": "application/json" }));
    expect(res.status).toBe(503);

    const crudo = await res.text();
    expect(JSON.parse(crudo).codigo).toBe(MCP_NOT_CONFIGURED_CODE);
    for (const nombre of TODAS) expect(crudo).not.toContain(nombre);
  });

  it("POST y GET responden igual (los dos pasan por la misma puerta)", async () => {
    ponEntorno(MCP_ENV_KEYS.token);

    const [g, p] = await Promise.all([
      GET(peticion("GET")),
      POST(peticion("POST", { "content-type": "application/json" })),
    ]);

    expect(g.status).toBe(503);
    expect(p.status).toBe(503);
    expect(await g.text()).toBe(await p.text());
  });
});

/* -------------------------------------------------------------------------- */
/* (c) El detalle vive en el log                                               */
/* -------------------------------------------------------------------------- */

describe("el log del servidor SÍ dice qué falta (nombres, nunca valores)", () => {
  it.each(TODAS)("falta %s → aparece en el log", async (clave) => {
    ponEntorno(clave);

    await GET(peticion("GET"));

    const evento = lineasDeLog().find((l) => l.status === "no_configurado");
    expect(evento, "no se registró el evento mcp.request/no_configurado").toBeDefined();
    expect(evento!.event).toBe("mcp.request");
    expect(evento!.codigo).toBe(MCP_NOT_CONFIGURED_CODE);
    expect(evento!.missing).toContain(clave);

    // El log es del dueño, pero tampoco ahí se escriben valores.
    const linea = JSON.stringify(evento);
    for (const valor of Object.values(VALORES)) expect(linea).not.toContain(valor);
  });

  it("con las cuatro puestas no se registra el fallo de configuración", async () => {
    ponEntorno();

    // Sin Authorization: se queda en el 401, sin tocar Supabase.
    const res = await GET(peticion("GET"));
    expect(res.status).toBe(401);
    expect(lineasDeLog().some((l) => l.status === "no_configurado")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* (d) El 401 tampoco nombra la variable                                       */
/* -------------------------------------------------------------------------- */

describe("401 no autorizado", () => {
  it.each([
    ["sin cabecera", {}],
    ["con un bearer equivocado", { authorization: "Bearer no-es-el-token-bueno" }],
    ["con otro esquema", { authorization: `Basic ${VALORES[MCP_ENV_KEYS.token]}` }],
  ])("%s → 401 sin nombrar la variable ni el token", async (_caso, headers) => {
    ponEntorno();

    const res = await GET(peticion("GET", headers as HeadersInit));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("Bearer");

    const crudo = await res.text();
    expect(crudo).not.toContain(MCP_ENV_KEYS.token);
    expect(crudo).not.toContain(VALORES[MCP_ENV_KEYS.token]);
  });
});
