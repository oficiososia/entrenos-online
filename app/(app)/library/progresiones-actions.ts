"use server";

/**
 * LAS PROGRESIONES DE UNA CELDA: guardar el orden en que él encadena sus
 * peldaños, y volver a leerlo cada vez que entra.
 *
 * Su encargo, literal: *«un botón que sea "nueva progresión", y entonces el
 * usuario hace click encima de las celdas… y se guardan como la progresión en
 * el orden del click. Siempre que entra aparecen sombreadas»*.
 *
 * El diseño entero, con las medidas que lo sostienen, está en
 * `docs/diseno/diseno-progresiones.md`. Aquí solo la frontera: valida, lee o
 * escribe, y delega la aritmética en `lib/library/progresiones-de-celda.ts`.
 *
 * ── LA TABLA EXISTE, Y ESTO GUARDA ──────────────────────────────────────────
 * La migración `supabase/migrations/20260827153158_progresiones_de_celda.sql`
 * está APLICADA a producción, y el camino entero se recorrió en pantalla el
 * 2026-08-29: encadenar dos peldaños, guardar, salir, volver a entrar y verla
 * en el selector, y borrarla. La tabla pasó de 0 filas a 1 (2 pasos) y volvió
 * a 0.
 *
 * Por eso aquí ya NO hay un estado «la tabla no existe». Con la tabla puesta,
 * un 42P01 deja de ser un caso esperado y pasa a ser una avería: se sirve como
 * error, que es lo que es. Mandarle a aplicar una migración que ya está
 * aplicada sería la avería de esta casa —«la consulta falló» servido como «no
 * hay datos»— del revés y con el mismo precio. Mismo criterio que se siguió con
 * `formas_vetadas` el 2026-08-24 (`docs/biblioteca/veredictos.json`).
 *
 * ── UN PASO APUNTA A UN `workouts`, NO A UNA POSICIÓN ───────────────────────
 * Se guarda la COSA (`workouts.id`), nunca un sitio en una rejilla: la rejilla
 * del nivel se deriva al vuelo de sus peldaños.
 *
 * ── AQUÍ NO SE ESCRIBEN PELDAÑOS ───────────────────────────────────────────
 * Había `escribirPeldanoParaProgresion`, que escribía un HUECO de la matriz
 * aritmética para poder encadenarlo. Con la rejilla derivada (15-oct) no hay
 * huecos: una derivada «nueva» se escribe por la única puerta («Escribir un
 * entreno» → `escribirPeldanoCore`, con su tope de diez) y, ya guardada, es una
 * fila más que se encadena tocándola.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { type PasoDeProgresion } from "@/lib/library/progresiones-de-celda";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Entradas                                                                    */
/* -------------------------------------------------------------------------- */

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]];

/**
 * LA COORDENADA, SIN NIVEL — que es su «bloque»: disciplina × zona × objetivo.
 *
 * Sin nivel porque **sus progresiones cruzan niveles**: sus tres peldaños del
 * VOCABULARIO (750 m `C/45"` → 900 m `C/30"` → 1.800 m `C/1'`) son N1, N5 y N10
 * del mismo peldaño 1. Colgar la progresión de un `workout_blocks` la encerraría
 * en un nivel y la suya no cabría.
 */
const coordenadaSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(SCAFFOLD_ZONE_CODES as unknown as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
});

export type CoordenadaDeProgresion = z.output<typeof coordenadaSchema>;

const listarSchema = coordenadaSchema;

const guardarSchema = coordenadaSchema.extend({
  /** Al editar una que ya existe. Ausente = una nueva. */
  progresion_id: z.string().uuid().optional(),
  nombre: z.string().trim().min(1, "Ponle nombre a la progresión").max(120),
  notas: z.string().trim().max(2000).optional(),
  /** Los `workouts.id` EN EL ORDEN DEL CLIC. Es el dato entero. */
  pasos: z
    .array(z.number().int().positive())
    .min(2, "Una progresión son al menos dos peldaños encadenados")
    .max(64),
});

const borrarSchema = z.object({ progresion_id: z.string().uuid() });

export type GuardarProgresionInput = z.input<typeof guardarSchema>;
export type BorrarProgresionInput = z.input<typeof borrarSchema>;

/* -------------------------------------------------------------------------- */
/* Salidas                                                                     */
/* -------------------------------------------------------------------------- */

export interface ProgresionDeCelda {
  id: string;
  /** Cómo la llama ÉL. Es lo que se lee en el selector. */
  nombre: string;
  notas: string | null;
  pasos: PasoDeProgresion[];
}

/**
 * UN SOLO ESTADO BUENO, Y UNA LISTA VACÍA ES UNO DE ELLOS.
 *
 * · `listo`  esto es lo que hay (puede ser una lista vacía, y eso es un dato).
 *
 * Un fallo de consulta no viaja aquí: sale por `ok: false`. Es toda la
 * diferencia entre «no tienes ninguna» y «no he podido mirar».
 */
export type ProgresionesDeCelda = { estado: "listo"; progresiones: ProgresionDeCelda[] };

/* -------------------------------------------------------------------------- */
/* Lo que puede fallar al escribir                                             */
/* -------------------------------------------------------------------------- */

interface ErrorPostgrest {
  code?: string;
  message?: string;
}

/* -------------------------------------------------------------------------- */
/* Leer                                                                        */
/* -------------------------------------------------------------------------- */

/** PostgREST corta en 1.000 filas y `.limit()` no lo levanta. Se pagina. */
const PAGINA = 500;

interface FilaProgresion {
  id: string;
  nombre: string;
  notas: string | null;
}

interface FilaPaso {
  progression_id: string;
  orden: number;
  workout_id: number | null;
  level_id: number | null;
  notacion_al_guardar: string | null;
}

function filaDePaso(x: unknown): FilaPaso | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.progression_id !== "string") return null;
  if (typeof o.orden !== "number") return null;
  return {
    progression_id: o.progression_id,
    orden: o.orden,
    workout_id: typeof o.workout_id === "number" ? o.workout_id : null,
    level_id: typeof o.level_id === "number" ? o.level_id : null,
    notacion_al_guardar:
      typeof o.notacion_al_guardar === "string" ? o.notacion_al_guardar : null,
  };
}

/**
 * Las progresiones de una coordenada, con sus pasos ya resueltos contra el
 * catálogo de HOY.
 *
 * Cada paso trae su notación y su volumen **vivos** (de `workouts`), no los del
 * día en que se guardó: si él reescribe un peldaño, la progresión enseña el
 * peldaño reescrito, que es lo que de verdad va a entrenar. `notacion_al_guardar`
 * solo se usa cuando el peldaño **ya no existe** — ahí la fila se queda, marcada
 * como huérfana, en vez de que la progresión se encoja sola.
 */
export async function listarProgresionesDeCelda(
  input: z.input<typeof listarSchema>,
): Promise<ActionResult<ProgresionesDeCelda>> {
  await requireCoach();
  const parsed = listarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Coordenada no válida." };
  }

  const supabase = await createClient();

  const ids = await resolverCoordenada(supabase, parsed.data);
  if (!ids.ok) return ids;

  const { data: cabeceras, error: errCab } = await supabase
    .from("cell_progressions")
    .select("id, nombre, notas, created_at")
    .eq("discipline_id", ids.data.discipline_id)
    .eq("zone_id", ids.data.zone_id)
    .eq("objective_id", ids.data.objective_id)
    .order("created_at", { ascending: true })
    .range(0, PAGINA - 1);

  if (errCab) {
    console.error("[listarProgresionesDeCelda] fallo leyendo las progresiones:", errCab);
    return {
      ok: false,
      error: "No se han podido leer las progresiones de esta celda. La consulta ha fallado.",
    };
  }

  const filas = (cabeceras ?? []) as FilaProgresion[];
  if (filas.length === 0) return { ok: true, data: { estado: "listo", progresiones: [] } };

  /* ── Los pasos, paginando ──────────────────────────────────────────────── */
  const idsProg = filas.map((f) => f.id);
  const pasos: FilaPaso[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await supabase
      .from("cell_progression_steps")
      .select("progression_id, orden, workout_id, level_id, notacion_al_guardar")
      .in("progression_id", idsProg)
      .order("progression_id", { ascending: true })
      .order("orden", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) {
      console.error("[listarProgresionesDeCelda] fallo leyendo los pasos:", error);
      return {
        ok: false,
        error:
          "Se han leído las progresiones pero NO sus peldaños: la segunda consulta ha fallado. " +
          "No se enseña media progresión como si fuera entera.",
      };
    }
    const lote = ((data ?? []) as unknown[]).map(filaDePaso).filter((p): p is FilaPaso => p !== null);
    pasos.push(...lote);
    if ((data?.length ?? 0) < PAGINA) break;
  }

  /* ── El catálogo de HOY para esos peldaños ─────────────────────────────── */
  const workoutIds = [...new Set(pasos.map((p) => p.workout_id).filter((n): n is number => n !== null))];
  const vivos = await leerPeldanosVivos(supabase, workoutIds);
  if (!vivos.ok) return vivos;

  const nivelPorLevelId = await leerNiveles(supabase);

  const porProgresion = new Map<string, FilaPaso[]>();
  for (const p of pasos) {
    const g = porProgresion.get(p.progression_id);
    if (g) g.push(p);
    else porProgresion.set(p.progression_id, [p]);
  }

  const progresiones: ProgresionDeCelda[] = filas.map((f) => {
    const suyos = (porProgresion.get(f.id) ?? []).sort((a, b) => a.orden - b.orden);
    return {
      id: f.id,
      nombre: f.nombre,
      notas: f.notas,
      pasos: suyos.map((p): PasoDeProgresion => {
        const vivo = p.workout_id !== null ? vivos.data.get(p.workout_id) : undefined;
        if (!vivo) {
          return {
            workoutId: null,
            nivel: p.level_id !== null ? (nivelPorLevelId.get(p.level_id) ?? null) : null,
            texto: p.notacion_al_guardar ?? "",
            volumen: null,
            huerfano: true,
          };
        }
        return {
          workoutId: vivo.id,
          nivel: vivo.nivel ?? (p.level_id !== null ? (nivelPorLevelId.get(p.level_id) ?? null) : null),
          texto: vivo.texto,
          volumen: vivo.volumen,
          huerfano: false,
        };
      }),
    };
  });

  return { ok: true, data: { estado: "listo", progresiones } };
}

interface PeldanoVivo {
  id: number;
  texto: string;
  volumen: number | null;
  nivel: number | null;
}

/** Los peldaños tal como están HOY, paginando. Un fallo aquí es un fallo. */
async function leerPeldanosVivos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: readonly number[],
): Promise<ActionResult<Map<number, PeldanoVivo>>> {
  const mapa = new Map<number, PeldanoVivo>();
  if (ids.length === 0) return { ok: true, data: mapa };

  for (let i = 0; i < ids.length; i += PAGINA) {
    const lote = ids.slice(i, i + PAGINA);
    const { data, error } = await supabase
      .from("workouts")
      .select("id, description, zone_amount, workout_blocks(athlete_levels(n))")
      .in("id", lote);
    if (error) {
      console.error("[listarProgresionesDeCelda] fallo leyendo los peldaños:", error);
      return {
        ok: false,
        error:
          "No se han podido leer los peldaños de estas progresiones. La consulta ha fallado — " +
          "que no es lo mismo que estar vacías.",
      };
    }
    for (const w of data ?? []) {
      const bloque = Array.isArray(w.workout_blocks) ? w.workout_blocks[0] : w.workout_blocks;
      const niveles = bloque
        ? Array.isArray(bloque.athlete_levels)
          ? bloque.athlete_levels[0]
          : bloque.athlete_levels
        : null;
      mapa.set(w.id, {
        id: w.id,
        texto: (w.description ?? "").trim(),
        volumen: typeof w.zone_amount === "number" ? w.zone_amount : null,
        nivel: niveles?.n ?? null,
      });
    }
  }
  return { ok: true, data: mapa };
}

/** `athlete_levels.id` → `n`. Se guarda el id (es lo que hay en `workout_blocks`). */
async function leerNiveles(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<number, number>> {
  const { data } = await supabase.from("athlete_levels").select("id, n");
  return new Map((data ?? []).map((l) => [l.id, l.n]));
}

interface IdsDeCoordenada {
  discipline_id: number;
  zone_id: number;
  objective_id: number;
}

async function resolverCoordenada(
  supabase: Awaited<ReturnType<typeof createClient>>,
  coord: CoordenadaDeProgresion,
): Promise<ActionResult<IdsDeCoordenada>> {
  const { data: disc } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", coord.discipline_code)
    .maybeSingle();
  if (!disc) return { ok: false, error: "Disciplina no válida." };

  const { data: zona } = await supabase
    .from("zones")
    .select("id")
    .eq("code", coord.zone_code)
    .eq("discipline_id", disc.id)
    .maybeSingle();
  if (!zona) return { ok: false, error: `Zona ${coord.zone_code} no válida.` };

  const { data: obj } = await supabase
    .from("objectives")
    .select("id")
    .eq("code", coord.objective_code)
    .maybeSingle();
  if (!obj) return { ok: false, error: "Objetivo no válido." };

  return {
    ok: true,
    data: { discipline_id: disc.id, zone_id: zona.id, objective_id: obj.id },
  };
}

/* -------------------------------------------------------------------------- */
/* Guardar                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Guarda (o reescribe) una progresión. **No toca ningún entreno**: escribe el
 * ORDEN en que él los encadena y nada más. Es la diferencia con el reparto, que
 * sí escribe encima — y por eso allí el cartel es más duro.
 *
 * Los pasos llegan como `workouts.id` en el orden del clic. El `level_id` y la
 * notación NO se reciben del cliente: se derivan aquí contra la base, que es
 * donde no pueden mentir.
 */
export async function guardarProgresion(
  input: GuardarProgresionInput,
): Promise<ActionResult<{ id: string; pasos: number }>> {
  await requireCoach();
  const parsed = guardarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { progresion_id, nombre, notas, pasos, ...coord } = parsed.data;

  const supabase = await createClient();
  const ids = await resolverCoordenada(supabase, coord);
  if (!ids.ok) return ids;

  /* ── Los peldaños tienen que existir Y ser de esta coordenada ───────────── */
  const { data: filas, error: errW } = await supabase
    .from("workouts")
    .select("id, description, block_id, workout_blocks(discipline_id, zone_id, objective_id, level_id)")
    .in("id", pasos);
  if (errW) {
    console.error("[guardarProgresion] fallo comprobando los peldaños:", errW);
    return { ok: false, error: "No se han podido comprobar los peldaños. La consulta ha fallado." };
  }

  const porId = new Map<number, { texto: string; level_id: number | null; deLaCelda: boolean }>();
  for (const w of filas ?? []) {
    const b = Array.isArray(w.workout_blocks) ? w.workout_blocks[0] : w.workout_blocks;
    porId.set(w.id, {
      texto: (w.description ?? "").trim(),
      level_id: b?.level_id ?? null,
      deLaCelda:
        b?.discipline_id === ids.data.discipline_id &&
        b?.zone_id === ids.data.zone_id &&
        b?.objective_id === ids.data.objective_id,
    });
  }

  const perdidos = pasos.filter((id) => !porId.has(id));
  if (perdidos.length > 0) {
    return {
      ok: false,
      error: `${perdidos.length === 1 ? "Un peldaño de la cadena ya no existe" : `${perdidos.length} peldaños de la cadena ya no existen`}. Vuelve a mirar la rejilla antes de guardar.`,
    };
  }
  const ajenos = pasos.filter((id) => porId.get(id)?.deLaCelda === false);
  if (ajenos.length > 0) {
    return {
      ok: false,
      error:
        "Hay peldaños de otra celda en la cadena. Una progresión vive dentro de una zona y un objetivo; " +
        "cruzar de coordenada todavía no está decidido.",
    };
  }

  /* ── La cabecera ───────────────────────────────────────────────────────── */
  let id = progresion_id ?? null;
  if (id === null) {
    const { data, error } = await supabase
      .from("cell_progressions")
      .insert({
        discipline_id: ids.data.discipline_id,
        zone_id: ids.data.zone_id,
        objective_id: ids.data.objective_id,
        nombre,
        notas: notas ?? null,
      })
      .select("id");
    if (error) return { ok: false, error: mensajeDeEscritura(error as ErrorPostgrest, nombre) };
    const fila = (data ?? [])[0] as { id?: string } | undefined;
    // CERO FILAS DEVUELTAS ES UN FALLO, NO UN ÉXITO: PostgREST contesta 200 con
    // cero filas cuando una policy no deja pasar la escritura.
    if (!fila?.id) {
      return {
        ok: false,
        error:
          "La progresión no se ha guardado: la base ha aceptado la petición pero no ha devuelto ninguna fila. " +
          "Suele ser una policy que no deja escribir.",
      };
    }
    id = fila.id;
  } else {
    const { data, error } = await supabase
      .from("cell_progressions")
      .update({ nombre, notas: notas ?? null, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) return { ok: false, error: mensajeDeEscritura(error as ErrorPostgrest, nombre) };
    if ((data ?? []).length === 0) {
      return { ok: false, error: "Esa progresión ya no existe o no se puede escribir." };
    }
    const { error: errBorrado } = await supabase
      .from("cell_progression_steps")
      .delete()
      .eq("progression_id", id);
    if (errBorrado) {
      return {
        ok: false,
        error: "No se han podido quitar los peldaños viejos, así que no se han escrito los nuevos.",
      };
    }
  }

  /* ── Los pasos, en el orden del clic ────────────────────────────────────── */
  const nuevos = pasos.map((workoutId, i) => ({
    progression_id: id,
    orden: i + 1,
    workout_id: workoutId,
    level_id: porId.get(workoutId)?.level_id ?? null,
    notacion_al_guardar: porId.get(workoutId)?.texto ?? null,
  }));

  const { data: escritos, error: errPasos } = await supabase
    .from("cell_progression_steps")
    .insert(nuevos)
    .select("id");
  if (errPasos) {
    return { ok: false, error: mensajeDeEscritura(errPasos as ErrorPostgrest, nombre) };
  }
  if ((escritos ?? []).length !== nuevos.length) {
    return {
      ok: false,
      error:
        `Se pedían ${nuevos.length} peldaños y han entrado ${(escritos ?? []).length}. ` +
        "La progresión ha quedado a medias: míralo antes de seguir.",
    };
  }

  revalidatePath("/library", "layout");
  return { ok: true, data: { id, pasos: nuevos.length } };
}

/** Traduce lo que puede fallar al escribir, sin esconder nada. */
function mensajeDeEscritura(error: ErrorPostgrest, nombre: string): string {
  if (error.code === "23505") {
    return `Ya tienes una progresión llamada «${nombre}» en esta celda. Ponle otro nombre.`;
  }
  if (error.code === "42501") {
    return "La base ha rechazado la escritura por permisos (RLS). No se ha guardado nada.";
  }
  console.error("[progresiones] fallo escribiendo:", error);
  return `No se ha podido guardar: ${error.message ?? "la escritura ha fallado"}.`;
}

/* -------------------------------------------------------------------------- */
/* Borrar                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Borra la progresión. **Los peldaños siguen en su sitio**: la tabla no toca
 * `workouts` ni `workout_blocks`, y los pasos caen por `on delete cascade`.
 */
export async function borrarProgresion(
  input: BorrarProgresionInput,
): Promise<ActionResult<{ id: string }>> {
  await requireCoach();
  const parsed = borrarSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Progresión no válida." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cell_progressions")
    .delete()
    .eq("id", parsed.data.progresion_id)
    .select("id");
  if (error) return { ok: false, error: mensajeDeEscritura(error as ErrorPostgrest, "") };
  if ((data ?? []).length === 0) {
    return {
      ok: false,
      error: "No se ha borrado nada: esa progresión ya no existe, o la base no deja borrarla.",
    };
  }

  revalidatePath("/library", "layout");
  return { ok: true, data: { id: parsed.data.progresion_id } };
}
