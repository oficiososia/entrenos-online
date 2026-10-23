/**
 * server.test.ts — el CATÁLOGO de tools y el TRANSPORTE.
 *
 * Tres garantías que solo se ven montando el servidor de verdad:
 *
 * (a) Se registran exactamente las tools declaradas en `MCP_TOOL_NAMES` (esa
 *     constante es la que documenta `docs/bd/MCP.md`, así que si divergen, la
 *     documentación miente).
 * (b) TODOS los `inputSchema` se convierten a JSON Schema. El SDK convierte
 *     los esquemas para anunciarlos en `tools/list`; si uno no fuera
 *     convertible (un `z.custom`, un refinement no representable…) el fallo
 *     aparecería en la primera conexión de un cliente real, no en CI. Pedir
 *     aquí el JSON Schema fuerza esa conversión.
 * (c) El protocolo COMPLETO funciona sobre el handler web-estándar que usa
 *     `app/api/mcp/route.ts`: `initialize`, `tools/list`, `tools/call` y el
 *     rechazo de argumentos inválidos, sin levantar ningún servidor. Es lo
 *     más cerca que se puede estar de un cliente MCP real en un test unitario
 *     — y lo que evita descubrir en la primera conexión que el cableado del
 *     transporte estaba mal.
 *
 * Las tools que tocan BD se ejercitan en athletes/plan/catalog/proposals con
 * el cliente mockeado; aquí el cliente es un doble inerte y solo se llama a
 * `measure_workout`, que es pura.
 */

import { describe, it, expect } from "vitest";
import { createMcpHandler } from "@modelcontextprotocol/server";

import type { McpSupabase } from "./client";
import {
  MCP_MAX_TOOL_INPUT_ELEMENTS,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  MCP_TOOL_NAMES,
  buildMcpServer,
  jsonResult,
} from "./server";

const supabase = { from: () => undefined, rpc: () => undefined } as unknown as McpSupabase;

describe("buildMcpServer", () => {
  it("registra el catálogo de tools documentado", () => {
    const server = buildMcpServer({ supabase, coachId: "coach-1" });
    for (const name of MCP_TOOL_NAMES) {
      expect(
        server.toolInputSchemaJson(name),
        `la tool ${name} no está registrada`,
      ).toBeDefined();
    }
  });

  it("no registra ninguna tool fuera del catálogo declarado", () => {
    const server = buildMcpServer({ supabase, coachId: "coach-1" });
    expect(server.toolInputSchemaJson("delete_assignment")).toBeUndefined();
    expect(server.toolInputSchemaJson("create_assignment")).toBeUndefined();
    expect(server.toolInputSchemaJson("update_plan")).toBeUndefined();
  });

  it("todos los inputSchema son convertibles a JSON Schema", () => {
    const server = buildMcpServer({ supabase, coachId: "coach-1" });
    for (const name of MCP_TOOL_NAMES) {
      const schema = server.toolInputSchemaJson(name);
      expect(schema, name).toBeTruthy();
      expect(typeof schema, name).toBe("object");
    }
  });

  it("el esquema de propose_assignment expone las dos formas de proponer", () => {
    const server = buildMcpServer({ supabase, coachId: "coach-1" });
    const schema = server.toolInputSchemaJson("propose_assignment") as {
      properties?: Record<string, unknown>;
      required?: string[];
    };
    expect(Object.keys(schema.properties ?? {})).toEqual(
      expect.arrayContaining([
        "athlete_id",
        "fecha",
        "nota",
        "workout_id",
        "descripcion_libre",
      ]),
    );
    // athlete_id, fecha y nota son obligatorios; el XOR se valida en el módulo.
    expect(schema.required).toEqual(
      expect.arrayContaining(["athlete_id", "fecha", "nota"]),
    );
  });

  it("el servidor se identifica con el nombre del proyecto", () => {
    expect(MCP_SERVER_NAME).toBe("entrenos-online");
  });
});

/* -------------------------------------------------------------------------- */
/* Transporte: el mismo handler que exporta app/api/mcp/route.ts              */
/* -------------------------------------------------------------------------- */

/**
 * Extrae el payload JSON-RPC de la respuesta. El SDK responde `application/
 * json` o `text/event-stream` con un solo evento según cómo clasifique la
 * petición (era moderna vs. fallback stateless de 2025); a un cliente MCP le
 * da igual, y a este test también — lo que importa es el contenido.
 */
async function payloadOf(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  const linea = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("data:"));
  return JSON.parse(linea ? linea.slice(5).trim() : text) as Record<string, unknown>;
}

async function rpc(body: unknown): Promise<{ status: number; payload: Record<string, unknown> }> {
  const handler = createMcpHandler(
    () => buildMcpServer({ supabase, coachId: "coach-1" }),
    { responseMode: "json" },
  );
  try {
    const res = await handler.fetch(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, payload: await payloadOf(res) };
  } finally {
    await handler.close();
  }
}

describe("transporte MCP", () => {
  it("initialize se presenta con el nombre del servidor y su postura", async () => {
    const { status, payload } = await rpc({
      jsonrpc: "2.0",
      id: 0,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
    });

    expect(status).toBe(200);
    const result = payload.result as {
      serverInfo: { name: string; version: string };
      instructions: string;
      capabilities: Record<string, unknown>;
    };
    expect(result.serverInfo).toEqual({
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
    });
    expect(result.capabilities.tools).toBeDefined();
    // Lo primero que lee el modelo al conectarse debe dejar clara la doctrina.
    expect(result.instructions).toMatch(/LECTURA \+ PROPUESTA/u);
    expect(result.instructions).toMatch(/NUNCA escribes el calendario/u);
  });

  it("tools/list anuncia el catálogo completo con su JSON Schema", async () => {
    const { payload } = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });

    const tools = (payload.result as { tools: Array<{ name: string; inputSchema: { type: string } }> })
      .tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
    for (const t of tools) {
      expect(t.inputSchema.type, t.name).toBe("object");
    }
  });

  it("tools/call ejecuta la tool y devuelve JSON en un bloque de texto", async () => {
    const { payload } = await rpc({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "measure_workout",
        arguments: { disciplina: "carrera", descripcion: "10x4'Z4 r=1'30\"" },
      },
    });

    const result = payload.result as {
      content: Array<{ type: string; text: string }>;
      isError?: boolean;
    };
    expect(result.isError).toBeFalsy();
    const medida = JSON.parse(result.content[0]!.text) as Record<string, unknown>;
    expect(medida.medible).toBe(true);
    expect(medida.volumen_en_zona).toBe(2400);
    expect(medida.piezas).toBe(10);
  });

  it("unos argumentos que violan el esquema se rechazan como isError", async () => {
    const { payload } = await rpc({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "measure_workout", arguments: { disciplina: "patinaje" } },
    });

    const result = payload.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/disciplina/u);
  });

  it("unos argumentos con más elementos del tope se cortan antes de la tool", async () => {
    const enorme = Object.fromEntries(
      Array.from({ length: MCP_MAX_TOOL_INPUT_ELEMENTS + 1 }, (_, i) => [`k${i}`, i]),
    );
    const { payload } = await rpc({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "measure_workout",
        arguments: { disciplina: "carrera", descripcion: "10x4'Z4", ...enorme },
      },
    });

    const texto = JSON.stringify(payload);
    expect(texto).toMatch(/maximum of 256 elements/u);
    expect(texto).not.toMatch(/volumen_en_zona/u);
  });

  it("GET responde 405: no hay sesión MCP que reanudar (stateless)", async () => {
    const handler = createMcpHandler(
      () => buildMcpServer({ supabase, coachId: "coach-1" }),
      { responseMode: "json" },
    );
    const res = await handler.fetch(
      new Request("http://localhost/api/mcp", { method: "GET" }),
    );
    await handler.close();
    expect(res.status).toBe(405);
  });
});

describe("jsonResult", () => {
  it("serializa el payload como un bloque de texto JSON compacto", () => {
    const res = jsonResult({ a: 1, b: "x" });
    expect(res.content).toEqual([{ type: "text", text: '{"a":1,"b":"x"}' }]);
    expect(res.isError).toBeUndefined();
  });

  it("marca isError cuando el payload es un error de dominio", () => {
    const res = jsonResult({ error: { codigo: "no_encontrado", mensaje: "nada" } });
    expect(res.isError).toBe(true);
  });
});
