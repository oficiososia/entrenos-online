// ORIGINAL — ESPEJO idéntico (salvo esta línea) en entrenos-atleta/lib/grupo-chat/agenda.ts, vigilado por espejo-nexo.test.ts.
/**
 * LA AGENDA del grupo, PURA: de las citas guardadas (horario fijo + quedadas,
 * con sus excepciones) a los días concretos en que el grupo se ve. Sin BD ni
 * reloj propio: la fecha de hoy y el instante entran por parámetro.
 *
 * Fechas «YYYY-MM-DD» y horas «HH:MM» en hora de Madrid (como las guarda la
 * base). Días ISO: 1 = lunes … 7 = domingo.
 *
 * ORIGINAL de la app del entrenador; ESPEJO idéntico en Nexo
 * (`entrenos-atleta/lib/grupo-chat/agenda.ts`), vigilado por
 * `espejo-nexo.test.ts`. Lo usan la cabecera fijada del chat (las dos apps),
 * el panel de citas del entrenador y el cron (`cron-chat.ts`).
 */

import type { Cita } from "@/lib/grupo-chat/contrato";

export type EstadoDeOcurrencia = "prevista" | "cancelada" | "movida";

/** Un día concreto de una cita. */
export interface Ocurrencia {
  cita: Cita;
  fecha: string;
  /** La hora que vale ese día (la movida si se movió). */
  hora: string;
  /** El lugar que vale ese día. */
  lugar: string;
  estado: EstadoDeOcurrencia;
  /** La nota de la excepción, si la hay. */
  nota: string;
}

const DIA_MS = 86_400_000;
export const LETRA_DIA = ["L", "M", "X", "J", "V", "S", "D"] as const;
const NOMBRE_DIA_CORTO = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"] as const;
const NOMBRE_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;
const NOMBRE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] as const;

function aUtc(fecha: string): number {
  const [y, m, d] = fecha.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

export function sumarDiasIso(fecha: string, dias: number): string {
  return new Date(aUtc(fecha) + dias * DIA_MS).toISOString().slice(0, 10);
}

/** El día de la semana ISO (1 = lunes … 7 = domingo) de una fecha. */
export function diaIso(fecha: string): number {
  const d = new Date(aUtc(fecha)).getUTCDay();
  return d === 0 ? 7 : d;
}

/** «L X V» para unos días ISO. */
export function etiquetaDias(dias: readonly number[]): string {
  return [...new Set(dias)]
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b)
    .map((d) => LETRA_DIA[d - 1])
    .join(" ");
}

/** La fecha de Madrid de un instante («YYYY-MM-DD») y su hora «HH:MM». */
export function enMadrid(instante: Date): { fecha: string; hora: string } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? "00";
  return { fecha: `${p("year")}-${p("month")}-${p("day")}`, hora: `${p("hour")}:${p("minute")}` };
}

/** El instante (UTC) de una fecha y hora de Madrid. Correcto también en los cambios de hora. */
export function instanteDeMadrid(fecha: string, hora: string): Date {
  const [h, mi] = hora.split(":").map(Number);
  const local = aUtc(fecha) + ((h ?? 0) * 60 + (mi ?? 0)) * 60_000;
  let t = local;
  for (let i = 0; i < 2; i++) {
    const m = enMadrid(new Date(t));
    const visto = aUtc(m.fecha) + (Number(m.hora.slice(0, 2)) * 60 + Number(m.hora.slice(3, 5))) * 60_000;
    t += local - visto;
  }
  return new Date(t);
}

/** ¿La cita (su regla, sin excepciones) cae en esa fecha? */
export function caeEn(cita: Cita, fecha: string): boolean {
  if (cita.tipo === "quedada") return cita.fecha === fecha;
  if (!cita.diasSemana?.includes(diaIso(fecha))) return false;
  if (cita.vigenteDesde && fecha < cita.vigenteDesde) return false;
  if (cita.vigenteHasta && fecha > cita.vigenteHasta) return false;
  return true;
}

/** La ocurrencia de una cita en una fecha (con su excepción), o `null` si no cae. */
export function ocurrenciaEn(cita: Cita, fecha: string): Ocurrencia | null {
  if (!caeEn(cita, fecha)) return null;
  const ex = cita.excepciones.find((e) => e.fecha === fecha);
  return {
    cita,
    fecha,
    hora: ex?.estado === "movida" && ex.nuevaHora ? ex.nuevaHora : cita.hora,
    lugar: ex?.estado === "movida" && ex.nuevoLugar ? ex.nuevoLugar : cita.lugarNombre,
    estado: ex ? ex.estado : "prevista",
    nota: ex?.nota ?? "",
  };
}

/** Las ocurrencias de un día, por hora. */
export function ocurrenciasDelDia(citas: readonly Cita[], fecha: string): Ocurrencia[] {
  return citas
    .map((c) => ocurrenciaEn(c, fecha))
    .filter((o): o is Ocurrencia => o !== null)
    .sort((a, b) => a.hora.localeCompare(b.hora) || a.cita.titulo.localeCompare(b.cita.titulo));
}

/** Las ocurrencias de `desde` a `hasta` (incluidos), en orden. */
export function ocurrenciasEntre(citas: readonly Cita[], desde: string, hasta: string): Ocurrencia[] {
  const fuera: Ocurrencia[] = [];
  for (let f = desde; f <= hasta; f = sumarDiasIso(f, 1)) fuera.push(...ocurrenciasDelDia(citas, f));
  return fuera;
}

/**
 * Las próximas `n` ocurrencias desde `ahora` (las de hoy que aún no han
 * empezado cuentan; las canceladas también salen, para que se vea el cambio).
 * Mira como mucho `dias` días por delante.
 */
export function proximas(citas: readonly Cita[], ahora: Date, n = 3, dias = 14): Ocurrencia[] {
  const { fecha: hoy, hora } = enMadrid(ahora);
  const fuera: Ocurrencia[] = [];
  for (let i = 0; i <= dias && fuera.length < n; i++) {
    const f = sumarDiasIso(hoy, i);
    for (const o of ocurrenciasDelDia(citas, f)) {
      if (f === hoy && o.hora < hora) continue;
      fuera.push(o);
      if (fuera.length >= n) break;
    }
  }
  return fuera;
}

/** «hoy», «mañana», «sáb 15». */
export function cuandoCorto(fecha: string, hoy: string): string {
  if (fecha === hoy) return "hoy";
  if (fecha === sumarDiasIso(hoy, 1)) return "mañana";
  return `${NOMBRE_DIA_CORTO[diaIso(fecha) - 1]} ${Number(fecha.slice(8, 10))}`;
}

/** «sábado 15 de noviembre». */
export function fechaLarga(fecha: string): string {
  return `${NOMBRE_DIA[diaIso(fecha) - 1]} ${Number(fecha.slice(8, 10))} de ${NOMBRE_MES[Number(fecha.slice(5, 7)) - 1]}`;
}

/** «07:00» → «7:00». */
export function horaCorta(hora: string): string {
  return hora.replace(/^0(\d)/, "$1");
}

/** La regla de una cita en una línea: «L X V · 7:00» o «sáb 15 · 8:30». */
export function reglaDeCita(cita: Cita, hoy: string): string {
  const cuando = cita.tipo === "horario" ? etiquetaDias(cita.diasSemana ?? []) : cuandoCorto(cita.fecha ?? hoy, hoy);
  return `${cuando} · ${horaCorta(cita.hora)}`;
}
