/**
 * DE UN ALTA A UNA FICHA: qué va a cada columna cuando el entrenador pulsa
 * «Crear atleta» al verificar un alta. PURO: solo decide; escribe
 * `crearAtletaDesdeAlta` (`app/(app)/athletes/altas-actions.ts`) por los
 * caminos de escritura que YA existen, uno por concepto:
 *
 *   · `datosAlta`     → `crearAtleta` (`lib/athletes/alta.ts`), el único alta.
 *   · `piscina`       → `guardarPiscinaNatacion` (`athletes.pool_length_m`).
 *   · `equipamiento`  → `saveAthleteEquipmentProfile` (`athletes.equipment_profile`).
 *   · `lesiones`      → `createAthleteInjury` (`athlete_injuries`).
 *   · `anos`          → `athlete_discipline_levels.years_experience`, que
 *                       cuelga de la fila de nivel: solo de las disciplinas a
 *                       las que el entrenador le pone nivel al crear.
 *   · `notas`         → `saveCoachNotes` (`athletes.coach_notes`): lo que no
 *                       tiene columna (marcas, reloj, plataformas, tutor, notas
 *                       de salud y material) y los años sin nivel.
 *
 * Ni horas por semana ni umbrales: el cuestionario ya no los pregunta (salen
 * del histórico importado y del nivel). Con grupo, los días y las horas del
 * GRUPO mandan (`quienManda`), y desde el 24-oct-2026 el cuestionario del
 * atleta de un grupo ni pregunta días, gimnasio ni piscina (`MANDA_EL_GRUPO`):
 * llegan vacíos y la ficha nace con lo de siempre (`available_days` ausente →
 * los siete días de `crearAtleta`; sin gimnasio; sin piscina propia).
 */

import { DISCIPLINAS_ALTA, DISCIPLINA_ETIQUETA, PLATAFORMA_ETIQUETA, type Cuestionario, type DisciplinaAlta } from "./cuestionario";
import { fechaCorta } from "./campos-del-alta";

/** `disciplines.id` (`DISCIPLINE_KIND_BY_ID`, `lib/zones.ts`). */
export const ID_DISCIPLINA: Record<DisciplinaAlta, number> = { natacion: 1, ciclismo: 2, carrera: 3 };

/** Lo que el entrenador decide en la ficha de revisión antes de crear. */
export interface DecisionesAlCrear {
  /** Nivel 1-10 por disciplina; `null` = sin nivel todavía. */
  niveles: Record<DisciplinaAlta, number | null>;
  /** El correo, si el entrenador lo corrigió en la revisión. */
  email?: string;
}

export interface LesionAGuardar {
  body_zone: string;
  side: string | null;
  status: string;
  started_on: string | null;
  resolved_on: string | null;
  notes: string | null;
}

export interface PlanDeCreacion {
  datosAlta: {
    first_name: string;
    last_name: string;
    email: string;
    birthdate: string;
    gender: string;
    body_weight_kg: number;
    modality: string;
    intervals_icu_athlete_id: string | null;
    /** Ausente = el cuestionario no los preguntó (atleta de grupo): los pone `crearAtleta`. */
    available_days?: number[];
    includes_gym: boolean;
    menstrual_cycle_tracking: boolean;
    level_natacion: number | null;
    level_ciclismo: number | null;
    level_carrera: number | null;
  };
  piscina: 25 | 50 | null;
  equipamiento: Record<string, boolean | number[]> | null;
  lesiones: LesionAGuardar[];
  anos: Array<{ disciplineId: number; years: number }>;
  notas: string | null;
}

export function planDeCreacion(c: Cuestionario, decisiones: DecisionesAlCrear, hoyIso: string): PlanDeCreacion {
  const notas: string[] = [];

  const anos: PlanDeCreacion["anos"] = [];
  const anosSinNivel: string[] = [];
  for (const d of DISCIPLINAS_ALTA) {
    const years = c.anos[d];
    if (years == null) continue;
    if (decisiones.niveles[d] != null) anos.push({ disciplineId: ID_DISCIPLINA[d], years });
    else anosSinNivel.push(`${DISCIPLINA_ETIQUETA[d].toLowerCase()} ${years}`);
  }
  if (anosSinNivel.length > 0) notas.push(`Años: ${anosSinNivel.join(" · ")}`);
  if (c.marcas) notas.push(`Marcas: ${c.marcas}`);
  if (c.reloj) notas.push(`Reloj: ${c.reloj}`);
  if (c.plataformas.length > 0) notas.push(`Plataformas: ${c.plataformas.map((p) => PLATAFORMA_ETIQUETA[p]).join(", ")}`);
  if (c.tutor) notas.push(`Tutor: ${c.tutor.nombre}`);
  if (c.salud_notas) notas.push(`Salud: ${c.salud_notas}`);
  if (c.material_notas) notas.push(`Material: ${c.material_notas}`);

  const equipamiento: Record<string, boolean | number[]> = {};
  for (const k of c.material) equipamiento[k] = true;
  for (const k of c.material_gym) equipamiento[k] = true;
  if (c.pool_days.length > 0) equipamiento.pool_days = [...c.pool_days].sort((a, b) => a - b);

  return {
    datosAlta: {
      first_name: c.first_name,
      last_name: c.last_name,
      email: decisiones.email?.trim() || c.email,
      birthdate: c.birthdate,
      gender: c.gender,
      body_weight_kg: c.body_weight_kg,
      modality: c.modality,
      // El id que teclea el atleta NO va a la ficha: con la clave global del
      // entrenador, un id ajeno le traería las actividades de otra persona
      // (auditoría de seguridad 31-oct, A1). Se ve en la revisión del alta y lo
      // pone el entrenador, o el emparejado por correo.
      intervals_icu_athlete_id: null,
      ...(c.available_days.length > 0 ? { available_days: [...c.available_days].sort((a, b) => a - b) } : {}),
      includes_gym: c.includes_gym,
      menstrual_cycle_tracking: c.gender === "female" && c.menstrual_cycle_tracking,
      level_natacion: decisiones.niveles.natacion,
      level_ciclismo: decisiones.niveles.ciclismo,
      level_carrera: decisiones.niveles.carrera,
    },
    piscina: c.pool_length_m,
    equipamiento: Object.keys(equipamiento).length > 0 ? equipamiento : null,
    lesiones: c.lesiones.map((l) => ({
      body_zone: l.body_zone,
      side: l.side,
      status: l.status,
      started_on: l.desde,
      resolved_on: l.status === "historica" ? l.hasta : null,
      notes: l.notas,
    })),
    anos,
    notas: notas.length > 0 ? [`Cuestionario de alta (${fechaCorta(hoyIso)})`, ...notas].join("\n") : null,
  };
}
