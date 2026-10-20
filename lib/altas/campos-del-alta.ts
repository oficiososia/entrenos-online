/**
 * LO QUE DICE UN ALTA, EN PALABRAS: el cuestionario (`cuestionario.ts`)
 * convertido en secciones de «etiqueta · valor». PURO.
 *
 * Una lectura, dos sitios: la ficha de revisión de la bandeja
 * (`components/athletes/altas/ficha-del-alta.tsx`, que oculta lo vacío) y el
 * CSV (`csv-de-altas.ts`, una columna por campo SIEMPRE, vacía o no, para que
 * todas las filas tengan las mismas columnas).
 */

import {
  DIA_ETIQUETA,
  DISCIPLINAS_ALTA,
  DISCIPLINA_ETIQUETA,
  ESTADO_LESION_ETIQUETA,
  GENERO_ETIQUETA,
  MODALIDAD_ETIQUETA,
  LADO_LESION_ETIQUETA,
  MATERIAL_ETIQUETA,
  MATERIAL_GYM_ETIQUETA,
  PLATAFORMA_ETIQUETA,
  ZONA_LESION_ETIQUETA,
  segundosAMinSeg,
  type Cuestionario,
  type LesionDelCuestionario,
} from "./cuestionario";

export interface CampoDelAlta {
  /** Clave estable (cabecera del CSV). */
  clave: string;
  etiqueta: string;
  /** «» = no lo ha dicho. */
  valor: string;
}

export interface SeccionDelAlta {
  titulo: string;
  campos: CampoDelAlta[];
}

const num = (n: number | null, unidad = ""): string =>
  n == null ? "" : `${String(n).replace(".", ",")}${unidad}`;
const si = (b: boolean): string => (b ? "Sí" : "No");
const lista = <K extends string | number>(xs: readonly K[], etiqueta: Record<K, string>): string =>
  xs.map((x) => etiqueta[x]).join(", ");
const dias = (xs: readonly number[]): string =>
  [...xs].sort((a, b) => a - b).map((d) => DIA_ETIQUETA[d as keyof typeof DIA_ETIQUETA]).join(" ");

/** «12/03/1990» */
export function fechaCorta(iso: string | null): string {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** «Rodilla · izquierdo · ahora · desde 01/09/2026 · notas» */
export function lesionEnTexto(l: LesionDelCuestionario): string {
  return [
    ZONA_LESION_ETIQUETA[l.body_zone],
    l.side ? LADO_LESION_ETIQUETA[l.side].toLowerCase() : null,
    ESTADO_LESION_ETIQUETA[l.status].toLowerCase(),
    l.desde ? `desde ${fechaCorta(l.desde)}` : null,
    l.hasta ? `hasta ${fechaCorta(l.hasta)}` : null,
    l.notas,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function seccionesDelAlta(c: Cuestionario): SeccionDelAlta[] {
  const u = c.umbrales;
  return [
    {
      titulo: "Datos",
      campos: [
        { clave: "nombre", etiqueta: "Nombre", valor: c.first_name },
        { clave: "apellidos", etiqueta: "Apellidos", valor: c.last_name },
        { clave: "email", etiqueta: "Correo", valor: c.email },
        { clave: "nacimiento", etiqueta: "Nacimiento", valor: fechaCorta(c.birthdate) },
        { clave: "genero", etiqueta: "Género", valor: GENERO_ETIQUETA[c.gender] },
        { clave: "peso_kg", etiqueta: "Peso", valor: num(c.body_weight_kg, " kg") },
        { clave: "deporte", etiqueta: "Deporte", valor: MODALIDAD_ETIQUETA[c.modality] },
        { clave: "tutor", etiqueta: "Tutor", valor: c.tutor?.nombre ?? "" },
      ],
    },
    {
      titulo: "Disponibilidad",
      campos: [
        { clave: "dias", etiqueta: "Días", valor: dias(c.available_days) },
        { clave: "horas", etiqueta: "Horas/semana", valor: num(c.weekly_hours_target, " h") },
        { clave: "horas_min", etiqueta: "Mínimo", valor: num(c.min_weekly_hours, " h") },
        { clave: "horas_max", etiqueta: "Máximo", valor: num(c.max_weekly_hours, " h") },
        { clave: "gimnasio", etiqueta: "Gimnasio", valor: si(c.includes_gym) },
        ...(c.gender === "female"
          ? [{ clave: "ciclo", etiqueta: "Seguir el ciclo", valor: si(c.menstrual_cycle_tracking) }]
          : []),
      ],
    },
    {
      titulo: "Material",
      campos: [
        { clave: "piscina", etiqueta: "Piscina", valor: c.pool_length_m ? `${c.pool_length_m} m` : "" },
        { clave: "dias_piscina", etiqueta: "Días de piscina", valor: dias(c.pool_days) },
        { clave: "material", etiqueta: "Material", valor: lista(c.material, MATERIAL_ETIQUETA) },
        { clave: "material_gym", etiqueta: "Gimnasio", valor: lista(c.material_gym, MATERIAL_GYM_ETIQUETA) },
        { clave: "material_notas", etiqueta: "Notas", valor: c.material_notas ?? "" },
      ],
    },
    {
      titulo: "Referencias",
      campos: [
        { clave: "ftp_w", etiqueta: "FTP", valor: num(u.ftp_watts, " W") },
        { clave: "fc_umbral", etiqueta: "FC umbral", valor: num(u.threshold_hr, " ppm") },
        { clave: "fc_max", etiqueta: "FC máxima", valor: num(u.max_hr, " ppm") },
        {
          clave: "ritmo_carrera",
          etiqueta: "Ritmo umbral",
          valor: u.threshold_pace_s_per_km == null ? "" : `${segundosAMinSeg(u.threshold_pace_s_per_km)} /km`,
        },
        {
          clave: "css",
          etiqueta: "CSS",
          valor: u.css_swim_s_per_100m == null ? "" : `${segundosAMinSeg(u.css_swim_s_per_100m)} /100 m`,
        },
        ...DISCIPLINAS_ALTA.map((d) => ({
          clave: `anos_${d}`,
          etiqueta: `Años ${DISCIPLINA_ETIQUETA[d].toLowerCase()}`,
          valor: num(c.anos[d]),
        })),
        { clave: "marcas", etiqueta: "Marcas", valor: c.marcas ?? "" },
        { clave: "reloj", etiqueta: "Reloj", valor: c.reloj ?? "" },
        { clave: "plataformas", etiqueta: "Plataformas", valor: lista(c.plataformas, PLATAFORMA_ETIQUETA) },
        { clave: "intervals_icu", etiqueta: "intervals.icu", valor: c.intervals_icu_athlete_id ?? "" },
      ],
    },
    {
      titulo: "Salud",
      campos: [
        { clave: "lesiones", etiqueta: "Lesiones", valor: c.lesiones.map(lesionEnTexto).join("\n") },
        { clave: "salud_notas", etiqueta: "Notas", valor: c.salud_notas ?? "" },
      ],
    },
  ];
}
