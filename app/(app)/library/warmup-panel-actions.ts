"use server";

/**
 * LAS ACTIONS DEL PANEL DE CALENTAMIENTOS.
 *
 * Tres verbos, y **ninguno escribe en la base**:
 *   · `bloquesParaLaPieza`  — la dirección INVERSA de `/library/reparto`.
 *   · `construirLasTresVariantes` — el primer llamante de verdad del motor de
 *     variantes, que hasta hoy solo lo tocaban los tests y un script de eval.
 *   · `tiemposDeLaPiezaEnSusBloques` — en cuánto se le queda la sesión.
 *
 * QUIÉN ESCRIBE: nadie de aquí. Colgar una pieza en sus bloques se delega en
 * `aplicarReparto` (`reparto-actions.ts`), que ya tiene las comprobaciones de
 * propiedad y el trato de los bloques canónicos. Escribir aquí un `update`
 * propio sería la segunda versión de la misma regla — el fallo que este
 * proyecto persigue.
 *
 * ── POR QUÉ LA INVERSA NO DUPLICA EL REPARTO ────────────────────────────────
 * `/library/reparto` va de MUCHOS bloques → muchas piezas: la pantalla decide,
 * fila a fila, qué pieza le toca a cada bloque. Lo que falta —y es lo que se
 * pide desde la ficha de una pieza— es UNA pieza → sus bloques. Es la misma
 * propuesta leída por la otra diagonal, así que se calcula con el MISMO motor
 * (`cargarReparto`) y solo se pivota. Si el veredicto cambiara entre las dos
 * pantallas, el entrenador tendría dos verdades sobre la misma pieza.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import { cargarReparto } from "@/lib/library/reparto-queries";
import type { AvisoEncaje } from "@/lib/library/warmup-picker";
import {
  construirVariantesConAgente,
  type ResultadoVariantesConAgente,
} from "@/lib/library/warmup-variants-por-agente";
import type { DisciplinaConDoctrina } from "@/lib/library/warmup-doctrine";
import {
  esNombreAutogenerado,
  nombreParaMostrar,
} from "@/lib/library/nombre-de-celda";

/* ========================================================================== */
/* 1. UNA PIEZA → SUS BLOQUES                                                 */
/* ========================================================================== */

/**
 * Cuánto le pega la pieza a ese bloque. Tres palabras, no una nota de 0 a 100:
 * el valorador no ordena por calidad (el foco técnico no correlaciona con nada,
 * r=−0,109 p=0,341), así que un número fingiría una precisión que no hay.
 */
export type LePega = "mucho" | "regular" | "poco";

/** El aviso de encaje, dicho en su idioma. Nunca el código. */
const MOTIVO: Readonly<Record<AvisoEncaje, string>> = {
  sin_activacion_y_la_pide:
    "el principal es Z2 o más y esta pieza no trae serie de activación",
  activacion_que_sobra: "Z1 no lleva activación, y esta la trae",
  demasiado_pequena: "se queda corta para el objetivo de ese peldaño",
  demasiado_grande: "se pasa del techo de tu banda y habría que recortarla",
};

/**
 * EL NOMBRE DEL BLOQUE, SIN EL CÓDIGO INTERNO — pero SIN perder lo que dice.
 *
 * El backfill dejó nombres con la forma `Z4 · desarrollo_progresion · N1`: eso
 * no es un título, es la coordenada — y encima con el código del objetivo, con
 * guion bajo, delante del entrenador. La regla que lo detecta YA EXISTE
 * (`esNombreAutogenerado`, `lib/library/nombre-de-celda.ts`) y **no se
 * reescribe**: lo único que hay que darle es el código del objetivo, que se
 * saca del propio nombre y se le pasa para que CONFIRME.
 *
 * ── LO QUE NO SE PUEDE HACER ES BORRARLO Y YA ───────────────────────────────
 * La primera versión de esto devolvía `null` y la lista se llenaba de filas
 * «Sin título»: en la misma casilla `Z4 · N1` conviven varios objetivos, así
 * que quitar el objetivo dejaba dos filas idénticas e indistinguibles. Se
 * cambiaba un código feo por una lista que no se puede leer.
 *
 * Así que el código se TRADUCE: `objectives.name` es el mismo objetivo dicho en
 * castellano, y es lo que se pinta. Solo cuando el código no está en el
 * catálogo se cae a `null` — sin inventar un título y sin enseñar el código.
 */
function nombreLegibleDelBloque(
  nombre: string | null,
  zona: string | null,
  objetivoPorCodigo: ReadonlyMap<string, string>,
): string | null {
  const bruto = nombre?.trim();
  if (!bruto || !zona) return bruto ?? null;
  const trozos = bruto.split(" · ");
  const codigo = trozos.length === 3 ? (trozos[1] ?? "") : "";
  if (codigo && esNombreAutogenerado(bruto, zona, codigo)) {
    return objetivoPorCodigo.get(codigo) ?? null;
  }
  // Y de paso la regla de siempre, que además quita el vestigio ` N3` final.
  return nombreParaMostrar(bruto, zona, codigo).texto;
}

/** Los objetivos en castellano. Tabla diminuta, una lectura por llamada. */
async function leerObjetivos(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<string, string>> {
  const { data } = await supabase.from("objectives").select("code, name");
  return new Map((data ?? []).map((o) => [o.code as string, o.name as string]));
}

export type GrupoDeBloque = "sin_pieza" | "llevan_otra" | "llevan_esta";

export interface BloqueParaLaPieza {
  blockId: number;
  nombre: string | null;
  disciplineCode: string;
  zona: string | null;
  nivelN: number | null;
  grupo: GrupoDeBloque;
  lePega: LePega;
  /** Los motivos, ya en su idioma. Vacío = le pega sin peros. */
  motivos: string[];
  /** Qué pieza tiene puesta hoy (para poder decir a quién sustituye). */
  piezaActualNombre: string | null;
  /** `owner_user_id IS NULL` — del catálogo compartido. */
  esCanonico: boolean;
  /**
   * Cuánto se SIRVE de verdad en ese peldaño tras el ajuste. `null` = igual que
   * la pieza, o no se pudo calcular. Sin esto la pantalla enseñaría «2.800 m»
   * junto a un bloque que va a recibir bastante menos.
   */
  sirve: number | null;
  measure: "meters" | "seconds";
}

export type BloquesParaLaPiezaResult =
  | {
      ok: true;
      bloques: BloqueParaLaPieza[];
      /** Lo que no se pudo leer, con nombre. Jamás se enseña como «no hay bloques». */
      fallosDeLectura: string[];
    }
  | { ok: false; error: string };

const bloquesSchema = z.object({
  sessionId: z.string().uuid(),
  tipo: z.enum(["warmup", "cooldown"]),
});

/**
 * A qué bloques les pega ESTA pieza, agrupados por lo que llevan hoy.
 *
 * No filtra los que no le pegan: salen con `lePega: "poco"` y su motivo. Una
 * lista que esconde filas produce un recuento que no cuadra con lo que se ve.
 */
export async function bloquesParaLaPieza(
  input: z.input<typeof bloquesSchema>,
): Promise<BloquesParaLaPiezaResult> {
  await requireCoach();
  const parsed = bloquesSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { sessionId, tipo } = parsed.data;

  const supabase = await createClient();
  const objetivos = await leerObjetivos(supabase);
  let cargado;
  try {
    cargado = await cargarReparto(supabase, { kind: tipo });
  } catch (err) {
    return {
      ok: false,
      error: `No se han podido leer los bloques: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }

  const bloques: BloqueParaLaPieza[] = [];
  for (const fila of cargado.filas) {
    // Si la pieza no está entre las candidatas de este bloque es que el
    // valorador la excluyó (otra disciplina). No es «poco»: es que no aplica.
    const candidata = fila.candidatas.find((c) => c.id === sessionId);
    if (!candidata) continue;

    const yaLaLleva = fila.piezaActual?.id === sessionId;
    const grupo: GrupoDeBloque = yaLaLleva
      ? "llevan_esta"
      : fila.piezaActual == null
        ? "sin_pieza"
        : "llevan_otra";

    const motivos = candidata.avisos.map((a) => MOTIVO[a]);
    // UNA PIEZA SIN TAMAÑO EN ESTA UNIDAD NO «LE PEGA MUCHO»: es que no se
    // puede saber. El valorador la deja en la lista sin avisos (elegirla sigue
    // siendo decisión suya), y sin esta línea la ausencia de avisos se leería
    // como encaje perfecto — un veredicto inventado sobre un dato que falta.
    const sinTamano = candidata.cantidad == null;
    if (sinTamano) {
      motivos.push(
        "no dice cuánto mide en la unidad de este bloque, así que no se puede saber si encaja",
      );
    }
    const lePega: LePega = sinTamano
      ? "poco"
      : motivos.length === 0
        ? "mucho"
        : motivos.length === 1
          ? "regular"
          : "poco";

    bloques.push({
      blockId: fila.blockId,
      nombre: nombreLegibleDelBloque(fila.nombre, fila.zona, objetivos),
      disciplineCode: fila.disciplineCode,
      zona: fila.zona,
      nivelN: fila.nivelN,
      grupo,
      lePega,
      motivos,
      piezaActualNombre: yaLaLleva ? null : (fila.piezaActual?.nombre ?? null),
      esCanonico: fila.esCanonico,
      // `sirve` es de la pieza PROPUESTA de esa fila, no necesariamente de
      // esta: solo se puede afirmar cuando coinciden.
      sirve: fila.propuesta?.id === sessionId ? fila.sirve : null,
      measure: fila.measure,
    });
  }

  // Los que están sin nada, primero: es donde el hueco duele.
  const ORDEN: Record<GrupoDeBloque, number> = {
    sin_pieza: 0,
    llevan_otra: 1,
    llevan_esta: 2,
  };
  const PESO: Record<LePega, number> = { mucho: 0, regular: 1, poco: 2 };
  bloques.sort(
    (a, b) =>
      ORDEN[a.grupo] - ORDEN[b.grupo] ||
      PESO[a.lePega] - PESO[b.lePega] ||
      (a.nivelN ?? 99) - (b.nivelN ?? 99) ||
      a.blockId - b.blockId,
  );

  return { ok: true, bloques, fallosDeLectura: cargado.fallosDeLectura };
}

/* ========================================================================== */
/* 1-bis. LOS PELDAÑOS DE UNA DISCIPLINA — «¿delante de qué va?»              */
/* ========================================================================== */

export interface PeldanoParaGenerar {
  blockId: number;
  nombre: string | null;
  zona: string | null;
  nivelN: number | null;
  /** Volumen (m) o duración (s) del principal. `null` = no consta. */
  mainAmount: number | null;
  measure: "meters" | "seconds";
  /** `true` si ya tiene pieza puesta. */
  yaTienePieza: boolean;
  esCanonico: boolean;
}

export type PeldanosResult =
  | { ok: true; peldanos: PeldanoParaGenerar[]; fallosDeLectura: string[] }
  | { ok: false; error: string };

const peldanosSchema = z.object({
  disciplina: z.enum(["natacion", "ciclismo", "carrera"]),
  tipo: z.enum(["warmup", "cooldown"]),
});

/**
 * Los peldaños de una disciplina, para poder empezar por la pregunta que manda:
 * **¿delante de qué va?** Con el bloque elegido, la banda, el nivel y si pide
 * activación salen solos y no hay que teclearlos.
 *
 * Se leen del mismo motor que el reparto para que zona, nivel y «ya tiene
 * pieza» digan exactamente lo mismo en las dos pantallas.
 */
export async function peldanosDeLaDisciplina(
  input: z.input<typeof peldanosSchema>,
): Promise<PeldanosResult> {
  await requireCoach();
  const parsed = peldanosSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const supabase = await createClient();
  const objetivos = await leerObjetivos(supabase);
  try {
    const { filas, fallosDeLectura } = await cargarReparto(supabase, {
      kind: parsed.data.tipo,
      disciplineCode: parsed.data.disciplina,
    });
    const peldanos: PeldanoParaGenerar[] = filas.map((f) => ({
      blockId: f.blockId,
      nombre: nombreLegibleDelBloque(f.nombre, f.zona, objetivos),
      zona: f.zona,
      nivelN: f.nivelN,
      mainAmount: f.mainAmount,
      measure: f.measure,
      yaTienePieza: f.piezaActual != null,
      esCanonico: f.esCanonico,
    }));
    // Los que están sin nada, primero: es donde el hueco duele.
    peldanos.sort(
      (a, b) =>
        Number(a.yaTienePieza) - Number(b.yaTienePieza) ||
        (a.zona ?? "").localeCompare(b.zona ?? "", "es") ||
        (a.nivelN ?? 99) - (b.nivelN ?? 99),
    );
    return { ok: true, peldanos, fallosDeLectura };
  } catch (err) {
    return {
      ok: false,
      error: `No se han podido leer los peldaños: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}

/* ========================================================================== */
/* 2. LAS TRES VARIANTES                                                      */
/* ========================================================================== */

export type VariantesResult =
  | { ok: true; data: ResultadoVariantesConAgente }
  | { ok: false; error: string };

const variantesSchema = z.object({
  sessionId: z.string().uuid(),
  /** El peldaño delante del que va: de él salen la banda, el nivel y la zona. */
  blockId: z.number().int().positive(),
});

const DISCIPLINAS_CON_DOCTRINA = ["natacion", "ciclismo", "carrera"] as const;
function esDisciplinaConDoctrina(c: string | null): c is DisciplinaConDoctrina {
  return c != null && (DISCIPLINAS_CON_DOCTRINA as readonly string[]).includes(c);
}

/**
 * Construye las tres variantes de una pieza suya para un peldaño concreto.
 *
 * NO ESCRIBE EN EL CATÁLOGO: el motor propone y el entrenador decide. La única
 * escritura de toda la cadena está en guardar, y eso es otro botón.
 *
 * Este es el PRIMER llamante real de `construirVariantesConAgente`: hasta hoy
 * el motor existía y solo lo tocaban su test y un script de evaluación.
 */
export async function construirLasTresVariantes(
  input: z.input<typeof variantesSchema>,
): Promise<VariantesResult> {
  const user = await requireCoach();
  const parsed = variantesSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { sessionId, blockId } = parsed.data;

  const supabase = await createClient();

  /* La pieza, con sus series en orden: el texto crudo son SUS series. */
  const { data: series, error: serErr } = await supabase
    .from("session_segments")
    .select("position, custom_description")
    .eq("session_id", sessionId)
    .order("position");
  if (serErr) {
    return { ok: false, error: `No se ha podido leer la pieza: ${serErr.message}` };
  }
  const textoCrudo = (series ?? [])
    .map((s) => s.custom_description?.trim())
    .filter(Boolean)
    .join("\n");
  if (!textoCrudo) {
    return {
      ok: false,
      error:
        "Esta pieza no tiene contenido guardado, así que no hay de qué sacar las tres variantes.",
    };
  }

  /* El peldaño: zona del principal, cuánto mide y qué nivel es. */
  const { data: bloque, error: blqErr } = await supabase
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, level_id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds",
    )
    .eq("id", blockId)
    .maybeSingle();
  if (blqErr) {
    return { ok: false, error: `No se ha podido leer el bloque: ${blqErr.message}` };
  }
  if (!bloque) {
    return { ok: false, error: `El bloque ${blockId} ya no existe.` };
  }

  const [{ data: disc }, { data: zona }, { data: nivel }] = await Promise.all([
    supabase.from("disciplines").select("code").eq("id", bloque.discipline_id).maybeSingle(),
    supabase.from("zones").select("code").eq("id", bloque.zone_id).maybeSingle(),
    supabase.from("athlete_levels").select("n").eq("id", bloque.level_id).maybeSingle(),
  ]);

  const disciplineCode = disc?.code ?? null;
  if (!esDisciplinaConDoctrina(disciplineCode)) {
    return {
      ok: false,
      error:
        "Ese bloque no es de natación, bici ni carrera, y la doctrina de calentamiento solo está escrita para esas tres.",
    };
  }

  const mainAmount =
    bloque.zone_volume_meters ??
    bloque.target_volume_meters ??
    bloque.zone_volume_seconds ??
    bloque.target_duration_seconds ??
    null;

  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  try {
    const data = await construirVariantesConAgente(
      supabase,
      {
        textoCrudo,
        disciplineCode,
        mainZone: zona?.code ?? null,
        mainAmount,
        levelN: nivel?.n ?? null,
      },
      { usageUserId: user.id, usageTool: "panel-calentamientos:variantes" },
    );
    return { ok: true, data };
  } catch (err) {
    // Un fallo del modelo es un FALLO, no «no hay variantes».
    console.error("[construirLasTresVariantes]", err);
    return {
      ok: false,
      error: `No se han podido construir las tres variantes: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}
