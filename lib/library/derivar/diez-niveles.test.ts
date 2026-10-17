/**
 * «GENERAR PARA LOS DIEZ», el plan (P8 de docs/specs/rejilla-derivada/propuesta.md).
 *
 * La vara del §7: bajar su N10 #1 de natación·Z6·habilidad tiene que
 * reproducir sus N9…N1 #1. Se mide aquí sobre TODAS sus columnas de las
 * nueve celdas del fixture, con su columna a la vista (su historia decide el
 * operador de cada paso) y sin ocupación (para medir la cadena, no el respeto).
 *
 * Y la vara que importa de verdad, la de COLUMNA ESCONDIDA: un peldaño nuevo
 * no tiene columna. Para cada columna suya completa se esconden sus N1…N9, se
 * genera desde su N10 y se compara nivel a nivel (texto exacto y volumen).
 */
import { describe, expect, it } from "vitest";

import { normalizarTexto, leerSesion } from "@/lib/workouts/sesion-leida";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { CELDAS_ORACULO, celdaDeFixture, celdaFija } from "./oraculo-fixture";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { peldanoEn, type CeldaDerivable } from "./celda";
import { planearDiezNiveles, type Ocupacion } from "./diez-niveles";

const libre: Ocupacion = () => ({ ocupante: null, nivelBloqueado: false });

function reproduce(celda: CeldaDerivable, vi: number, ctx = contextoDeCelda(celda)) {
  const semilla = peldanoEn(celda, 10, vi)!;
  const plan = planearDiezNiveles(
    ctx,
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
      const ctx = contextoDeCelda(celda);
      for (let vi = 1; vi <= 10; vi++) {
        const columna = Array.from({ length: 10 }, (_, i) => peldanoEn(celda, i + 1, vi));
        if (columna.some((p) => !p || !esDelEntrenador(p.source))) continue;
        const r = reproduce(celda, vi, ctx);
        total += 9;
        iguales += r.iguales;
        console.log(`${c.disciplina}·${c.zona}·${c.objetivo} #${vi}: ${r.iguales}/9`);
      }
    }
    console.log(`TOTAL ${iguales}/${total} = ${((100 * iguales) / total).toFixed(1)} %`);
    // Suelo medido el 15-oct: 150/288 con la cadena primera, 158/288 (54,9 %)
    // con el objetivo de volumen. El 17-oct baja a 124/288 por DECISIÓN suya:
    // el descanso va al compás de la pieza (derivar-nivel.ts,
    // `recuperacionAlCompas`) y sus escaleras históricas lo dejaban fijo, así
    // que esos textos ya no coinciden letra a letra. Si baja de aquí, la
    // cadena ha empeorado.
    expect(iguales).toBeGreaterThanOrEqual(124);
  }, 60_000);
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

  const ocupacionMixta: Ocupacion = (n) => {
    if (n === 9) return { ocupante: { workout_id: 1, texto: "4x50Z6 C/1’", source: "machine_generated" }, nivelBloqueado: false };
    if (n === 8) return { ocupante: { workout_id: 2, texto: "4x50Z6 C/1’", source: "unknown" }, nivelBloqueado: false };
    if (n === 7) return { ocupante: { workout_id: 3, texto: "4x50Z6 C/1’", source: "machine_composed" }, nivelBloqueado: false };
    if (n === 6) return { ocupante: null, nivelBloqueado: true };
    // De máquina CON candado: el candado manda. (Era `coach_approved`, que desde
    // su decisión del 15-oct es suyo y saldría «suyo» antes que «bloqueado».)
    if (n === 4) return { ocupante: { workout_id: 4, texto: "4x50Z6 C/1’", source: "machine_generated", peldano_locked: true }, nivelBloqueado: false };
    if (n === 3) return { ocupante: { workout_id: 5, texto: "3x50Z6 C/1’", source: "coach_approved" }, nivelBloqueado: false };
    return { ocupante: null, nivelBloqueado: false };
  };

  it("«respetar» (generar para los diez): lo de máquina —generado, unknown, compuesto— no se pisa; el candado se respeta", () => {
    const plan = planearDiezNiveles(ctx, s, ocupacionMixta);
    const accion = (k: number) => plan.find((n) => n.nivel === k)!.accion;
    expect([accion(9), accion(8), accion(7), accion(6), accion(5), accion(4)]).toEqual([
      "ocupado_maquina",
      "ocupado_maquina",
      "ocupado_maquina",
      "bloqueado",
      "escribir",
      "bloqueado",
    ]);
    // Lo que guardó tal cual (`coach_approved`) es suyo: ni se pisa ni se rehace.
    expect(accion(3)).toBe("suyo");
  });

  it("«sustituir» (rehacer los de máquina): se reescriben en su sitio, salvo el candado", () => {
    const plan = planearDiezNiveles(ctx, s, ocupacionMixta, { sobreMaquina: "sustituir" });
    const accion = (k: number) => plan.find((n) => n.nivel === k)!.accion;
    expect([accion(9), accion(8), accion(7), accion(6), accion(5), accion(4)]).toEqual([
      "sustituir",
      "sustituir",
      "sustituir",
      "bloqueado",
      "escribir",
      "bloqueado",
    ]);
    // Lo que guardó tal cual (`coach_approved`) es suyo: ni se pisa ni se rehace.
    expect(accion(3)).toBe("suyo");
  });

  it("hacia ARRIBA de su peldaño más alto, el mismo motor (§8.3)", () => {
    const n7 = peldanoEn(celda, 7, 1)!;
    const plan = planearDiezNiveles(ctx, { nivel: 7, variation_index: 1, texto: n7.texto, workout_id: n7.workout_id }, libre);
    expect(plan.find((n) => n.nivel === 8)!.texto).toBe(peldanoEn(celda, 8, 1)!.texto);
    expect(plan.filter((n) => n.nivel > 7).every((n) => n.texto)).toBe(true);
  });
});

describe("COLUMNA ESCONDIDA: un peldaño nuevo, sin su columna (la revisión del 15-oct)", () => {
  /**
   * Medido el 15-oct sobre las 32 columnas completas del fixture (288 niveles):
   * la cadena ANTERIOR (un escalón −vol por nivel, sin objetivo ni meseta)
   * acertaba 10/288 textos (3,5 %) y su volumen caía a 0,88 del suyo en N9 y a
   * 0,52 en N1. Con el objetivo de volumen de cada nivel, la meseta y su
   * mecánica de desempate: 101/288 (35,1 %), la mediana del volumen generado /
   * suyo es 1,00 en los nueve niveles, 194 de 271 niveles comparables quedan a
   * ±10 % del suyo y 8 niveles se quedan sin derivada (la pirámide de
   * ciclismo·Z6 #5 desde N8). Los umbrales de abajo son los medidos, no
   * deseos: si bajan, la cadena ha empeorado.
   */
  function sinSuColumna(celda: CeldaDerivable, vi: number): CeldaDerivable {
    return { ...celda, peldanos: celda.peldanos.filter((p) => !(p.variation_index === vi && p.nivel !== 10)) };
  }

  const exactos = new Array<number>(11).fill(0);
  const total = new Array<number>(11).fill(0);
  const razones: number[][] = Array.from({ length: 11 }, () => []);
  let sinDerivada = 0;
  for (const c of CELDAS_ORACULO) {
    const completa = celdaDeFixture(c);
    const leer = (t: string) => leerSesion(t, completa.disciplina, { zonaDeCelda: completa.zona });
    for (let vi = 1; vi <= 10; vi++) {
      const columna = Array.from({ length: 10 }, (_, i) => peldanoEn(completa, i + 1, vi));
      if (columna.some((p) => !p || !esDelEntrenador(p.source))) continue;
      const n10 = columna[9]!;
      const plan = planearDiezNiveles(
        contextoDeCelda(sinSuColumna(completa, vi)),
        { nivel: 10, variation_index: vi, texto: n10.texto, workout_id: n10.workout_id },
        libre,
      );
      for (let n = 1; n <= 9; n++) {
        const suyo = columna[n - 1]!;
        const g = plan.find((x) => x.nivel === n)!;
        total[n]!++;
        if (!g.texto) {
          sinDerivada++;
          continue;
        }
        if (normalizarTexto(g.texto) === normalizarTexto(suyo.texto)) exactos[n]!++;
        const a = leer(g.texto);
        const b = leer(suyo.texto);
        // Una columna que cambia de unidad (carrera·Z3 #10: 80’ en N10, 21000 m
        // en N9) no tiene razón de volumen comparable.
        if (a && b && a.unidad === b.unidad && b.volumen > 0) razones[n]!.push(a.volumen / b.volumen);
      }
    }
  }
  const mediana = (xs: number[]) => {
    const s = [...xs].sort((x, y) => x - y);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
  };

  it("el volumen generado / el suyo: mediana a ±10 % en CADA nivel", () => {
    for (let n = 9; n >= 1; n--) {
      console.log(
        `N${n}: exactos ${exactos[n]}/${total[n]} · volumen generado/suyo mediana ${mediana(razones[n]!).toFixed(3)} (n=${razones[n]!.length})`,
      );
      expect(mediana(razones[n]!), `N${n}`).toBeGreaterThanOrEqual(0.9);
      expect(mediana(razones[n]!), `N${n}`).toBeLessThanOrEqual(1.1);
    }
  });

  // Exactos: ≥ 100 el 15-oct; 71 desde el 17-oct, cuando el descanso pasa a ir
  // al compás de la pieza (su decisión) y sus escaleras lo tenían fijo. El
  // volumen (`dentro`) no cambia: el descanso no cuenta como trabajo.
  it("textos suyos exactos ≥ 71 de 288, y como mucho 8 niveles sin derivada", () => {
    const e = exactos.reduce((a, b) => a + b, 0);
    const t = total.reduce((a, b) => a + b, 0);
    const dentro = razones.flat().filter((r) => Math.abs(r - 1) <= 0.1).length;
    console.log(`TOTAL exactos ${e}/${t} = ${((100 * e) / t).toFixed(1)} % · a ±10 %: ${dentro}/${razones.flat().length} · sin derivada ${sinDerivada}`);
    expect(t).toBe(288);
    expect(e).toBeGreaterThanOrEqual(71);
    expect(sinDerivada).toBeLessThanOrEqual(8);
    expect(dentro).toBeGreaterThanOrEqual(190);
  });

  it("y hace MESETA: alguno de sus niveles se copia igual, como él en el 37 % de sus pasos", () => {
    const celda = celdaFija("carrera", "Z4", "desarrollo_progresion");
    const n10 = peldanoEn(celda, 10, 3)!;
    const plan = planearDiezNiveles(
      contextoDeCelda(sinSuColumna(celda, 3)),
      { nivel: 10, variation_index: 3, texto: n10.texto, workout_id: n10.workout_id },
      libre,
    );
    const mesetas = plan.filter((n, i) => i > 0 && n.texto != null && n.operador === null && n.accion === "escribir");
    expect(mesetas.length).toBeGreaterThan(0);
  });
});
