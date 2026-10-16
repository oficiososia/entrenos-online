import { describe, expect, it } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { COLUMNAS_DE_SESION, leerSesionesDelPerfil, leerTemporada, sesionesDeTemporada } from "@/lib/corpus/sesiones";

const PERFIL = "11111111-1111-4111-8111-111111111111";
const OTRO_PERFIL = "22222222-2222-4222-8222-222222222222";
const TEMPORADA = "33333333-3333-4333-8333-333333333333";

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

function fila(n: number, dia: string, perfil = PERFIL) {
  return {
    id: `fila-${n}`,
    perfil_id: perfil,
    importacion_id: "imp",
    huella: `${perfil}|${dia}|run|x|${n}`,
    workout_day: dia,
    tipo: "Run",
    titulo: `T${n}`,
    descripcion: "20'Z1",
    duracion_planificada_h: "1.5",
    distancia_planificada_m: null,
  };
}

describe("sesionesDeTemporada", () => {
  it("lee SOLO las 6 columnas planificadas y el id: ni huella, ni sello, ni nada ejecutado", () => {
    expect(COLUMNAS_DE_SESION.split(",").map((c) => c.trim())).toEqual([
      "id",
      "workout_day",
      "tipo",
      "titulo",
      "descripcion",
      "duracion_planificada_h",
      "distancia_planificada_m",
    ]);
  });

  it("devuelve las filas del perfil dentro de [desde, hasta], por día, con los numeric como número", async () => {
    const bd = new BdFalsa({
      corpus_temporadas: [temporada()],
      corpus_sesiones: [
        fila(3, "2024-08-01"),
        fila(1, "2024-07-01"),
        fila(9, "2024-06-30"), // la temporada anterior
        fila(8, "2025-07-01"), // la siguiente
        fila(7, "2024-07-15", OTRO_PERFIL), // de otro perfil
        fila(2, "2025-06-30"),
      ],
    });

    const r = await sesionesDeTemporada(bd.cliente(), TEMPORADA);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sesiones.map((s) => s.id)).toEqual(["fila-1", "fila-3", "fila-2"]);
    expect(r.sesiones[0]!.duracion_planificada_h).toBe(1.5);
    expect(r.temporada.desde).toBe("2024-07-01");
  });

  it("pagina: más de 1.000 filas llegan TODAS (PostgREST corta en 1.000 sin avisar)", async () => {
    const muchas = Array.from({ length: 1_234 }, (_, i) =>
      fila(i, `2024-${String(7 + Math.floor(i / 200)).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`),
    );
    const bd = new BdFalsa({ corpus_temporadas: [temporada()], corpus_sesiones: muchas });

    const r = await sesionesDeTemporada(bd.cliente(), TEMPORADA);

    expect(r.ok && r.sesiones.length).toBe(1_234);
    expect(bd.hechas("select", "corpus_sesiones").length).toBe(2);
  });

  it("una temporada que no es suya (o no existe) es «no existe»", async () => {
    const bd = new BdFalsa({ corpus_temporadas: [], corpus_sesiones: [] });
    expect(await sesionesDeTemporada(bd.cliente(), TEMPORADA)).toEqual({ ok: false, motivo: "no_existe" });
  });

  it("una tabla que no se puede leer es un error, nunca «no existe» ni «no hay corpus»", async () => {
    const bd = new BdFalsa();
    bd.ausentes.add("corpus_temporadas");
    expect(await leerTemporada(bd.cliente(), TEMPORADA)).toMatchObject({ ok: false, motivo: "error" });
  });

  it("un fallo de verdad al leer las filas se devuelve como error, no como temporada vacía", async () => {
    const bd = new BdFalsa({ corpus_temporadas: [temporada()], corpus_sesiones: [fila(1, "2024-07-01")] });
    bd.fallar("corpus_sesiones", "select", { code: "57014", message: "canceling statement due to statement timeout" });

    const r = await sesionesDeTemporada(bd.cliente(), TEMPORADA);

    expect(r).toMatchObject({ ok: false, motivo: "error", error: { code: "57014" } });
  });
});

describe("leerSesionesDelPerfil", () => {
  it("todas las filas del perfil (sin rango), en orden total día → huella, con las columnas pedidas", async () => {
    const bd = new BdFalsa({
      corpus_sesiones: [fila(3, "2025-07-02"), fila(1, "2024-07-01"), fila(7, "2024-07-15", OTRO_PERFIL), fila(2, "2024-07-01")],
    });

    const r = await leerSesionesDelPerfil<{ id: string }>(bd.cliente(), PERFIL, "id");

    expect(r.error).toBeNull();
    expect(r.filas.map((f) => f.id)).toEqual(["fila-1", "fila-2", "fila-3"]);
  });
});
