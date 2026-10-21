import { describe, expect, it } from "vitest";

import { estadosDeLaSemana, estadoDeUnaSesion, resumenDeEstados } from "@/lib/publish/estado-en-icu";
import type { IcuEvent } from "@/lib/publish/icu-payload";

const nuestro = (id: string, description: string): IcuEvent => ({
  category: "WORKOUT",
  external_id: `eo-${id}`,
  start_date_local: "2026-10-20T00:00:00",
  type: "Run",
  name: "Carrera · VO2",
  description,
});

describe("estado de cada sesión en intervals.icu", () => {
  it("publicada si está igual (aunque su API devuelva \r\n), cambiada si no, pendiente si no está", () => {
    const n = [nuestro("a", "16'Z1\n- 16m 60-86% Pace"), nuestro("b", "10' Z1"), nuestro("c", "30' Z2")];
    const suyos = [
      { external_id: "eo-a", name: "Carrera · VO2", description: "16'Z1\r\n- 16m 60-86% Pace\r\n" },
      { external_id: "eo-b", name: "Carrera · VO2", description: "8' Z1" },
      { external_id: "otra-app-1", name: "x" },
    ];
    const e = estadosDeLaSemana(n, suyos);
    expect(e.get("eo-a")).toEqual({ estado: "publicada" });
    expect(e.get("eo-b")).toEqual({ estado: "cambiada" });
    expect(e.get("eo-c")).toEqual({ estado: "pendiente" });
    expect(resumenDeEstados(e.values())).toBe("1 publicada · 1 cambiada · 1 pendiente");
  });

  it("error si el reloj la rechazó (`push_errors`), dicho con el servicio", () => {
    const e = estadoDeUnaSesion(nuestro("a", "x"), {
      external_id: "eo-a",
      name: "Carrera · VO2",
      description: "x",
      push_errors: [{ service: "GARMIN_TRAINING", message: "Workout has no steps" }],
    });
    expect(e).toEqual({ estado: "error", motivo: "Garmin: Workout has no steps" });
  });
});
