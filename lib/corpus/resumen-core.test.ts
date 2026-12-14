import { beforeEach, describe, expect, it, vi } from "vitest";

// El SDK de verdad salvo `generateObject`: así corre el envoltorio REAL
// (`generateObjectGuarded`, con su guarda de salida vacía) sin llamar a nadie.
const generateObjectMock = vi.fn();
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}));

import { NoObjectGeneratedError } from "ai";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { RESUMEN_GUARDAS, type ResumenLlm } from "@/lib/ai/resumen-temporada-historica";
import { DIAS_MINIMOS_PARA_RESUMIR } from "@/lib/corpus/minimo-para-resumir";
import { costeDeUso, generarResumenDeTemporada } from "@/lib/corpus/resumen-core";

const COACH = "99999999-9999-4999-8999-999999999999";
const PERFIL = "11111111-1111-4111-8111-111111111111";
const TEMPORADA = "33333333-3333-4333-8333-333333333333";
const USO = { inputTokens: 14_000, outputTokens: 5_000 };
const AHORA = new Date("2026-10-15T10:00:00.000Z");

function temporada(extra: Record<string, unknown> = {}) {
  return {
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
    ...extra,
  };
}

function fila(n: number, dia: string, titulo: string, descripcion = "20'Z1") {
  return {
    id: `fila-${n}`,
    perfil_id: PERFIL,
    importacion_id: "imp",
    huella: `${PERFIL}|${dia}|run|${n}`,
    workout_day: dia,
    tipo: "Run",
    titulo,
    descripcion,
    duracion_planificada_h: 1,
    distancia_planificada_m: null,
  };
}

/** «2024-08-06» + n semanas. */
const semanasDespues = (n: number) => new Date(Date.UTC(2024, 7, 6 + 7 * n)).toISOString().slice(0, 10);

/** Rodajes semanales desde agosto, sin nombres: lo que falta para llegar a `n` días planificados. */
const relleno = (n: number) => Array.from({ length: n }, (_, i) => fila(100 + i, semanasDespues(i), "Rodaje Z1"));

const FILAS = [
  fila(1, "2024-07-09", "8x2' Z4 con Lucía"),
  fila(2, "2024-07-16", "4x6' Z4", "4x6' Z4 r=2' (Fernández a tope)"),
  fila(3, "2024-07-23", "3x8' Z4"),
  // Hasta el mínimo para resumir, ni uno más.
  ...relleno(DIAS_MINIMOS_PARA_RESUMIR - 3),
];

function bd(extraTemporada: Record<string, unknown> = {}, filas = FILAS) {
  return new BdFalsa({
    corpus_temporadas: [temporada(extraTemporada)],
    corpus_sesiones: filas,
    athletes: [
      { id: "a1", coach_id: COACH, first_name: "Lucía", last_name: "Fernández" },
      { id: "a2", coach_id: "otro-coach", first_name: "Rigoberto", last_name: "Nadie" },
    ],
  });
}

const BUENA: ResumenLlm = {
  idea: { texto: "Umbral de carrera en julio.", citas: { semanas: ["2024-07-08"], sesiones: [] } },
  bloques: [
    {
      desde: "2024-07-08",
      hasta: "2024-07-28",
      fase: "construccion",
      foco: "umbral de carrera Z4",
      cierre: "consolidacion",
      citas: { semanas: ["2024-07-08", "2024-07-15", "2024-07-22"], sesiones: ["s1", "s2", "s3"] },
    },
  ],
  competiciones: [],
  calendario_club: null,
  progresiones: [],
};

const registrarUso = vi.fn();

beforeEach(() => {
  generateObjectMock.mockReset();
  registrarUso.mockReset();
  registrarUso.mockResolvedValue(null);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const generar = (b: BdFalsa) =>
  generarResumenDeTemporada(b.cliente(), { temporadaId: TEMPORADA, coachId: COACH }, { registrarUso, ahora: () => AHORA });

describe("generarResumenDeTemporada — éxito", () => {
  it("guarda el resumen con sus ids, el modelo, el coste y la fecha, y registra el uso", async () => {
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO, finishReason: "stop" });
    const b = bd();

    const r = await generar(b);

    expect(r.ok).toBe(true);
    const t = b.filas("corpus_temporadas")[0]!;
    expect(t).toMatchObject({
      estado: "generado",
      modelo: "anthropic/claude-opus-5-5",
      generado_at: AHORA.toISOString(),
      coste_usd: costeDeUso(USO as never, "anthropic/claude-opus-5-5"),
      error_mensaje: null,
    });
    const resumen = t.resumen as { bloques: Array<{ citas: { sesiones: string[] } }> };
    expect(resumen.bloques[0]!.citas.sesiones).toEqual(["fila-1", "fila-2", "fila-3"]);
    expect(registrarUso).toHaveBeenCalledTimes(1);
    expect(registrarUso.mock.calls[0]![0]).toMatchObject({
      task: "season_history_summary",
      usage: USO,
      userId: COACH,
      metadata: { temporada_id: TEMPORADA, resultado: "ok", afirmaciones: 2 },
    });
  });

  it("llama con las guardas: sin reintento, con tope de salida y esfuerzo bajo", async () => {
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO });

    await generar(bd());

    const arg = generateObjectMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(arg.maxRetries).toBe(0);
    expect(arg.maxOutputTokens).toBe(RESUMEN_GUARDAS.maxOutputTokens);
    expect(arg.providerOptions).toEqual({ anthropic: { effort: "low" } });
  });

  it("los nombres del roster NO llegan al modelo (y el de otro entrenador no se lee)", async () => {
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO });

    await generar(bd());

    const { prompt, system } = generateObjectMock.mock.calls[0]![0] as { prompt: string; system: string };
    const plano = (prompt + system).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    expect(plano).not.toContain("lucia");
    expect(plano).not.toContain("fernandez");
    expect(prompt).toContain("[atleta]");
  });

  it("regenerar una temporada con veredicto la devuelve a pendiente (el veredicto era sobre el resumen anterior)", async () => {
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO });
    const b = bd({
      estado: "generado",
      resumen: { version: 1 },
      modelo: "openai/gpt-5",
      generado_at: "2026-10-01T00:00:00Z",
      veredicto: "corregido",
      veredicto_texto: "Era base, no umbral",
      veredicto_at: "2026-10-02T00:00:00Z",
    });

    await generar(b);

    expect(b.filas("corpus_temporadas")[0]).toMatchObject({
      estado: "generado",
      veredicto: "pendiente",
      veredicto_texto: null,
      veredicto_at: null,
    });
  });
});

describe("generarResumenDeTemporada — la regla del importador: sesiones nuevas lo dejan viejo", () => {
  it("generado_at es el momento en que LEYÓ las sesiones, no el de guardar", async () => {
    let reloj = 0;
    const horas = ["2026-10-15T10:00:00.000Z", "2026-10-15T10:04:00.000Z"];
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO });
    const b = bd();

    await generarResumenDeTemporada(
      b.cliente(),
      { temporadaId: TEMPORADA, coachId: COACH },
      { registrarUso, ahora: () => new Date(horas[Math.min(reloj++, 1)]!) },
    );

    expect(b.filas("corpus_temporadas")[0]!.generado_at).toBe(horas[0]);
  });

  it("lo que entra mientras el modelo escribe deja la temporada en pendiente (409, con su coste)", async () => {
    const b = bd();
    generateObjectMock.mockImplementation(async () => {
      // Otra pestaña importa un día nuevo de esta temporada mientras tanto.
      b.tablas.corpus_sesiones!.push({ ...fila(4, "2024-07-30", "Z1"), created_at: "2026-10-15T10:02:00.000Z" });
      return { object: BUENA, usage: USO };
    });

    const r = await generar(b);

    expect(r).toMatchObject({ ok: false, status: 409, codigo: "caducada", costeUsd: costeDeUso(USO as never, "anthropic/claude-opus-5-5") });
    expect(registrarUso).toHaveBeenCalledTimes(1);
    expect(b.filas("corpus_temporadas")[0]).toMatchObject({ estado: "pendiente", resumen: null, veredicto: "pendiente" });
  });

  it("lo que ya estaba antes de leer no lo deja viejo", async () => {
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO });
    const b = bd({}, FILAS.map((f) => ({ ...f, created_at: "2026-10-14T09:00:00.000Z" })));

    expect((await generar(b)).ok).toBe(true);
    expect(b.filas("corpus_temporadas")[0]!.estado).toBe("generado");
  });
});

describe("generarResumenDeTemporada — fallos: el coste se registra SIEMPRE", () => {
  it("el modelo agota el tope sin devolver nada: uso registrado, estado error con su coste, 502", async () => {
    generateObjectMock.mockRejectedValue(
      new NoObjectGeneratedError({
        message: "No object generated: could not parse the response.",
        text: "",
        response: { id: "r", timestamp: new Date(0), modelId: "gpt-5" },
        usage: { inputTokens: 14_000, outputTokens: 16_000 } as never,
        finishReason: "length",
      }),
    );
    const b = bd();

    const r = await generar(b);

    expect(r).toMatchObject({ ok: false, status: 502, codigo: "ia" });
    expect(registrarUso).toHaveBeenCalledTimes(1);
    expect(registrarUso.mock.calls[0]![0]).toMatchObject({
      usage: { inputTokens: 14_000, outputTokens: 16_000 },
      metadata: { resultado: "fallo", uso_desconocido: false },
    });
    const t = b.filas("corpus_temporadas")[0]!;
    expect(t.estado).toBe("error");
    expect(t.coste_usd).toBeGreaterThan(0.15);
    expect(String(t.error_mensaje)).not.toMatch(/No object generated/);
    expect(t.resumen).toBeNull();
  });

  it("vacío TRAS SANEAR (ningún bloque se sostiene) es un fallo con su coste, no un resumen vacío guardado", async () => {
    generateObjectMock.mockResolvedValue({
      object: { ...BUENA, bloques: [{ ...BUENA.bloques[0]!, citas: { semanas: [], sesiones: ["s999"] } }] },
      usage: USO,
      finishReason: "stop",
    });
    const b = bd();

    const r = await generar(b);

    expect(r).toMatchObject({ ok: false, codigo: "ia", costeUsd: costeDeUso(USO as never, "anthropic/claude-opus-5-5") });
    expect(registrarUso.mock.calls[0]![0]).toMatchObject({ usage: USO, metadata: { resultado: "fallo" } });
    expect(b.filas("corpus_temporadas")[0]).toMatchObject({ estado: "error", resumen: null });
  });

  it("un timeout no trae uso: se registra el intento diciendo que el uso no se sabe, y el coste queda null (no 0)", async () => {
    generateObjectMock.mockRejectedValue(Object.assign(new Error("aborted"), { name: "AbortError" }));
    const b = bd();

    const r = await generar(b);

    expect(r).toMatchObject({ ok: false, costeUsd: null });
    expect(registrarUso.mock.calls[0]![0]).toMatchObject({ usage: null, metadata: { uso_desconocido: true } });
    expect(b.filas("corpus_temporadas")[0]!.coste_usd).toBeNull();
  });

  it("un fallo al REGENERAR no borra el resumen que ya había ni su veredicto", async () => {
    generateObjectMock.mockRejectedValue(new Error("boom"));
    const antes = {
      estado: "generado",
      resumen: { version: 1, bueno: true },
      modelo: "openai/gpt-5",
      generado_at: "2026-10-01T00:00:00Z",
      coste_usd: 0.08,
      veredicto: "confirmado",
      veredicto_at: "2026-10-02T00:00:00Z",
    };
    const b = bd(antes);

    const r = await generar(b);

    expect(r.ok).toBe(false);
    expect(registrarUso).toHaveBeenCalledTimes(1);
    expect(b.filas("corpus_temporadas")[0]).toMatchObject(antes);
  });

  it("un fallo no pisa un resumen que OTRA pestaña generó mientras tanto", async () => {
    const b = bd();
    const deLaOtra = {
      estado: "generado",
      resumen: { version: 1, de_la_otra: true },
      modelo: "openai/gpt-5",
      generado_at: "2026-10-15T10:01:00.000Z",
    };
    generateObjectMock.mockImplementation(async () => {
      Object.assign(b.tablas.corpus_temporadas![0]!, deLaOtra);
      throw new Error("boom");
    });

    const r = await generar(b);

    expect(r).toMatchObject({ ok: false, codigo: "ia" });
    expect(b.filas("corpus_temporadas")[0]).toMatchObject(deLaOtra);
  });
});

describe("generarResumenDeTemporada — lo que no llega a llamar", () => {
  it("sin filas planificadas no gasta: 409, sin llamada y sin uso", async () => {
    const r = await generar(bd({}, []));
    expect(r).toMatchObject({ ok: false, status: 409, codigo: "pocos_dias", mensaje: "Esta temporada no tiene nada planificado que resumir." });
    expect(generateObjectMock).not.toHaveBeenCalled();
    expect(registrarUso).not.toHaveBeenCalled();
  });

  it("por debajo del mínimo de días tampoco (1 día, como la 26/27 del 15-oct, o uno menos del mínimo): 409 sin llamada", async () => {
    for (const filas of [FILAS.slice(0, 1), FILAS.slice(0, DIAS_MINIMOS_PARA_RESUMIR - 1)]) {
      const b = bd({}, filas);
      const r = await generar(b);
      expect(r).toMatchObject({
        ok: false,
        status: 409,
        codigo: "pocos_dias",
        mensaje: `Esta temporada tiene ${filas.length} días planificados: para resumirla hacen falta al menos ${DIAS_MINIMOS_PARA_RESUMIR}.`,
      });
      // Ni se marca como error ni se apunta coste: no ha pasado nada.
      expect(b.filas("corpus_temporadas")[0]).toMatchObject({ estado: "pendiente", coste_usd: null, error_mensaje: null });
    }
    expect(generateObjectMock).not.toHaveBeenCalled();
    expect(registrarUso).not.toHaveBeenCalled();
  });

  it("con el mínimo justo, sí llama", async () => {
    generateObjectMock.mockResolvedValue({ object: BUENA, usage: USO, finishReason: "stop" });
    expect(FILAS).toHaveLength(DIAS_MINIMOS_PARA_RESUMIR);
    expect((await generar(bd())).ok).toBe(true);
    expect(generateObjectMock).toHaveBeenCalledTimes(1);
  });

  it("si no se puede leer el roster NO se envía nada (no hay garantía de borrar los nombres)", async () => {
    const b = bd();
    b.fallar("athletes", "select", { code: "57014", message: "statement timeout" });

    const r = await generar(b);

    expect(r).toMatchObject({ ok: false, status: 500, codigo: "roster" });
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("una tabla que no se puede leer es un error (500), y una temporada ajena es 404", async () => {
    const sinTabla = new BdFalsa();
    sinTabla.ausentes.add("corpus_temporadas");
    expect(await generar(sinTabla)).toMatchObject({ status: 500, codigo: "lectura" });
    expect(await generar(new BdFalsa({ corpus_temporadas: [] }))).toMatchObject({ status: 404, codigo: "no_existe" });
    expect(generateObjectMock).not.toHaveBeenCalled();
  });
});

describe("costeDeUso", () => {
  it("sin uso es null (no se sabe), no 0; con uso, el precio de gpt-5 a 6 decimales", () => {
    expect(costeDeUso(undefined, "openai/gpt-5")).toBeNull();
    // 14.000 × 1,25 $/M + 5.000 × 10 $/M = 0,0175 + 0,05
    expect(costeDeUso(USO as never, "openai/gpt-5")).toBe(0.0675);
    // Y con Claude Opus 5.5, el de la tarea desde el 14-dic: 14.000 × 4 + 5.000 × 20.
    expect(costeDeUso(USO as never, "anthropic/claude-opus-5-5")).toBe(0.156);
  });
});
