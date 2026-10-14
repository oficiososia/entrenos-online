/**
 * fetch-proyeccion-atp.ts — el lado con BD de la proyección ATP.
 *
 * Reúne las tres entradas que la cuenta necesita y que viven en sitios
 * distintos, y llama a `computeProyeccionAtp` (puro):
 *
 *   · el CTL de HOY                — la forma de hoy, calculada al vuelo por
 *     quien llama (`ctlAnclaDeHoy`, lib/periodization/ctl-de-hoy.ts): la MISMA
 *     cifra que el PMC de la ficha y que la app del atleta. Antes se leía de
 *     `athletes.current_ctl`, que se quedó congelado el 29-ago.
 *   · `athlete_goal_events`       — el evento, su prioridad, su distancia y el
 *     `target_ctl` que el coach haya fijado.
 *   · la ficha del atleta         — edad y ciclo de recuperación.
 *
 * ── ESTADOS EXPLÍCITOS, NINGUNO DISFRAZADO ──────────────────────────────────
 * Devuelve un estado discriminado en vez de `null`. «La consulta falló» y «no
 * hay datos» son cosas DISTINTAS y este repo ya pagó caro pintarlas iguales:
 * `error` viaja con su mensaje y la pantalla lo dice.
 *
 * Cliente Supabase ESTRUCTURAL (mismo patrón que `ciclo-de-recuperacion.ts`):
 * este módulo no importa nada de servidor, así que se prueba con un mock de
 * dos líneas y sigue siendo usable desde cualquier superficie.
 */

import type { VentanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { modalidadDeFicha, resolveModality } from "@/lib/periodization/modalidad";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { resolveStartCtl } from "@/lib/periodization/coach-metrics";
import type { EventDistance, EventPriority } from "./event-windows";
import {
  computeProyeccionAtp,
  semanasHasta,
  type ProyeccionAtp,
} from "./proyeccion-atp";
import type { RampDiscipline } from "./ctl-objetivo";

/** Cliente Supabase estructural — ver cabecera. */
export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Distancias que `computeEventWindow` sabe tratar. Otra cosa → `custom`. */
const DISTANCIAS: readonly EventDistance[] = [
  "sprint",
  "olympic",
  "70.3",
  "ironman",
  "half_marathon",
  "marathon",
  "5k",
  "10k",
  "ultra",
  "custom",
];

function normalizaDistancia(d: string | null | undefined): EventDistance {
  return d != null && (DISTANCIAS as readonly string[]).includes(d)
    ? (d as EventDistance)
    : "custom";
}

function normalizaPrioridad(p: string | null | undefined): EventPriority {
  return p === "A" || p === "B" || p === "C" ? p : "A";
}

export interface EventoResumen {
  id: string;
  nombre: string;
  fecha: string;
  prioridad: EventPriority;
  distancia: EventDistance;
  /** Lo que el coach escribió tal cual (puede no estar en `DISTANCIAS`). */
  distancia_cruda: string | null;
  deporte: string | null;
  target_ctl: number | null;
  tsb_objetivo_dia_a: number | null;
}

export type DatosProyeccionAtp =
  /** La consulta falló. NO es «no hay datos». */
  | { estado: "error"; mensaje: string }
  /** El atleta no tiene CTL: nadie ha calculado su PMC todavía. */
  | { estado: "sin_ctl" }
  /**
   * Hay CTL y hay evento, pero la cuenta se desploma: con un ancla minúscula
   * todo lo de esta tarjeta (objetivo, rampa, TSS) redondea a cero. Se dice
   * como hueco, con su nombre — no se pintan las cifras. Ver `degenerada` en
   * `proyeccion-atp.ts`.
   */
  | {
      estado: "ctl_no_sostiene";
      ctl_actual: number;
      evento: EventoResumen;
      semanas: number;
    }
  /** Hay CTL pero no hay ningún evento futuro al que apuntar. */
  | { estado: "sin_evento"; ctl_actual: number }
  /** Todos sus eventos ya pasaron. */
  | { estado: "evento_pasado"; ctl_actual: number; evento: EventoResumen }
  | {
      estado: "ok";
      ctl_actual: number;
      evento: EventoResumen;
      semanas: number;
      disciplina: RampDiscipline;
      proyeccion: ProyeccionAtp;
    };

interface FilaAtleta {
  birthdate: string | null;
  modality: string | null;
  recovery_cycle_weeks: number | null;
}

interface FilaEvento {
  id: string;
  name: string | null;
  event_date: string;
  priority: string | null;
  sport: string | null;
  distance: string | null;
  target_ctl: number | null;
  tsb_target_race_day: number | null;
  /** Afinamiento/transición que cuentan (lib/carreras/leer-carreras.ts). */
  ventana?: VentanaDeCarrera;
}

/** Edad en años a fecha `hoy`. `null` si no hay fecha de nacimiento. */
function edadEn(birthdate: string | null, hoy: string): number | null {
  if (!birthdate) return null;
  const n = Date.parse(`${birthdate}T00:00:00Z`);
  const h = Date.parse(`${hoy}T00:00:00Z`);
  if (!Number.isFinite(n) || !Number.isFinite(h) || h < n) return null;
  return Math.floor((h - n) / (365.2425 * 86_400_000));
}

/**
 * Elige el evento al que apunta la proyección: **la A futura más cercana**, y
 * si no hay ninguna A, el evento futuro más cercano de cualquier prioridad.
 *
 * Es la regla del ATP de TrainingPeaks —el macro se construye hacia atrás
 * desde la fecha de la A—, no una preferencia de esta pantalla.
 */
function eligeEvento(filas: FilaEvento[], hoy: string): FilaEvento | null {
  const futuras = filas
    .filter((e) => e.event_date >= hoy)
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
  return futuras.find((e) => e.priority === "A") ?? futuras[0] ?? null;
}

/**
 * Resuelve la proyección ATP de un atleta.
 *
 * `hoy` se inyecta (ISO `YYYY-MM-DD`) para que la pantalla y los tests miren
 * exactamente el mismo día.
 */
export async function fetchProyeccionAtp(
  supabase: SupabaseLike,
  athleteId: string,
  hoy: string,
  /** El CTL de hoy ya resuelto como ancla (`ctlAnclaDeHoy`): `null` = sin ancla. */
  ctlDeHoy: number | null,
): Promise<DatosProyeccionAtp> {
  // Con grupo, sus carreras y su ciclo mandan (lib/grupos/quien-manda.ts —
  // excepción → grupo → ficha). `leerObjetivosEfectivos` lee la pertenencia
  // (fail-soft) en paralelo y la devuelve para el ciclo.
  const [atletaRes, eventosRes] = await Promise.all([
    supabase
      .from("athletes")
      .select("birthdate, modality, recovery_cycle_weeks")
      .eq("id", athleteId)
      .maybeSingle(),
    leerObjetivosEfectivos(
      supabase,
      athleteId,
      "id, name, event_date, priority, sport, distance, target_ctl, tsb_target_race_day",
    ),
  ]);

  if (atletaRes.error) {
    return { estado: "error", mensaje: atletaRes.error.message };
  }
  if (eventosRes.error) {
    return { estado: "error", mensaje: eventosRes.error.message };
  }

  const atleta = atletaRes.data as FilaAtleta | null;
  if (!atleta) return { estado: "error", mensaje: "Atleta no encontrado." };

  // EL ANCLA, con el criterio de TODOS: esto tenía su propia copia del
  // `!Number.isFinite(ctl) || ctl <= 0`, o sea un cuarto diccionario suelto
  // que podía divergir del que aplica la Foto. Ahora pregunta a
  // `resolveStartCtl`, que es el único sitio donde se decide si hay ancla.
  //
  // Se le pasa el valor sin respaldo porque ya viene resuelto: `ctlAnclaDeHoy`
  // aplica esta misma función con los días de carga y devuelve NULL si no
  // llega. Pasarla otra vez es idempotente y protege a cualquier otro caller.
  const ancla = resolveStartCtl(ctlDeHoy);
  if (!ancla.known) {
    return { estado: "sin_ctl" };
  }
  const ctlActual = ancla.ctl;

  const filas = ((eventosRes.data ?? []) as FilaEvento[])
    .slice()
    .sort((a, b) => a.event_date.localeCompare(b.event_date));

  function resumen(e: FilaEvento): EventoResumen {
    return {
      id: e.id,
      nombre: e.name ?? "Evento sin nombre",
      fecha: e.event_date,
      prioridad: normalizaPrioridad(e.priority),
      distancia: normalizaDistancia(e.distance),
      distancia_cruda: e.distance,
      deporte: e.sport,
      target_ctl: e.target_ctl != null ? Number(e.target_ctl) : null,
      tsb_objetivo_dia_a:
        e.tsb_target_race_day != null ? Number(e.tsb_target_race_day) : null,
    };
  }

  const elegido = eligeEvento(filas, hoy);
  if (!elegido) {
    const ultimo = filas[filas.length - 1];
    return ultimo
      ? { estado: "evento_pasado", ctl_actual: ctlActual, evento: resumen(ultimo) }
      : { estado: "sin_evento", ctl_actual: ctlActual };
  }

  const evento = resumen(elegido);
  const semanas = semanasHasta(hoy, evento.fecha);
  if (semanas <= 0) {
    return { estado: "evento_pasado", ctl_actual: ctlActual, evento };
  }

  /*
   * Disciplina del cap D-B: manda la FICHA del atleta, no el deporte del
   * evento. El sub-cap 5 de D-B habla de la carga de IMPACTO que el atleta
   * acumula entrenando, y eso lo describe `athletes.modality`; el deporte del
   * evento dice para QUÉ entrena, que es otra cosa (un triatleta preparando un
   * maratón sigue repartiendo la carga en tres disciplinas). El evento entra
   * solo cuando la ficha no dice nada reconocible.
   */
  const disciplina: RampDiscipline =
    modalidadDeFicha(atleta.modality) ??
    resolveModality(evento.deporte, evento.distancia);

  const proyeccion = computeProyeccionAtp({
    ctl_actual: ctlActual,
    ctl_objetivo_coach: evento.target_ctl,
    semanas,
    disciplina,
    prioridad: evento.prioridad,
    distancia: evento.distancia,
    edad_atleta: edadEn(atleta.birthdate, hoy),
    semanas_de_carga_por_ciclo:
      resolverCicloDeRecuperacion(null, atleta, eventosRes.pertenencia)?.semanasDeCarga ?? null,
    // Los días que el entrenador fijó para ESTA carrera (participación →
    // carrera); sin fijar, la proyección usa los de su prioridad.
    dias_afinamiento_fijados:
      elegido.ventana && elegido.ventana.afinamiento.origen !== "prioridad" ? elegido.ventana.afinamiento.dias : null,
    dias_transicion_fijados:
      elegido.ventana && elegido.ventana.transicion.origen !== "prioridad" ? elegido.ventana.transicion.dias : null,
  });

  // LA CUENTA NO SE SOSTIENE. Segunda red, después del ancla: un CTL que pasó
  // la compuerta puede aun así desplomar la proyección (todo es proporcional a
  // él). Medido con 0,25: «0 TSS por semana», «Llega a 0», «Rampa segura
  // −0,03/sem» — y ni un aviso. Se devuelve como hueco con nombre propio en
  // vez de dejar que la tarjeta publique esas cifras.
  if (proyeccion.degenerada) {
    return { estado: "ctl_no_sostiene", ctl_actual: ctlActual, evento, semanas };
  }

  return {
    estado: "ok",
    ctl_actual: ctlActual,
    evento,
    semanas,
    disciplina,
    proyeccion,
  };
}
