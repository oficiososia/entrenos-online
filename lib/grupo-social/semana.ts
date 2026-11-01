// ESPEJO en entrenos-atleta/lib/grupo-social/semana.ts — idéntico (ORIGINAL aquí, 1-nov-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA SEMANA y EL MES de la sección social: lunes a domingo en Europe/Madrid, y
 * la clave de periodo con que se guardan las insignias
 * (`grupo_insignias.periodo`): semana ISO «2026-W45», mes «2026-11».
 *
 * Las fechas viajan como «YYYY-MM-DD» (el día LOCAL, como `scheduled_date`):
 * la aritmética se hace en UTC a mediodía para que ningún cambio de hora
 * mueva un día. Lo único que mira la zona horaria es `hoyEnMadrid`.
 *
 * La SQL hace la misma cuenta con `date_trunc('week', …)` (lunes ISO) en
 * `20261101160000_grupo_social.sql`. Lo usan `insignias.ts`, `rankings.ts` y
 * las pantallas. PURO.
 */

const DIA_MS = 86_400_000;

function aFecha(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`fecha no válida: ${iso}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
}

function aIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** El día de hoy en Madrid («YYYY-MM-DD»). */
export function hoyEnMadrid(ahora: Date = new Date()): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

/** Suma (o resta) días a una fecha «YYYY-MM-DD». */
export function sumarDias(iso: string, dias: number): string {
  return aIso(new Date(aFecha(iso).getTime() + dias * DIA_MS));
}

/** El lunes de la semana de esa fecha. */
export function lunesDe(iso: string): string {
  const d = aFecha(iso);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = lunes … 6 = domingo
  return sumarDias(iso, -dow);
}

/** El domingo de la semana de esa fecha. */
export function domingoDe(iso: string): string {
  return sumarDias(lunesDe(iso), 6);
}

/** ¿La semana que empieza ese lunes ha terminado ya (su domingo es anterior a hoy)? */
export function semanaCerrada(lunes: string, hoy: string): boolean {
  return domingoDe(lunes) < hoy;
}

/** Clave ISO de la semana de esa fecha: «2026-W45» (el año ISO, que no siempre es el del día). */
export function claveSemana(iso: string): string {
  const lunes = aFecha(lunesDe(iso));
  // El jueves de esa semana decide el año ISO.
  const jueves = new Date(lunes.getTime() + 3 * DIA_MS);
  const anio = jueves.getUTCFullYear();
  const primerJueves = new Date(Date.UTC(anio, 0, 4, 12));
  const lunesSemana1 = new Date(primerJueves.getTime() - ((primerJueves.getUTCDay() + 6) % 7) * DIA_MS);
  const semana = Math.round((lunes.getTime() - lunesSemana1.getTime()) / (7 * DIA_MS)) + 1;
  return `${anio}-W${String(semana).padStart(2, "0")}`;
}

/** Clave del mes de esa fecha: «2026-11». */
export function claveMes(iso: string): string {
  aFecha(iso);
  return iso.slice(0, 7);
}

/** ¿El mes («YYYY-MM») ha terminado ya respecto a hoy? */
export function mesCerrado(mes: string, hoy: string): boolean {
  return mes < hoy.slice(0, 7);
}

/** Último día del mes («YYYY-MM» → «YYYY-MM-DD»). */
export function ultimoDiaDelMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return aIso(new Date(Date.UTC(a!, m!, 0, 12)));
}

/** El mes anterior («YYYY-MM»). */
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a! - 1}-12` : `${a}-${String(m! - 1).padStart(2, "0")}`;
}
