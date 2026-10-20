import { beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { leerTemporadasPasadas } from "@/lib/corpus/temporadas-pasadas";

const ATLETA = "44444444-4444-4444-8444-444444444444";
const COACH = "99999999-9999-4999-8999-999999999999";
const PERFIL = "11111111-1111-4111-8111-111111111111";

const RESUMEN = {
  version: 1,
  idea: null,
  bloques: [
    {
      desde: "2024-07-08",
      hasta: "2024-07-21",
      fase: "base",
      foco: "base aeróbica",
      cierre: null,
      citas: { semanas: ["2024-07-08"], sesiones: ["s-2"] },
    },
  ],
  competiciones: [],
  calendario_club: null,
  progresiones: [],
  descartes: { sin_evidencia: 0, fuera_de_temporada: 0, sesion_desconocida: 0, incompleta: 0 },
};

function temporada(id: string, desde: string, hasta: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    perfil_id: PERFIL,
    desde,
    hasta,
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

function sesion(id: string, dia: string) {
  return { id, perfil_id: PERFIL, huella: `${PERFIL}|${dia}|${id}`, workout_day: dia, titulo: `Título ${id}` };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("leerTemporadasPasadas", () => {
  it("un atleta sin corpus no tiene temporadas (y la ficha no pinta nada)", async () => {
    const bd = new BdFalsa({ corpus_identidad: [] });
    expect(await leerTemporadasPasadas(bd.cliente(), { athleteId: ATLETA, coachId: COACH })).toEqual({ ok: true, filas: [], fronteras: [] });
  });

  it("un fallo de lectura (o una tabla que no se puede leer) es un error, no un atleta sin histórico", async () => {
    const sinTabla = new BdFalsa();
    sinTabla.ausentes.add("corpus_identidad");
    expect(await leerTemporadasPasadas(sinTabla.cliente(), { athleteId: ATLETA, coachId: COACH })).toMatchObject({ ok: false });

    const bd = new BdFalsa({ corpus_identidad: [{ perfil_id: PERFIL, athlete_id: ATLETA }], corpus_temporadas: [] });
    bd.fallar("corpus_temporadas", "select", { code: "57014", message: "statement timeout" });
    const r = await leerTemporadasPasadas(bd.cliente(), { athleteId: ATLETA, coachId: COACH });
    expect(r).toMatchObject({ ok: false, mensaje: expect.any(String) });

    const sinSesiones = new BdFalsa({
      corpus_identidad: [{ perfil_id: PERFIL, athlete_id: ATLETA }],
      corpus_temporadas: [temporada("t-24", "2024-07-01", "2025-06-30")],
      corpus_sesiones: [],
    });
    sinSesiones.fallar("corpus_sesiones", "select", { code: "57014", message: "statement timeout" });
    expect(await leerTemporadasPasadas(sinSesiones.cliente(), { athleteId: ATLETA, coachId: COACH })).toMatchObject({ ok: false });
  });

  it("cada temporada con sus días planificados (filas, como el importador), la estimación, el resumen leído y los títulos de lo que cita", async () => {
    const bd = new BdFalsa({
      corpus_identidad: [{ perfil_id: PERFIL, athlete_id: ATLETA }],
      corpus_temporadas: [
        temporada("t-24", "2024-07-01", "2025-06-30", {
          estado: "generado",
          resumen: RESUMEN,
          modelo: "openai/gpt-5",
          coste_usd: "0.081200",
          veredicto: "confirmado",
          veredicto_at: "2026-10-15T00:00:00Z",
        }),
        temporada("t-25", "2025-07-01", "2026-06-30", { estado: "generado", resumen: { version: 99 } }),
      ],
      corpus_sesiones: [
        sesion("s-1", "2024-07-09"),
        sesion("s-2", "2024-07-09"),
        sesion("s-3", "2024-07-16"),
        sesion("s-4", "2025-07-02"),
      ],
    });

    const r = await leerTemporadasPasadas(bd.cliente(), { athleteId: ATLETA, coachId: COACH });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // La más reciente arriba.
    expect(r.filas.map((f) => f.etiqueta)).toEqual(["25/26", "24/25"]);
    const [t25, t24] = r.filas;
    expect(t24).toMatchObject({ dias: 3, costeUsd: 0.0812, veredicto: "confirmado", estado: "generado" });
    expect(t24!.citadas).toEqual({ "s-2": { dia: "2024-07-09", titulo: "Título s-2" } });
    expect(t24!.estimacion.probableUsd).toBeGreaterThan(0);
    // Un resumen que no cumple el esquema de hoy se lee como «no hay», no revienta la ficha.
    expect(t25!.resumen).toBeNull();
    expect(t25!.dias).toBe(1);
    // Una fila guardada con el corte del 1-jul sigue diciendo de qué años es (la etiqueta sale de sus fechas).
    // Y la frontera entre las dos, con la carga de sus filas.
    expect(r.fronteras.map((f) => [f.antes.etiqueta, f.despues.etiqueta, f.diasEntreMedias])).toEqual([["24/25", "25/26", 0]]);
    expect(r.fronteras[0]!.semanas.find((s) => s.lado === "partida")).toMatchObject({ lunes: "2025-06-30", sesiones: 1 });
  });
});
