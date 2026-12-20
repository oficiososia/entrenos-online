/**
 * lib/temporada/semana.ts — LA SEMANA ABIERTA de la Temporada de un atleta,
 * sin BD y sin React: sus siete días, y en cada uno sus sesiones como tarjetas
 * de dos líneas (disciplina; medida · zona) con su estado de cumplimiento
 * (`cumplimiento.ts`), su marca «Del grupo» y su marca «Opcional» (decisión
 * 15: borde discontinuo; no cuenta como no hecha ni suma a las horas
 * previstas, pero lo hecho sí suma). Es el «D2» de la auditoría
 * hecho simple: nada de iconos sin texto en la tarjeta (las acciones van en
 * la ficha de la sesión, al tocarla).
 *
 * Lo llama `components/temporada/semana-del-atleta.tsx`; lo prueba `semana.test.ts`.
 */

import { formatDuration, formatVolume } from "@/lib/format";
import { medidaPlanificada, planificadoDeAsignacion } from "@/lib/periodization/planificado-y-hecho";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { ordenarSesionesDelDia, type ActividadHecha } from "@/lib/periodization/vista-semanas";
import { disciplinaDeAsignacion } from "@/lib/publish/sesion-para-pegar";
import { cumplimientoDeLaSesion, etiquetaDeCumplimiento, horasDeLaSemana, type Cumplimiento, type SesionParaCumplimiento } from "./cumplimiento";

export const NOMBRE_DE_DISCIPLINA: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Fuerza",
  fuerza: "Fuerza",
};

export interface TarjetaDeSesion {
  id: string;
  /** Código (`natacion`, `ciclismo`, `carrera`, `gimnasio`) o null. */
  disciplina: string | null;
  /** Primera línea: la disciplina, o el nombre de la sesión completa. */
  titulo: string;
  /** Segunda línea: «3.200 m · Z2», «1 h 30' · Z2». Vacía si no hay nada que medir. */
  detalle: string;
  cumplimiento: Cumplimiento;
  /** «Hecha», «Parcial · 70 %», «Hoy», «Opcional · Hecha»… (vacío = prevista). */
  etiqueta: string;
  delGrupo: boolean;
  /** Marcada «Opcional» (`workout_assignments.opcional`): la tarjeta va con borde discontinuo. */
  opcional: boolean;
}

export interface DiaDeLaSemana {
  fecha: string;
  /** «Lun 20» */
  rotulo: string;
  esHoy: boolean;
  sesiones: TarjetaDeSesion[];
}

export function sumarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function medidaDeLaSesion(a: AssignmentRow, disciplina: string | null): { duracionS: number | null; metros: number | null } {
  const m = medidaPlanificada(planificadoDeAsignacion(a, disciplina));
  if (m.duracionS == null && a.session?.total_duration_estimate_s) {
    return { ...m, duracionS: a.session.total_duration_estimate_s };
  }
  return m;
}

/** Lo que el cumplimiento necesita de una asignación. */
export function sesionParaCumplimiento(a: AssignmentRow, hecho: ActividadHecha | null): SesionParaCumplimiento {
  const disciplina = disciplinaDeAsignacion(a);
  const m = medidaDeLaSesion(a, disciplina);
  return {
    fecha: a.scheduled_date,
    status: a.status,
    duracionS: m.duracionS,
    metros: m.metros,
    tss: a.planned_tss,
    hecho,
    opcional: a.opcional === true,
  };
}

/** La tarjeta de dos líneas de una asignación. */
export function tarjetaDeSesion(args: {
  asignacion: AssignmentRow;
  hecho: ActividadHecha | null;
  delGrupo: boolean;
  hoy: string;
}): TarjetaDeSesion {
  const a = args.asignacion;
  const disciplina = disciplinaDeAsignacion(a);
  const m = medidaDeLaSesion(a, disciplina);
  // En natación manda la distancia; en lo demás, la duración.
  const medida =
    disciplina === "natacion" && m.metros
      ? formatVolume(m.metros)
      : m.duracionS
        ? formatDuration(m.duracionS)
        : m.metros
          ? formatVolume(m.metros)
          : "";
  const zona = a.workout?.block?.zone_code ?? null;
  const detalle = [medida, zona].filter((x) => x && x !== "—").join(" · ");
  const titulo =
    a.session?.name?.trim() ||
    (disciplina ? (NOMBRE_DE_DISCIPLINA[disciplina] ?? disciplina) : null) ||
    a.custom_description?.trim().split("\n")[0]?.slice(0, 40) ||
    "Sesión";
  const cumplimiento = cumplimientoDeLaSesion(sesionParaCumplimiento(a, args.hecho), args.hoy);
  const opcional = a.opcional === true;
  return {
    id: a.id,
    disciplina,
    titulo,
    detalle,
    cumplimiento,
    etiqueta: etiquetaDeLaTarjeta(cumplimiento, opcional),
    delGrupo: args.delGrupo,
    opcional,
  };
}

/** La etiqueta de la tarjeta: la del cumplimiento, con «Opcional» delante si lo es («Opcional · Hecha»). */
export function etiquetaDeLaTarjeta(c: Cumplimiento, opcional: boolean): string {
  const e = etiquetaDeCumplimiento(c);
  if (!opcional || c.estado === "opcional") return e;
  return e ? `Opcional · ${e}` : "Opcional";
}

/** Los siete días de la semana del lunes `lunes`, con sus tarjetas en el orden en que se hacen. */
export function diasDeLaSemana(args: {
  lunes: string;
  asignaciones: readonly AssignmentRow[];
  hechoPorAsignacion: Readonly<Record<string, ActividadHecha>>;
  delGrupo: (asignacionId: string) => boolean;
  hoy: string;
}): DiaDeLaSemana[] {
  return DIAS.map((nombre, i) => {
    const fecha = sumarDias(args.lunes, i);
    const delDia = ordenarSesionesDelDia(args.asignaciones.filter((a) => a.scheduled_date === fecha));
    return {
      fecha,
      rotulo: `${nombre} ${Number(fecha.slice(8, 10))}`,
      esHoy: fecha === args.hoy,
      sesiones: delDia.map((a) =>
        tarjetaDeSesion({ asignacion: a, hecho: args.hechoPorAsignacion[a.id] ?? null, delGrupo: args.delGrupo(a.id), hoy: args.hoy }),
      ),
    };
  });
}

/** Las horas previstas y hechas de la semana (para su cabecera). */
export function horasDeLasAsignaciones(asignaciones: readonly AssignmentRow[], hechoPorAsignacion: Readonly<Record<string, ActividadHecha>>) {
  return horasDeLaSemana(asignaciones.map((a) => sesionParaCumplimiento(a, hechoPorAsignacion[a.id] ?? null)));
}
