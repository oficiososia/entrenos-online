/**
 * LA REJILLA DE LA BIBLIOTECA — clase `lectura`: cuesta TIEMPO (minutos), no
 * dinero. Es la comprobación que habría cazado la aritmética del descanso.
 *
 * ── Se mide LO QUE ÉL VE, no lo que sale de llamar a la librería ────────────
 * Esta comprobación reconstruye cada rejilla llamando a `proponerMatrizCelda`,
 * que es **la misma puerta que usa la pantalla**. No es un detalle de estilo:
 * la primera versión llamaba directamente a `construirMatrizCelda` con
 * `columnas: 5` y sin techo de volumen, y contaba 3.799 celdas de nado donde
 * la pantalla pinta bastantes menos — porque el techo del nivel siguiente
 * RECORTA el eje de volumen y el número de columnas real varía rejilla a
 * rejilla (la primera que se midió tenía 3, no 5).
 *
 * Es exactamente el fallo que este motor existe para no cometer: un número
 * medido sobre una población que no es la de verdad, dado por bueno. La
 * regla que sale de ahí: **si la medida quiere hablar de lo que él ve, tiene
 * que pasar por donde pasa la pantalla.**
 *
 * ── Qué caza ────────────────────────────────────────────────────────────────
 *  1. **Nado con el descanso de la SERIE escrito en metros.** El fallo que
 *     llevaba meses: él escribe el descanso de natación en tiempo (`C/1'45`,
 *     `r≈15"`) y la rejilla lo escribía en metros. Estaba en el 99% de las
 *     celdas. El número bueno NO es cero: hay celdas donde él sí escribe
 *     `R=150Z1` en metros. Por eso se lee contra la pasada anterior y no contra
 *     un objetivo. La `R=` ENTRE BLOQUES no entra en esta cuenta: va en metros
 *     porque así la escribe él, y mezclarla haría que el número dejara de
 *     significar lo que dice el título (ver la clasificación abajo).
 *  2. **Nado que escribe la salida como él** (`C/…`). La cara positiva de lo
 *     mismo, y la que se movió con el arreglo del 2026-08-22.
 *  3. **Celdas que se pintan idénticas a otra de su columna.** Con la vara que
 *     importa —lo que se VE, `notacionDeDescanso` incluida—, que es la que la
 *     rejilla usa para retirar una repetida.
 *  4. **Celdas retiradas por repetidas.** CONTEXTO, no alarma: sube cuando se
 *     arregla el descanso, porque al escribirlo bien más celdas colisionan.
 *  5. **La misma FORMA repetida con distinto descanso.** La otra vara, la de
 *     su medida del 52,1%. Se guardan LAS DOS porque no dicen lo mismo.
 *  6. **Rejillas que la pantalla no puede enseñar.** Una que revienta o que
 *     sale `medible: false` no es una rejilla buena: es una que él no puede
 *     ver. Se cuenta aparte y a la vista.
 *
 * ── Vocabulario: el código dice una cosa y la pantalla dice otra ───────────
 * Sus palabras y las del código están CRUZADAS (`docs/biblioteca/VOCABULARIO.md`).
 * Dentro de este fichero se usan las del código, porque es código; en los
 * `titulo` y las `poblacion`, que es lo que él lee, se usan LAS SUYAS:
 *
 *   código «casilla»                      → pantalla **celda**
 *   código «celda» (disc×zona×obj×nivel)  → pantalla **rejilla** (una por nivel)
 *   código «familia»                      → pantalla **bloque**
 *
 * Usar una palabra suya con el sentido del código es peor que usar jerga: se
 * entiende mal y nadie se da cuenta.
 *
 * SOLO LECTURA.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { MatrizCelda } from "@/lib/library/matriz-celda";
import { notacionDeCasilla, notacionDeDescanso } from "@/lib/workouts/cell-matrix";

import type { Medida } from "../tipos";
import { leerPeldanos, porCelda, type PeldanoDelCatalogo } from "./catalogo";

/**
 * Reconstruir UNA rejilla como la reconstruye la pantalla.
 *
 * Se inyecta en vez de importarse porque `proponerMatrizCelda` vive en
 * `app/(app)/library/`, y `lib/` no puede depender de `app/`
 * (`docs/ESTRUCTURA.md`: `app/` delega en `lib/`, nunca al revés). Quien monta
 * la dependencia es el guion, que sí puede mirar a los dos lados.
 */
export type ProponerRejilla = (
  workoutId: number,
) => Promise<{ ok: true; matriz: MatrizCelda } | { ok: false; error: string }>;

function empuja<T>(m: Map<string, T[]>, k: string, v: T): void {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
}

interface Cuenta {
  rejillas: number;
  rejillasMedidas: number;
  noSePuedenEnsenar: string[];
  celdas: number;
  nadoCeldas: number;
  nadoEnMetros: number;
  nadoEnTiempo: number;
  nadoConSalida: number;
  nadoSinDescanso: number;
  celdasEnParVisible: number;
  celdasEnParDeForma: number;
  retiradasPorRepetida: number;
  filasVaciadas: number;
  muestrasMetros: string[];
  muestrasVisibles: string[];
}

/** Recorre el catálogo entero reconstruyendo cada rejilla. Es el trabajo caro. */
async function barrer(db: SupabaseClient, proponer: ProponerRejilla): Promise<Cuenta> {
  const { filas } = await leerPeldanos(db);
  const rejillas = porCelda(filas);

  const c: Cuenta = {
    rejillas: rejillas.size,
    rejillasMedidas: 0,
    noSePuedenEnsenar: [],
    celdas: 0,
    nadoCeldas: 0,
    nadoEnMetros: 0,
    nadoEnTiempo: 0,
    nadoConSalida: 0,
    nadoSinDescanso: 0,
    celdasEnParVisible: 0,
    celdasEnParDeForma: 0,
    retiradasPorRepetida: 0,
    filasVaciadas: 0,
    muestrasMetros: [],
    muestrasVisibles: [],
  };

  const anota = (lista: string[], texto: string) => {
    // Las primeras 15 con su motivo entero; el resto solo la coordenada, para
    // que el histórico no engorde sin límite pero la cuenta siga siendo exacta.
    lista.push(lista.length < 15 ? texto : texto.split(" — ")[0]!);
  };

  for (const [clave, lista] of rejillas) {
    const wb = lista[0]!.workout_blocks;
    const disciplina = wb.disciplines.code;
    const zona = wb.zones.code;
    // La semilla: el peldaño de menor índice, que es por el que entra la
    // pantalla cuando él abre la rejilla.
    const semilla = [...lista].sort(
      (a: PeldanoDelCatalogo, b: PeldanoDelCatalogo) =>
        (a.variation_index ?? 0) - (b.variation_index ?? 0),
    )[0]!;

    const vista = await proponer(semilla.id);
    if (!vista.ok) {
      anota(c.noSePuedenEnsenar, `${clave} — ${vista.error}`);
      continue;
    }
    const m = vista.matriz;
    if (!m.medible) {
      anota(c.noSePuedenEnsenar, `${clave} — ${m.motivo ?? "sin motivo"}`);
      continue;
    }
    c.rejillasMedidas++;

    // Lo que la rejilla RETIRA por repetida, y las filas que quedan en blanco
    // al hacerlo. No es una avería: es la rejilla haciendo su trabajo.
    c.retiradasPorRepetida += m.huecos.filter((h) => h.motivo.clase === "repetida").length;
    c.filasVaciadas += m.esqueleto.rows.filter((r) => r.cells.every((x) => x === null)).length;

    const unidad = disciplina === "natacion" ? "m" : "s";
    for (let col = 0; col < m.esqueleto.volumes.length; col++) {
      const visible = new Map<string, number[]>();
      const forma = new Map<string, number[]>();
      m.esqueleto.rows.forEach((row, i) => {
        const cell = row.cells[col];
        if (!cell) return;
        c.celdas++;
        const shape = notacionDeCasilla(cell, zona, unidad);
        const desc = notacionDeDescanso(cell, row.rasgos, unidad, zona);
        if (disciplina === "natacion") {
          c.nadoCeldas++;
          // ── LA `R=` ENTRE BLOQUES NO CUENTA EN ESTA CLASIFICACIÓN ────────
          // Desde el 2026-08-27 la casilla escribe también la recuperación
          // entre bloques (`… R=200Z1`), y ésa VA en metros porque así la
          // escribe él (`R=200Z1`). Esta medida habla de otra cosa: del
          // descanso de la SERIE, que él escribe en tiempo y la rejilla escribía
          // en metros. Sin recortar la cola, una casilla con `C/1' R=200Z1`
          // seguiría contando bien pero una con solo `R=200Z1` entraría en «nado
          // en metros» y el número dejaría de significar lo que su título dice.
          const serie = desc === null ? null : (desc.split(" R=")[0] ?? "").trim() || null;
          // LA UNIDAD SE LEE DE LA NOTACIÓN, NO DEL SUFIJO ` m`. Desde el
          // 2026-08-29 la recuperación lleva su zona pegada y en metros se
          // escribe como él la escribe —`r=100Z1`, sin ` m`, que es lo único que
          // vuelve a entrar por el parser—, así que el ` m` ya no está siempre.
          // Lo que distingue las dos es el reloj: el tiempo trae `'` o `"`.
          const enTiempo = serie !== null && /['"]/.test(serie);
          if (serie === null) c.nadoSinDescanso++;
          else if (serie.startsWith("C/")) c.nadoConSalida++;
          else if (!enTiempo) {
            c.nadoEnMetros++;
            if (c.muestrasMetros.length < 10) c.muestrasMetros.push(`${clave} · ${shape} ${desc}`);
          } else c.nadoEnTiempo++;
        }
        empuja(visible, `${shape} ${desc ?? ""}`, i);
        empuja(forma, shape, i);
      });
      for (const [texto, idx] of visible) {
        if (idx.length < 2) continue;
        c.celdasEnParVisible += idx.length;
        if (c.muestrasVisibles.length < 10) c.muestrasVisibles.push(`${clave} · ${texto}`);
      }
      for (const [, idx] of forma) {
        if (idx.length < 2) continue;
        c.celdasEnParDeForma += idx.length;
      }
    }
  }
  return c;
}

export async function medirRejilla(
  db: SupabaseClient,
  proponer: ProponerRejilla,
): Promise<Medida[]> {
  const c = await barrer(db, proponer);
  if (c.celdas === 0) {
    throw new Error(
      `la rejilla no ha producido ni una celda sobre ${c.rejillas} rejillas — ` +
        `eso no es un catálogo sano, es un barrido roto.`,
    );
  }
  const REJILLAS = {
    n: c.rejillas,
    que: "rejillas del catálogo (una por nivel de cada bloque)",
  };
  const CELDAS = { n: c.celdas, que: "celdas pintadas en las rejillas" };
  const NADO = { n: c.nadoCeldas, que: "celdas de natación pintadas" };

  return [
    {
      clave: "nado-descanso-en-metros",
      titulo: "Celdas de nado con el descanso escrito en metros",
      n: c.nadoEnMetros,
      poblacion: NADO,
      unidad: "celdas",
      mejor: "menos",
      // Su cifra: ~6%, que es donde él SÍ lo escribe así. Contexto, no umbral.
      deberia: null,
      muestras: c.muestrasMetros,
    },
    {
      clave: "nado-salida-suya",
      titulo: "Celdas de nado que escriben la salida como tú (C/…)",
      n: c.nadoConSalida,
      poblacion: NADO,
      unidad: "celdas",
      mejor: "mas",
      deberia: null,
      muestras: [
        `en tiempo sin salida: ${c.nadoEnTiempo} · sin descanso que escribir: ${c.nadoSinDescanso}`,
      ],
    },
    {
      clave: "casillas-repetidas-visibles",
      titulo: "Celdas que se pintan idénticas a otra de su columna",
      n: c.celdasEnParVisible,
      poblacion: CELDAS,
      unidad: "celdas",
      mejor: "menos",
      deberia: 0,
      muestras: c.muestrasVisibles,
    },
    {
      clave: "retiradas-por-repetida",
      titulo: "Celdas que la rejilla ha tenido que retirar por repetidas",
      n: c.retiradasPorRepetida,
      // El denominador son las celdas que la rejilla LLEGÓ a plantear: las que
      // se pintan más las que retiró. Sin sumarlas, retirar más bajaría el
      // porcentaje en vez de subirlo, que es justo lo contrario de lo que pasa.
      poblacion: {
        n: c.celdas + c.retiradasPorRepetida,
        que: "celdas que la rejilla llegó a plantear",
      },
      unidad: "celdas",
      // CONTEXTO, no alarma: subió el día que se ARREGLÓ el descanso de nado
      // (commit 8c6eccf) — al escribir bien la salida, más celdas colisionan y
      // la rejilla retira más. Es la sombra de un arreglo, no una avería.
      mejor: "contexto",
      deberia: null,
      muestras: [`filas que quedan enteras en blanco al retirar: ${c.filasVaciadas}`],
    },
    {
      clave: "casillas-misma-forma",
      titulo: "Misma forma en la columna, distinto descanso",
      n: c.celdasEnParDeForma,
      poblacion: CELDAS,
      unidad: "celdas",
      mejor: "menos",
      deberia: null,
      // Esta se mueve sola cuando cambia la banda: 2 puntos de holgura.
      tolerancia: 2,
    },
    {
      clave: "rejillas-que-no-se-pueden-ensenar",
      titulo: "Rejillas que la pantalla no puede enseñar",
      n: c.noSePuedenEnsenar.length,
      poblacion: REJILLAS,
      unidad: "rejillas",
      mejor: "menos",
      deberia: null,
      muestras: c.noSePuedenEnsenar.slice(0, 12),
    },
  ];
}
