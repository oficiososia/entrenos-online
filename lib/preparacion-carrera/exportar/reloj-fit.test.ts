// El .FIT del reloj leído por un decodificador INDEPENDIENTE (`fit-file-parser`, el que ya usa la casa para leer actividades).
// Solo en el entrenador: Nexo no tiene esa dependencia (el resto de pruebas, en exportar.test.ts, va en los dos).
import FitParser from "fit-file-parser";
import { describe, expect, it } from "vitest";

import { filaConTramos } from "./muestra-para-tests";
import { planParaLlevar } from "./plan-para-llevar";
import { ficheroDelReloj } from "./reloj";

async function leer(bytes: Uint8Array) {
  // `force: false`: un CRC o una cabecera mal escritos hacen fallar la lectura.
  return (await new FitParser({ force: false, mode: "list", speedUnit: "m/s", lengthUnit: "m" }).parseAsync(bytes.slice().buffer)) as unknown as Record<string, unknown>;
}

describe("el .FIT del entreno, leído por fit-file-parser", () => {
  it("un entreno de carrera con sus pasos, distancias y ritmos", async () => {
    const f = ficheroDelReloj(planParaLlevar(filaConTramos())!, new Date("2026-12-01T10:00:00Z"))!;
    const d = await leer(f.bytes);
    const fileId = d.file_ids as Array<Record<string, unknown>> | undefined;
    expect(fileId?.[0]?.type).toBe("workout");
    const w = d.workout as Record<string, unknown>;
    expect(w.sport).toBe("running");
    expect(w.wkt_name).toBe("Maratón de Muestra");
    expect(w.num_valid_steps).toBe(f.pasos.length);
    const pasos = (d.messages as Record<string, unknown>).workout_step as Array<Record<string, unknown>>;
    expect(pasos).toHaveLength(f.pasos.length);
    const toma = pasos.find((p) => p.wkt_step_name === "Toma B km 23")!;
    expect(toma.duration_type).toBe("distance");
    expect(toma.target_type).toBe("speed");
    expect(String(toma.notes)).toContain("Gel 100 CAF 100");
    // La distancia de los pasos (cm, escala 100 del perfil) suma la de la carrera.
    expect(pasos.reduce((s, p) => s + Number(p.duration_value), 0)).toBe(4_219_500);
    expect(pasos.map((p) => (p.message_index as { value: number }).value)).toEqual(f.pasos.map((_, i) => i));
    // La subida con viento de cara: 6:04 /km ± la banda de la meta (6:02–6:06) en velocidad.
    const subida = pasos.find((p) => String(p.wkt_step_name).startsWith("Subida"))!;
    // (mm/s, escala 1000 del perfil: el lector da el valor crudo)
    expect(subida.custom_target_value_low).toBe(Math.round(1_000_000 / 366));
    expect(subida.custom_target_value_high).toBe(Math.round(1_000_000 / 362));
    expect(String(subida.notes)).toContain("Subida con viento de cara");
  });
});
