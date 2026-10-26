import { describe, expect, it } from "vitest";

import type { RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { distanciaMaxima, planDeRitmo } from "./recalcular-ritmo";

const sesion = (id: string, dia: string, deporte: string, duracionS: number) => ({ id, dia, deporte, duracionS });

describe("planDeRitmo", () => {
  const sesiones = [
    sesion("tp-1", "2026-03-31", "Run", 4832),
    sesion("tp-2", "2026-03-31", "Ride", 8691),
    sesion("tp-3", "2025-07-03", "Run", 1876),
    sesion("tp-4", "2025-07-04", "Run", 3000),
    sesion("tp-5", "2025-07-05", "Run", 2000),
  ];
  const nuevo19k = { "400": 60, "800": 158, "1000": 194, "3000": 677, "5000": 1145, "10000": 2337 };

  it("corrige el ritmo viejo (el 19 km que se paraba en 5 km), rellena el vacío y deja el igual", () => {
    const guardados = new Map<string, RitmoGuardado | null>([
      ["tp-1", { "400": 70, "800": 145, "1000": 184, "3000": 591, "5000": 1009 }],
      ["tp-3", null],
      ["tp-4", { "400": 80 }],
    ]);
    const plan = planDeRitmo(
      [
        { dia: "2026-03-31", deporte: "Run", duracionS: 4832, ritmo: nuevo19k },
        // La bici del mismo día ocupa su sesión y no tiene ritmo.
        { dia: "2026-03-31", deporte: "Ride", duracionS: 8691, ritmo: null },
        { dia: "2025-07-03", deporte: "Run", duracionS: 1876, ritmo: { "400": 61 } },
        { dia: "2025-07-04", deporte: "Run", duracionS: 3000, ritmo: { "400": 80 } },
        // Su sesión no tiene fila en trainingpeaks_mmp: la guarda el importador.
        { dia: "2025-07-05", deporte: "Run", duracionS: 2000, ritmo: { "400": 75 } },
        // No casa con ninguna sesión.
        { dia: "2025-08-01", deporte: "Run", duracionS: 1000, ritmo: { "400": 75 } },
      ],
      sesiones,
      guardados,
    );
    expect(plan.cambios.map((c) => [c.actividadId, c.despues])).toEqual([
      ["tp-3", { "400": 61 }],
      ["tp-1", nuevo19k],
    ]);
    expect(plan).toMatchObject({ iguales: 1, sinFila: 1, sinCasar: 1 });
    expect(distanciaMaxima(plan.cambios[1].antes)).toBe(5000);
    expect(distanciaMaxima(plan.cambios[1].despues)).toBe(10000);
  });
});
