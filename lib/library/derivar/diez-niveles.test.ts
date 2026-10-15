/**
 * «GENERAR PARA LOS DIEZ», el plan (P8 de docs/specs/rejilla-derivada/propuesta.md).
 *
 * La vara del §7: bajar su N10 #1 de natación·Z6·habilidad tiene que
 * reproducir sus N9…N1 #1. Se mide aquí sobre TODAS sus columnas de las
 * nueve celdas del fixture, con su columna a la vista (su historia decide el
 * operador de cada paso) y sin ocupación (para medir la cadena, no el respeto).
 */
import { describe, expect, it } from "vitest";

import { normalizarTexto, leerSesion } from "@/lib/workouts/sesion-leida";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { CELDAS_ORACULO, celdaDeFixture, celdaFija } from "./oraculo-fixture";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { peldanoEn, type CeldaDerivable } from "./celda";
import { planearDiezNiveles, type Ocupacion } from "./diez-niveles";

const libre: Ocupacion = () => ({ ocupante: null, nivelBloqueado: false });

function reproduce(celda: CeldaDerivable, vi: number) {
  const semilla = peldanoEn(celda, 10, vi)!;
  const plan = planearDiezNiveles(
    contextoDeCelda(celda),
    { nivel: 10, variation_index: vi, texto: semilla.texto, workout_id: semilla.workout_id },
    libre,
  );
  let iguales = 0;
  for (const n of plan) {
    if (n.nivel === 10) continue;
    const suyo = peldanoEn(celda, n.nivel, vi);
    if (suyo && n.texto && normalizarTexto(n.texto) === normalizarTexto(suyo.texto)) iguales++;
  }
  return { plan, iguales };
}

describe("bajar su N10 #1 de natación·Z6·habilidad", () => {
  const celda = celdaFija("natacion", "Z6", "desarrollo_habilidad");
  const { plan, iguales } = reproduce(celda, 1);

  it("reproduce sus N9…N1 #1, los nueve", () => {
    expect(iguales).toBe(9);
  });

  it("escribe notación en TODOS los niveles, nunca en blanco (no es resolveWithRule)", () => {
    for (const n of plan) {
      expect(n.texto, `N${n.nivel}`).toBeTruthy();
      expect(leerSesion(n.texto!, "natacion")?.status, `N${n.nivel}`).toBeDefined();
    }
  });

  it("y por SU camino: (a) dos veces, la larga, la salida de su tabla y sus mesetas", () => {
    const op = (k: number) => plan.find((n) => n.nivel === k)!.operador;
    expect([op(9), op(8)]).toEqual(["quitarRep", "quitarRep"]);
    expect(op(7)).toBe("bajarDosis");
    expect(op(4)).toBe("abrirSalida"); // su N5→N4: C/30" → C/45", el 25 de N4
    expect([op(5), op(2), op(1)]).toEqual([null, null, null]); // mesetas suyas
  });
});

describe("la cadena sobre todas sus columnas completas de las nueve celdas", () => {
  it("cuánto de su escalera reproduce, columna a columna", () => {
    let total = 0;
    let iguales = 0;
    for (const c of CELDAS_ORACULO) {
      const celda = celdaDeFixture(c);
      for (let vi = 1; vi <= 10; vi++) {
        const columna = Array.from({ length: 10 }, (_, i) => peldanoEn(celda, i + 1, vi));
        if (columna.some((p) => !p || !esDelEntrenador(p.source))) continue;
        const r = reproduce(celda, vi);
        total += 9;
        iguales += r.iguales;
        console.log(`${c.disciplina}·${c.zona}·${c.objetivo} #${vi}: ${r.iguales}/9`);
      }
    }
    console.log(`TOTAL ${iguales}/${total} = ${((100 * iguales) / total).toFixed(1)} %`);
    // Suelo medido el 15-oct (ver el informe): si baja, la cadena ha empeorado.
    expect(iguales / total).toBeGreaterThanOrEqual(0.5);
  });
});

describe("el sitio de cada nivel (§8.4)", () => {
  const celda = celdaFija("natacion", "Z6", "desarrollo_habilidad");
  const semilla = peldanoEn(celda, 10, 1)!;
  const ctx = contextoDeCelda(celda);
  const s = { nivel: 10, variation_index: 1, texto: semilla.texto, workout_id: semilla.workout_id };

  it("un peldaño suyo se respeta y la cadena sigue desde el suyo", () => {
    const plan = planearDiezNiveles(ctx, s, (n) => {
      const p = peldanoEn(celda, n, 1)!;
      return { ocupante: { workout_id: p.workout_id, texto: p.texto, source: p.source }, nivelBloqueado: false };
    });
    expect(plan.filter((n) => n.nivel < 10).every((n) => n.accion === "suyo")).toBe(true);
  });

  it("lo de máquina de antes no se pisa (sin archivo); lo nuestro se rehace; el candado se respeta", () => {
    const plan = planearDiezNiveles(ctx, s, (n) => {
      if (n === 9) return { ocupante: { workout_id: 1, texto: "4x50Z6 C/1’", source: "machine_generated" }, nivelBloqueado: false };
      if (n === 8) return { ocupante: { workout_id: 2, texto: "4x50Z6 C/1’", source: "unknown" }, nivelBloqueado: false };
      if (n === 7) return { ocupante: { workout_id: 3, texto: "4x50Z6 C/1’", source: "machine_composed" }, nivelBloqueado: false };
      if (n === 6) return { ocupante: null, nivelBloqueado: true };
      return { ocupante: null, nivelBloqueado: false };
    });
    const accion = (k: number) => plan.find((n) => n.nivel === k)!.accion;
    expect([accion(9), accion(8), accion(7), accion(6), accion(5)]).toEqual([
      "ocupado_maquina",
      "ocupado_maquina",
      "regenerar",
      "bloqueado",
      "escribir",
    ]);
  });

  it("hacia ARRIBA de su peldaño más alto, el mismo motor (§8.3)", () => {
    const n7 = peldanoEn(celda, 7, 1)!;
    const plan = planearDiezNiveles(ctx, { nivel: 7, variation_index: 1, texto: n7.texto, workout_id: n7.workout_id }, libre);
    expect(plan.find((n) => n.nivel === 8)!.texto).toBe(peldanoEn(celda, 8, 1)!.texto);
    expect(plan.filter((n) => n.nivel > 7).every((n) => n.texto)).toBe(true);
  });
});
