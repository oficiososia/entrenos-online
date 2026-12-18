/**
 * DESHACER UNA IMPORTACIÓN (F1 + F2b + F4a + F5) — devuelve los grupos como estaban,
 * borra lo que la importación guardó (sesiones hechas, la potencia de sus
 * ficheros de entreno y días planificados del corpus), borra los atletas y
 * grupos que creó SI siguen intactos, y marca la
 * importación como deshecha. Lo que NO puede borrar sin llevarse trabajo del
 * entrenador lo deja y lo devuelve con su motivo.
 *
 * Lo llama la server action fina de la pantalla («Deshacer», en la misma
 * pantalla y en «Importaciones anteriores»). Recibe el cliente del entrenador:
 * la RLS decide qué es suyo.
 *
 * ## En este orden
 *
 *   1. Lee la importación (`tp_importaciones`). Ya deshecha: no se repite.
 *   2. `restaurarPertenencias`: los atletas que movió vuelven al grupo que
 *      tenían (los creados por ella, a ninguno). Si falla, para: no se borra
 *      nada con las pertenencias a medias.
 *   2b. Borra la POTENCIA de los ficheros de entreno que guardó
 *      (`trainingpeaks_mmp` con su `importacion_id`, `entrenos-core.ts`): puede
 *      colgar de sesiones de OTRA importación, que se quedan. Va antes que las
 *      sesiones para contarla entera (las de sus sesiones se irían en cascada
 *      sin contarse). Si falla, para: no se borra nada más.
 *   2c. Borra los RECORRIDOS (trazas resumidas) que guardó (`actividad_trazas`
 *      con su `importacion_id`, `trazas-core.ts`) y los de las sesiones que va
 *      a borrar en el paso 3 aunque los guardara otra importación (esa tabla
 *      no cuelga de la sesión: quedarían huérfanos). Con cada uno se van sus
 *      pasos por segmentos (cascada). Nunca toca un recorrido de intervals.icu.
 *      Si falla, para.
 *   3. Borra las SESIONES de TrainingPeaks que guardó (`trainingpeaks_activities`
 *      con su `importacion_id`), de TODOS los atletas a los que llegó —los
 *      que creó y los que ya existían—, y cuenta cuántas. Va ANTES de mirar si
 *      los atletas creados tienen datos, para que las suyas no los bloqueen.
 *      Si no puede leer o borrar alguna, para: no se borra ningún atleta (se
 *      llevaría las que quedan).
 *   3b. Borra los DÍAS PLANIFICADOS que guardó en el corpus (`corpus_sesiones`
 *      con su `importacion_id`), ajusta sus temporadas (la que se queda vacía
 *      se borra; la que pierde parte vuelve a pendiente) y olvida el seudónimo
 *      que se queda sin nada (`planificadas-core.ts`). La fila de la
 *      importación no se borra, así que la cascada de la FK no salta: lo borra
 *      este paso. Si falla, para igual que el 3.
 *   3c. Borra las COMPETICIONES que guardó (`carreras` con su sello en
 *      `alta_detalle`, y con ellas su participación: `competiciones-core.ts`),
 *      salvo las que el entrenador ya ha usado (un plan, más gente apuntada),
 *      que se quedan con su motivo. Va antes del 4: una participación en
 *      `athlete_goal_events` bloquearía al atleta creado. Si falla, para.
 *   4. Borra los atletas creados que SIGUEN INTACTOS (ver abajo).
 *   5. Borra los grupos creados que quedaron vacíos y sin tocar.
 *   6. Marca `deshecha_at` y deja `sesionesBorradas` y `planificadasBorradas`
 *      en el resumen. La fila no se borra: queda el rastro.
 *
 * ## Las sesiones se borran por SELLO, atleta a atleta
 *
 * Un solo DELETE de toda la importación (decenas de miles de filas, y cada una
 * pasa por la política RLS) se acercaría al timeout de sentencia. Se pregunta
 * qué atletas tienen sesiones de la importación y se borra con un DELETE por
 * atleta (~1.000 filas). El recuento sale de contar antes y después —no de las
 * filas que devuelve el DELETE, que PostgREST puede cortar en 1.000— y, si
 * queda alguna (la RLS puede dejar un DELETE en cero filas sin dar error), se
 * dice. Lo que ya había de OTRA importación no se toca: otro sello.
 *
 * ## Cuándo un atleta creado NO se borra
 *
 * Un atleta recién creado por la importación no tiene nada colgado; si ahora
 * sí, borrarlo se llevaría trabajo (y la FK en cascada lo borraría en
 * silencio). Se conserva si:
 *   · tiene cuenta (`user_id`: se registró con su email), o
 *   · tiene foto o notas del entrenador (`photo_path`, `coach_notes`), o
 *   · tiene filas en CUALQUIERA de las tablas que cuelgan de `athletes`
 *     (`TABLAS_QUE_CUELGAN`), o
 *   · no se ha podido COMPROBAR alguna de ellas (ante la duda, no se borra), o
 *   · el borrado no ha ocurrido (la RLS no lo dejó).
 *
 * Las tablas de `TABLAS_QUE_CUELGAN` salen de las claves foráneas hacia
 * `athletes` leídas en producción el 14-oct-2026 (20 tablas), quitando las dos
 * que el propio alta crea (`athlete_discipline_levels` y `athlete_group_members`,
 * esta última ya restaurada en el paso 2). Si una tabla nueva cuelga de
 * `athletes`, hay que añadirla aquí: es la lista de «esto es trabajo que no se
 * borra sin avisar». Una tabla que no se puede leer (tampoco una que no
 * existe) no se da por vacía: ante la duda, no se borra.
 * `trainingpeaks_activities` está en la lista: las actividades de ESTA
 * importación se borran por sello (paso 3) antes de llegar aquí, así que solo
 * bloquean las de OTRA importación. Lo mismo `corpus_identidad`: si el
 * seudónimo del atleta sigue ahí tras el paso 3b, es que tiene días
 * planificados de otra importación (y borrar la ficha los olvidaría).
 *
 * Fuera de la lista quedan las tablas DEL PROPIO ATLETA (`TABLAS_DEL_ATLETA`):
 * el entrenador no puede leerlas (`intervals_icu_connections` guarda tokens y no
 * tiene ni permiso de lectura para `authenticated`; `strava_connections` y
 * `push_subscriptions` no tienen política para él y devuelven cero filas sin
 * error). Preguntarlas daría «no he podido comprobar» siempre —y ningún atleta
 * creado se borraría jamás, como pasó en la prueba en vivo del 14-oct— o un
 * «no tiene» que no se ha comprobado. Y no hace falta: solo el atleta las llena,
 * desde SU app, y para eso necesita cuenta; un atleta con cuenta (`user_id`) ya
 * se conserva por la primera regla.
 *
 * ## Cuándo un grupo creado NO se borra
 *
 * Si ya tiene miembros, plan (`periodizations.group_id`), carreras
 * (`athlete_goal_events.group_id`), o el entrenador lo ha modificado
 * (`updated_at` distinto de `created_at`: el trigger de `athlete_groups` lo
 * actualiza en cada edición).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerTodas } from "@/lib/actividades/leer";
import { restaurarPertenencias } from "@/lib/grupos/grupos-escritura";
import type { PertenenciaCruda } from "@/lib/grupos/grupos";
import { errorDeImportaciones } from "./importaciones";
import { borrarCompeticiones } from "./competiciones-core";
import { borrarDetalles } from "./detalles-core";
import { borrarPotencias } from "./entrenos-core";
import { borrarPlanificadas } from "./planificadas-core";
import { borrarTrazas } from "./trazas-core";
import { registrarError } from "@/lib/errores-registro";

type Cliente = SupabaseClient<Database>;

/** Tabla → cómo se dice en el motivo (en el idioma del entrenador). */
export const TABLAS_QUE_CUELGAN: Readonly<Record<string, string>> = {
  periodizations: "un plan de entrenamiento",
  athlete_thresholds: "umbrales",
  athlete_physiology: "datos de fisiología",
  athlete_threshold_proposals: "propuestas de umbral",
  athlete_zone_overrides: "zonas personalizadas",
  athlete_goal_events: "carreras objetivo",
  athlete_injuries: "lesiones",
  athlete_family_progress: "progresión en familias de entrenos",
  athlete_field_history: "cambios hechos en su ficha",
  coach_athlete_messages: "mensajes",
  group_slot_overrides: "excepciones del plan de su grupo",
  // `sugerencias_decisiones` salió de aquí el 18-dic (absorbida en
  // `decisiones_del_entrenador`, D1). La nueva NO entra: sus filas del «＋»
  // cuelgan de un plan (y `periodizations` ya bloquea), las de la IA son
  // aprendizaje y no trabajo del atleta, y como aún no existe en la base
  // (migración sin aplicar) bloquearía TODOS los borrados («ante la duda»).
  intervals_activities: "actividades de intervals.icu",
  trainingpeaks_activities: "actividades de TrainingPeaks",
  corpus_identidad: "días planificados de otra importación en el corpus",
};

/**
 * Las que cuelgan de `athletes` pero solo llena el atleta desde su app (exigen
 * su cuenta) y el entrenador no puede leer: NO se preguntan; las cubre la regla
 * del `user_id` (ver la cabecera).
 */
export const TABLAS_DEL_ATLETA: readonly string[] = [
  "intervals_icu_connections",
  "push_subscriptions",
];

export interface Conservado {
  tipo: "atleta" | "grupo" | "carrera";
  id: string;
  nombre: string;
  motivo: string;
}

export type ResultadoDeshacer =
  | {
      ok: true;
      importacionId: string;
      /** Sesiones de TrainingPeaks borradas (las que guardó la importación; 0 si no guardó ninguna). */
      sesionesBorradas: number;
      /** Sesiones a las que se les ha quitado la potencia de su fichero de entreno (la que guardó la importación). */
      potenciasBorradas: number;
      /** Recorridos (trazas resumidas) de sus ficheros de entreno que se han borrado. */
      recorridosBorrados: number;
      /** Días planificados borrados del corpus. */
      planificadasBorradas: number;
      /** Temporadas del corpus que se quedaron sin días y se borraron. */
      temporadasBorradas: number;
      /** Competiciones detectadas que guardó como carreras y se han borrado. */
      competicionesBorradas: number;
      atletasBorrados: number;
      gruposBorrados: number;
      /** Lo que se ha quedado, cada cosa con su porqué. */
      conservados: Conservado[];
    }
  | { ok: false; error: string };

const TROZO = 100;

function trozos<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/**
 * Cuáles de `ids` tienen alguna fila en `tabla.columna`. Pregunta por trozos y,
 * si una respuesta se llena (PostgREST corta en 1.000 sin avisar), vuelve a
 * preguntar SIN los ya encontrados: cada vuelta encuentra al menos uno nuevo,
 * así que termina y no se pierde ninguno.
 */
async function conFilas(
  supabase: Cliente,
  tabla: string,
  columna: string,
  ids: readonly string[],
): Promise<{ ok: true; con: Set<string> } | { ok: false; motivo: string }> {
  const con = new Set<string>();
  for (const lote of trozos(ids, TROZO)) {
    let pendientes = [...lote];
    while (pendientes.length > 0) {
      // El cliente va tipado con las tablas conocidas; aquí la tabla es un dato.
      const { data, error } = await (supabase as unknown as { from: (t: string) => any }) // eslint-disable-line @typescript-eslint/no-explicit-any
        .from(tabla)
        .select(columna)
        .in(columna, pendientes)
        .limit(1000);
      if (error) return { ok: false, motivo: `no he podido comprobar ${tabla}` };
      const halladas = new Set<string>(((data ?? []) as Array<Record<string, string>>).map((r) => r[columna]));
      if (halladas.size === 0) break;
      for (const h of halladas) con.add(h);
      pendientes = pendientes.filter((id) => !halladas.has(id));
    }
  }
  return { ok: true, con };
}

/** Cuántas filas de `trainingpeaks_activities` hay con este sello. */
async function contarSesiones(
  supabase: Cliente,
  importacionId: string,
): Promise<{ ok: true; n: number } | { ok: false; error: { code?: string | null; message?: string | null } }> {
  const { count, error } = await supabase
    .from("trainingpeaks_activities")
    .select("id", { count: "exact", head: true })
    .eq("importacion_id", importacionId);
  if (error) return { ok: false, error };
  return { ok: true, n: count ?? 0 };
}

/**
 * Borra las sesiones de TrainingPeaks de la importación (ver la cabecera, paso
 * 3). `borradas` es lo que había antes menos lo que queda.
 */
async function borrarSesiones(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
): Promise<{ ok: true; borradas: number } | { ok: false; error: string }> {
  const fallo = (evento: string, error: unknown, queIntentaba: string) => ({
    ok: false as const,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });

  // Qué atletas tienen sesiones de esta importación (una fila por sesión: se pagina).
  const quienes = await leerTodas<{ athlete_id: string }>((desde, hasta) =>
    supabase
      .from("trainingpeaks_activities")
      .select("athlete_id")
      .eq("importacion_id", importacionId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (quienes.error) {
    return fallo("importacion_tp.deshacer.leer_sesiones", quienes.error, "Comprobar qué sesiones de TrainingPeaks guardó la importación");
  }
  const atletas = [...new Set(quienes.filas.map((f) => f.athlete_id))];
  if (atletas.length === 0) return { ok: true, borradas: 0 };

  const antes = await contarSesiones(supabase, importacionId);
  if (!antes.ok) return fallo("importacion_tp.deshacer.contar_sesiones", antes.error, "Contar las sesiones de TrainingPeaks de la importación");

  for (const atletaId of atletas) {
    const { error } = await supabase
      .from("trainingpeaks_activities")
      .delete()
      .eq("importacion_id", importacionId)
      .eq("athlete_id", atletaId);
    if (error) return fallo("importacion_tp.deshacer.borrar_sesiones", error, "Borrar las sesiones de TrainingPeaks de la importación");
  }

  const despues = await contarSesiones(supabase, importacionId);
  if (!despues.ok) return fallo("importacion_tp.deshacer.recontar_sesiones", despues.error, "Comprobar que se han borrado las sesiones de TrainingPeaks");
  if (despues.n > 0) {
    return {
      ok: false,
      error: `No he podido borrar ${despues.n.toLocaleString("es-ES")} de las ${antes.n.toLocaleString("es-ES")} sesiones de TrainingPeaks de esta importación (puede ser un permiso). Se han borrado ${(antes.n - despues.n).toLocaleString("es-ES")}.`,
    };
  }
  return { ok: true, borradas: antes.n };
}

export async function deshacerImportacion(
  supabase: Cliente,
  coachId: string,
  importacionId: string,
): Promise<ResultadoDeshacer> {
  // 1 · La importación.
  const { data: fila, error: errLeer } = await supabase
    .from("tp_importaciones")
    .select("id, coach_id, atletas_creados, grupos_creados, pertenencias_antes, resumen, deshecha_at")
    .eq("id", importacionId)
    .maybeSingle();
  if (errLeer) {
    return {
      ok: false,
      error: errorDeImportaciones("importacion_tp.leer_importacion", errLeer, {
        coachId,
        queIntentaba: "Leer la importación que quieres deshacer",
      }),
    };
  }
  // La RLS ya filtra por entrenador; la comprobación explícita es la segunda llave.
  if (!fila || fila.coach_id !== coachId) {
    return { ok: false, error: "No encuentro esa importación. Puede que ya no sea tuya o que se haya borrado." };
  }
  if (fila.deshecha_at) return { ok: false, error: "Esa importación ya estaba deshecha." };

  const atletasCreados = fila.atletas_creados ?? [];
  const gruposCreados = fila.grupos_creados ?? [];
  const antes = (Array.isArray(fila.pertenencias_antes) ? fila.pertenencias_antes : []) as unknown as PertenenciaCruda[];

  // 2 · Los grupos como estaban. Si falla, no se borra nada.
  const tocados = [...new Set([...atletasCreados, ...antes.map((p) => p.athlete_id)])];
  const restaurado = await restaurarPertenencias(supabase, tocados, antes);
  if (!restaurado.ok) {
    return { ok: false, error: `No he podido devolver los grupos a como estaban: ${restaurado.error} No se ha borrado nada.` };
  }

  const conservados: Conservado[] = [];

  // 2b · La potencia de los ficheros de entreno que guardó (por SU sello).
  const potencias = await borrarPotencias(supabase, coachId, importacionId);
  if (!potencias.ok) return { ok: false, error: `${potencias.error} No se ha borrado ningún atleta.` };
  const potenciasBorradas = potencias.borradas;
  // … y su detalle (mapa, parciales): se iría igual en cascada con la importación, pero la importación se queda (deshecha).
  const detalles = await borrarDetalles(supabase, coachId, importacionId);
  if (!detalles.ok) return { ok: false, error: `${detalles.error} No se ha borrado ningún atleta.` };

  // 2c · Los recorridos que guardó (por SU sello) y los de las sesiones que se van a borrar ahora.
  const suyas = await leerTodas<{ id: string }>((desde, hasta) =>
    supabase.from("trainingpeaks_activities").select("id").eq("importacion_id", importacionId).order("id", { ascending: true }).range(desde, hasta),
  );
  if (suyas.error) {
    return {
      ok: false,
      error:
        registrarError("importacion_tp.deshacer.leer_sesiones_con_recorrido", suyas.error, {
          userId: coachId,
          queIntentaba: "Comprobar qué sesiones de la importación tienen su recorrido guardado",
        }).mensaje + " No se ha borrado ningún atleta.",
    };
  }
  const recorridos = await borrarTrazas(supabase, coachId, importacionId, suyas.filas.map((f) => f.id));
  if (!recorridos.ok) return { ok: false, error: `${recorridos.error} No se ha borrado ningún atleta.` };
  const recorridosBorrados = recorridos.borradas;

  // 3 · Las sesiones de TrainingPeaks que guardó (también las de atletas que ya existían).
  const sesiones = await borrarSesiones(supabase, coachId, importacionId);
  if (!sesiones.ok) return { ok: false, error: `${sesiones.error} No se ha borrado ningún atleta.` };
  const sesionesBorradas = sesiones.borradas;

  // 3b · Los días planificados del corpus, sus temporadas y el seudónimo que se quede vacío.
  const planificadas = await borrarPlanificadas(supabase, coachId, importacionId);
  if (!planificadas.ok) return { ok: false, error: `${planificadas.error} No se ha borrado ningún atleta.` };
  const { borradas: planificadasBorradas, temporadasBorradas } = planificadas;

  // 3c · Las competiciones que guardó como carreras (las que nadie ha usado).
  const competiciones = await borrarCompeticiones(supabase, coachId, importacionId);
  if (!competiciones.ok) return { ok: false, error: `${competiciones.error} No se ha borrado ningún atleta.` };
  const competicionesBorradas = competiciones.borradas;
  for (const c of competiciones.conservadas) {
    conservados.push({ tipo: "carrera", id: `${c.fecha}|${c.nombre}`, nombre: `${c.nombre} (${c.fecha})`, motivo: c.motivo });
  }

  // 4 · Los atletas creados que siguen intactos.
  const borrables = new Set<string>();
  const nombreDe = new Map<string, string>();
  const bloqueo = new Map<string, string[]>(); // atleta → motivos
  const bloquear = (id: string, motivo: string) => bloqueo.set(id, [...(bloqueo.get(id) ?? []), motivo]);

  for (const lote of trozos(atletasCreados, TROZO)) {
    const { data, error } = await supabase
      .from("athletes")
      .select("id, first_name, last_name, user_id, photo_path, coach_notes")
      .in("id", lote);
    if (error) {
      return {
        ok: false,
        error: registrarError("importacion_tp.deshacer.leer_atletas", error, {
          userId: coachId,
          queIntentaba: "Comprobar que los atletas de la importación siguen intactos",
        }).mensaje + " No se ha borrado ningún atleta.",
      };
    }
    for (const a of data ?? []) {
      nombreDe.set(a.id, `${a.first_name} ${a.last_name}`);
      borrables.add(a.id);
      if (a.user_id) bloquear(a.id, "ya tiene cuenta (se registró con su email)");
      if (a.photo_path) bloquear(a.id, "tiene foto");
      if (a.coach_notes && a.coach_notes.trim() !== "") bloquear(a.id, "tiene notas tuyas");
    }
  }

  const aComprobar = [...borrables];
  let sinComprobar: string | null = null;
  for (const tabla of Object.keys(TABLAS_QUE_CUELGAN)) {
    const r = await conFilas(supabase, tabla, "athlete_id", aComprobar);
    if (!r.ok) {
      sinComprobar = r.motivo;
      break;
    }
    for (const id of r.con) bloquear(id, `tiene ${TABLAS_QUE_CUELGAN[tabla]}`);
  }
  if (sinComprobar) {
    // Ante la duda no se borra ninguno: es mejor dejar de más que llevarse trabajo.
    for (const id of aComprobar) bloquear(id, `no he podido comprobar si tiene datos (${sinComprobar})`);
  }

  const paraBorrar = aComprobar.filter((id) => !bloqueo.has(id));
  let atletasBorrados = 0;
  const borrados = new Set<string>();
  for (const lote of trozos(paraBorrar, TROZO)) {
    const { data, error } = await supabase.from("athletes").delete().in("id", lote).select("id");
    if (error) {
      for (const id of lote) bloquear(id, "no se ha podido borrar");
      registrarError("importacion_tp.deshacer.borrar_atletas", error, {
        userId: coachId,
        queIntentaba: "Borrar los atletas que creó la importación",
      });
      continue;
    }
    for (const r of data ?? []) borrados.add(r.id);
  }
  atletasBorrados = borrados.size;
  for (const id of paraBorrar) {
    // La RLS puede dejar una fila sin borrar sin dar error.
    if (!borrados.has(id) && !bloqueo.has(id)) bloquear(id, "no se ha podido borrar");
  }
  for (const id of aComprobar) {
    const motivos = bloqueo.get(id);
    if (motivos) conservados.push({ tipo: "atleta", id, nombre: nombreDe.get(id) ?? id, motivo: motivos.join("; ") });
  }

  // 5 · Los grupos creados que quedaron vacíos y sin tocar.
  let gruposBorrados = 0;
  if (gruposCreados.length > 0) {
    const { data: grupos, error: errGrupos } = await supabase
      .from("athlete_groups")
      .select("id, name, created_at, updated_at")
      .in("id", gruposCreados);
    if (errGrupos) {
      registrarError("importacion_tp.deshacer.leer_grupos", errGrupos, {
        userId: coachId,
        queIntentaba: "Comprobar que los grupos de la importación siguen vacíos",
      });
      for (const id of gruposCreados) {
        conservados.push({ tipo: "grupo", id, nombre: id, motivo: "no he podido comprobarlo" });
      }
    } else {
      const ids = (grupos ?? []).map((g) => g.id);
      const conMiembros = await conFilas(supabase, "athlete_group_members", "group_id", ids);
      const conPlan = await conFilas(supabase, "periodizations", "group_id", ids);
      const conCarreras = await conFilas(supabase, "athlete_goal_events", "group_id", ids);
      const paraBorrarG: string[] = [];
      for (const g of grupos ?? []) {
        const motivos: string[] = [];
        if (!conMiembros.ok || !conPlan.ok || !conCarreras.ok) motivos.push("no he podido comprobar si está vacío");
        else {
          if (conMiembros.con.has(g.id)) motivos.push("ya tiene atletas");
          if (conPlan.con.has(g.id)) motivos.push("tiene un plan");
          if (conCarreras.con.has(g.id)) motivos.push("tiene carreras");
        }
        if (g.updated_at !== g.created_at) motivos.push("lo has modificado");
        if (motivos.length > 0) conservados.push({ tipo: "grupo", id: g.id, nombre: g.name, motivo: motivos.join("; ") });
        else paraBorrarG.push(g.id);
      }
      if (paraBorrarG.length > 0) {
        const { data, error } = await supabase.from("athlete_groups").delete().in("id", paraBorrarG).select("id");
        if (error) {
          registrarError("importacion_tp.deshacer.borrar_grupos", error, {
            userId: coachId,
            queIntentaba: "Borrar los grupos que creó la importación",
          });
        }
        const borradosG = new Set((data ?? []).map((r) => r.id));
        gruposBorrados = borradosG.size;
        for (const id of paraBorrarG) {
          if (!borradosG.has(id)) conservados.push({ tipo: "grupo", id, nombre: id, motivo: "no se ha podido borrar" });
        }
      }
    }
  }

  // 6 · Marcar la importación como deshecha y dejar anotadas las sesiones borradas
  //     (para que «Importaciones anteriores» lo diga también tras recargar).
  const resumenPrevio =
    fila.resumen !== null && typeof fila.resumen === "object" && !Array.isArray(fila.resumen) ? fila.resumen : {};
  const { error: errMarcar } = await supabase
    .from("tp_importaciones")
    .update({
      deshecha_at: new Date().toISOString(),
      resumen: { ...resumenPrevio, sesionesBorradas, planificadasBorradas, potenciasBorradas, recorridosBorrados, competicionesBorradas },
    })
    .eq("id", importacionId);
  if (errMarcar) {
    return {
      ok: false,
      error:
        errorDeImportaciones("importacion_tp.deshacer.marcar", errMarcar, {
          coachId,
          queIntentaba: "Marcar la importación como deshecha",
        }) +
        ` Ya se ha borrado: ${sesionesBorradas} sesiones, la potencia de ${potenciasBorradas}, ${planificadasBorradas} días planificados, ${atletasBorrados} atletas y ${gruposBorrados} grupos.`,
    };
  }

  return {
    ok: true,
    importacionId,
    sesionesBorradas,
    potenciasBorradas,
    recorridosBorrados,
    planificadasBorradas,
    temporadasBorradas,
    competicionesBorradas,
    atletasBorrados,
    gruposBorrados,
    conservados,
  };
}
