import { describe, expect, it } from "vitest";

import { aggregateZones } from "@/lib/actividades/zones-aggregate";
import { cubosDeTp } from "./zonas-de-tp";

/** Como lo guarda el importador en `trainingpeaks_activities.datos` (texto del CSV). */
const DATOS = {
  HRZone1Minutes: "",
  PWRZone1Minutes: "57",
  PWRZone2Minutes: "35",
  PWRZone3Minutes: "7",
  PWRZone4Minutes: "2",
  PWRZone5Minutes: "1",
  PWRZone6Minutes: "1",
  PWRZone7Minutes: "",
  PWRZone8Minutes: "",
};

describe("cubosDeTp", () => {
  it("minutos del CSV → segundos por zona, hasta la última con dato", () => {
    expect(cubosDeTp(DATOS, "power")).toEqual([
      { zone: "Z1", time: 3420 },
      { zone: "Z2", time: 2100 },
      { zone: "Z3", time: 420 },
      { zone: "Z4", time: 120 },
      { zone: "Z5", time: 60 },
      { zone: "Z6", time: 60 },
    ]);
  });

  it("sin ninguna zona (o todo a 0) no hay cubos: la sesión no cuenta", () => {
    expect(cubosDeTp(DATOS, "hr")).toBeNull();
    expect(cubosDeTp({ HRZone1Minutes: "0", HRZone2Minutes: "0" }, "hr")).toBeNull();
    expect(cubosDeTp(null, "hr")).toBeNull();
  });

  it("una zona vacía en medio cuenta como 0, no corta", () => {
    expect(cubosDeTp({ HRZone1Minutes: "10", HRZone2Minutes: "", HRZone3Minutes: "5" }, "hr")!.map((b) => b.time)).toEqual([600, 0, 300]);
  });

  it("entra en el agregado de las tarjetas con sus 6 zonas", () => {
    const r = aggregateZones(
      [{ sport_type: "Ride", start_date_local: "2026-10-20T00:00:00", hr_zone_buckets: null, power_zone_buckets: cubosDeTp(DATOS, "power") }],
      "power",
      "ciclismo",
      6,
    );
    expect(r.activitiesIncluded).toBe(1);
    expect(r.perZone.map((z) => z.seconds)).toEqual([3420, 2100, 420, 120, 60, 60]);
  });
});
