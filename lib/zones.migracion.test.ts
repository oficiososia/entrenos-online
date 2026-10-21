/**
 * Ata las DOS copias de las zonas: la tabla `zone_definitions` (la siembra la
 * migración) y su espejo en código, `ZONAS_POR_DEPORTE` (`lib/zones.ts`), que
 * usan el texto de TrainingPeaks, el .zwo y lo que se publica en
 * intervals.icu sin ir a la base. Lee el fichero de la migración y exige que
 * cada borde y cada nombre coincidan. Si alguien cambia una zona en un sitio
 * y no en el otro, esto falla.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_ZONE_DEFINITIONS } from "@/lib/export/trainingpeaks";
import { ZONAS_POR_DEPORTE, type DisciplineKind } from "@/lib/zones";

const MIGRACION = "supabase/migrations/20261021120000_zonas_cejuela_por_deporte.sql";
const KIND_POR_ID: Record<string, DisciplineKind> = {
  "1": "natacion",
  "2": "ciclismo",
  "3": "carrera",
};

function filasDeLaMigracion() {
  const sql = readFileSync(join(process.cwd(), MIGRACION), "utf8");
  // Solo el cuerpo del UPDATE (la «vuelta atrás» del comentario lleva tuplas de 4).
  const re = /^\s*\((\d), '(Z\d)', (\d\.\d{3}), (\d\.\d{3}), '([^']+)'\)/gm;
  return [...sql.matchAll(re)].map((m) => ({
    kind: KIND_POR_ID[m[1]!]!,
    zone_code: m[2]!,
    pct_low: Number(m[3]),
    pct_high: Number(m[4]),
    label: m[5]!,
  }));
}

describe("zonas: la migración y ZONAS_POR_DEPORTE dicen lo mismo", () => {
  const filas = filasDeLaMigracion();

  it("la migración siembra las 24 filas", () => {
    expect(filas).toHaveLength(24);
  });

  it("cada borde y cada nombre coinciden con el espejo en código", () => {
    for (const f of filas) {
      const z = ZONAS_POR_DEPORTE[f.kind].find((x) => x.zone_code === f.zone_code);
      expect(z, `${f.kind} ${f.zone_code}`).toBeDefined();
      expect(z!.pct_low).toBe(f.pct_low);
      expect(z!.pct_high).toBe(f.pct_high);
      expect(z!.label).toBe(f.label);
    }
  });

  it("sin huecos ni solapes, y Z4 = 0,98-1,02 en los tres deportes", () => {
    for (const kind of Object.keys(ZONAS_POR_DEPORTE) as DisciplineKind[]) {
      const zs = ZONAS_POR_DEPORTE[kind];
      expect(zs).toHaveLength(8);
      for (let i = 0; i < zs.length; i++) {
        expect(zs[i]!.pct_low).toBeLessThan(zs[i]!.pct_high);
        if (i > 0) expect(zs[i]!.pct_low).toBe(zs[i - 1]!.pct_high);
      }
      const z4 = zs.find((z) => z.zone_code === "Z4")!;
      expect([z4.pct_low, z4.pct_high]).toEqual([0.98, 1.02]);
    }
  });

  it("DEFAULT_ZONE_DEFINITIONS (TrainingPeaks / .zwo / intervals.icu) sale del espejo", () => {
    for (const kind of Object.keys(ZONAS_POR_DEPORTE) as DisciplineKind[]) {
      for (const z of ZONAS_POR_DEPORTE[kind]) {
        const d = DEFAULT_ZONE_DEFINITIONS.get(kind)?.get(z.zone_code);
        expect(d).toEqual({ zoneCode: z.zone_code, pctLow: z.pct_low, pctHigh: z.pct_high });
      }
    }
  });
});
