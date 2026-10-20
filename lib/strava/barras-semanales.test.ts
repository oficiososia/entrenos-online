import { describe, expect, it } from "vitest";

import type { AsignacionConCarga } from "@/lib/periodization/carga-del-plan";
import { barrasSemanales, periodoDeLasBarras } from "./barras-semanales";
import { tablaDeVolumenes, type ActividadDeVolumen } from "./volumenes";

/** Martes. */
const HOY = "2026-10-20";

function act(dia: string, sport: string, o: Partial<ActividadDeVolumen> = {}): ActividadDeVolumen {
  return {
    start_date_local: `${dia}T08:00:00Z`,
    sport_type: sport,
    moving_time_s: 3600,
    elapsed_time_s: null,
    distance_m: 10000,
    total_elevation_gain: null,
    tss: 50,
    matched_assignment_id: null,
    ...o,
  };
}

let n = 1;
function puesta(dia: string, disc: string, metros: number, tss: number): AsignacionConCarga {
  const id = n++;
  return {
    scheduled_date: dia,
    planned_tss: tss,
    generated_status: null,
    session: null,
    workout: { id, description: `b${id}`, structure: null, block: { id, disc_code: disc, zone_code: "Z2", target_duration_seconds: 3600, target_volume_meters: metros } },
  } as unknown as AsignacionConCarga;
}

function barras(actividades: ActividadDeVolumen[], asignaciones: AsignacionConCarga[] = []) {
  const periodo = periodoDeLasBarras(HOY);
  return barrasSemanales(tablaDeVolumenes({ periodo, agrupacion: "semanas", hoy: HOY, actividades, correcciones: [], asignaciones }), HOY);
}

describe("periodoDeLasBarras", () => {
  it("las semanas enteras de los últimos 365 días y las 4 que vienen", () => {
    const p = periodoDeLasBarras(HOY);
    expect(p.desde).toBe("2025-10-20"); // lunes
    expect(p.hasta).toBe("2026-11-22"); // domingo, 4 semanas después de la de hoy
  });
});

describe("barrasSemanales", () => {
  it("una barra por semana; la media, de las semanas acabadas (las vacías cuentan 0)", () => {
    const b = barras([act("2026-10-13", "Run"), act("2026-10-15", "Run", { distance_m: 5000 }), act("2026-10-20", "Run")]);
    const s = b.carrera.distancia;
    // 52 semanas acabadas + la de hoy; las futuras sin plan no salen.
    expect(s.semanas).toHaveLength(53);
    expect(s.semanas.at(-1)).toMatchObject({ inicio: "2026-10-19", estado: "en_curso", hecho: 10000, plan: null });
    expect(s.semanas.at(-2)).toMatchObject({ inicio: "2026-10-12", estado: "pasada", hecho: 15000 });
    expect(s.media).toBeCloseTo(15000 / 52, 6);
    expect(b.carrera.tiempo.semanas.at(-2)!.hecho).toBe(7200);
    expect(b.carrera.tss.semanas.at(-2)!.hecho).toBe(100);
    expect(b.ciclismo.distancia.media).toBe(0);
  });

  it("lo planificado de la semana en curso y de las que vienen, por deporte", () => {
    const b = barras([act("2026-10-20", "Ride", { distance_m: 40000 })], [
      puesta("2026-10-22", "ciclismo", 60000, 80),
      puesta("2026-10-29", "ciclismo", 50000, 70),
      puesta("2026-10-30", "carrera", 8000, 40),
    ]);
    const bici = b.ciclismo.distancia.semanas;
    expect(bici.at(-2)).toMatchObject({ inicio: "2026-10-19", estado: "en_curso", hecho: 40000, plan: 60000 });
    expect(bici.at(-1)).toMatchObject({ inicio: "2026-10-26", estado: "futura", hecho: 0, plan: 50000 });
    expect(b.ciclismo.tss.semanas.at(-1)!.plan).toBe(70);
    expect(b.carrera.distancia.semanas.at(-1)).toMatchObject({ inicio: "2026-10-26", plan: 8000 });
    expect(b.natacion.distancia.semanas.at(-1)!.estado).toBe("en_curso");
  });
});
