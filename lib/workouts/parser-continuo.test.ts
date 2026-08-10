import { describe, it, expect } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

/**
 * La notación en PROSA del entrenador — `1500m continuo Z1`, `105' continuo Z2` —
 * sembró 90 entrenos del catálogo. Se guardaron con `structure_status='manual'`
 * y una estructura correcta escrita a mano PRECISAMENTE porque el parser no las
 * entendía: devolvía `partial` con un step placeholder de **1 metro**.
 *
 * Eso convertía cada una en una mina: el upsert del catálogo re-parsea el texto
 * y pisa `structure`, `zone_amount` y `structure_status`, así que abrir la celda
 * y darle a Guardar SIN TOCAR NADA cambiaba 1500 m por 1 m. Con la pantalla de
 * celda nueva eso quedaba a un clic.
 *
 * Estos tests fijan las dos piezas del arreglo: `continuo` como modificador, y
 * la distancia con unidad explícita (`1500m`, `2km`).
 */

function medir(texto: string, disc: "natacion" | "ciclismo" | "carrera") {
  const r = parseWorkoutDescription(texto, disc);
  const w = r.structure ? summarizeWorkload(r.structure) : null;
  return {
    status: r.status,
    metros: w?.total_distance_m ?? null,
    segundos: w?.total_duration_s ?? null,
    warnings: r.warnings,
  };
}

describe("parser · «N continuo Zx», la prosa del entrenador", () => {
  it("natación: 1500m continuo Z1 → 1500 m, sin avisos", () => {
    const r = medir("1500m continuo Z1", "natacion");
    expect(r.status).toBe("parsed");
    expect(r.metros).toBe(1500);
    expect(r.warnings).toEqual([]);
  });

  it("ciclismo: 105' continuo Z2 → 6300 s", () => {
    const r = medir("105' continuo Z2", "ciclismo");
    expect(r.status).toBe("parsed");
    expect(r.segundos).toBe(6300);
  });

  it("cubre toda la escalera sembrada de Z1 activar (1500 → 4800 m)", () => {
    for (const m of [1500, 1675, 1850, 2000, 2150, 2300, 2500, 2675, 2825, 3000, 4800]) {
      const r = medir(`${m}m continuo Z1`, "natacion");
      expect(r.status, `${m}m`).toBe("parsed");
      expect(r.metros, `${m}m`).toBe(m);
    }
  });

  it("acepta femenino y plural sin cambiar la medida", () => {
    for (const t of ["2000m continua Z2", "2000m continuos Z2", "2000m CONTINUO Z2"]) {
      expect(medir(t, "natacion").metros, t).toBe(2000);
    }
  });
});

describe("parser · distancia con unidad explícita", () => {
  it("el sufijo `m` ya no se traga el número", () => {
    expect(medir("1500m Z1", "natacion").metros).toBe(1500);
    expect(medir("1500 m Z1", "natacion").metros).toBe(1500);
  });

  it("km cuenta como distancia, con coma o punto decimal", () => {
    expect(medir("2km Z2", "natacion").metros).toBe(2000);
    expect(medir("2,5km Z2", "natacion").metros).toBe(2500);
    expect(medir("2.5 km Z2", "natacion").metros).toBe(2500);
  });

  it("la unidad explícita MANDA sobre la convención de la disciplina", () => {
    // En bici un número desnudo son minutos; con unidad de distancia, no.
    expect(medir("40", "ciclismo").segundos).toBe(2400);
    const conUnidad = medir("40km Z2", "ciclismo");
    expect(conUnidad.metros).toBe(40000);
    expect(conUnidad.segundos).toBe(0);
  });

  it("no se inventa la unidad: el número desnudo sigue igual que siempre", () => {
    expect(medir("1500 Z1", "natacion").metros).toBe(1500);
    expect(medir("40 Z2", "ciclismo").segundos).toBe(2400);
  });
});
