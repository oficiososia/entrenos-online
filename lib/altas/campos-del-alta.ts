/**
 * LO QUE DICE UN ALTA, EN PALABRAS: el cuestionario (`cuestionario.ts`)
 * convertido en secciones de «etiqueta · valor». PURO.
 *
 * Una lectura, dos sitios: la ficha de revisión de la bandeja
 * (`components/athletes/altas/ficha-del-alta.tsx`, que oculta lo vacío) y el
 * CSV (`csv-de-altas.ts`, una columna por campo SIEMPRE, vacía o no, para que
 * todas las filas tengan las mismas columnas).
 *
 * Del atleta de un GRUPO (`deGrupo`) no salen días, gimnasio ni piscina: los
 * pone el grupo y el cuestionario no se los pregunta (en el CSV, vacíos).
 */

import {
  DIA_ETIQUETA,
  DISCIPLINAS_ALTA,
  DISCIPLINA_ETIQUETA,
  ESTADO_LESION_ETIQUETA,
  GENERO_ETIQUETA,
  MODALIDAD_ETIQUETA,
  MATERIAL_ETIQUETA,
  MATERIAL_GYM_ETIQUETA,
  PLATAFORMA_ETIQUETA,
  ZONA_LESION_ETIQUETA,
  type Cuestionario,
  type LesionDelCuestionario,
} from "./cuestionario";
import { ladoConcordado } from "@/lib/athletes/injuries";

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
    l.side ? ladoConcordado(l.body_zone, l.side) : null,
    ESTADO_LESION_ETIQUETA[l.status].toLowerCase(),
    l.desde ? `desde ${fechaCorta(l.desde)}` : null,
    l.hasta ? `hasta ${fechaCorta(l.hasta)}` : null,
    l.notas,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function seccionesDelAlta(c: Cuestionario, { deGrupo = false }: { deGrupo?: boolean } = {}): SeccionDelAlta[] {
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
        { clave: "dias", etiqueta: "Días", valor: deGrupo ? "" : dias(c.available_days) },
        { clave: "gimnasio", etiqueta: "Gimnasio", valor: deGrupo ? "" : si(c.includes_gym) },
        ...(c.gender === "female"
          ? [{ clave: "ciclo", etiqueta: "Seguir el ciclo", valor: si(c.menstrual_cycle_tracking) }]
          : []),
      ],
    },
    {
      titulo: "Material",
      campos: [
        { clave: "piscina", etiqueta: "Piscina", valor: !deGrupo && c.pool_length_m ? `${c.pool_length_m} m` : "" },
        { clave: "dias_piscina", etiqueta: "Días de piscina", valor: deGrupo ? "" : dias(c.pool_days) },
        { clave: "material", etiqueta: "Material", valor: lista(c.material, MATERIAL_ETIQUETA) },
        { clave: "material_gym", etiqueta: "Gimnasio", valor: deGrupo ? "" : lista(c.material_gym, MATERIAL_GYM_ETIQUETA) },
        { clave: "material_notas", etiqueta: "Notas", valor: c.material_notas ?? "" },
      ],
    },
    {
      titulo: "Referencias",
      campos: [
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
