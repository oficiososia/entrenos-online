import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { ajustarTemporadasTrasBorrar, asegurarTemporadas, comprobarQueNoPisan, temporadasDeLosDias } from "./temporadas-core";

// Ids y nombres INVENTADOS.
const COACH = "coach-1";
const ATLETA = "atleta-1";
const PERFIL = "perfil-1";

function base(): BdFalsa {
  return new BdFalsa({
    athletes: [
      {
        id: ATLETA,
        coach_id: COACH,
        first_name: "Ana",
        last_name: "Muestra",
        email: "ana@ejemplo.test",
        weekly_hours_target: 7,
        available_days: [1, 3, 5],
        athlete_discipline_levels: [{ disciplines: { code: "ciclismo" }, athlete_levels: { n: 5 } }],
      },
    ],
    corpus_perfiles: [{ id: PERFIL, coach_id: COACH }],
    corpus_identidad: [{ perfil_id: PERFIL, athlete_id: ATLETA }],
    corpus_sesiones: [],
    corpus_temporadas: [],
  });
}

const sesion = (id: string, dia: string, creada = "2026-10-14T10:00:00.000Z") => ({
  id,
  perfil_id: PERFIL,
  importacion_id: "imp-1",
  huella: `${PERFIL}|${dia}|run|x|1`,
  workout_day: dia,
  tipo: "Run",
  titulo: "x",
  descripcion: "x",
  duracion_planificada_h: 1,
  distancia_planificada_m: null,
  created_at: creada,
});

const generada = (id: string, desde: string, hasta: string, generadoAt: string) => ({
  id,
  perfil_id: PERFIL,
  desde,
  hasta,
  perfil_entonces: { horas_semana: 6 },
  resumen: { idea: "Base y afinamiento" },
  estado: "generado",
  modelo: "gpt-5",
  coste_usd: 0.12,
  error_mensaje: null,
  generado_at: generadoAt,
  veredicto: "corregido",
  veredicto_texto: "El bloque 2 era de fuerza",
  veredicto_at: generadoAt,
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("temporadasDeLosDias — el corte de temporada.ts (1-nov)", () => {
  it("una por temporada, por su primer día", () => {
    const t = temporadasDeLosDias(["2024-10-31", "2024-11-01", "2025-05-15", "2025-10-31", "2025-11-01"]);
    expect([...t.keys()]).toEqual(["2023-11-01", "2024-11-01", "2025-11-01"]);
    expect(t.get("2024-11-01")).toEqual({ inicio: "2024-11-01", fin: "2025-10-31", etiqueta: "24/25" });
  });
});

describe("asegurarTemporadas", () => {
  it("crea las que faltan, pendientes, con la foto anónima de hoy; repetir no crea nada ni pisa", async () => {
    const bd = base();
    const r = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2026-01-01", "2026-02-01", "2026-11-02"]);
    expect(r).toEqual({ ok: true, creadas: 2, aPendiente: 0 });
    expect(bd.filas("corpus_temporadas").map((t) => [t.desde, t.hasta, t.estado, t.veredicto])).toEqual([
      ["2025-11-01", "2026-10-31", "pendiente", "pendiente"],
      ["2026-11-01", "2027-10-31", "pendiente", "pendiente"],
    ]);
    expect(bd.filas("corpus_temporadas")[0].perfil_entonces).toEqual({ niveles: { ciclismo: 5 }, horas_semana: 7, dias_semana: 3 });

    const otra = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2026-01-01"]);
    expect(otra).toEqual({ ok: true, creadas: 0, aPendiente: 0 });
    expect(bd.filas("corpus_temporadas")).toHaveLength(2);
  });

  it("si otra pestaña la crea entre la lectura y la escritura, `on conflict do nothing` no choca ni la pisa", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push({ id: "t-otra", perfil_id: PERFIL, desde: "2025-11-01", hasta: "2026-10-31", perfil_entonces: { horas_semana: 3 } });
    // Una temporada que la lectura no vio: se simula vaciando la respuesta de la lectura.
    const real = bd.cliente();
    let lecturas = 0;
    const cliente = {
      from: (t: string) => {
        const q = real.from(t as never) as unknown as Record<string, (...a: unknown[]) => unknown>;
        if (t !== "corpus_temporadas") return q;
        return new Proxy(q, {
          get: (obj, prop) =>
            prop === "select" && ++lecturas === 1
              ? () => ({ eq: () => ({ lte: () => ({ gte: async () => ({ data: [], error: null }) }) }) })
              : obj[prop as string],
        });
      },
    } as unknown as ReturnType<BdFalsa["cliente"]>;
    const r = await asegurarTemporadas(cliente, COACH, PERFIL, ATLETA, ["2026-01-01"]);
    expect(r).toEqual({ ok: true, creadas: 0, aPendiente: 0 });
    expect(bd.filas("corpus_temporadas")).toEqual([expect.objectContaining({ id: "t-otra", perfil_entonces: { horas_semana: 3 } })]);
  });

  it("una que ya existía con la foto vacía recibe la de hoy; una con foto (quizá corregida por el entrenador) no se toca", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(
      { id: "t1", perfil_id: PERFIL, desde: "2024-11-01", hasta: "2025-10-31", perfil_entonces: {}, estado: "pendiente", veredicto: "pendiente", veredicto_at: null, resumen: null },
      { id: "t2", perfil_id: PERFIL, desde: "2025-11-01", hasta: "2026-10-31", perfil_entonces: { horas_semana: 12 }, estado: "pendiente", veredicto: "pendiente", veredicto_at: null, resumen: null },
    );
    await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2025-01-01", "2026-01-01"]);
    expect(bd.filas("corpus_temporadas").find((t) => t.id === "t1")?.perfil_entonces).toEqual({ niveles: { ciclismo: 5 }, horas_semana: 7, dias_semana: 3 });
    expect(bd.filas("corpus_temporadas").find((t) => t.id === "t2")?.perfil_entonces).toEqual({ horas_semana: 12 });
  });

  it("una GENERADA con sesiones guardadas después de su resumen vuelve a pendiente en un update que cumple las CHECK", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(generada("t1", "2025-11-01", "2026-10-31", "2026-10-14T11:00:00.000Z"));
    bd.tablas.corpus_sesiones.push(sesion("s1", "2026-01-01"), sesion("s2", "2026-02-01", "2026-10-15T09:00:00.000Z"));
    const r = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2026-02-01"]);
    expect(r).toEqual({ ok: true, creadas: 0, aPendiente: 1 });
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({
      estado: "pendiente",
      resumen: null,
      error_mensaje: null,
      veredicto: "pendiente",
      veredicto_texto: null,
      veredicto_at: null,
    });
    // Ni las fechas ni el perfil de la temporada se han tocado (no hay permiso para ello).
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({ perfil_id: PERFIL, desde: "2025-11-01", hasta: "2026-10-31" });
    expect(bd.hechas("update", "corpus_temporadas")).toHaveLength(1);
  });

  it("una GENERADA cuyas sesiones son todas anteriores a su resumen se queda como está", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(generada("t1", "2025-11-01", "2026-10-31", "2026-10-14T11:00:00.000Z"));
    bd.tablas.corpus_sesiones.push(sesion("s1", "2026-01-01"));
    // Una posterior, pero de OTRA temporada: no cuenta.
    bd.tablas.corpus_sesiones.push(sesion("s2", "2026-12-01", "2026-10-15T09:00:00.000Z"));
    const r = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2026-01-01"]);
    expect(r).toEqual({ ok: true, creadas: 0, aPendiente: 0 });
    expect(bd.filas("corpus_temporadas")[0]).toMatchObject({ estado: "generado", veredicto: "corregido" });
  });

  it("un fallo de lectura o escritura es un error dicho (nunca «0 temporadas»)", async () => {
    for (const [tabla, op] of [
      ["corpus_temporadas", "select"],
      ["corpus_temporadas", "upsert"],
      ["athletes", "select"],
    ] as const) {
      const bd = base();
      bd.fallar(tabla, op, { code: "XX000", message: "boom" });
      const r = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2026-01-01"]);
      expect(r.ok, `${tabla}.${op}`).toBe(false);
    }
  });
});

describe("ajustarTemporadasTrasBorrar — deshacer", () => {
  it("la que se queda sin sesiones se borra; la que pierde parte vuelve a pendiente; las demás no se tocan", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(
      generada("t-vacia", "2024-11-01", "2025-10-31", "2026-10-14T11:00:00.000Z"),
      generada("t-parte", "2025-11-01", "2026-10-31", "2026-10-14T11:00:00.000Z"),
      generada("t-ajena", "2026-11-01", "2027-10-31", "2026-10-14T11:00:00.000Z"),
    );
    bd.tablas.corpus_sesiones.push(sesion("s1", "2026-01-01"), sesion("s2", "2026-12-01"));
    const r = await ajustarTemporadasTrasBorrar(bd.cliente(), PERFIL, ["2024-11-01", "2025-11-01"]);
    expect(r).toEqual({ ok: true, borradas: 1, aPendiente: 1 });
    const porId = Object.fromEntries(bd.filas("corpus_temporadas").map((t) => [t.id, t]));
    expect(porId["t-vacia"]).toBeUndefined();
    expect(porId["t-parte"]).toMatchObject({ estado: "pendiente", resumen: null, veredicto: "pendiente", veredicto_at: null });
    expect(porId["t-ajena"]).toMatchObject({ estado: "generado", veredicto: "corregido" });
  });

  it("si no puede contar, no borra y lo dice", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(generada("t1", "2024-11-01", "2025-10-31", "2026-10-14T11:00:00.000Z"));
    bd.fallar("corpus_sesiones", "select", { code: "XX000", message: "boom" });
    const r = await ajustarTemporadasTrasBorrar(bd.cliente(), PERFIL, ["2024-11-01"]);
    expect(r.ok).toBe(false);
    expect(bd.filas("corpus_temporadas")).toHaveLength(1);
  });
});

describe("temporadas guardadas con OTRO corte (las del 1-jul de antes del 20-oct)", () => {
  it("crear una temporada que pisaría una guardada con otras fechas se niega en voz alta, sin escribir nada", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(generada("t-julio", "2025-07-01", "2026-06-30", "2026-10-14T11:00:00.000Z"));
    // 2026-08-01: fuera de la de julio, dentro de la 25/26 de noviembre (2025-11-01 → 2026-10-31), que la pisa.
    const r = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2026-08-01"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/2025-07-01 → 2026-06-30.*cortada con otra fecha/);
    expect(bd.filas("corpus_temporadas")).toHaveLength(1);
    expect(bd.hechas("upsert", "corpus_temporadas")).toHaveLength(0);

    const c = await comprobarQueNoPisan(bd.cliente(), COACH, PERFIL, ["2026-08-01"]);
    expect(c.ok).toBe(false);
  });

  it("un día que cae DENTRO de una guardada con otro corte no crea otra encima (también se niega)", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(generada("t-julio", "2024-07-01", "2025-06-30", "2026-10-14T11:00:00.000Z"));
    const r = await asegurarTemporadas(bd.cliente(), COACH, PERFIL, ATLETA, ["2025-01-15"]);
    expect(r.ok).toBe(false);
    expect(bd.filas("corpus_temporadas")).toHaveLength(1);
  });

  it("sin nada guardado que choque, comprobarQueNoPisan deja pasar", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(generada("t-nov", "2025-11-01", "2026-10-31", "2026-10-14T11:00:00.000Z"));
    expect(await comprobarQueNoPisan(bd.cliente(), COACH, PERFIL, ["2026-01-01", "2026-12-01"])).toEqual({ ok: true });
  });

  it("deshacer encuentra la guardada con el corte viejo por solape: vacía se borra, con parte vuelve a pendiente", async () => {
    const bd = base();
    bd.tablas.corpus_temporadas.push(
      generada("t-julio-vacia", "2024-07-01", "2025-06-30", "2026-10-14T11:00:00.000Z"),
      generada("t-julio-parte", "2025-07-01", "2026-06-30", "2026-10-14T11:00:00.000Z"),
    );
    bd.tablas.corpus_sesiones.push(sesion("s1", "2026-03-01"));
    // Días borrados de la importación: uno de cada temporada vieja.
    const r = await ajustarTemporadasTrasBorrar(bd.cliente(), PERFIL, ["2024-08-01", "2025-08-01"]);
    expect(r).toEqual({ ok: true, borradas: 1, aPendiente: 1 });
    expect(bd.filas("corpus_temporadas").map((t) => [t.id, t.estado])).toEqual([["t-julio-parte", "pendiente"]]);
  });
});
