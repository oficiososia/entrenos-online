/**
 * COMPLETAR UNA FICHA QUE YA EXISTE con lo que mandó el atleta por un enlace
 * «para completar» (la ficha nació en el importador de TrainingPeaks con
 * nombre, apellidos y email). PURO: compara y decide; escribe
 * `completarFichaDesdeAlta` (`app/(app)/athletes/altas-actions.ts`).
 *
 * La regla, del entrenador (20-oct-2026): NO PISAR. Lo vacío de la ficha se
 * rellena; lo igual no se toca; lo DISTINTO lo elige él en la revisión (por
 * defecto se queda lo que ya tenía). El material se suma (solo las claves que
 * faltan), las lesiones se añaden y las notas se escriben DEBAJO de las suyas.
 *
 * Los valores nuevos salen de `planDeCreacion`: la MISMA normalización que
 * «Crear atleta» (días ordenados, ciclo solo en mujeres, id de intervals.icu
 * solo si lo usa).
 *
 * Si la ficha es de un GRUPO (`deGrupo`), días, gimnasio y piscina los pone el
 * grupo: ni se proponen ni se tocan (`MANDA_EL_GRUPO`), aunque el alta los traiga.
 */

import { z } from "zod";

import { fechaCorta } from "./campos-del-alta";
import {
  DIA_ETIQUETA,
  GENERO_ETIQUETA,
  MODALIDAD_ETIQUETA,
  MANDA_EL_GRUPO,
  sinLoQueMandaElGrupo,
  type Cuestionario,
} from "./cuestionario";
import { planDeCreacion, type PlanDeCreacion } from "./de-alta-a-atleta";
import { notasPrivadasDe, type ConNotasPrivadas } from "@/lib/athletes/notas-privadas";

/** Lo que se lee de la ficha para compararla. */
export interface FichaParaCompletar extends ConNotasPrivadas {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  birthdate: string | null;
  gender: string | null;
  body_weight_kg: number | null;
  modality: string;
  available_days: number[] | null;
  includes_gym: boolean;
  menstrual_cycle_tracking: boolean;
  pool_length_m: number | null;
  intervals_icu_athlete_id: string | null;
  equipment_profile: unknown;
}

export const COLUMNAS_FICHA_PARA_COMPLETAR =
  "id, first_name, last_name, email, birthdate, gender, body_weight_kg, modality, available_days, includes_gym, menstrual_cycle_tracking, pool_length_m, intervals_icu_athlete_id, equipment_profile, athlete_coach_notes ( notes )";

/** Los campos de la ficha que el cuestionario puede rellenar o cambiar. */
export const CAMPOS_A_COMPLETAR = [
  "first_name",
  "last_name",
  "email",
  "birthdate",
  "gender",
  "body_weight_kg",
  "modality",
  "available_days",
  "includes_gym",
  "menstrual_cycle_tracking",
  "pool_length_m",
  // Sin `intervals_icu_athlete_id`: el id que teclea el atleta no se copia a la
  // ficha (ver `de-alta-a-atleta.ts`).
] as const;
export type CampoACompletar = (typeof CAMPOS_A_COMPLETAR)[number];

const ETIQUETA: Record<CampoACompletar, string> = {
  first_name: "Nombre",
  last_name: "Apellidos",
  email: "Correo",
  birthdate: "Nacimiento",
  gender: "Género",
  body_weight_kg: "Peso",
  modality: "Deporte",
  available_days: "Días",
  includes_gym: "Gimnasio",
  menstrual_cycle_tracking: "Seguir el ciclo",
  pool_length_m: "Piscina",
};

export type CasoDeCompletar = "rellenar" | "igual" | "distinto";

export interface FilaDeCompletar {
  campo: CampoACompletar;
  etiqueta: string;
  antes: string;
  nuevo: string;
  caso: CasoDeCompletar;
}

/** Elección del entrenador para lo distinto; lo que no elige se queda como estaba. */
export type EleccionesAlCompletar = Partial<Record<CampoACompletar, "antes" | "nuevo">>;

/**
 * Lo que llega de la revisión: PARCIAL (solo lo distinto que él tocó). Con
 * `z.record` sobre un enum, zod 4 exige TODAS las claves y cualquier
 * «Completar ficha» salía «Datos no válidos» (24-oct-2026): `partialRecord`.
 */
export const eleccionesAlCompletarSchema = z.partialRecord(z.enum(CAMPOS_A_COMPLETAR), z.enum(["antes", "nuevo"]));

type Valor = string | number | boolean | number[] | null;

function nuevoDe(plan: PlanDeCreacion, campo: CampoACompletar): Valor {
  return campo === "pool_length_m" ? plan.piscina : (plan.datosAlta[campo] ?? null);
}

const LO_DEL_GRUPO: ReadonlySet<string> = new Set(MANDA_EL_GRUPO);

/** Opciones de la comparación: `deGrupo` = la ficha es de un grupo. */
export interface OpcionesAlCompletar {
  deGrupo?: boolean;
}

function antesDe(ficha: FichaParaCompletar, campo: CampoACompletar): Valor {
  const v = ficha[campo];
  if (campo === "body_weight_kg" && v != null) return Number(v);
  if (campo === "available_days" && Array.isArray(v)) return [...v].sort((a, b) => a - b);
  return v as Valor;
}

const vacio = (v: Valor): boolean => v == null || v === "" || (Array.isArray(v) && v.length === 0);
const igual = (a: Valor, b: Valor): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x, i) => x === b[i])
    : typeof a === "string" && typeof b === "string"
      ? a.trim().toLowerCase() === b.trim().toLowerCase()
      : a === b;

function enTexto(campo: CampoACompletar, v: Valor): string {
  if (vacio(v)) return "";
  switch (campo) {
    case "birthdate":
      return fechaCorta(String(v));
    case "gender":
      return GENERO_ETIQUETA[v as keyof typeof GENERO_ETIQUETA] ?? String(v);
    case "modality":
      return MODALIDAD_ETIQUETA[v as keyof typeof MODALIDAD_ETIQUETA] ?? String(v);
    case "available_days":
      return (v as number[]).map((d) => DIA_ETIQUETA[d as keyof typeof DIA_ETIQUETA]).join(" ");
    case "includes_gym":
    case "menstrual_cycle_tracking":
      return v ? "Sí" : "No";
    case "pool_length_m":
      return `${v} m`;
    case "body_weight_kg":
      return `${String(v).replace(".", ",")} kg`;
    default:
      return String(v);
  }
}

function planDe(c: Cuestionario, hoyIso: string): PlanDeCreacion {
  return planDeCreacion(c, { niveles: { natacion: null, ciclismo: null, carrera: null } }, hoyIso);
}

/** Campo a campo: qué se rellena, qué es igual y qué es distinto. */
export function compararConLaFicha(
  c: Cuestionario,
  ficha: FichaParaCompletar,
  hoyIso: string,
  { deGrupo = false }: OpcionesAlCompletar = {},
): FilaDeCompletar[] {
  const plan = planDe(deGrupo ? sinLoQueMandaElGrupo(c) : c, hoyIso);
  return CAMPOS_A_COMPLETAR.flatMap((campo) => {
    // Lo que manda el grupo ni se propone.
    if (deGrupo && LO_DEL_GRUPO.has(campo)) return [];
    const nuevo = nuevoDe(plan, campo);
    const antes = antesDe(ficha, campo);
    // El ciclo de un hombre (siempre «No») no se enseña.
    if (campo === "menstrual_cycle_tracking" && c.gender !== "female") return [];
    if (vacio(nuevo)) return [];
    const caso: CasoDeCompletar = vacio(antes) ? "rellenar" : igual(antes, nuevo) ? "igual" : "distinto";
    return [{ campo, etiqueta: ETIQUETA[campo], antes: enTexto(campo, antes), nuevo: enTexto(campo, nuevo), caso }];
  });
}

export interface CambiosAlCompletar {
  /** Columnas de `athletes` que cambian (sin la piscina, que tiene su camino). */
  athletes: Partial<Record<Exclude<CampoACompletar, "pool_length_m">, Valor>>;
  /** La piscina, si cambia. */
  piscina: 25 | 50 | null | undefined;
  /** El material entero ya sumado, o `null` si no se añade nada. */
  equipamiento: Record<string, unknown> | null;
  lesiones: PlanDeCreacion["lesiones"];
  /** Las notas enteras (las suyas + las del cuestionario debajo), o `null` si no hay nada que añadir. */
  notas: string | null;
}

export function cambiosAlCompletar(
  c: Cuestionario,
  ficha: FichaParaCompletar,
  elecciones: EleccionesAlCompletar,
  hoyIso: string,
  opciones: OpcionesAlCompletar = {},
): CambiosAlCompletar {
  const plan = planDe(opciones.deGrupo ? sinLoQueMandaElGrupo(c) : c, hoyIso);
  const athletes: CambiosAlCompletar["athletes"] = {};
  let piscina: CambiosAlCompletar["piscina"];
  for (const fila of compararConLaFicha(c, ficha, hoyIso, opciones)) {
    const usar = fila.caso === "rellenar" || (fila.caso === "distinto" && elecciones[fila.campo] === "nuevo");
    if (!usar) continue;
    const v = nuevoDe(plan, fila.campo);
    if (fila.campo === "pool_length_m") piscina = v as 25 | 50;
    else athletes[fila.campo] = v;
  }

  const actual =
    ficha.equipment_profile && typeof ficha.equipment_profile === "object" && !Array.isArray(ficha.equipment_profile)
      ? (ficha.equipment_profile as Record<string, unknown>)
      : {};
  const faltan = Object.entries(plan.equipamiento ?? {}).filter(([k]) => !(k in actual));
  const equipamiento = faltan.length > 0 ? { ...actual, ...Object.fromEntries(faltan) } : null;

  const notasDeAntes = notasPrivadasDe(ficha);
  const notas = plan.notas
    ? notasDeAntes?.trim()
      ? `${notasDeAntes.trimEnd()}\n\n${plan.notas}`
      : plan.notas
    : null;

  return { athletes, piscina, equipamiento, lesiones: plan.lesiones, notas };
}
