/**
 * duplicar-huecos.ts — «Duplicar semana» en el PLAN DEL GRUPO: los huecos de
 * una semana, tal cual, a las N semanas siguientes del plan. Es la regla, pura
 * (sin BD, sin reloj): de aquí sale la vista previa y EXACTAMENTE lo que se
 * escribe (`duplicar-huecos-escritura.ts` ejecuta este plan, nunca otro).
 *
 * ── LAS REGLAS ──────────────────────────────────────────────────────────────
 * · Se copia el hueco ENTERO: día, orden en el día, hora, disciplina, zona,
 *   escalera y peldaño, entreno de referencia y su nivel, texto libre,
 *   fijado, notas y «solo para los que van a X». Cada atleta lo recibirá a su
 *   nivel al «Aplicar», como cualquier hueco.
 * · Lo que ya pasó no se toca: una semana destino ya vivida entera se queda
 *   como está, y en la semana en curso no entra nada en un día anterior a hoy
 *   (ni se quita nada de esos días).
 * · Una semana destino que YA TIENE huecos suyos no se toca sin una segunda
 *   confirmación (`sustituir`): sin ella se salta entera; con ella se quitan
 *   sus huecos de hoy en adelante (borrado en blando, se deshace) y entran
 *   las copias.
 * · PROGRESIÓN: por defecto, ninguna (el mismo peldaño). El sitio donde se
 *   enchufa la política de progresión del entrenador es `elegirPeldano`
 *   (ver `planDeDuplicarHuecos`); solo se pregunta por huecos con escalera y
 *   peldaño que no estén fijados.
 *
 * Lo prueba `duplicar-huecos.test.ts` (y la escritura, contra un Postgres en
 * memoria, `duplicar-huecos-escritura.test.ts`).
 */

import { shiftIso } from "@/lib/periodization/utils";
import type { HuecoDelGrupo } from "./hueco";

/** Una semana del plan del grupo. */
export interface SemanaDelPlanDelGrupo {
  id: string;
  /** Lunes ISO. */
  weekStart: string;
  /** `microcycles.microcycle_type` tal cual (CARGA, REC…); null = sin fijar. */
  microcycleType: string | null;
}

/** La semana a la que va la copia, para la política de progresión. */
export interface SemanaDestino extends SemanaDelPlanDelGrupo {
  /** 1 = la semana siguiente a la de origen, 2 = la otra… */
  pasos: number;
}

/**
 * EL ENCHUFE de la progresión: el peldaño (1-based) que lleva la copia de
 * `hueco` en `semanaDestino`. Sin él, el mismo peldaño.
 */
export type ElegirPeldano = (hueco: HuecoDelGrupo, semanaDestino: SemanaDestino) => number;

/** Un hueco nuevo, listo para escribir (los nombres de `group_plan_slots` en `filaDeHuecoNuevo`). */
export interface HuecoNuevoDeCopia {
  /** El hueco de origen del que sale. */
  origenId: string;
  microcycleId: string;
  dia: number;
  orden: number;
  hora: string | null;
  disciplina: string;
  zona: string | null;
  familyId: string | null;
  peldano: number | null;
  workoutId: number | null;
  nivelRef: number | null;
  titulo: string | null;
  fijado: boolean;
  notas: string | null;
  carreraId: string | null;
}

export type EstadoDelDestino =
  /** Entran las copias. */
  | "copiar"
  /** Ya tiene huecos suyos y no se ha confirmado sustituir: no se toca. */
  | "ocupada"
  /** Ya tenía huecos y se confirmó: se quitan los de hoy en adelante y entran las copias. */
  | "sustituir"
  /** Ya pasó entera: no se toca. */
  | "pasada";

export interface DestinoDelDuplicado {
  microcycleId: string;
  weekStart: string;
  estado: EstadoDelDestino;
  /** Huecos vivos que ya tenía. */
  yaTiene: number;
  /** Los que entran. */
  nuevos: HuecoNuevoDeCopia[];
  /** Ids de los suyos que se quitan (solo con `sustituir`, solo de hoy en adelante). */
  aQuitar: string[];
  /** Copias que no entran por caer en un día que ya pasó. */
  saltadosPorPasados: number;
  /** Copias que cambiaron de peldaño (por `elegirPeldano`). */
  progresados: number;
}

export interface PlanDeDuplicado {
  origen: { microcycleId: string; weekStart: string; huecos: number };
  destinos: DestinoDelDuplicado[];
  /** Huecos que se crean en total. */
  crea: number;
  /** Huecos suyos que se quitan en total. */
  quita: number;
  /** Semanas que ya tienen huecos (las que esperan, o recibieron, la segunda confirmación). */
  ocupadas: number;
}

/** Las N semanas que siguen a `origenId` en el plan (por lunes). PURA. */
export function semanasSiguientes(
  semanas: readonly SemanaDelPlanDelGrupo[],
  origenId: string,
  cuantas: number,
): SemanaDelPlanDelGrupo[] {
  const ordenadas = [...semanas].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const i = ordenadas.findIndex((s) => s.id === origenId);
  if (i < 0 || cuantas < 1) return [];
  return ordenadas.slice(i + 1, i + 1 + Math.floor(cuantas));
}

/** La fecha de un hueco (lunes + día − 1). PURA. */
function fechaDe(weekStart: string, dia: number): string {
  return shiftIso(weekStart, dia - 1);
}

/**
 * El plan del duplicado: qué entra y qué se quita en cada semana destino.
 * Determinista: mismos datos, mismo plan — la vista previa y la escritura lo
 * calculan con la misma llamada.
 */
export function planDeDuplicarHuecos(args: {
  origen: SemanaDelPlanDelGrupo;
  /** Huecos VIVOS de la semana origen. */
  huecosDelOrigen: readonly HuecoDelGrupo[];
  /** Las semanas destino, en orden (las N siguientes). */
  destinos: readonly SemanaDelPlanDelGrupo[];
  /** Huecos VIVOS que ya tiene cada destino, por id de semana. */
  existentes: ReadonlyMap<string, readonly HuecoDelGrupo[]>;
  /** Hoy, ISO: nada se toca antes. */
  hoy: string;
  /** La segunda confirmación: sustituir lo que ya hay en el destino. */
  sustituir: boolean;
  /** La política de progresión (opcional). Sin ella, mismo peldaño. */
  elegirPeldano?: ElegirPeldano;
  /**
   * El entreno de referencia del peldaño `peldano` de la escalera del hueco, a
   * su nivel de referencia (lo resuelve quien tiene el catálogo). null = la
   * escalera no tiene ese peldaño: la copia se queda con el de origen.
   */
  referenciaEnPeldano?: (hueco: HuecoDelGrupo, peldano: number) => number | null;
}): PlanDeDuplicado {
  const origen = [...args.huecosDelOrigen]
    .filter((h) => !h.borrado)
    .sort((a, b) => a.dia - b.dia || a.orden - b.orden || a.id.localeCompare(b.id));

  const destinos: DestinoDelDuplicado[] = args.destinos.map((semana, i) => {
    const yaHay = (args.existentes.get(semana.id) ?? []).filter((h) => !h.borrado);
    const domingo = shiftIso(semana.weekStart, 6);
    const base = { microcycleId: semana.id, weekStart: semana.weekStart, yaTiene: yaHay.length };
    if (domingo < args.hoy) {
      return { ...base, estado: "pasada", nuevos: [], aQuitar: [], saltadosPorPasados: 0, progresados: 0 };
    }
    if (yaHay.length > 0 && !args.sustituir) {
      return { ...base, estado: "ocupada", nuevos: [], aQuitar: [], saltadosPorPasados: 0, progresados: 0 };
    }

    const destino: SemanaDestino = { ...semana, pasos: i + 1 };
    const nuevos: HuecoNuevoDeCopia[] = [];
    let saltadosPorPasados = 0;
    let progresados = 0;
    for (const h of origen) {
      if (fechaDe(semana.weekStart, h.dia) < args.hoy) {
        saltadosPorPasados += 1;
        continue;
      }
      let peldano = h.peldano;
      let workoutId = h.workoutId;
      // ── EL ENCHUFE DE LA PROGRESIÓN ── (solo huecos con escalera, sin fijar)
      if (args.elegirPeldano && h.familyId && h.peldano != null && !h.fijado) {
        const elegido = args.elegirPeldano(h, destino);
        if (Number.isInteger(elegido) && elegido >= 1 && elegido !== h.peldano) {
          const ref = args.referenciaEnPeldano?.(h, elegido) ?? null;
          if (ref != null) {
            peldano = elegido;
            workoutId = ref;
            progresados += 1;
          }
        }
      }
      nuevos.push({
        origenId: h.id,
        microcycleId: semana.id,
        dia: h.dia,
        orden: h.orden,
        hora: h.hora,
        disciplina: h.disciplina,
        zona: h.zona,
        familyId: h.familyId,
        peldano,
        workoutId,
        nivelRef: h.nivelRef,
        titulo: h.titulo,
        fijado: h.fijado,
        notas: h.notas,
        carreraId: h.carreraId ?? null,
      });
    }
    const aQuitar = yaHay.filter((h) => fechaDe(semana.weekStart, h.dia) >= args.hoy).map((h) => h.id);
    return {
      ...base,
      estado: yaHay.length > 0 ? "sustituir" : "copiar",
      nuevos,
      aQuitar,
      saltadosPorPasados,
      progresados,
    };
  });

  return {
    origen: { microcycleId: args.origen.id, weekStart: args.origen.weekStart, huecos: origen.length },
    destinos,
    crea: destinos.reduce((n, d) => n + d.nuevos.length, 0),
    quita: destinos.reduce((n, d) => n + d.aQuitar.length, 0),
    ocupadas: destinos.filter((d) => d.estado === "ocupada" || d.estado === "sustituir").length,
  };
}

/**
 * Un hueco nuevo como fila de `group_plan_slots`. `carrera_id` solo va si lo
 * lleva (la columna es de la migración de carreras: sin ella, un hueco de
 * todo el grupo se sigue copiando). PURA.
 */
export function filaDeHuecoNuevo(planId: string, h: HuecoNuevoDeCopia): Record<string, unknown> {
  return {
    periodization_id: planId,
    microcycle_id: h.microcycleId,
    day_of_week: h.dia,
    orden: h.orden,
    scheduled_time: h.hora,
    discipline: h.disciplina,
    zone: h.zona,
    family_id: h.familyId,
    peldano: h.peldano,
    workout_id: h.workoutId,
    nivel_ref: h.nivelRef,
    titulo: h.titulo,
    fijado: h.fijado,
    notas: h.notas,
    ...(h.carreraId ? { carrera_id: h.carreraId } : {}),
  };
}
