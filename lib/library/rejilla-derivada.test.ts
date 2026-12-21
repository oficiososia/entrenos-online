/**
 * LA REJILLA DE UN NIVEL COMO DATOS — sus decisiones del 15-oct, sobre sus
 * peldaños reales (fixture del SELECT del 15-oct, `oraculo-fixture.ts`).
 *
 *  1. Una derivada que guarda tal cual es SUYA: su casilla deja de decir
 *     «nueva» (lleva la referencia de lo guardado) y su fila no dice «máquina».
 *     La referencia sale de CADA peldaño guardado del nivel, de quien sea.
 *  2. Lo que se guarda va al MISMO nivel: no se ofrece (ni se guarda tal cual)
 *     una derivada que no cabe en él.
 *  3. «Descartar» veta ESA derivada en el nivel (firma exacta: descanso y
 *     salida cuentan); quitar el veto la devuelve.
 */

import { describe, expect, it, vi } from "vitest";

// Cada rejilla corre el motor sobre la celda entera: con la suite en paralelo, 5 s no bastan.
vi.setConfig({ testTimeout: 30_000 });

import { celdaFija } from "@/lib/library/derivar/oraculo-fixture";
import type { CeldaDerivable } from "@/lib/library/derivar/celda";
import { firmaEnLaCelda, fueraDeSuNivel, rejillaDeNivel } from "@/lib/library/rejilla-derivada";
import { porQueNoHay } from "@/lib/library/derivar-nivel";

/** La celda con un peldaño más guardado en un nivel. */
function conGuardado(celda: CeldaDerivable, nivel: number, texto: string, source: string): CeldaDerivable {
  const vi = Math.max(0, ...celda.peldanos.filter((p) => p.nivel === nivel).map((p) => p.variation_index)) + 1;
  return {
    ...celda,
    peldanos: [...celda.peldanos, { workout_id: 9001, nivel, variation_index: vi, texto, source }],
  };
}

const CARRERA = () => celdaFija("carrera", "Z4", "desarrollo_progresion");
// La −dens del #1 de N10 que el motor da por «nueva» (rejilla-derivada.test.tsx).
const MENOS_DENS_1 = "6x4’Z4 r=2’30Z1";

describe("1 · una derivada guardada tal cual es SUYA", () => {
  it("antes de guardarla, la casilla dice «nueva»", () => {
    const v = rejillaDeNivel(CARRERA(), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.texto).toBe(MENOS_DENS_1);
    expect(d.ref).toBeNull();
  });

  it("guardada (coach_approved): la casilla lleva su referencia y su id, y la fila nueva no dice «máquina»", () => {
    const v = rejillaDeNivel(conGuardado(CARRERA(), 10, MENOS_DENS_1, "coach_approved"), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.texto).toBe(MENOS_DENS_1);
    expect(d.ref).toBe("#11");
    expect(d.workout_id).toBe(9001);
    expect(d.nivel_ref).toBe(10);
    const nueva = v.filas.find((f) => f.workout_id === 9001)!;
    expect(nueva.maquina).toBe(false);
  });

  it("la referencia sale de CADA peldaño guardado del nivel, aunque sea de máquina", () => {
    const v = rejillaDeNivel(conGuardado(CARRERA(), 10, MENOS_DENS_1, "machine_generated"), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.ref).toBe("#11");
    expect(d.workout_id).toBe(9001);
    // Y esa fila sí es de máquina.
    expect(v.filas.find((f) => f.workout_id === 9001)!.maquina).toBe(true);
  });

  it("el texto se compara normalizado: espacios y comillas no hacen otro entreno", () => {
    const v = rejillaDeNivel(conGuardado(CARRERA(), 10, "6x4' Z4  r=2'30Z1", "coach_authored"), 10);
    const d = v.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!;
    expect(d.ref).toBe("#11");
  });
});

describe("2 · lo que se guarda va al MISMO nivel: no se ofrece lo que no cabe en él", () => {
  // carrera·Z3·desarrollo_activar: su N1 más corto mide 7000 y su N3 más largo 9000.
  const ACTIVAR = () => celdaFija("carrera", "Z3", "desarrollo_activar");

  it("una +vol que pasa del peldaño más largo del nivel de arriba no se ofrece", () => {
    const v = rejillaDeNivel(ACTIVAR(), 2);
    const f2 = v.filas.find((f) => f.variation_index === 2)!;
    expect(f2.derivadas.mas_vol.map((d) => d.texto)).not.toContain('23x400Z3 r=15"Z1');
    // Las del generador nuevo (21-dic) que sí caben se ofrecen; ninguna pasa de su N3.
    for (const d of f2.derivadas.mas_vol.filter((x) => !x.ref)) expect(fueraDeSuNivel(ACTIVAR(), 2, d.texto)).toBeNull();
  });

  it("una −vol por debajo del más corto del nivel de abajo deja su sitio a la siguiente de la columna", () => {
    const v = rejillaDeNivel(ACTIVAR(), 2);
    const f1 = v.filas.find((f) => f.variation_index === 1)!;
    expect(f1.derivadas.menos_vol[0]!.texto).toBe('24x300Z3 r=10"Z1');
    expect(f1.derivadas.menos_vol.map((d) => d.texto)).not.toContain('27x250Z3 r=10"Z1');
  });

  it("ninguna «nueva» del nivel se sale del rango [7000, 9000]", () => {
    const v = rejillaDeNivel(ACTIVAR(), 2);
    for (const f of v.filas) {
      for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
        for (const d of f.derivadas[col].filter((x) => !x.ref)) {
          expect(d.volumen, `#${f.variation_index} ${col} ${d.texto}`).toBeGreaterThanOrEqual(7000);
          expect(d.volumen, `#${f.variation_index} ${col} ${d.texto}`).toBeLessThanOrEqual(9000);
        }
      }
    }
  });

  it("si el nivel vecino no tiene nada suyo, manda el más cercano que tenga", () => {
    // Sin sus peldaños de N3, el techo de N2 pasa a ser su N4 (más alto que el de N3).
    const c = ACTIVAR();
    const sinN3 = { ...c, peldanos: c.peldanos.filter((p) => !(p.nivel === 3)) };
    expect(fueraDeSuNivel(c, 2, '23x400Z3 r=15"Z1')).toMatch(/N3/);
    const conN4 = fueraDeSuNivel(sinN3, 2, '40x400Z3 r=15"Z1');
    expect(conN4).toMatch(/N4/);
    // N1 no tiene suelo y N10 no tiene techo.
    expect(fueraDeSuNivel(c, 1, '5x100Z3 r=15"Z1')).toBeNull();
    expect(fueraDeSuNivel(c, 10, '29x2000Z3 r=15"Z1')).toBeNull();
  });

  it("antes de guardar, la misma comprobación: fuera dice por qué, dentro no dice nada", () => {
    expect(fueraDeSuNivel(ACTIVAR(), 2, '23x400Z3 r=15"Z1')).toMatch(/N3/);
    expect(fueraDeSuNivel(ACTIVAR(), 2, '27x250Z3 r=10"Z1')).toMatch(/N1/);
    expect(fueraDeSuNivel(ACTIVAR(), 2, '24x300Z3 r=10"Z1')).toBeNull();
  });
});

describe("3 · «Descartar» veta ESA derivada en el nivel; «Deshacer» la devuelve", () => {
  it("la derivada vetada desaparece, entra la siguiente si la hay, y sin el veto vuelve", () => {
    const celda = CARRERA();
    const firma = firmaEnLaCelda(celda, MENOS_DENS_1)!;
    expect(firma).toBeTruthy();
    const conVeto = rejillaDeNivel(celda, 10, { vetadas: new Set([firma]) });
    const col = conVeto.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens;
    expect(col.map((d) => d.texto)).not.toContain(MENOS_DENS_1);
    // Ninguna «nueva» del nivel con esa firma.
    for (const f of conVeto.filas) {
      for (const c of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
        for (const d of f.derivadas[c].filter((x) => !x.ref)) expect(firmaEnLaCelda(celda, d.texto)).not.toBe(firma);
      }
    }
    // «Deshacer» = quitar el veto: vuelve a su casilla.
    const sinVeto = rejillaDeNivel(celda, 10, { vetadas: new Set() });
    expect(sinVeto.filas.find((f) => f.variation_index === 1)!.derivadas.menos_dens[0]!.texto).toBe(MENOS_DENS_1);
  });

  it("la firma es exacta: la misma sesión escrita distinto firma igual; otro descanso u otra salida, distinto", () => {
    const celda = CARRERA();
    expect(firmaEnLaCelda(celda, "7x3’30Z4 r=2’Z1")).toBe(firmaEnLaCelda(celda, "7x3'30 Z4  r=2'Z1"));
    expect(firmaEnLaCelda(celda, "7x3’30Z4 r=2’Z1")).not.toBe(firmaEnLaCelda(celda, "7x3’30Z4 r=2’30Z1"));
    const nado = celdaFija("natacion", "Z6", "desarrollo_habilidad");
    expect(firmaEnLaCelda(nado, "5x100Z6 C/1’45")).not.toBe(firmaEnLaCelda(nado, "5x100Z6 C/1’50"));
  });

  it("descartar la −dens que solo mueve el descanso NO esconde la +dens con otro descanso", () => {
    const celda = CARRERA();
    const conVeto = rejillaDeNivel(celda, 10, { vetadas: new Set([firmaEnLaCelda(celda, "6x4’Z4 r=2’30Z1")!]) });
    const f1 = conVeto.filas.find((f) => f.variation_index === 1)!;
    expect(f1.derivadas.menos_dens.map((d) => d.texto)).not.toContain("6x4’Z4 r=2’30Z1");
    expect(f1.derivadas.mas_dens.map((d) => d.texto)).toContain("6x4’Z4 r=1’30Z1");
  });

  it("descartar la −dens con otra salida NO esconde la +dens con otra salida de la misma pieza (su doctrina del 25-ago)", () => {
    const celda = celdaFija("natacion", "Z6", "desarrollo_habilidad");
    const menos = "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’30)R=200Z1";
    const mas = "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’)R=200Z1";
    const antes = rejillaDeNivel(celda, 5).filas.find((f) => f.variation_index === 2)!;
    expect(antes.derivadas.menos_dens.map((d) => d.texto)).toContain(menos);
    expect(antes.derivadas.mas_dens.map((d) => d.texto)).toContain(mas);
    const conVeto = rejillaDeNivel(celda, 5, { vetadas: new Set([firmaEnLaCelda(celda, menos)!]) });
    const f2 = conVeto.filas.find((f) => f.variation_index === 2)!;
    expect(f2.derivadas.menos_dens.map((d) => d.texto)).not.toContain(menos);
    expect(f2.derivadas.mas_dens.map((d) => d.texto)).toContain(mas);
  });

});

/* Fase 7: la variante vacía dice por qué. */

describe("porQueNoHay — la casilla vacía dice por qué", () => {
  it("traduce los rechazos del motor a sus palabras", () => {
    expect(porQueNoHay("mas_vol", 11, "tramo de 12’ en Z6: el tope es 10’ (doctrina)", "Z6")).toBe(
      "No cabe en N10: pasaría del tope de Z6.",
    );
    expect(porQueNoHay("menos_dens", 5, null, "Z4")).toBe("No hay descanso ni salida que mover.");
    expect(porQueNoHay("menos_vol", 4, "pasa del volumen del nivel de arriba", "Z4")).toBe(
      "No cabe en N4: pasaría del volumen de N5.",
    );
    expect(porQueNoHay("mas_dens", 4, "no es múltiplo de 25", "Z4")).toBe("No sale en múltiplos de 25 m.");
  });
  it("cada columna vacía de la rejilla trae su porqué, y las llenas no", () => {
    for (const disc of [["natacion", "Z6", "desarrollo_habilidad"], ["carrera", "Z4", "desarrollo_progresion"]] as const) {
      const v = rejillaDeNivel(celdaFija(disc[0], disc[1], disc[2]), 10);
      for (const f of v.filas) {
        for (const col of ["menos_vol", "menos_dens", "mas_dens", "mas_vol"] as const) {
          if (f.derivadas[col].length === 0) expect(f.porQueVacia[col]).toBeTruthy();
          else expect(f.porQueVacia[col]).toBeUndefined();
        }
      }
    }
  });
});
