/**
 * BARRIDO DEL GRANO — ninguna dosis derivada de bici o carrera fuera de SU
 * grano.
 *
 * El caso que lo abrió (16-oct, en pantalla): «pide un entreno» con «2 horas
 * de bici con series en zona 4» para un N8 bajó su `16x1’ PZ4 en llano.
 * R’:1’PZ1` (ciclismo·Z4·mantenimiento, solo N10) a `14x55" PZ4…`: la (b) en
 * proporción redondeada con el grano general de 5". Él no escribe 55" en
 * bici; sus dosis de Z4 son minutos enteros.
 *
 * La vara, independiente del motor: una dosis NUEVA en tiempo (que no estaba
 * en el texto de partida) es múltiplo del mayor grano que comparten sus dosis
 * de esa disciplina·zona (`SUS_DOSIS_EN_TIEMPO` y las de la celda) entre la
 * mitad y el doble de ella; si no tiene ninguna ahí, de la rejilla general.
 * En metros, la rejilla general (`GRANO_DE_DOSIS_M`). Natación no se barre
 * aquí: manda la piscina (múltiplos de 25), que ya mide `rechazo`.
 */
import { describe, expect, it } from "vitest";

import { leerSesion } from "@/lib/workouts/sesion-leida";
import { GRANO_DE_DOSIS_M, GRANO_DE_DOSIS_S, SUS_DOSIS_EN_TIEMPO, granoDeDosis } from "@/lib/workouts/grano";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { COLUMNAS, contextoDeCelda, derivarNivel } from "@/lib/library/derivar-nivel";
import { CELDAS_ORACULO, celdaDeFixture } from "./oraculo-fixture";
import type { CeldaDerivable } from "./celda";
import { planearDiezNiveles } from "./diez-niveles";

/** ciclismo·Z4·mantenimiento, byte a byte de la base (SELECT del 16-oct): solo N10. */
const BICI_Z4_MANTENIMIENTO: CeldaDerivable = (() => {
  const textos = [
    ...[16, 17, 18, 19, 20].map((n) => `${n}x1’ PZ4 en llano. R’:1’PZ1`),
    ...[11, 12, 13, 14, 15].map((n) => `${n}x2’ PZ4 en llano. R’:2’PZ1`),
  ];
  const ids = [1261, 1269, 1279, 1289, 1299, 1309, 1319, 1329, 1339, 1349];
  return {
    disciplina: "ciclismo",
    zona: "Z4",
    objetivo: "mantenimiento",
    niveles: [{ nivel: 10, block_id: 22, zona_m: null, zona_s: 1800 }],
    peldanos: textos.map((t, i) => ({
      workout_id: ids[i]!,
      nivel: 10,
      variation_index: i + 1,
      texto: t,
      source: "coach_imported",
    })),
  };
})();

const CANDIDATOS_S = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800];

const CELDAS: CeldaDerivable[] = [
  ...CELDAS_ORACULO.filter((c) => c.disciplina !== "natacion").map(celdaDeFixture),
  BICI_Z4_MANTENIMIENTO,
];

/** Sus dosis en tiempo de esa zona: las de la disciplina y las de la celda. */
function susDosis(celda: CeldaDerivable, zona: string): number[] {
  const out = new Set<number>(SUS_DOSIS_EN_TIEMPO[celda.disciplina]?.[zona] ?? []);
  for (const p of celda.peldanos) {
    if (!esDelEntrenador(p.source)) continue;
    const s = leerSesion(p.texto, celda.disciplina, { zonaDeCelda: celda.zona });
    for (const pz of s?.piezas ?? []) if (pz.trabajo && pz.unidad === "s" && (pz.zona ?? celda.zona).toUpperCase() === zona) out.add(pz.valor);
  }
  return [...out];
}

/** ¿Está esa dosis en su grano? `null` = sí; si no, por qué. */
function fueraDeSuGrano(celda: CeldaDerivable, zona: string, valor: number, unidad: "m" | "s"): string | null {
  if (unidad === "m") {
    const g = granoDeDosis(valor, GRANO_DE_DOSIS_M);
    return valor % g === 0 ? null : `${valor} m no es múltiplo de ${g}`;
  }
  const cerca = susDosis(celda, zona).filter((v) => v >= valor / 2 && v <= valor * 2);
  if (cerca.length === 0) {
    const g = granoDeDosis(valor, GRANO_DE_DOSIS_S);
    return valor % g === 0 ? null : `${valor}" no es múltiplo de ${g}" (rejilla general)`;
  }
  let g = 1;
  for (const c of CANDIDATOS_S) if (cerca.every((v) => v % c === 0)) g = c;
  return valor % g === 0 ? null : `${valor}" no es múltiplo de ${g}" (sus ${zona}: ${cerca.join(",")})`;
}

/** Las dosis nuevas de un texto derivado que se salen de su grano. */
function fallos(celda: CeldaDerivable, origen: string, derivado: string): string[] {
  const leer = (t: string) => leerSesion(t, celda.disciplina, { zonaDeCelda: celda.zona });
  const antes = new Set((leer(origen)?.piezas ?? []).map((p) => `${p.unidad}|${p.valor}`));
  const out: string[] = [];
  for (const p of leer(derivado)?.piezas ?? []) {
    if (!p.trabajo || antes.has(`${p.unidad}|${p.valor}`)) continue;
    const zona = (p.zona ?? celda.zona).toUpperCase();
    const motivo = fueraDeSuGrano(celda, zona, p.valor, p.unidad);
    if (motivo) out.push(`«${origen}» → «${derivado}»: ${motivo}`);
  }
  return out;
}

describe("barrido: ninguna dosis derivada de bici o carrera fuera de su grano", () => {
  it("el caso de la pantalla: su N10 `16x1’` de bici·Z4 bajado a N8 va en minutos enteros", () => {
    const ctx = contextoDeCelda(BICI_Z4_MANTENIMIENTO);
    const plan = planearDiezNiveles(
      ctx,
      { nivel: 10, variation_index: 1, texto: "16x1’ PZ4 en llano. R’:1’PZ1", workout_id: 1261 },
      () => ({ ocupante: null, nivelBloqueado: false }),
    );
    const n8 = plan.find((n) => n.nivel === 8)!;
    expect(n8.texto).toMatch(/^1[34]x1’ PZ4 en llano\. R’:1’PZ1$/);
    for (const n of plan) expect(n.texto ?? "", `N${n.nivel}`).not.toMatch(/\d+"\s*PZ4/);
  });

  for (const celda of CELDAS) {
    const nombre = `${celda.disciplina}·${celda.zona}·${celda.objetivo}`;
    const ctx = contextoDeCelda(celda);

    it(`${nombre}: las derivadas de la rejilla, nivel a nivel`, () => {
      const malas: string[] = [];
      for (let nivel = 1; nivel <= 10; nivel++) {
        for (const fila of derivarNivel(celda, nivel, {}, ctx)) {
          for (const col of COLUMNAS) for (const d of fila.derivadas[col]) malas.push(...fallos(celda, fila.texto, d.texto));
        }
      }
      expect(malas).toEqual([]);
    }, 60_000);

    it(`${nombre}: la cadena de los diez niveles desde cada N10 suyo, con su columna escondida`, () => {
      const malas: string[] = [];
      for (const semilla of celda.peldanos.filter((p) => p.nivel === 10 && esDelEntrenador(p.source))) {
        // Su columna escondida: el caso real de un peldaño nuevo (sin historia).
        const escondida: CeldaDerivable = {
          ...celda,
          peldanos: celda.peldanos.filter((p) => p.variation_index !== semilla.variation_index || p.nivel === 10),
        };
        const plan = planearDiezNiveles(
          contextoDeCelda(escondida),
          { nivel: 10, variation_index: semilla.variation_index, texto: semilla.texto, workout_id: semilla.workout_id },
          () => ({ ocupante: null, nivelBloqueado: false }),
        );
        for (const n of plan) if (n.texto && n.nivel !== 10) malas.push(...fallos(celda, semilla.texto, n.texto));
      }
      expect(malas).toEqual([]);
    }, 60_000);
  }
});
