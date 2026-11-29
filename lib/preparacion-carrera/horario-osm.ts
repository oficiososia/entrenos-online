/**
 * EL HORARIO DE OPENSTREETMAP (`opening_hours`) leído con prudencia: ¿está
 * abierto este sitio tal día a tal hora? Lo usa el chat de la carrera
 * (`chat-herramientas.ts`, herramienta `cerca_de`) con el `datos.horario` de
 * `carreras_entorno`. Sirve igual para el informe («¿abren los supermercados
 * el día antes y el de la carrera?», bloque B de
 * DISENO-chatbot-y-entorno.md §3): no importa nada, se puede copiar como espejo.
 *
 * Entiende el SUBCONJUNTO habitual (medido en lo que trae OSM de supermercados,
 * farmacias y hoteles en España):
 *   · `24/7`;
 *   · reglas separadas por `;` (la de después manda en los días que nombra);
 *   · días `Mo`…`Su`, rangos `Mo-Fr` (también `Fr-Mo`) y listas `Mo,We,Fr`;
 *   · franjas `09:00-14:00,17:00-20:30`, `24:00` y las que pasan de medianoche
 *     (`22:00-02:00`: el día siguiente abre hasta las 2);
 *   · `off` / `closed`;
 *   · partes aditivas con coma antes de otro día (`Mo-Fr 08:00-20:00, Sa 09:00-14:00`);
 *   · `PH` (festivos): no sabemos qué días lo son, así que si un `PH` cambia lo
 *     que sale, se dice (`salvoFestivo`) en vez de callarlo.
 *
 * TODO LO DEMÁS ES «desconocido» —meses, fechas, semanas, `sunrise`, `+`,
 * comentarios entre comillas, `||`, vacaciones escolares (`SH`), años—: antes
 * «sin horario» que decirle a alguien que un sitio está abierto y no lo esté.
 *
 * Puro: sin reloj (la fecha y la hora entran) y sin dependencias.
 */

export type EstadoDelHorario = "abierto" | "cerrado" | "desconocido";

export interface LecturaDelHorario {
  estado: EstadoDelHorario;
  /** Las franjas de ESE día («09:00–21:30»), si se entendió el horario. Vacío = cerrado todo el día. */
  franjas: string[];
  /** Si un festivo (`PH`) cambiaría lo que sale: «salvo festivo». */
  salvoFestivo: boolean;
}

const DIAS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
type Dia = (typeof DIAS)[number];
const DIA_O_RANGO = "(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?|PH";
const SELECTOR = new RegExp(`^((?:${DIA_O_RANGO})(?:,(?:${DIA_O_RANGO}))*)(?:\\s+|$)`);
const FRANJA = /^([01]?\d|2[0-4]):([0-5]\d)-([01]?\d|2[0-4]):([0-5]\d)$/;
/** «…20:00, Sa 09:00-14:00»: una coma DESPUÉS de una hora (o de `off`) y antes de un día; «Mo,We» es una lista de días. */
const PARTE_ADITIVA = /(?<=\d|off|closed),\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)/;

/** [desde, hasta) en minutos desde las 00:00 del día; `hasta` puede pasar de 1440 (madrugada del siguiente). */
type Intervalo = readonly [number, number];

interface Parte {
  /** Los días de la semana que nombra (0 = domingo), o todos si no nombra ninguno. */
  dias: ReadonlySet<number>;
  festivo: boolean;
  /** `null` = cerrado. */
  intervalos: Intervalo[] | null;
}

type Regla = Parte[];

/** El horario entero entendido, o `null` si hay algo que no se sabe leer con seguridad. */
export function leerHorario(texto: string | null | undefined): Regla[] | "24/7" | null {
  const t = (texto ?? "").trim();
  if (!t || t.length > 255) return null;
  if (t === "24/7") return "24/7";
  if (/\|\||"|\bSH\b|\+|sunrise|sunset|dawn|dusk|week|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\b\d{4}\b(?!:)|\[/.test(t)) return null;
  const reglas: Regla[] = [];
  for (const crudo of t.split(";")) {
    const r = crudo.trim();
    if (!r) continue;
    const partes: Parte[] = [];
    for (const p of r.split(PARTE_ADITIVA)) {
      const parte = leerParte(p.trim());
      if (!parte) return null;
      partes.push(parte);
    }
    reglas.push(partes);
  }
  return reglas.length > 0 ? reglas : null;
}

function leerParte(p: string): Parte | null {
  let resto = p;
  let dias: Set<number> = new Set([0, 1, 2, 3, 4, 5, 6]);
  let festivo = false;
  const m = SELECTOR.exec(p);
  if (m) {
    dias = new Set();
    for (const trozo of m[1]!.split(",")) {
      if (trozo === "PH") {
        festivo = true;
        continue;
      }
      const [a, b] = trozo.split("-") as [Dia, Dia | undefined];
      const i = DIAS.indexOf(a);
      const j = b ? DIAS.indexOf(b) : i;
      // Mo-Fr, y también Fr-Mo (da la vuelta por el fin de semana).
      for (let k = i; ; k = (k + 1) % 7) {
        dias.add(k);
        if (k === j) break;
      }
    }
    // «Su,PH off»: vale para los domingos Y para los festivos.
    resto = p.slice(m[0].length).trim();
  }
  if (resto === "off" || resto === "closed") return { dias, festivo, intervalos: null };
  if (!resto) return null; // «Mo-Fr» sin horas: en OSM es «todo el día», pero casi siempre es un dato a medias.
  const intervalos: Intervalo[] = [];
  for (const f of resto.split(",")) {
    const x = FRANJA.exec(f.trim());
    if (!x) return null;
    const desde = Number(x[1]) * 60 + Number(x[2]);
    let hasta = Number(x[3]) * 60 + Number(x[4]);
    if (desde > 24 * 60 || hasta > 24 * 60) return null;
    if (hasta <= desde) hasta += 24 * 60;
    intervalos.push([desde, hasta]);
  }
  return { dias, festivo, intervalos };
}

/** Las franjas de un día de la semana (0 = domingo); `festivo` = como si ese día lo fuera. */
function intervalosDelDia(reglas: Regla[], dia: number, festivo: boolean): Intervalo[] {
  let fuera: Intervalo[] = [];
  for (const regla of reglas) {
    const aplican = regla.filter((p) => (festivo && p.festivo) || p.dias.has(dia));
    if (aplican.length === 0) continue;
    // Una regla nueva que nombra el día manda sobre las de antes (`;`); sus partes se suman (`,`).
    const delFestivo = festivo && aplican.some((p) => p.festivo);
    const usar = delFestivo ? aplican.filter((p) => p.festivo) : aplican;
    fuera = usar.flatMap((p) => p.intervalos ?? []);
  }
  return fuera;
}

function diaDeLaSemana(fecha: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const d = new Date(`${fecha}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== fecha) return null;
  return d.getUTCDay();
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const comoFranja = ([a, b]: Intervalo) => (a === 0 && b === 24 * 60 ? "todo el día" : `${hhmm(a)}–${b === 24 * 60 ? "24:00" : hhmm(b)}`);

/** Lo de un día: lo suyo y lo que le viene de la noche anterior (una franja que pasa de medianoche). */
function delDia(reglas: Regla[], dia: number, festivoHoy: boolean, festivoAyer: boolean): Intervalo[] {
  const hoy = intervalosDelDia(reglas, dia, festivoHoy);
  const deAyer = intervalosDelDia(reglas, (dia + 6) % 7, festivoAyer)
    .filter(([, b]) => b > 24 * 60)
    .map(([, b]) => [0, b - 24 * 60] as const);
  return [...deAyer, ...hoy];
}

function estadoEn(intervalos: Intervalo[], minuto: number | null): "abierto" | "cerrado" {
  if (minuto === null) return intervalos.length > 0 ? "abierto" : "cerrado";
  return intervalos.some(([a, b]) => a <= minuto && minuto < b) ? "abierto" : "cerrado";
}

/**
 * ¿Abierto `fecha` (AAAA-MM-DD) a la `hora` (HH:MM, hora local del sitio)?
 * Sin hora: ¿abre en algún momento ese día? Lo que no se entiende, «desconocido».
 */
export function abiertoEn(texto: string | null | undefined, fecha: string, hora: string | null = null): LecturaDelHorario {
  const desconocido: LecturaDelHorario = { estado: "desconocido", franjas: [], salvoFestivo: false };
  const dia = diaDeLaSemana(fecha);
  if (dia === null) return desconocido;
  let minuto: number | null = null;
  if (hora !== null) {
    const h = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hora);
    if (!h) return desconocido;
    minuto = Number(h[1]) * 60 + Number(h[2]);
  }
  const reglas = leerHorario(texto);
  if (reglas === null) return desconocido;
  if (reglas === "24/7") return { estado: "abierto", franjas: ["todo el día"], salvoFestivo: false };

  const normal = delDia(reglas, dia, false, false);
  const estado = estadoEn(normal, minuto);
  const hayFestivos = reglas.some((r) => r.some((p) => p.festivo));
  // Si hoy o ayer fueran festivo, ¿cambiaría? Lo decimos en vez de suponer que no lo es.
  const salvoFestivo =
    hayFestivos &&
    [
      [true, false],
      [false, true],
      [true, true],
    ].some(([h, a]) => estadoEn(delDia(reglas, dia, h!, a!), minuto) !== estado);
  // Las franjas que se ENSEÑAN son las que abren ese día («07:00–01:00», aunque cierre pasada la
  // medianoche); la cola de la noche anterior («00:00–01:00») solo cuenta para el estado y solo se
  // enseña si ese día no abre (QA 29-nov: «00:00–01:00, 07:00–01:00» de un súper que abre de 7 a 1).
  const propias = intervalosDelDia(reglas, dia, false);
  const franjas = (propias.length > 0 ? propias : normal).filter(([a, b]) => b > a).map(comoFranja);
  return { estado, franjas, salvoFestivo };
}
