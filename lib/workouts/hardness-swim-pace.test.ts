import { describe, it, expect } from "vitest";

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

/**
 * EL SEGUNDO EJE DE LA DUREZA, ENCENDIDO EN NATACIÓN.
 *
 * `measureHardness` mezcla densidad (cuánto se estrangula el descanso) y
 * continuidad (cuánto se juntan los trozos). En natación la densidad estaba
 * APAGADA en toda la disciplina: los descansos van en tiempo dentro de un
 * entreno en metros, y el de la salida (`c/2'`) ni siquiera está escrito —
 * está dentro del ciclo. Sin poder sumarlos, `density` salía 1,00,
 * `densityReliable` false, y la dureza se apoyaba SOLO en la continuidad.
 *
 * Eso era honesto pero incompleto, y el dato para completarlo ya estaba en la
 * casa: `level_thresholds.z4_pace_seconds` da el ritmo por nivel, y
 * `lib/ai/swim/session-validity.ts` ya despejaba con él el descanso real de una
 * salida para comprobar el piso de la zona. La dureza no lo llamaba.
 *
 * Con el ritmo, el descanso se convierte a metros equivalentes y el cociente
 * resultante es IDÉNTICO al de medirlo todo en segundos (trabajo y descanso
 * escalan por el mismo factor), así que no es una aproximación: es la densidad.
 */

/** Umbral de nado de referencia, en segundos por 100 m. */
const RITMO = 95;

function medir(texto: string, zona: string, ritmo?: number) {
  const p = parseWorkoutDescription(texto, "natacion");
  expect(p.status).toBe("parsed");
  expect(isValidStructure(p.structure)).toBe(true);
  return measureHardness(p.structure as WorkoutStructure, {
    targetZone: zona,
    swimPaceSecondsPer100: ritmo,
  });
}

describe("densidad de natación con ritmo", () => {
  it("sin ritmo se comporta EXACTAMENTE como antes (no fiable, dureza = continuidad)", () => {
    const m = medir(`10x100Z3 c/2'`, "Z3");
    expect(m.densityReliable).toBe(false);
    expect(m.density).toBe(1);
    // La dureza cae en la continuidad sola: 100/1000.
    expect(m.hardness).toBeCloseTo(m.continuity, 9);
  });

  it("con ritmo, la salida deja de esconder el descanso", () => {
    // `c/2'` = 120 s de salida. Nadar 100 m a 95 s/100 deja 25 s de descanso.
    // Densidad = 1000 / (1000 + 10×25×100/95) = 1000/1263 ≈ 0,79.
    const m = medir(`10x100Z3 c/2'`, "Z3", RITMO);
    expect(m.densityReliable).toBe(true);
    expect(m.density).toBeGreaterThan(0.75);
    expect(m.density).toBeLessThan(0.83);
    expect(m.hardness).toBeGreaterThan(m.continuity); // ya no es continuidad sola
  });

  it("una salida MÁS apretada da MÁS densidad", () => {
    const holgada = medir(`10x100Z3 c/2'30"`, "Z3", RITMO);
    const apretada = medir(`10x100Z3 c/1'50"`, "Z3", RITMO);
    expect(apretada.density).toBeGreaterThan(holgada.density);
    expect(apretada.hardness).toBeGreaterThan(holgada.hardness);
  });

  it("también despeja los descansos escritos en tiempo (`r=20\"`)", () => {
    const sin = medir(`14x100Z4 r=20"`, "Z4");
    const con = medir(`14x100Z4 r=20"`, "Z4", RITMO);
    expect(sin.densityReliable).toBe(false);
    expect(con.densityReliable).toBe(true);
    expect(con.density).toBeLessThan(1);
  });

  it("la CONTINUIDAD no se toca: solo depende de dónde se corta", () => {
    for (const t of [`10x100Z3 c/2'`, `5x200Z3 c/3'30"`, `2x500Z3 c/8'10"`]) {
      expect(medir(t, "Z3", RITMO).continuity).toBeCloseTo(medir(t, "Z3").continuity, 9);
    }
  });

  it("el volumen en zona tampoco cambia — el descanso no cuenta como trabajo", () => {
    for (const t of [`10x100Z3 c/2'`, `14x100Z4 r=20"`]) {
      const zona = t.includes("Z4") ? "Z4" : "Z3";
      expect(medir(t, zona, RITMO).zoneSeconds).toBe(medir(t, zona).zoneSeconds);
    }
  });

  it("una salida que no deja descanso NO finge densidad 1: sigue sin fiarse", () => {
    // `c/1'20"` para 100 m a 95 s/100 deja 5 s: escaso pero positivo.
    // `c/1'30"` deja −5 s: imposible. Ahí no se puede medir y hay que decirlo.
    const imposible = medir(`10x100Z3 c/1'30"`, "Z3", 95);
    expect(imposible.densityReliable).toBe(false);
  });

  it("ordena una escalera de continuidad creciente de forma monótona", () => {
    // Mismo volumen (1000 m), de más troceado a continuo, con salidas
    // proporcionales. La dureza debe subir en toda la escalera.
    const escalera = [
      `10x100Z3 c/2'`,
      `5x200Z3 c/3'50"`,
      `4x250Z3 c/4'45"`,
      `2x500Z3 c/9'20"`,
    ].map((t) => medir(t, "Z3", RITMO).hardness);
    expect(escalera).toEqual([...escalera].sort((a, b) => a - b));
  });
});
