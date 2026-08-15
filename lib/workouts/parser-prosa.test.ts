import { describe, it, expect } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

/**
 * LAS DOS CAPAS. El entrenador escribe en una sola línea dos cosas distintas:
 * el entreno que ejecuta el reloj y las instrucciones que lee el atleta —
 * la misma separación que hace TrainingPeaks entre workout estructurado y
 * descripción.
 *
 * El parser trataba todo como estructura, así que en cuanto aparecía prosa
 * ("subiendo puerto", "95%RZ6") tiraba el fragmento ENTERO y lo sustituía por
 * un intervalo falso de 1 metro. Resultado: entrenos de 2700 m que medían 1.
 *
 * Aquí se fija que el esqueleto medible sobrevive y la prosa sale por
 * `executionNotes`. Y, sobre todo, que la separación NO se pasa de lista: hay
 * paréntesis finales que son grupos de verdad y no se pueden tocar.
 */

type Disc = "natacion" | "ciclismo" | "carrera";

function medir(texto: string, disc: Disc) {
  const r = parseWorkoutDescription(texto, disc);
  const w = r.structure ? summarizeWorkload(r.structure) : null;
  return {
    status: r.status,
    metros: w?.total_distance_m ?? 0,
    segundos: w?.total_duration_s ?? 0,
    notas: r.executionNotes,
  };
}

describe("la prosa se aparta y el esqueleto sobrevive", () => {
  it("coletilla de intensidad entre paréntesis: 9x300/100Z1 (95%RZ6)", () => {
    const conProsa = medir("9x300/100Z1 (95%RZ6)", "natacion");
    const esqueleto = medir("9x300/100Z1", "natacion");
    expect(conProsa.metros).toBe(esqueleto.metros);
    expect(conProsa.metros).toBe(3600);
    expect(conProsa.notas).toContain("95%RZ6");
  });

  it("coletilla tras coma: 6x8' PZ4, subiendo puerto", () => {
    const conProsa = medir("6x8' PZ4, subiendo puerto", "ciclismo");
    expect(conProsa.segundos).toBe(medir("6x8' PZ4", "ciclismo").segundos);
    expect(conProsa.segundos).toBe(2880);
    expect(conProsa.notas).toContain("subiendo puerto");
  });

  it("adjetivos de ejecución: 10' suaves + 4x40\" progresivos + 5' suaves", () => {
    const r = medir("10' suaves + 4x40\" progresivos + 5' suaves", "carrera");
    expect(r.segundos).toBe(medir("10' + 4x40\" + 5'", "carrera").segundos);
    expect(r.segundos).toBe(1060);
  });

  it("prosa colgando al final: 4x2' PZ5 R':2' activacion torso", () => {
    const r = medir("4x2' PZ5 R':2' activacion torso", "ciclismo");
    expect(r.segundos).toBeGreaterThanOrEqual(480);
    expect(r.notas).toContain("activacion torso");
  });

  it("apartar prosa NO asciende a parsed: sigue siendo partial", () => {
    // La medida es buena, pero decir `parsed` afirmaría que entendí TODO lo
    // que escribió el entrenador, y no es cierto.
    expect(medir("6x8' PZ4, subiendo puerto", "ciclismo").status).toBe("partial");
  });
});

describe("la separación NO se pasa de lista", () => {
  it("un paréntesis final que es un GRUPO de verdad no se toca (workout 492)", () => {
    // En natación los números desnudos son metros: `(200Z5/100Z1 + 75/25Z1)`
    // es la serie, no una coletilla. Una regla que borre el último paréntesis
    // "sin unidades" se come 2200 de los 2400 m guardados.
    const r = medir('4x50/15" + 8x(200Z5/100Z1 + 75/25Z1)', "natacion");
    expect(r.status).toBe("parsed");
    expect(r.metros).toBeGreaterThan(2000);
    expect(r.notas).toBeUndefined();
  });

  it("un grupo con comillas al final tampoco: micro-intervalos de bici", () => {
    const r = medir('2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r\'=5\'', "ciclismo");
    expect(r.segundos).toBe(960);
  });

  it("una coletilla CON números tras coma se respeta", () => {
    const r = medir("2x15' PZ5 cuesta 5%", "ciclismo");
    expect(r.segundos).toBe(1800);
  });
});

describe("descanso abierto: recuperación descrita, no medida", () => {
  it("10'PZ4/bajada mide el esfuerzo y deja el descanso sin duración", () => {
    const r = medir("10'PZ4/bajada", "ciclismo");
    expect(r.segundos).toBe(600);
    expect(r.metros).toBe(0); // ni rastro del fantasma de 1 metro
  });

  it("la escalera entera de bici suma sus tramos", () => {
    const r = medir("10'PZ4/bajada; 5' prog PZ4-PZ5/bajada; 4'PZ5/bajada", "ciclismo");
    expect(r.segundos).toBe(1140);
    expect(r.metros).toBe(0);
  });

  it("la rampa se escribe con guion o con «a», y las dos cuentan", () => {
    expect(medir("5' prog PZ4-PZ5", "ciclismo").segundos).toBe(300);
    expect(medir("5' progresivo PZ4 a PZ5", "ciclismo").segundos).toBe(300);
  });
});
