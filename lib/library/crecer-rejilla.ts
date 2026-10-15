/**
 * CRECER LA REJILLA: una columna nueva, o una fila entera a lo largo del eje.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * *«No veo el rediseño que te he pedido antes… ver dónde está el botón de
 * generar una nueva columna o progresar esta fila, que conecten con los motores
 * generadores. Es dar funcionalidad de verdad al tema.»* (él, 2026-08-20)
 *
 * La rejilla ya se LEE bien —su notación, el descanso, la duración, los huecos
 * con su motivo— pero solo se podía escribir una casilla suelta, y además
 * siempre la misma: el editor de entonces guardaba con `upsertCatalogCell`,
 * que escribe el peldaño 1 de la celda. Pinchar la casilla de la fila 7 y
 * guardar cambiaba el peldaño 1 (eso se arregló el 2026-10-14: hoy la casilla
 * abre el panel «Escribir un entreno», que escribe EN ella). Esto es lo que
 * faltaba: escribir un CONJUNTO de casillas, cada una en su sitio.
 *
 * ── ESTE MÓDULO ES PURO ─────────────────────────────────────────────────────
 * No lee la base, no llama al LLM y no escribe. Decide QUÉ casillas componen
 * una columna o una fila y CUÁLES de ellas se pueden escribir; quien las genera
 * es `lib/ai/cell-matrix-generator.ts` (el motor que ya existía) y quien las
 * escribe, la server action. Así el criterio se puede probar sin red.
 *
 * ── LO QUE ÉL ESCRIBIÓ NO SE PISA, Y AQUÍ ES DONDE SE DECIDE ────────────────
 * Una casilla que ya tiene un entreno suyo NO entra en el conjunto. Ni con
 * aviso ni con opción de sobrescribir: la rejilla crece por donde está vacía.
 * Reescribir lo suyo tiene su propia puerta (el panel «Escribir un entreno»,
 * `components/library/escribir-entreno-panel.tsx`), que enseña qué sustituye
 * antes de sustituirlo y lo deja deshacer.
 */

import {
  VOLUME_TOLERANCE,
  dosisVecina,
  notacionDeCasilla,
  sameContinuity,
  type DosisQueNoCabe,
  type DosisVecina,
  type MatrixCell,
  type RasgosDeFila,
  type SentidoDeDosis,
} from "@/lib/workouts/cell-matrix";
import { DEFAULT_MAX_REPS, notacionDeVolumen } from "@/lib/workouts/grano";
import { vozDeCelda } from "@/lib/library/procedencia-de-celda";
import type { CoordenadaCasilla, MatrizCeldaOk } from "@/lib/library/matriz-celda";

/* ========================================================================== */
/* EL TOPE DE LA ESPINA — el candado que la rejilla se encuentra              */
/* ========================================================================== */

/**
 * CUÁNTOS PELDAÑOS CABEN EN UNA CELDA. **Diez, y lo impone la base de datos.**
 *
 * `workouts_variation_index_check` (1..10) más el UNIQUE `(block_id,
 * variation_index)`. La migración que lo dejó escrito lo dice con todas las
 * letras: *«Los 10 peldaños del coach son la ESPINA intocable de cada celda…
 * La espina sigue capada a 10»* (`20260804202544_alternativas_colgadas.sql`).
 *
 * ── POR QUÉ ESTO IMPORTA AHORA, Y NO ANTES ─────────────────────────────────
 * Ese tope se escribió cuando una celda era una ESCALERA de diez peldaños: una
 * lista, un eje. Desde el 2026-08-14 una celda es una MATRIZ —continuidad ×
 * volumen— y una rejilla de 11 filas por 3 columnas son hasta 33 entrenos. El
 * candado es de un modelo anterior al que hay hoy en pantalla.
 *
 * Medido sobre el catálogo entero el 2026-08-20 (3.416 peldaños, 475 bloques,
 * paginando porque PostgREST corta en 1.000 sin avisar): **305 de los 475
 * bloques (64,2%) ya están en diez**, y el `variation_index` más alto de todo
 * el catálogo es 10 — incluidas las dos celdas de referencia, la de sus diez
 * `10x2'Z4` (bloque 23) y la de natación·Z7·N10 (bloque 214).
 *
 * Así que en el 64% del catálogo NO CABE una columna más hoy. Aquí no se
 * levanta el candado: subir ese número es doctrina suya y se decide mirándolo,
 * no de paso. Lo que sí se hace es CONTARLO y decirlo antes de ofrecer nada —
 * un botón que se sabe que no puede funcionar no se pinta.
 */
export const TOPE_ESPINA = 10;

/** De dónde sale el tope, para que la pantalla lo pueda enseñar y él contradecirlo. */
export const PROCEDENCIA_TOPE_ESPINA =
  `la espina de una celda son ${TOPE_ESPINA} peldaños: lo fija la base de datos ` +
  `(CHECK \`workouts_variation_index_check\` 1..${TOPE_ESPINA}, migración 20260804202544) y viene de cuando una ` +
  `celda era una escalera y no una rejilla`;

/** Sitios libres en la espina de una celda. Nunca negativo. */
export function plazasLibres(peldanosActuales: number): number {
  return Math.max(0, TOPE_ESPINA - peldanosActuales);
}

/* ========================================================================== */
/* La dosis de la columna nueva, sacada de la propia rejilla                   */
/* ========================================================================== */

/**
 * LA DOSIS QUE TENDRÍA UNA COLUMNA MÁS, a partir de la rejilla que ya está en
 * pantalla — o por qué no la hay.
 *
 * Todo sale de `matriz.parametros`, que a su vez sale de SUS peldaños: el grano,
 * la repetición más corta, el tramo continuo más largo y el techo del nivel. Sin
 * esto habría que volver a medir la celda para saber si el botón puede existir,
 * y la pantalla acabaría pintando un botón que ya se sabe que no funciona.
 *
 * Es PURA y sin base de datos, así que la puede llamar el propio panel: los dos
 * botones saben al instante si tienen algo que ofrecer. La server action la
 * vuelve a llamar antes de escribir —el cliente propone, nunca decide.
 */
export function dosisDeColumnaNueva(
  matriz: MatrizCeldaOk,
  sentido: SentidoDeDosis,
): DosisVecina | DosisQueNoCabe {
  const p = matriz.parametros;
  const unidad = matriz.semilla.unidad;
  const volumenes = matriz.pasos.map((s) => s.volume);
  // El extremo del eje por el lado que crece. `pasos` viene ordenado, pero
  // fiarse del orden en vez de mirar los números es como se cuelan los fallos
  // silenciosos: se toma el máximo (o el mínimo) de verdad.
  const desde = sentido === "arriba" ? Math.max(...volumenes) : Math.min(...volumenes);
  const nivel = matriz.pasos[0]?.levelN ?? 1;

  return dosisVecina(
    desde,
    {
      levelN: nivel,
      sentido,
      ceiling:
        p.techoVolumen.valor === null
          ? null
          : { valor: p.techoVolumen.valor, procedencia: p.techoVolumen.procedencia },
    },
    p.quantum.valor,
    {
      minPiece: p.minPiece.valor,
      maxPiece: p.maxPiece.valor,
      maxReps: DEFAULT_MAX_REPS,
      // DE QUIÉN ES LA REPETICIÓN QUE TOPA. El motivo de «por debajo no cabe
      // otra columna» cita la repetición más corta de la celda, y decía «la que
      // ESCRIBES» aunque la hubiera propuesto la IA. La rejilla ya trae el censo
      // hecho (`MatrizCeldaOk.procedencia`): aquí solo se pasa.
      voz: vozDeCelda(matriz.procedencia),
      // LA MISMA banda con la que se pinta la rejilla. Una columna elegida con
      // divisibilidad exacta y pintada con ±3% es el eje optimizándose contra
      // una rejilla que no es la que se ve — ya pasó, y está documentado.
      volumeTolerance: VOLUME_TOLERANCE,
      unidad,
    },
  );
}

/* ========================================================================== */
/* LA DOSIS QUE PIDE ÉL A MANO                                                */
/* ========================================================================== */

/**
 * CUÁNTAS DOSIS PUEDE PEDIR DE GOLPE. Cuatro, y no es un número elegido aquí:
 * es lo que ya admite `dosisExtra` en `construirMatrizCelda`
 * (`lib/library/matriz-celda.ts`), expuesto en la server action como
 * `dosis_extra`. El motor lo aceptaba desde el principio; **lo que faltaba era
 * la manera de escribirlo** — la pantalla nunca lo rellenaba y él solo podía
 * pulsar una flecha arriba/abajo.
 */
export const MAX_DOSIS_A_MANO = 4;

/** Una dosis pedida a mano que NO se puede usar, con por qué. */
export interface DosisAManoRechazada {
  volumen: number;
  /** En su idioma y sin punto final. */
  motivo: string;
}

export interface DosisAMano {
  /** Las que entran, ordenadas y sin repetidas. */
  aceptadas: number[];
  rechazadas: DosisAManoRechazada[];
}

/**
 * QUÉ DOSIS DE LAS QUE HA ESCRITO SE PUEDEN PEDIR, y cuáles no.
 *
 * Se comprueba contra la rejilla que ya está en pantalla, no contra el aire:
 *   · una dosis que YA es una columna no crea columna nueva — la rejilla la
 *     absorbe y el crecimiento se quedaría sin casillas, que es exactamente el
 *     «0 casillas» sin motivo que aquí está prohibido servir;
 *   · una dosis por encima del techo del nivel no es de esta celda;
 *   · el grano de la celda (la piscina, en natación) manda: pedir 913 m donde
 *     el grano son 25 es pedir algo que no se puede nadar.
 *
 * Las dos listas viajan juntas por la misma razón de siempre: decir «se piden
 * 2 de 3» sin decir qué pasó con la tercera es un dato parcial.
 *
 * PURA: la puede llamar el cartel para avisar mientras él escribe, y la vuelve
 * a llamar la server action antes de tocar nada — el cliente propone, nunca
 * decide.
 */
export function dosisAMano(matriz: MatrizCeldaOk, volumenes: readonly number[]): DosisAMano {
  const unidad = matriz.semilla.unidad;
  const grano = matriz.parametros.quantum.valor;
  const techo = matriz.parametros.techoVolumen.valor;
  const yaEstan = matriz.esqueleto.volumes;

  const aceptadas: number[] = [];
  const rechazadas: DosisAManoRechazada[] = [];
  const vistas = new Set<number>();

  for (const bruto of volumenes) {
    const volumen = Math.round(bruto);
    if (!Number.isFinite(volumen) || volumen <= 0) {
      rechazadas.push({ volumen: bruto, motivo: `no es una dosis` });
      continue;
    }
    if (vistas.has(volumen)) {
      rechazadas.push({ volumen, motivo: `la has pedido dos veces` });
      continue;
    }
    vistas.add(volumen);

    // La MISMA banda con la que se pinta la rejilla: una dosis elegida con
    // igualdad exacta y absorbida después por la tolerancia sería una columna
    // que se pide y no aparece.
    const choca = yaEstan.find((v) => Math.abs(v - volumen) <= v * VOLUME_TOLERANCE);
    if (choca !== undefined) {
      rechazadas.push({
        volumen,
        motivo:
          `queda a menos de un ${Math.round(VOLUME_TOLERANCE * 100)}% de la columna de ` +
          `${notacionDeVolumen(choca, unidad)} que ya tienes: no sería una columna nueva`,
      });
      continue;
    }
    if (grano > 0 && volumen % grano !== 0) {
      rechazadas.push({
        volumen,
        motivo:
          `no es múltiplo de ${notacionDeVolumen(grano, unidad)}, que es el grano de esta celda ` +
          `(${matriz.parametros.quantum.procedencia})`,
      });
      continue;
    }
    if (techo !== null && volumen > techo) {
      rechazadas.push({
        volumen,
        motivo:
          `pasa del techo de este nivel, ${notacionDeVolumen(techo, unidad)} ` +
          `(${matriz.parametros.techoVolumen.procedencia})`,
      });
      continue;
    }
    aceptadas.push(volumen);
  }

  if (aceptadas.length > MAX_DOSIS_A_MANO) {
    for (const sobra of aceptadas.splice(MAX_DOSIS_A_MANO)) {
      rechazadas.push({
        volumen: sobra,
        motivo: `de momento se pueden pedir ${MAX_DOSIS_A_MANO} dosis de una vez`,
      });
    }
  }
  aceptadas.sort((a, b) => a - b);
  return { aceptadas, rechazadas };
}

/* ========================================================================== */
/* Las casillas de un crecimiento                                             */
/* ========================================================================== */

/** Una casilla que se puede escribir: dónde va, qué forma tiene y cómo se lee. */
export interface CasillaParaEscribir extends CoordenadaCasilla {
  /** Volumen de su columna, en la unidad de la celda. */
  volumen: number;
  /** La forma, tal como la propone la rejilla. */
  forma: MatrixCell;
  /** `4x50Z7`, `6x8'Z4` — lo que se enseña antes de generar el recupero. */
  notacion: string;
  /** Los tres rasgos de su fila. `continuidad` es la invariante que se verifica. */
  rasgos: RasgosDeFila;
}

/** Una casilla que NO se puede escribir, con por qué. Se enseña, no se esconde. */
export interface CasillaQueNoEntra extends CoordenadaCasilla {
  /** En su idioma y sin punto final. */
  motivo: string;
}

/**
 * QUÉ SE VA A ESCRIBIR Y QUÉ NO. Las dos listas viajan juntas a propósito: una
 * columna de la que se dice «9 casillas» sin decir que otras 2 se han caído es
 * un dato parcial servido como si fuera el dato.
 */
export interface Crecimiento {
  casillas: CasillaParaEscribir[];
  fuera: CasillaQueNoEntra[];
}

/**
 * Las casillas de UNA COLUMNA — la dosis nueva, fila por fila.
 *
 * Se salta tres cosas, cada una con su motivo escrito:
 *   · la fila donde la rejilla no propone forma a esa dosis (el hueco ya sabe
 *     por qué: pediría trozos más largos que el tope de la celda, o más cortos
 *     que su repetición mínima);
 *   · la casilla que ya tiene un entreno suyo — no se pisa jamás;
 *   · nada más. Una casilla con forma y vacía SIEMPRE entra.
 */
export function casillasDeColumna(matriz: MatrizCeldaOk, zona: string, col: number): Crecimiento {
  return recolectar(matriz, zona, (_fila, columna) => columna === col);
}

/**
 * Las casillas de UNA FILA a lo largo de todo el eje de volumen — su idea de
 * progresión: la misma forma a dosis crecientes.
 *
 * Entra toda columna donde la fila tenga forma y no haya entreno suyo. Las
 * columnas donde ya escribió él se saltan CON su motivo: la fila crece por
 * donde le falta, no por encima de lo que ya tiene.
 */
export function casillasDeFila(matriz: MatrizCeldaOk, zona: string, fila: number): Crecimiento {
  return recolectar(matriz, zona, (f) => f === fila);
}

/**
 * EN CUÁNTOS TROZOS se reparte un volumen, dada su continuidad. Es `1/c`, que
 * con N repeticiones iguales vale exactamente N. Se redondea porque en una
 * serie de dos tamaños no es entero, y «10,4 trozos» no es una frase que él
 * escriba.
 */
function trozos(continuidad: number): number {
  return continuidad > 0 ? Math.round(1 / continuidad) : 0;
}

/** El recorrido común: una casilla entra si tiene forma y está vacía. */
function recolectar(
  matriz: MatrizCeldaOk,
  zona: string,
  quiero: (fila: number, col: number) => boolean,
): Crecimiento {
  const unidad = matriz.semilla.unidad;
  const ocupadas = new Map<string, string[]>();
  for (const u of matriz.peldanosUbicados) {
    if (u.casilla === null) continue;
    const clave = `${u.casilla.fila}:${u.casilla.col}`;
    const grupo = ocupadas.get(clave);
    if (grupo) grupo.push(u.texto);
    else ocupadas.set(clave, [u.texto]);
  }
  const huecos = new Map(matriz.huecos.map((h) => [`${h.fila}:${h.col}`, h]));

  const casillas: CasillaParaEscribir[] = [];
  const fuera: CasillaQueNoEntra[] = [];

  matriz.esqueleto.rows.forEach((row, i) => {
    row.cells.forEach((cell, j) => {
      const fila = i + 1;
      const col = j + 1;
      if (!quiero(fila, col)) return;
      const clave = `${fila}:${col}`;
      const volumen = matriz.esqueleto.volumes[j] ?? 0;

      const suyos = ocupadas.get(clave);
      if (suyos && suyos.length > 0) {
        fuera.push({
          fila,
          col,
          motivo:
            `a ${notacionDeVolumen(volumen, unidad)} ya tienes «${suyos[0]!.trim()}»` +
            (suyos.length > 1 ? ` y ${suyos.length - 1} más` : "") +
            `: lo tuyo no se toca`,
        });
        return;
      }
      if (cell === null) {
        const hueco = huecos.get(clave);
        fuera.push({
          fila,
          col,
          motivo: hueco ? hueco.texto : `a ${notacionDeVolumen(volumen, unidad)} la rejilla no propone forma`,
        });
        return;
      }
      // ── LA FORMA QUE YA VIENE FUERA DE SU FILA ──────────────────────────
      // El esqueleto puede colocar en una fila una forma cuya continuidad no
      // cae en la banda de esa fila (±15% relativo). `verifyCell` la rechaza
      // SIEMPRE —y lo dice bien: «la forma 10x25 ya venía fuera de la fila»—,
      // así que pedírsela al motor es gastar un token en una casilla que no se
      // va a poder escribir, y enseñarla en el plan es ofrecer una casilla que
      // ya se sabe que no llega.
      //
      // Cazado en vivo el 2026-08-21 generando la columna de 250 m de su
      // natación·Z8·mantenimiento·N5: de las 5 casillas propuestas, una volvió
      // rechazada exactamente por esto.
      //
      // La misma vara que el verificador (`sameContinuity`), no una parecida:
      // dos criterios para la misma regla es como el plan y la escritura acaban
      // discrepando sin que se vea.
      if (!sameContinuity(cell.continuity, row.rasgos.continuidad)) {
        fuera.push({
          fila,
          col,
          motivo:
            `a ${notacionDeVolumen(volumen, unidad)} la forma que cabría (${notacionDeCasilla(cell, zona, unidad)}) ` +
            `reparte el volumen en ${trozos(cell.continuity)} trozos y esta fila va en ` +
            `${trozos(row.rasgos.continuidad)}: esa casilla es de otra fila`,
        });
        return;
      }
      casillas.push({
        fila,
        col,
        volumen,
        forma: cell,
        notacion: notacionDeCasilla(cell, zona, unidad),
        rasgos: row.rasgos,
      });
    });
  });

  return { casillas, fuera };
}
