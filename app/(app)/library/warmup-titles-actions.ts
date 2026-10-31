"use server";

/**
 * TÍTULOS SEMÁNTICOS PARA LOS CALENTAMIENTOS — proponer, y guardar solo lo que
 * de verdad se puede guardar.
 *
 * Su instrucción (2026-08-20): *«lo que hay guardado creo que es todo legacy:
 * si te fijas, son como partes. Y lo que me gustaría es guardar los títulos
 * semánticos explicando de qué va el calentamiento»*.
 *
 * ── LA REGLA DE ORO: UN NOMBRE SUYO NO SE TOCA JAMÁS ────────────────────────
 * Solo se propone donde hoy hay coordenada o contenido repetido, y quien lo
 * decide es `nombreDeLaPieza` (`lib/library/estantes-de-calentamiento.ts`), que
 * ENCADENA la regla de `nombre-de-celda.ts` con las dos formas medidas de esta
 * familia. Medido: la regla vieja sola acierta 0 de 112 aquí, así que darla por
 * buena habría dejado los 112 nombres intactos y esta pantalla vacía.
 *
 * ── EL CANDADO QUE HUBO AQUÍ, Y CÓMO SE ABRIÓ ───────────────────────────────
 * **111 de las 112 piezas son del catálogo compartido (`owner_user_id IS
 * NULL`)**, y hasta el 2026-08-28 la política de escritura no las dejaba
 * renombrar: `workout_sessions_owner_update` pide `owner_user_id = auth.uid()`
 * y `NULL = uid` no es TRUE, así que PostgREST devolvía **200 con cero filas**
 * — el error servido como éxito.
 *
 * Él lo decidió ese día: *«Hay que poder editar el nombre de los
 * calentamientos.»* La migración `20260829120000` abre **una sola puerta**:
 * `renombrar_pieza_de_calentamiento(id, nombre)`, que solo escribe `name`, solo
 * en piezas de calentamiento compartidas, y solo si quien llama es entrenador.
 * **Ninguna política se tocó** — el `UPDATE` directo sobre una pieza compartida
 * sigue devolviendo cero filas, para el entrenador y para el atleta.
 *
 * Por eso aquí:
 *   · Se PROPONE para todas, que es gratis y es lo que él quiere leer.
 *   · Se GUARDA por el camino que corresponda: la política de siempre si la
 *     pieza es suya, la puerta nueva si es del catálogo compartido.
 *   · El guardado **sigue contando lo que vuelve**: cero filas —o un `null` de
 *     la función— es un FALLO, no un éxito silencioso.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { getCurrentProfile, requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { nombreDeLaPieza } from "@/lib/library/estantes-de-calentamiento";
import { tituloSemanticoDeCalentamiento } from "@/lib/library/titulo-de-calentamiento";

/* ========================================================================== */
/* Proponer                                                                   */
/* ========================================================================== */

export interface TituloPropuesto {
  sessionId: string;
  /** El nombre que hay hoy, tal cual. Se enseña para poder comparar. */
  nombreActual: string;
  /** `true` = lo escribió él. **Entonces no se propone nada.** */
  nombreEsSuyo: boolean;
  /** El título semántico. `null` = no se puede afirmar nada de esta pieza. */
  propuesto: string | null;
  /** De dónde sale, en una frase. */
  porQue: string;
  /** Las señales encontradas, en su vocabulario. */
  senales: string[];
  /** Siglas suyas presentes que este módulo NO traduce. Se enseñan, no se adivinan. */
  noReconocido: string[];
  /** Sus series, para poder juzgar el título con la pieza delante. */
  series: string[];
  /**
   * `true` = no se puede guardar desde aquí. Desde el 2026-08-29 esto solo pasa
   * si quien mira NO es el entrenador: las piezas del catálogo compartido sí se
   * pueden renombrar, por la puerta que abrió `20260829120000`.
   */
  bloqueadaPorPermisos: boolean;
}

export type ProponerTitulosResult =
  | {
      ok: true;
      titulos: TituloPropuesto[];
      /** Cuántas se podrían guardar hoy de verdad. */
      guardables: number;
      /** Cuántas están bloqueadas por la política de escritura. */
      bloqueadas: number;
    }
  | { ok: false; error: string };

const proponerSchema = z.object({
  tipo: z.enum(["warmup", "cooldown"]),
  disciplina: z.string().min(1).max(40),
});

const KINDS_CAL = ["warmup", "preparation", "activation"] as const;

export async function proponerTitulos(
  input: z.input<typeof proponerSchema>,
): Promise<ProponerTitulosResult> {
  const user = await requireCoach();
  const parsed = proponerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { tipo, disciplina } = parsed.data;
  const supabase = await createClient();
  // Solo el entrenador puede renombrar el catálogo compartido — lo comprueba
  // también la función en la base, que es donde de verdad se decide.
  const perfil = await getCurrentProfile();
  const esEntrenador = perfil?.role === "coach";

  const { data: discRows, error: discErr } = await supabase
    .from("disciplines")
    .select("id, code, name");
  if (discErr) {
    return { ok: false, error: `No se han podido leer las disciplinas: ${discErr.message}` };
  }
  const disc = (discRows ?? []).find((d) => d.code === disciplina);

  const kinds: readonly string[] = tipo === "warmup" ? KINDS_CAL : ["cooldown"];
  let q = supabase
    .from("workout_sessions")
    .select("id, name, piece_kind, owner_user_id, discipline_id")
    .in("piece_kind", kinds as string[])
    .order("id");
  if (disc) {
    q = q.or(`discipline_id.is.null,discipline_id.eq.${disc.id}`);
  }
  const { data: sesiones, error: sesErr } = await q;
  if (sesErr) {
    return { ok: false, error: `No se han podido leer las piezas: ${sesErr.message}` };
  }
  const filas = sesiones ?? [];
  if (filas.length === 0) {
    return { ok: true, titulos: [], guardables: 0, bloqueadas: 0 };
  }

  const { data: segs, error: segErr } = await supabase
    .from("session_segments")
    .select("session_id, position, custom_description, swim_role")
    .in(
      "session_id",
      filas.map((f) => f.id),
    )
    .order("session_id")
    .order("position");
  if (segErr) {
    return {
      ok: false,
      error: `No se ha podido leer el contenido de las piezas: ${segErr.message}. Sin él no hay de qué sacar un título.`,
    };
  }

  const porSesion = new Map<string, Array<{ texto: string; rol: string | null }>>();
  for (const s of segs ?? []) {
    const lista = porSesion.get(s.session_id) ?? [];
    lista.push({ texto: s.custom_description ?? "", rol: s.swim_role });
    porSesion.set(s.session_id, lista);
  }

  const discById = new Map((discRows ?? []).map((d) => [d.id, d]));
  const titulos: TituloPropuesto[] = [];

  for (const f of filas) {
    const series = porSesion.get(f.id) ?? [];
    const nombre = nombreDeLaPieza(f.name, series);
    const d = f.discipline_id == null ? null : discById.get(f.discipline_id);
    const esCompartida = f.owner_user_id == null;
    const bloqueada = esCompartida
      ? !esEntrenador
      : f.owner_user_id !== user.id;

    // UN NOMBRE SUYO NO SE TOCA. Ni se propone otro al lado.
    if (nombre.esSuyo) {
      titulos.push({
        sessionId: f.id,
        nombreActual: f.name,
        nombreEsSuyo: true,
        propuesto: null,
        porQue: "Este nombre lo escribiste tú. No se propone nada.",
        senales: [],
        noReconocido: [],
        series: series.map((s) => s.texto),
        bloqueadaPorPermisos: bloqueada,
      });
      continue;
    }

    const t = tituloSemanticoDeCalentamiento({
      discCode: d?.code ?? "multidisciplina",
      discNombre: d?.name ?? "Multidisciplina",
      pieceKind: f.piece_kind,
      tipo,
      series,
    });

    titulos.push({
      sessionId: f.id,
      nombreActual: f.name,
      nombreEsSuyo: false,
      propuesto: t.titulo,
      porQue: t.porQue,
      senales: t.senales,
      noReconocido: t.noReconocido,
      series: series.map((s) => s.texto),
      bloqueadaPorPermisos: bloqueada,
    });
  }

  const conPropuesta = titulos.filter((t) => t.propuesto != null);
  return {
    ok: true,
    titulos,
    guardables: conPropuesta.filter((t) => !t.bloqueadaPorPermisos).length,
    bloqueadas: conPropuesta.filter((t) => t.bloqueadaPorPermisos).length,
  };
}

/* ========================================================================== */
/* Guardar                                                                    */
/* ========================================================================== */

export interface TitulosGuardados {
  guardados: number;
  /** Las que no entraron, con su motivo. Nunca se callan. */
  fallos: Array<{ sessionId: string; error: string }>;
}

export type GuardarTitulosResult =
  | { ok: true; data: TitulosGuardados }
  | { ok: false; error: string };

const guardarSchema = z.object({
  titulos: z
    .array(
      z.object({
        sessionId: z.string().uuid(),
        titulo: z.string().trim().min(3, "Un título de tres letras no dice nada").max(120),
      }),
    )
    .min(1, "No has marcado ningún título.")
    .max(200),
});

/**
 * Escribe los títulos que él ha aprobado. **Es la ÚNICA escritura de este
 * camino**, y va detrás de su clic y de su cartel.
 *
 * Comprueba dos cosas antes de dar nada por guardado:
 *   1. Que la pieza sea SUYA (si no, la política la rechaza y aquí se dice
 *      antes de intentarlo, en vez de leer un 200 vacío como un éxito).
 *   2. Que el `update` devuelva LA FILA. Cero filas es un fallo — es
 *      exactamente lo que devuelve RLS cuando no deja escribir.
 */
export async function guardarTitulos(
  input: z.input<typeof guardarSchema>,
): Promise<GuardarTitulosResult> {
  const user = await requireCoach();
  const parsed = guardarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const supabase = await createClient();
  const fallos: TitulosGuardados["fallos"] = [];
  let guardados = 0;

  for (const t of parsed.data.titulos) {
    // 1) SI LA PIEZA ES SUYA, entra por la política de siempre.
    const { data, error } = await supabase
      .from("workout_sessions")
      .update({ name: t.titulo })
      .eq("id", t.sessionId)
      .eq("owner_user_id", user.id)
      .select("id");
    if (error) {
      fallos.push({ sessionId: t.sessionId, error: error.message });
      continue;
    }
    if (data && data.length > 0) {
      guardados += 1;
      continue;
    }

    // 2) SI NO, es del catálogo compartido y va por la puerta nueva. Nótese que
    //    aquí NO se vuelve a decidir quién puede: lo decide la función, en la
    //    base, mirando `profiles.role`. Esto es solo el camino.
    const { data: renombrada, error: errPuerta } = await supabase.rpc(
      "renombrar_pieza_de_calentamiento",
      { p_session_id: t.sessionId, p_nombre: t.titulo },
    );
    if (errPuerta) {
      fallos.push({ sessionId: t.sessionId, error: errPuerta.message });
      continue;
    }
    // UN `null` NO ES UN ÉXITO. Es la función diciendo que esa fila no es una
    // pieza de calentamiento del catálogo compartido — sin levantar la voz.
    if (!renombrada) {
      fallos.push({
        sessionId: t.sessionId,
        error: "no es una pieza de calentamiento del catálogo compartido",
      });
      continue;
    }
    guardados += 1;
  }

  if (guardados > 0) {
    updateTag(`library:templates:${user.id}`);
    revalidatePath("/library");
  }

  return { ok: true, data: { guardados, fallos } };
}
