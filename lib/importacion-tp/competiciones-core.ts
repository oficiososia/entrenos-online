/**
 * GUARDAR LAS COMPETICIONES DETECTADAS (F3) — las que el detector
 * (`competiciones.ts`) saca de una importación de TrainingPeaks, como carreras
 * del atleta: una fila en `carreras` (`alta = 'importacion'`, con el sello de
 * la importación en `alta_detalle`) y su participación en `athlete_goal_events`,
 * con la MISMA escritura que el calendario (`crearCarrera` + `apuntar`,
 * `lib/carreras/carreras-escritura.ts`). No hace falta migración: `carreras.alta`
 * ya admite `'importacion'` (20261014100000).
 *
 * Lo llaman la server action fina `guardarCompeticionesAction` (al guardar),
 * `cruce-core.ts` (los días con carrera, para la pasada en seco) y
 * `deshacer-core.ts` (borrar las que guardó). Recibe el cliente del entrenador:
 * la RLS decide qué es suyo.
 *
 * ## Qué se guarda (decisión del entrenador, 20-oct-2026: «entran las SEGURAS»)
 *
 * La pantalla manda las de confianza ALTA siempre y las demás solo si el
 * entrenador las ha marcado en la pasada en seco. Aquí no se vuelve a decidir:
 * se guarda lo que llega (validado en el borde).
 *
 * ## Sin duplicar, también al reimportar
 *
 * Una competición se casa POR FECHA con las carreras que el atleta ya tiene ese
 * día (las suyas, también una baja, y las de su grupo: `leerObjetivosEfectivos`):
 * si hay alguna, no se crea otra y cuenta como «ya estaba». Reimportar los
 * mismos ficheros encuentra las que guardó la primera vez y no repite ninguna.
 *
 * ## La prioridad: C (`PRIORIDAD_DEL_HISTORICO`)
 *
 * Elegida mirando lo que el motor de periodización hace con cada prioridad:
 *   · A y B tienen lectores que eligen «la carrera A» o «las A y B» del atleta
 *     (`lib/ai/tools.ts`, `lib/periodization/fetch-compare.ts`,
 *     `lib/mcp/athletes.ts`, `lib/grupos/plan-del-grupo-queries.ts`), y su
 *     ventana por defecto da días de afinamiento y transición
 *     (`computeEventWindow`: A sprint 7+7, B 3+3).
 *   · C da 0 + 0 días por defecto, ninguno de esos lectores la coge, y una
 *     carrera intermedia solo recorta semanas si el entrenador FIJÓ sus días
 *     (`ventana-de-carrera.ts`), que una importada no tiene.
 * Una C del pasado no cambia ninguna semana futura por su prioridad. Él la sube
 * a mano si quiere. Lo que la prioridad NO evita: `selectPlanTargetEvent`
 * (`lib/periodization/resolve-target-event.ts`), en un plan sin carrera
 * enlazada ni dentro de sus fechas, coge la más cercana a su fin SEA CUAL SEA
 * su prioridad y su fecha (pasos 3-4). Ver el informe de esta fase.
 *
 * ## Deshacer
 *
 * `borrarCompeticiones` borra las carreras con el sello de la importación cuya
 * única participación es la que se creó aquí y no cuelga de ningún plan; las
 * que el entrenador ha usado (otro atleta apuntado, un plan) se quedan y se
 * dice por qué.
 */

import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { apuntar, crearCarrera, type Prioridad } from "@/lib/carreras/carreras-escritura";
import { registrarError } from "@/lib/errores-registro";
import type { Confianza, TipoDeCompeticion } from "./competiciones";

/** La prioridad de una carrera del histórico (ver la cabecera). */
export const PRIORIDAD_DEL_HISTORICO: Prioridad = "C";

/** Lo que viaja de cada competición. */
export interface CompeticionAGuardar {
  dia: string;
  tipo: TipoDeCompeticion;
  duracionMin: number;
  tramos: string;
  confianza: Confianza;
}

export interface CuentaDeCompeticiones {
  guardadas: number;
  yaEstaban: number;
}

export type ResultadoGuardarCompeticiones = ({ ok: true } & CuentaDeCompeticiones) | ({ ok: false; error: string } & CuentaDeCompeticiones);

/** El sello en `carreras.alta_detalle`: de qué importación salió (lo lee `borrarCompeticiones`). */
export function selloDeImportacion(importacionId: string): string {
  return `TrainingPeaks · importación ${importacionId}`;
}

const NOMBRE_DEL_TIPO: Readonly<Record<TipoDeCompeticion, string>> = {
  triatlon: "Triatlón",
  duatlon: "Duatlón",
  carrera_a_pie: "Carrera a pie",
};

const DEPORTE_DEL_TIPO: Readonly<Record<TipoDeCompeticion, string>> = {
  triatlon: "triathlon",
  duatlon: "duathlon",
  carrera_a_pie: "run",
};

const TEXTO_DE_CONFIANZA: Readonly<Record<Confianza, string>> = { alta: "alta", media: "media", baja: "baja" };

/** El nombre con que entra (él lo cambia en el calendario). */
export function nombreDeCompeticion(c: Pick<CompeticionAGuardar, "tipo">): string {
  return `${NOMBRE_DEL_TIPO[c.tipo]} (de TrainingPeaks)`;
}

/** Los días en que el atleta ya tiene una carrera: suyas (también las bajas) y de su grupo. */
export async function fechasDeCarrerasDelAtleta(
  supabase: SupabaseLike,
  atletaId: string,
): Promise<{ ok: true; fechas: string[] } | { ok: false; error: { code?: string; message: string } }> {
  const r = await leerObjetivosEfectivos<{ event_date: string | null }>(supabase, atletaId, "event_date");
  if (r.error) return { ok: false, error: r.error };
  const fechas = new Set<string>();
  for (const e of [...(r.data ?? []), ...r.propiasConBajas, ...r.noVa]) {
    if (e.event_date) fechas.add(e.event_date.slice(0, 10));
  }
  return { ok: true, fechas: [...fechas].sort() };
}

/**
 * Guarda las competiciones de UN atleta bajo una importación (ver la cabecera).
 * Una a una, en orden de fecha; si una escritura falla, para y dice cuál (lo
 * guardado queda sellado: reintentar no duplica, casa por fecha).
 */
export async function guardarCompeticiones(
  supabase: SupabaseLike,
  coachId: string,
  importacionId: string,
  atletaId: string,
  competiciones: readonly CompeticionAGuardar[],
): Promise<ResultadoGuardarCompeticiones> {
  const cuenta: CuentaDeCompeticiones = { guardadas: 0, yaEstaban: 0 };
  const fallo = (evento: string, error: unknown, queIntentaba: string) => ({
    ok: false as const,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
    ...cuenta,
  });

  // La importación y el atleta, del entrenador (la RLS ya filtra; esta es la segunda llave).
  const { data: imp, error: errImp } = await supabase
    .from("tp_importaciones")
    .select("id, coach_id, deshecha_at")
    .eq("id", importacionId)
    .maybeSingle();
  if (errImp) return fallo("importacion_tp.competiciones.leer_importacion", errImp, "Comprobar la importación");
  const importacion = imp as { coach_id: string; deshecha_at: string | null } | null;
  if (!importacion || importacion.coach_id !== coachId) {
    return { ok: false, error: "No encuentro esa importación. Recarga la página.", ...cuenta };
  }
  if (importacion.deshecha_at) return { ok: false, error: "Esa importación está deshecha: no guardo nada en ella.", ...cuenta };

  const { data: atleta, error: errAtleta } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", atletaId)
    .eq("coach_id", coachId)
    .maybeSingle();
  if (errAtleta) return fallo("importacion_tp.competiciones.leer_atleta", errAtleta, "Comprobar el atleta de las competiciones");
  if (!atleta) return { ok: false, error: "No encuentro a ese atleta entre los tuyos. Recarga la página.", ...cuenta };

  const ya = await fechasDeCarrerasDelAtleta(supabase, atletaId);
  if (!ya.ok) return fallo("importacion_tp.competiciones.leer_carreras", ya.error, "Comprobar qué carreras tiene ya el atleta");
  const conCarrera = new Set(ya.fechas);

  const sello = selloDeImportacion(importacionId);
  const porDia = [...new Map(competiciones.map((c) => [c.dia, c] as const)).values()].sort((a, b) => a.dia.localeCompare(b.dia));
  for (const c of porDia) {
    if (conCarrera.has(c.dia)) {
      cuenta.yaEstaban++;
      continue;
    }
    const creada = await crearCarrera(
      supabase,
      coachId,
      {
        nombre: nombreDeCompeticion(c),
        fecha: c.dia,
        deporte: DEPORTE_DEL_TIPO[c.tipo],
        notas: `Detectada al importar de TrainingPeaks: ${c.tramos}, ${c.duracionMin} min, confianza ${TEXTO_DE_CONFIANZA[c.confianza]}.`,
      },
      { alta: "importacion", alta_detalle: sello },
    );
    if (!creada.ok) return { ok: false, error: `No he podido guardar la competición del ${c.dia}: ${creada.error}`, ...cuenta };

    const apuntado = await apuntar(supabase, coachId, creada.data.id, [{ athleteId: atletaId }], PRIORIDAD_DEL_HISTORICO);
    const informe = apuntado.ok ? apuntado.data[0] : null;
    if (!apuntado.ok || !informe || informe.estado === "error") {
      // Sin participación la carrera quedaría suelta en el calendario: se quita.
      await supabase.from("carreras").delete().eq("id", creada.data.id);
      const motivo = !apuntado.ok ? apuntado.error : (informe?.error ?? "no se pudo apuntar");
      return { ok: false, error: `No he podido apuntar al atleta a la competición del ${c.dia}: ${motivo}`, ...cuenta };
    }
    conCarrera.add(c.dia);
    cuenta.guardadas++;
  }
  return { ok: true, ...cuenta };
}

export interface CompeticionConservada {
  nombre: string;
  fecha: string;
  motivo: string;
}

/** Borra las carreras que guardó la importación y nadie ha usado (ver la cabecera). */
export async function borrarCompeticiones(
  supabase: SupabaseLike,
  coachId: string,
  importacionId: string,
): Promise<{ ok: true; borradas: number; conservadas: CompeticionConservada[] } | { ok: false; error: string }> {
  const fallo = (evento: string, error: unknown, queIntentaba: string) => ({
    ok: false as const,
    error: registrarError(evento, error, { userId: coachId, queIntentaba }).mensaje,
  });
  const { data: carreras, error } = await supabase
    .from("carreras")
    .select("id, nombre, fecha")
    .eq("coach_id", coachId)
    .eq("alta", "importacion")
    .eq("alta_detalle", selloDeImportacion(importacionId));
  if (error) return fallo("importacion_tp.deshacer.leer_competiciones", error, "Comprobar qué competiciones guardó la importación");
  const lista = (carreras ?? []) as Array<{ id: string; nombre: string; fecha: string }>;
  if (lista.length === 0) return { ok: true, borradas: 0, conservadas: [] };

  const { data: parts, error: errParts } = await supabase
    .from("athlete_goal_events")
    .select("carrera_id, periodization_id")
    .in(
      "carrera_id",
      lista.map((c) => c.id),
    );
  if (errParts) return fallo("importacion_tp.deshacer.leer_participaciones", errParts, "Comprobar quién va a las competiciones de la importación");
  const porCarrera = new Map<string, Array<{ periodization_id: string | null }>>();
  for (const p of (parts ?? []) as Array<{ carrera_id: string; periodization_id: string | null }>) {
    porCarrera.set(p.carrera_id, [...(porCarrera.get(p.carrera_id) ?? []), p]);
  }

  const conservadas: CompeticionConservada[] = [];
  const borrables: string[] = [];
  for (const c of lista) {
    const ps = porCarrera.get(c.id) ?? [];
    if (ps.some((p) => p.periodization_id)) conservadas.push({ nombre: c.nombre, fecha: c.fecha, motivo: "es la carrera de un plan" });
    else if (ps.length > 1) conservadas.push({ nombre: c.nombre, fecha: c.fecha, motivo: "has apuntado a más gente" });
    else borrables.push(c.id);
  }
  let borradas = 0;
  if (borrables.length > 0) {
    const { data: fuera, error: errBorrar } = await supabase.from("carreras").delete().in("id", borrables).select("id");
    if (errBorrar) return fallo("importacion_tp.deshacer.borrar_competiciones", errBorrar, "Borrar las competiciones que guardó la importación");
    borradas = (fuera ?? []).length;
    if (borradas < borrables.length) {
      return { ok: false, error: `No he podido borrar ${borrables.length - borradas} de las competiciones de esta importación (puede ser un permiso).` };
    }
  }
  return { ok: true, borradas, conservadas };
}
