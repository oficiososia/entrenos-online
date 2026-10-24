import { describe, expect, it } from "vitest";

import { cargaDiaria, pmcDesdeElArranque } from "@/lib/actividades/metrics";
import { periodoDeCarrera, primerDiaNecesario, type CarreraDelPmc } from "./carga-alrededor";

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const CARRERA: CarreraDelPmc = { id: "c1", fecha: "2026-08-30", nombre: "Triatlón", prioridad: "A" };

/** 100 TSS/día hasta 14 días antes; 40/día las dos semanas de taper; 300 el día; 30/día después. */
function serie() {
  const acts = [];
  for (let i = -400; i <= 21; i++) {
    const dia = sumarDias(CARRERA.fecha, i);
    const tss = i < -14 ? 100 : i < 0 ? 40 : i === 0 ? 300 : 30;
    acts.push({ start_date_local: `${dia}T08:00:00`, sport_type: "Ride", tss, matched_assignment_id: null });
  }
  return pmcDesdeElArranque(cargaDiaria(acts, []), sumarDias(CARRERA.fecha, 21), undefined, sumarDias(CARRERA.fecha, -400));
}

describe("periodoDeCarrera", () => {
  const p = periodoDeCarrera(serie(), CARRERA);

  it("8 semanas antes y 3 después, contadas desde el día de la carrera", () => {
    expect(p.semanas.map((s) => s.n)).toEqual([-8, -7, -6, -5, -4, -3, -2, -1, 1, 2, 3]);
    const menos1 = p.semanas.find((s) => s.n === -1)!;
    expect([menos1.desde, menos1.hasta]).toEqual(["2026-08-23", "2026-08-29"]);
    const mas1 = p.semanas.find((s) => s.n === 1)!;
    expect([mas1.desde, mas1.hasta]).toEqual(["2026-08-31", "2026-09-06"]);
  });

  it("TSS semanal, pico, bajada de la semana previa y días de taper", () => {
    expect(p.semanas.find((s) => s.n === -3)!.tss).toBe(700);
    expect(p.semanas.find((s) => s.n === -1)!.tss).toBe(280);
    expect(p.semanaPreviaPct).toBe(-60);
    expect(p.pico?.tss).toBe(700);
    expect(p.diasTaper).toBe(14); // las dos semanas a 40: el día −14 aún llega justo (60 = 60 % de 100)
    expect(p.tssDelDia).toBe(300);
  });

  it("la víspera viene de la misma serie del PMC; con el taper el TSB sube", () => {
    expect(p.vispera).not.toBeNull();
    expect(p.vispera!.tsb).toBeGreaterThan(0);
    expect(p.subidaCtl).not.toBeNull();
  });

  it("sin serie que llegue: víspera null, nada inventado", () => {
    const vacio = periodoDeCarrera([], CARRERA);
    expect(vacio.vispera).toBeNull();
    expect(vacio.semanaPreviaPct).toBeNull();
    expect(vacio.diasTaper).toBe(0);
  });
});

describe("primerDiaNecesario", () => {
  it("la semana −8 de la carrera más vieja (y su víspera para la subida)", () => {
    expect(primerDiaNecesario([CARRERA, { ...CARRERA, id: "c0", fecha: "2025-03-16" }])).toBe("2025-01-18");
    expect(primerDiaNecesario([])).toBeNull();
  });
});
