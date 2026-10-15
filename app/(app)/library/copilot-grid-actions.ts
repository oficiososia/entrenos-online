"use server";

/**
 * Resuelve LA REJILLA que el entrenador está viendo en
 * `/library/blocks/[blockId]` — la pantalla que él llama «LA MATRIZ DE N10».
 *
 * ── Por qué existe (su fallo del 2026-08-27, medido en pantalla) ────────────
 * Abrió el copiloto DENTRO de la rejilla de carrera·Z7·desarrollo·N10, con sus
 * treinta entrenos delante, y pidió *«quiero que este bloque de activar y
 * recuperar generes uno nuevo con aletas y palas en base a este»*. El copiloto
 * le contestó **«¿Cuál es el bloque base? Pásame el texto del bloque… o su ID
 * si está en el catálogo»** — y de paso le preguntó si la piscina era de 25 o
 * de 50 m, en un catálogo de CARRERA.
 *
 * La causa era una sola línea: el panel solo sabía leer la coordenada del
 * segmento de `/library/celda/[disc]/[zone]/[obj]`, y **la rejilla no vive en
 * esa ruta**. Sin coordenada, la disciplina caía al defecto (`natacion`) y el
 * enrutador mandaba el turno a Swim Pro. Es EXACTAMENTE el mismo defecto que ya
 * se arregló una vez para la ruta de celda y se dejó fuera para ésta.
 *
 * ── Y LA COORDENADA NO BASTA ────────────────────────────────────────────────
 * Él no estaba mirando una coordenada: estaba mirando una REJILLA, y le pidió
 * algo SOBRE ELLA. «Añade una columna de 15 minutos» no significa nada sin las
 * columnas que ya hay, y «este bloque» no señala a nada sin las casillas. Por
 * eso aquí viaja la rejilla entera —columnas con su dosis, filas con su forma,
 * qué peldaño suyo cae en cada casilla y qué casillas están en blanco— y no
 * solo los cuatro ejes del catálogo.
 *
 * ── DE DÓNDE SALEN LOS NÚMEROS ──────────────────────────────────────────────
 * De `proponerMatrizCelda`, la MISMA acción que pinta la pantalla
 * (`components/library/cell-matrix-panel.tsx`). No se recalcula nada aquí: si
 * el copiloto y la pantalla dijeran cosas distintas de la misma rejilla, el
 * copiloto estaría hablando de otra celda sin que se vea. Por lo mismo, la
 * notación de cada casilla y de cada dosis sale de `notacionDeCasilla` y
 * `notacionDeVolumen`, que es lo que él lee en la tabla.
 *
 * Devuelve `null` ante cualquier fallo o bloque no visible: el panel
 * simplemente no manda `grid` (mismo criterio defensivo que `getWorkoutAbout` y
 * `getCellContext`). **Solo lee**: ni una escritura.
 */

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import { plazasLibres, TOPE_ESPINA } from "@/lib/library/crecer-rejilla";
import { extractDisplayName } from "@/lib/library/display-name";
import {
  notacionDeCasilla,
} from "@/lib/workouts/cell-matrix";
import { notacionDeVolumen } from "@/lib/workouts/grano";
import type {
  LibraryGridCell,
  LibraryGridColumn,
  LibraryGridContext,
  LibraryGridRow,
} from "@/lib/ai/library-context";

/** PostgREST devuelve las relaciones embebidas como objeto o como array. */
type Embed<T> = T | T[] | null | undefined;

function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/**
 * TECHO DE CASILLAS QUE VIAJAN AL PROMPT.
 *
 * No es doctrina y no capa la rejilla: la rejilla es la que es y sus dimensiones
 * viajan enteras en `columnas` y `filas`. Esto solo frena la LISTA de casillas
 * una a una, que es lo único que crece como filas × columnas. Con el eje de
 * volumen sin máximo (*«puede haber más columnas, no hay mínimo… ni máximo»*,
 * él) una celda ancha podría meter cientos de líneas en el prompt y tapar todo
 * lo demás. 120 cubre de sobra lo que él tiene hoy (su celda más grande son 30).
 */
const MAX_CASILLAS = 120;

/**
 * La rejilla del bloque `blockId`, tal como la ve el entrenador.
 *
 * `blockId` llega como string porque es lo que da el segmento de ruta; se
 * estrecha aquí. El bloque se lee con la sesión del entrenador y se comprueba
 * la visibilidad igual que en la hoja del catálogo (canónicos + los suyos).
 */
export async function getGridContext(
  blockId: string,
): Promise<LibraryGridContext | null> {
  const id = Number.parseInt(blockId, 10);
  if (!Number.isInteger(id) || id <= 0) return null;

  try {
    const user = await requireUser();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("workout_blocks")
      .select(
        "id, owner_user_id, name, notes, disciplines(code), zones(code), objectives(code, name), athlete_levels(n)",
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("[getGridContext] fallo leyendo el bloque:", error);
      return null;
    }
    if (!data) return null;

    const bloque = data as unknown as {
      id: number;
      owner_user_id: string | null;
      name: string | null;
      notes: string | null;
      disciplines: Embed<{ code: string }>;
      zones: Embed<{ code: string }>;
      objectives: Embed<{ code: string; name: string }>;
      athlete_levels: Embed<{ n: number }>;
    };

    // Mismo criterio de visibilidad que la hoja del catálogo: canónicos
    // (owner null) + los del propio entrenador. La RLS ya lo filtra; esto lo
    // hace explícito para que un cambio de policy no abra la puerta en silencio.
    if (bloque.owner_user_id !== null && bloque.owner_user_id !== user.id) {
      return null;
    }

    const discCode = pick(bloque.disciplines)?.code;
    const discipline =
      discCode === "natacion" || discCode === "ciclismo" || discCode === "carrera"
        ? discCode
        : null;
    const zone = pick(bloque.zones)?.code ?? null;
    const objective = pick(bloque.objectives);
    const level = pick(bloque.athlete_levels)?.n ?? null;

    // Sin coordenada completa no hay rejilla que describir — y una coordenada a
    // medias es justo lo que hizo caer la disciplina al defecto. Antes que
    // servir media, ninguna.
    if (!discipline || !zone || !objective || level === null) return null;

    // LA SEMILLA es el mismo peldaño con el que la pantalla monta la rejilla:
    // el primero de la ESPINA por `variation_index` (ver `firstWorkout` en
    // `app/(app)/library/blocks/[blockId]/page.tsx`). Elegir otro daría una
    // rejilla distinta de la que él tiene delante.
    const { data: semilla, error: errSemilla } = await supabase
      .from("workouts")
      .select("id")
      .eq("block_id", id)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (errSemilla) {
      console.error("[getGridContext] fallo leyendo la semilla:", errSemilla);
      return null;
    }

    const base: Omit<LibraryGridContext, "columnas" | "filas" | "casillas" | "huecos"> = {
      blockId: id,
      discipline,
      zone,
      objectiveCode: objective.code,
      objectiveName: objective.name,
      level,
      // El MISMO nombre que el título de la ficha del bloque, por la misma
      // función (`extractDisplayName`): el copiloto no puede llamar la celda de
      // otra manera que la cabecera que él tiene delante.
      name: extractDisplayName(bloque.notes, `Bloque #${id}`, bloque.name),
      unidad: "m",
      peldanos: 0,
      plazasLibres: TOPE_ESPINA,
      topeEspina: TOPE_ESPINA,
    };

    // Bloque sin peldaños: la coordenada SÍ se sirve (es lo que arregla el
    // enrutado) y se dice que no hay rejilla. Un `null` aquí devolvería el
    // copiloto al defecto de natación por la puerta de atrás.
    if (!semilla) {
      return {
        ...base,
        columnas: [],
        filas: [],
        casillas: [],
        huecos: [],
        motivoSinRejilla: "esta celda no tiene ningún peldaño todavía, así que no hay rejilla que construir",
      };
    }

    const vista = await proponerMatrizCelda({ workout_id: semilla.id });
    if (!vista.ok) {
      return { ...base, columnas: [], filas: [], casillas: [], huecos: [], motivoSinRejilla: vista.error };
    }

    const { matriz, peldanos } = vista.data;
    const conPeldanos = {
      ...base,
      peldanos,
      plazasLibres: plazasLibres(peldanos),
    };

    if (!matriz.medible) {
      return {
        ...conPeldanos,
        columnas: [],
        filas: [],
        casillas: [],
        huecos: [],
        motivoSinRejilla: matriz.motivo,
      };
    }

    const unidad = matriz.semilla.unidad;

    const columnas: LibraryGridColumn[] = matriz.pasos.map((paso, i) => ({
      col: i + 1,
      volumen: paso.volume,
      dosis: notacionDeVolumen(paso.volume, unidad),
      esBase: paso.esBase === true,
      esAncla: paso.esAncla === true,
      topeDeNivel: paso.topeDeNivel === true,
    }));

    const filas: LibraryGridRow[] = matriz.esqueleto.rows.map((row, i) => ({
      fila: i + 1,
      continuidad: row.rasgos.continuidad,
      descansoRelativo: row.rasgos.descansoRelativo,
      reparto: row.rasgos.reparto,
    }));

    // DÓNDE CAE CADA PELDAÑO SUYO. La rejilla ya lo tiene resuelto
    // (`peldanosUbicados`): aquí solo se indexa por casilla para poder decir,
    // casilla a casilla, si lo que hay es suyo y cuál.
    const suyos = new Map<string, { indice?: number | null; texto: string }>();
    for (const p of matriz.peldanosUbicados) {
      if (!p.casilla) continue;
      suyos.set(`${p.casilla.fila}:${p.casilla.col}`, {
        indice: p.indice,
        texto: p.texto,
      });
    }

    const casillas: LibraryGridCell[] = [];
    for (let f = 0; f < matriz.esqueleto.rows.length && casillas.length < MAX_CASILLAS; f++) {
      const row = matriz.esqueleto.rows[f]!;
      for (let c = 0; c < row.cells.length && casillas.length < MAX_CASILLAS; c++) {
        const cell = row.cells[c];
        if (!cell) continue;
        const suyo = suyos.get(`${f + 1}:${c + 1}`);
        casillas.push({
          fila: f + 1,
          col: c + 1,
          notacion: notacionDeCasilla(cell, zone, unidad),
          volumen: cell.volume,
          suya: suyo !== undefined,
          ...(suyo?.indice != null ? { peldano: suyo.indice } : {}),
          ...(suyo ? { texto: suyo.texto } : {}),
        });
      }
    }

    // LOS HUECOS son «casillas que le faltan por rellenar» (palabras suyas), no
    // fallos: viajan con su motivo ya redactado para que el copiloto pueda
    // ofrecerle escribirlos sin volver a derivar nada.
    const huecos = matriz.huecos.slice(0, MAX_CASILLAS).map((h) => ({
      fila: h.fila,
      col: h.col,
      motivo: h.texto,
      esTope: h.esTope,
    }));

    return { ...conPeldanos, unidad, columnas, filas, casillas, huecos };
  } catch (err) {
    // Degradamos a «sin rejilla» pero dejamos rastro: un fallo real no debe
    // confundirse con «ese bloque no existe».
    console.error("[getGridContext] failed:", err);
    return null;
  }
}
