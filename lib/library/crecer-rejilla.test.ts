/**
 * CRECER LA REJILLA: que el plan diga la verdad ANTES de que se escriba nada.
 *
 * Estas pruebas son el contrafuerte de dos reglas de la casa que aquí se pagan
 * caras, porque lo que hay al final del camino es una escritura en el catálogo
 * compartido:
 *
 *   · **Nada imposible.** Una casilla que no se va a poder escribir no se
 *     ofrece: ni la que ya tiene un entreno suyo, ni la que la rejilla deja en
 *     blanco, ni la que trae una forma que no cae en su propia fila.
 *   · **Nunca un dato parcial servido como si fuera el dato.** Lo que se cae va
 *     en `fuera` CON su motivo, no desaparece de la cuenta.
 *
 * ── LAS MATRICES NO ESTÁN ESCRITAS A MANO ──────────────────────────────────
 * Salen de `construirMatrizCelda` con entrenos REALES suyos, como el resto de
 * pruebas de este dominio: una rejilla inventada probaría que el código hace lo
 * que el código hace. Las dos celdas son de la base:
 *   · natación·Z4·N5 (los peldaños 3575, 3578 y 3567);
 *   · natación·Z8·mantenimiento·N5 (bloque 261), que es donde se cazó en vivo
 *     el 2026-08-21 la casilla que el esqueleto colocaba fuera de su fila.
 */

import { describe, expect, it } from "vitest";

import {
  casillasDeColumna,
  casillasDeFila,
  dosisDeColumnaNueva,
} from "@/lib/library/crecer-rejilla";
import { PROCEDENCIA_TOPE_ESPINA, TOPE_ESPINA, plazasLibres } from "@/lib/library/tope-espina";
import { construirMatrizCelda, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { sameContinuity } from "@/lib/workouts/cell-matrix";
import type { MatrizCeldaOk } from "@/lib/library/matriz-celda";

/* -------------------------------------------------------------------------- */
/* Celdas REALES del entrenador                                               */
/* -------------------------------------------------------------------------- */

/** natación·Z4 — serie simple, serie de dos tamaños y pirámide. */
const CELDA_Z4: PeldanoDeCelda[] = [
  { id: 3575, texto: '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"', source: "coach_imported", structure: null },
  { id: 3578, texto: '9x100Z4 r=15" R=100Z1 18x50Z4 r=8"', source: "coach_imported", structure: null },
  { id: 3567, texto: '2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25"', source: "coach_imported", structure: null },
];

/** natación·Z8·mantenimiento·N5 — bloque 261, sus tres peldaños con salida `c/`. */
const CELDA_Z8: PeldanoDeCelda[] = [
  { id: 206, texto: "6x25 c/1'", source: "coach_imported", structure: null },
  { id: 207, texto: "3x50 c/2 Z8", source: "coach_imported", structure: null },
  { id: 208, texto: "3x75 c/3 Z8", source: "coach_imported", structure: null },
];

function matriz(
  peldanos: PeldanoDeCelda[],
  zona: string,
  extra: Partial<Parameters<typeof construirMatrizCelda>[0]> = {},
): MatrizCeldaOk {
  const m = construirMatrizCelda({
    disciplina: "natacion",
    zona,
    nivel: 5,
    semilla: peldanos[0]!,
    peldanos,
    ...extra,
  });
  if (!m.medible) throw new Error(`la celda debería ser medible: ${m.motivo}`);
  return m;
}

/* ========================================================================== */
/* El tope de la espina                                                       */
/* ========================================================================== */

describe("plazasLibres — cuántos peldaños caben todavía", () => {
  it("una celda llena no tiene ni uno, y una vacía tiene los diez", () => {
    expect(plazasLibres(TOPE_ESPINA)).toBe(0);
    expect(plazasLibres(0)).toBe(TOPE_ESPINA);
    expect(plazasLibres(3)).toBe(TOPE_ESPINA - 3);
  });

  it("nunca es negativo, aunque la celda tuviera más peldaños de los que caben", () => {
    // Defensivo a propósito: el CHECK de la base lo impide hoy, pero una cuenta
    // negativa aquí se convertiría en «caben −2 más» en pantalla.
    expect(plazasLibres(TOPE_ESPINA + 2)).toBe(0);
  });

  it("la procedencia del tope NOMBRA la restricción, para que él pueda contradecirla", () => {
    // No es decorativa: es lo que la pantalla enseña cuando el botón no está.
    expect(PROCEDENCIA_TOPE_ESPINA).toContain("workouts_variation_index_check");
    expect(PROCEDENCIA_TOPE_ESPINA).toContain(String(TOPE_ESPINA));
  });
});

/* ========================================================================== */
/* La dosis de una columna más                                                */
/* ========================================================================== */

describe("dosisDeColumnaNueva — la columna que se va a estrenar", () => {
  it("hacia ARRIBA la dosis pasa de la columna más alta, no la repite", () => {
    const m = matriz(CELDA_Z4, "Z4");
    const alta = Math.max(...m.esqueleto.volumes);
    const d = dosisDeColumnaNueva(m, "arriba");
    if (!d.cabe) throw new Error(`debería caber: ${d.motivo}`);
    expect(d.volume).toBeGreaterThan(alta);
    // Y cae en la cuadrícula de la celda: una dosis que no es múltiplo del
    // grano no se puede trocear con sus repeticiones.
    expect(d.volume % m.parametros.quantum.valor).toBe(0);
    expect(d.real).toBeGreaterThan(0);
  });

  it("hacia ABAJO la dosis baja de la columna más corta, y sigue siendo escribible", () => {
    const m = matriz(CELDA_Z4, "Z4");
    const corta = Math.min(...m.esqueleto.volumes);
    const d = dosisDeColumnaNueva(m, "abajo");
    if (!d.cabe) throw new Error(`debería caber: ${d.motivo}`);
    expect(d.volume).toBeLessThan(corta);
    // El SUELO: por debajo de una repetición no hay serie que escribir.
    expect(d.volume).toBeGreaterThanOrEqual(m.parametros.minPiece.valor);
    expect(d.real).toBeLessThan(0);
  });

  it("el escalón que NO sale se dice: la dosis viaja con su aviso, no callada", () => {
    const m = matriz(CELDA_Z4, "Z4");
    const d = dosisDeColumnaNueva(m, "arriba");
    if (!d.cabe) throw new Error("debería caber");
    // En esta celda el volumen que mejor alinea las filas da +13,9% donde el
    // nivel pedía +10%. Que se aparte es legítimo; callarlo no.
    const pedido = d.ratio;
    if (Math.abs(d.real - pedido) > 0.03) {
      expect(d.avisos.join(" ")).toContain("alineación de filas");
    }
  });

  it("EL TECHO DEL NIVEL para el eje, y lo dice con su procedencia", () => {
    const m = matriz(CELDA_Z4, "Z4", {
      techoVolumen: { valor: 1400, procedencia: "el N6 de esta misma celda" },
    });
    const d = dosisDeColumnaNueva(m, "arriba");
    expect(d.cabe).toBe(false);
    if (d.cabe) return;
    expect(d.codigo).toBe("techo_de_nivel");
    expect(d.motivo).toContain("el N6 de esta misma celda");
    expect(d.motivo).toContain("SUBIR DE NIVEL");
  });

  it("el techo NO acota hacia abajo: por debajo no hay nada que acotar", () => {
    const m = matriz(CELDA_Z4, "Z4", {
      techoVolumen: { valor: 1400, procedencia: "el N6 de esta misma celda" },
    });
    expect(dosisDeColumnaNueva(m, "abajo").cabe).toBe(true);
  });

  it("EL GRANO DE LA CELDA: si el escalón no cae en ningún múltiplo, no hay columna — y se culpa al múltiplo", () => {
    // Su Z8 real: la columna corta son 150 m y el escalón hacia abajo pediría
    // 136 m, que en múltiplos de 25 no existe. El mensaje ANTERIOR decía «la
    // repetición más corta que escribes es 25 m», con 136 muy por encima de 25:
    // acusaba a la repetición de un problema del múltiplo.
    const m = matriz(CELDA_Z8, "Z8");
    const d = dosisDeColumnaNueva(m, "abajo");
    expect(d.cabe).toBe(false);
    if (d.cabe) return;
    expect(d.codigo).toBe("grano_de_la_celda");
    expect(d.motivo).toContain("múltiplos de 25 m");
    expect(d.motivo).not.toContain("repetición más corta");
  });
});

/* ========================================================================== */
/* Qué casillas componen un crecimiento                                       */
/* ========================================================================== */

describe("casillasDeColumna — la columna nueva, fila por fila", () => {
  it("todas las casillas son de esa columna y ninguna está ocupada", () => {
    const m0 = matriz(CELDA_Z8, "Z8");
    const d = dosisDeColumnaNueva(m0, "arriba");
    if (!d.cabe) throw new Error("debería caber");
    const m = matriz(CELDA_Z8, "Z8", { dosisExtra: [d.volume] });
    const col = m.esqueleto.volumes.indexOf(d.volume) + 1;
    expect(col).toBeGreaterThan(0);

    const { casillas } = casillasDeColumna(m, "Z8", col);
    expect(casillas.length).toBeGreaterThan(0);
    expect(casillas.every((c) => c.col === col)).toBe(true);
    expect(casillas.every((c) => c.volumen === d.volume)).toBe(true);
    // Ninguna de ellas tiene un entreno suyo dentro: la columna es nueva.
    const ocupadas = new Set(
      m.peldanosUbicados
        .filter((p) => p.casilla !== null)
        .map((p) => `${p.casilla!.fila}:${p.casilla!.col}`),
    );
    expect(casillas.some((c) => ocupadas.has(`${c.fila}:${c.col}`))).toBe(false);
  });

  it("LA FORMA QUE NO CAE EN SU FILA no se ofrece: se dice y se queda fuera", () => {
    // Cazado en vivo el 2026-08-21: en la columna de 250 m de su Z8, el
    // esqueleto propone `10x25` en la fila de 12 trozos. `verifyCell` la
    // rechaza SIEMPRE, así que pedírsela al motor es gastar un token en una
    // casilla que no se puede escribir.
    const m = matriz(CELDA_Z8, "Z8", { dosisExtra: [250] });
    const col = m.esqueleto.volumes.indexOf(250) + 1;
    const { casillas, fuera } = casillasDeColumna(m, "Z8", col);

    expect(fuera.some((f) => f.motivo.includes("es de otra fila"))).toBe(true);
    // Y la invariante que sostiene todo esto: NINGUNA de las que se ofrecen
    // está fuera de su fila. Es la misma vara que usa el verificador.
    expect(
      casillas.filter((c) => !sameContinuity(c.forma.continuity, c.rasgos.continuidad)),
    ).toHaveLength(0);
  });

  it("los huecos van a `fuera` con el motivo que ya sabe la rejilla, no como «no hay casillas»", () => {
    const m = matriz(CELDA_Z8, "Z8", { dosisExtra: [250] });
    const col = m.esqueleto.volumes.indexOf(250) + 1;
    const { fuera } = casillasDeColumna(m, "Z8", col);
    // A 250 m las filas más continuas pedirían trozos por encima de su tope de
    // pieza (75 m). El motivo viene con la cifra, en su idioma.
    expect(fuera.some((f) => /pediría trozos de \d+ m/.test(f.motivo))).toBe(true);
  });
});

describe("casillasDeFila — progresar una fila a lo largo del eje", () => {
  it("LO SUYO NO SE TOCA: la casilla con un entreno suyo se queda fuera, con su texto delante", () => {
    const m = matriz(CELDA_Z4, "Z4");
    // La fila donde cae uno de sus peldaños.
    const suyo = m.peldanosUbicados.find((p) => p.casilla !== null);
    if (!suyo?.casilla) throw new Error("algún peldaño suyo debería tener casilla");
    const { casillas, fuera } = casillasDeFila(m, "Z4", suyo.casilla.fila);

    expect(casillas.some((c) => c.col === suyo.casilla!.col)).toBe(false);
    const excluida = fuera.find((f) => f.col === suyo.casilla!.col);
    expect(excluida?.motivo).toContain("lo tuyo no se toca");
    // Y el motivo CITA su entreno: sin eso, «ya tienes algo» no dice qué.
    expect(excluida?.motivo).toContain(suyo.texto.trim().slice(0, 12));
  });

  it("las que entran están todas en esa fila y ninguna repite columna", () => {
    const m = matriz(CELDA_Z4, "Z4");
    const { casillas } = casillasDeFila(m, "Z4", 1);
    expect(casillas.length).toBeGreaterThan(0);
    expect(casillas.every((c) => c.fila === 1)).toBe(true);
    expect(new Set(casillas.map((c) => c.col)).size).toBe(casillas.length);
  });

  it("cada casilla trae la notación con la que se va a pedir, no una reconstrucción aparte", () => {
    const m = matriz(CELDA_Z4, "Z4");
    const { casillas } = casillasDeFila(m, "Z4", 3);
    for (const c of casillas) {
      // `4x200Z4` o `5x300Z4 + 1x100Z4`: la zona pegada y el `+` de dos tamaños.
      expect(c.notacion).toMatch(/^\d+x\d+Z4( \+ \d+x\d+Z4)?$/);
      expect(c.notacion.startsWith(`${c.forma.reps}x`)).toBe(true);
    }
  });

  it("una fila que no existe no inventa casillas", () => {
    const m = matriz(CELDA_Z4, "Z4");
    const { casillas, fuera } = casillasDeFila(m, "Z4", m.esqueleto.rows.length + 5);
    expect(casillas).toHaveLength(0);
    expect(fuera).toHaveLength(0);
  });
});

/* ========================================================================== */
/* La cuenta entera                                                           */
/* ========================================================================== */

describe("la cuenta no pierde casillas por el camino", () => {
  it("casillas + fuera = todas las de la fila; ninguna desaparece sin motivo", () => {
    const m = matriz(CELDA_Z4, "Z4");
    for (let fila = 1; fila <= m.esqueleto.rows.length; fila++) {
      const { casillas, fuera } = casillasDeFila(m, "Z4", fila);
      expect(casillas.length + fuera.length).toBe(m.esqueleto.volumes.length);
      expect(fuera.every((f) => f.motivo.trim().length > 0)).toBe(true);
    }
  });
});
