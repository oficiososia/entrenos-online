import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La ruta de punta a punta, sin red ni base: el cliente de Supabase es la base
 * falsa del importador, el SDK solo tiene doble en `generateObject`, y
 * `recordAiUsage` es un espía. Lo que se prueba es lo que el encargo exige de
 * la ruta: valida el borde y registra el uso TAMBIÉN cuando la IA falla.
 */

const { generateObjectMock, recordAiUsageMock, bdRef } = vi.hoisted(() => ({
  generateObjectMock: vi.fn(),
  recordAiUsageMock: vi.fn(),
  bdRef: { actual: null as null | { cliente: () => unknown } },
}));

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}));
vi.mock("@/lib/auth", () => ({ requireCoach: async () => ({ id: COACH }),
  requireCoachPage: async () => ({ id: COACH }),
  getCurrentCoach: async () => ({ id: COACH }),
  coachDeLaRuta: async () => ({ user: { id: COACH }, respuesta: null }),
  requireUser: async () => ({ id: COACH }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => bdRef.actual!.cliente() }));
vi.mock("@/lib/ai/usage-recorder", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/usage-recorder")>()),
  recordAiUsage: (...args: unknown[]) => recordAiUsageMock(...args),
}));

import { NoObjectGeneratedError } from "ai";

import { DIAS_MINIMOS_PARA_RESUMIR } from "@/lib/corpus/minimo-para-resumir";
import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { POST, maxDuration } from "./route";

const COACH = "99999999-9999-4999-8999-999999999999";
const PERFIL = "11111111-1111-4111-8111-111111111111";
const TEMPORADA = "33333333-3333-4333-8333-333333333333";

function bd() {
  return new BdFalsa({
    corpus_temporadas: [
      {
        id: TEMPORADA,
        perfil_id: PERFIL,
        desde: "2024-07-01",
        hasta: "2025-06-30",
        perfil_entonces: {},
        estado: "pendiente",
        resumen: null,
        modelo: null,
        coste_usd: null,
        error_mensaje: null,
        generado_at: null,
        veredicto: "pendiente",
        veredicto_texto: null,
        veredicto_at: null,
      },
    ],
    // La primera es la que cita el resumen; el resto, hasta el mínimo para resumir.
    corpus_sesiones: Array.from({ length: DIAS_MINIMOS_PARA_RESUMIR }, (_, i) => {
      const dia = new Date(Date.UTC(2024, 6, 9 + 7 * i)).toISOString().slice(0, 10);
      return {
        id: `fila-${i + 1}`,
        perfil_id: PERFIL,
        importacion_id: "imp",
        huella: `${PERFIL}|${dia}|run|1`,
        workout_day: dia,
        tipo: "Run",
        titulo: i === 0 ? "8x2' Z4" : "Rodaje Z1",
        descripcion: i === 0 ? "8x2' Z4 r=1'" : "45' Z1",
        duracion_planificada_h: 1,
        distancia_planificada_m: null,
      };
    }),
    athletes: [{ id: "a1", coach_id: COACH, first_name: "Ana", last_name: "Pérez" }],
  });
}

const pedir = (body: unknown) =>
  POST(
    new Request("http://localhost/api/corpus/resumen-temporada", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  generateObjectMock.mockReset();
  recordAiUsageMock.mockReset();
  recordAiUsageMock.mockResolvedValue(null);
  bdRef.actual = bd();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("POST /api/corpus/resumen-temporada", () => {
  it("cinco minutos de margen: una temporada por llamada", () => {
    expect(maxDuration).toBe(300);
  });

  it("400 si el cuerpo no es JSON o no trae un uuid; no llama a nadie", async () => {
    expect((await pedir("{no")).status).toBe(400);
    expect((await pedir({ temporadaId: "abc" })).status).toBe(400);
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("200 con el resumen saneado y el coste, y el uso registrado", async () => {
    generateObjectMock.mockResolvedValue({
      object: {
        idea: { texto: "Umbral.", citas: { semanas: ["2024-07-08"], sesiones: [] } },
        bloques: [
          {
            desde: "2024-07-08",
            hasta: "2024-07-14",
            fase: null,
            foco: "umbral de carrera",
            cierre: null,
            citas: { semanas: ["2024-07-08"], sesiones: ["s1"] },
          },
        ],
        competiciones: [],
        calendario_club: null,
        progresiones: [],
      },
      usage: { inputTokens: 1_000, outputTokens: 1_000 },
    });

    const res = await pedir({ temporadaId: TEMPORADA });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.resumen.bloques[0].citas.sesiones).toEqual(["fila-1"]);
    expect(json.coste_usd).toBeGreaterThan(0);
    expect(recordAiUsageMock).toHaveBeenCalledTimes(1);
  });

  it("si la IA falla: 502 con la frase para el entrenador, Y el uso registrado igual", async () => {
    generateObjectMock.mockRejectedValue(
      new NoObjectGeneratedError({
        message: "No object generated: could not parse the response.",
        text: "",
        response: { id: "r", timestamp: new Date(0), modelId: "gpt-5" },
        usage: { inputTokens: 12_000, outputTokens: 16_000 } as never,
        finishReason: "length",
      }),
    );

    const res = await pedir({ temporadaId: TEMPORADA });
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.error).toBe("ia");
    expect(json.message).not.toMatch(/No object generated/);
    expect(json.coste_usd).toBeGreaterThan(0.15);
    expect(recordAiUsageMock).toHaveBeenCalledTimes(1);
    expect(recordAiUsageMock.mock.calls[0]![0]).toMatchObject({
      task: "season_history_summary",
      usage: { inputTokens: 12_000, outputTokens: 16_000 },
      userId: COACH,
    });
  });

  it("409 sin llamar ni gastar si la temporada no llega al mínimo de días (aunque se llame a la ruta a mano)", async () => {
    const b = bd();
    b.tablas.corpus_sesiones!.splice(1);
    bdRef.actual = b;

    const res = await pedir({ temporadaId: TEMPORADA });
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBe("pocos_dias");
    expect(generateObjectMock).not.toHaveBeenCalled();
    expect(recordAiUsageMock).not.toHaveBeenCalled();
  });
});
