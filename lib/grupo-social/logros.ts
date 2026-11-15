// ESPEJO en entrenos-atleta/lib/grupo-social/logros.ts. El ORIGINAL es el de Nexo (cabecera allí); esta copia es idéntica salvo esta línea (lo vigila espejo-nexo.test.ts) y la usa el cron que otorga.
/**
 * LOS LOGROS: las insignias de 8-nov-2026 que cuentan cosas de las
 * actividades y del plan más allá de «primera distancia» y «desnivel»:
 * salida larga (tiempo en UNA actividad), gran fondo, brick, triatleta,
 * aniversario, sesiones hechas, alba/noche, días seguidos, animador, kilómetros
 * del año y desnivel del mes.
 *
 * Cada una se decide con una lista de HECHOS que manda la base
 * (`grupo_estadisticas`, dentro de `records`, con `tipo` = el «deporte» de la
 * fila: «tiempo_ciclismo», «brick», «km_mes_carrera»…). `evaluarLogros` es PURA:
 * recibe los hechos, los meses de plan y los umbrales
 * (`parametros.ts` → `logros`) y le dice a `insignias.ts` qué dar. No escribe
 * nada. Lo usan `insignias.ts` (evaluar y títulos) y la vitrina (próximas).
 *
 * Sin histórico: como todas, solo se otorga lo que se cruza desde
 * `inicioInsignias` (lo decide `dar` de `evaluarInsignias`). Strava no entra
 * (licencia): la base ya lo excluye.
 */

import { PARAMETROS_GRUPO_SOCIAL, type ParametrosGrupoSocial } from "@/lib/grupo-social/parametros";
import { ultimoDiaDelMes } from "@/lib/grupo-social/semana";

/** Un hecho que manda la base (una fila de `records` que no es de distancia). */
export interface LogroDeBase {
  /** «tiempo_ciclismo», «gran_fondo», «brick», «triatleta», «alta», «alba», «noche», «racha_dias», «aplausos_mes», «comentarios_mes», «km_mes_carrera», «desn_mes_ciclismo»… */
  tipo: string;
  /** Día local «YYYY-MM-DD» (los `*_mes`: el día 1 del mes). */
  dia: string;
  valor: number;
  /** Solo «gran_fondo»: el desnivel de esa salida. */
  extra?: number;
}

export type DeporteDeLogro = "natacion" | "carrera" | "ciclismo";
const DEPORTES: readonly DeporteDeLogro[] = ["natacion", "carrera", "ciclismo"];

/** Las claves nuevas de esta familia (todas se otorgan con `evaluarLogros`). */
export const CLAVES_DE_LOGRO = [
  "salida_larga",
  "gran_fondo",
  "brick",
  "triatleta",
  "aniversario",
  "sesiones",
  "horario",
  "racha_dias",
  "animador",
  "km_anio",
  "desnivel_mes",
] as const;
export type ClaveDeLogro = (typeof CLAVES_DE_LOGRO)[number];

export type DarLogro = (clave: ClaveDeLogro, periodo: string, fin: string, detalle: Record<string, number | string>) => void;

/** Los tipos de hecho que viajan en `records` y NO son de distancia ni de desnivel por salida. */
export function esTipoDeLogro(tipo: string): boolean {
  return (
    /^(tiempo|km_mes|desn_mes)_(natacion|carrera|ciclismo)$/.test(tipo) ||
    ["gran_fondo", "brick", "triatleta", "alta", "alba", "noche", "racha_dias", "aplausos_mes", "comentarios_mes"].includes(tipo)
  );
}

const sumarDiasISO = (dia: string, n: number): string => {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a!, m! - 1, d! + n)).toISOString().slice(0, 10);
};

const minimo = (a: string, b: string) => (a < b ? a : b);

/** El mes (YYYY-MM) en que el acumulado de `meses` (por orden) llega a `hito`; `null` si no llega. */
function mesDelCruce(meses: readonly { mes: string; valor: number }[], hito: number): string | null {
  let acum = 0;
  for (const m of [...meses].sort((a, b) => a.mes.localeCompare(b.mes))) {
    acum += m.valor;
    if (acum >= hito - 1e-9) return m.mes;
  }
  return null;
}

/** Por tipo, los meses «YYYY-MM» con su valor. */
function mesesDe(logros: readonly LogroDeBase[], tipo: string): { mes: string; valor: number }[] {
  return logros.filter((l) => l.tipo === tipo).map((l) => ({ mes: l.dia.slice(0, 7), valor: l.valor }));
}

const dias = (logros: readonly LogroDeBase[], tipo: string): string[] =>
  [...new Set(logros.filter((l) => l.tipo === tipo).map((l) => l.dia))].sort();

/**
 * Da cada logro conseguido. `mesesPlan` son los meses del plan del atleta
 * (`hechas` = sesiones hechas ese mes). El «fin» de cada uno (lo que se
 * compara con `inicioInsignias`) es el día del hecho; el de lo acumulado por
 * meses, el último día del mes del cruce (o hoy si ese mes aún no ha acabado).
 */
export function evaluarLogros(
  logros: readonly LogroDeBase[],
  mesesPlan: readonly { mes: string; hechas: number }[],
  hoy: string,
  dar: DarLogro,
  p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL,
): void {
  const L = p.logros;
  const finMes = (mes: string) => minimo(ultimoDiaDelMes(mes), hoy);

  // Salida larga: el primer récord de tiempo de UNA actividad que llega a cada hito.
  for (const d of DEPORTES) {
    const lista = logros.filter((l) => l.tipo === `tiempo_${d}`).sort((a, b) => a.dia.localeCompare(b.dia));
    for (const hito of L.salidaLargaSegundos[d]) {
      const r = lista.find((x) => x.valor >= hito && x.dia <= hoy);
      if (r) dar("salida_larga", `${d}-${hito}`, r.dia, { deporte: d, segundos: hito, dia: r.dia });
    }
  }

  // Gran fondo: una salida en bici con distancia Y desnivel, en cada peldaño
  // (periodo «ciclismo-130»: los km del peldaño). La primera salida que llega.
  const salidas = logros.filter((l) => l.tipo === "gran_fondo" && l.dia <= hoy).sort((a, b) => a.dia.localeCompare(b.dia));
  for (const g of L.granFondo) {
    const r = salidas.find((l) => l.valor >= g.distanciaM && (l.extra ?? 0) >= g.desnivelM);
    if (r) dar("gran_fondo", periodoDeGranFondo(g.distanciaM), r.dia, { distancia_m: g.distanciaM, desnivel_m: g.desnivelM, dia: r.dia });
  }

  // Conteos de días / semanas: el día del n-ésimo.
  const nesimo = (tipo: string, hitos: readonly number[], clave: ClaveDeLogro, periodo: (h: number) => string) => {
    const lista = dias(logros, tipo).filter((d) => d <= hoy);
    for (const h of hitos) {
      const d = lista[h - 1];
      if (d) dar(clave, periodo(h), d, { n: h, dia: d });
    }
  };
  nesimo("brick", L.brick, "brick", (h) => String(h));
  nesimo("triatleta", L.triatleta, "triatleta", (h) => String(h));
  nesimo("alba", L.alba, "horario", (h) => `alba-${h}`);
  nesimo("noche", L.noche, "horario", (h) => `noche-${h}`);

  // Aniversario: desde el alta (la más antigua).
  const alta = dias(logros, "alta")[0];
  if (alta) {
    for (const y of L.aniversarioAnios) {
      const dia = sumarDiasISO(`${Number(alta.slice(0, 4)) + y}${alta.slice(4)}`, 0);
      if (dia <= hoy) dar("aniversario", String(y), dia, { anios: y, dia });
    }
  }

  // Sesiones hechas, en total (por meses del plan).
  const sesiones = mesesPlan.map((m) => ({ mes: m.mes, valor: m.hechas }));
  for (const h of L.sesiones) {
    const mes = mesDelCruce(sesiones, h);
    if (mes) dar("sesiones", String(h), finMes(mes), { n: h });
  }

  // Días seguidos: cada racha completa que manda la base (dia = el primero, valor = su largo).
  // RETIRADA (`rachaDiasSeOtorga`): premiaba no descansar. Las ganadas se conservan.
  for (const r of L.rachaDiasSeOtorga ? logros.filter((l) => l.tipo === "racha_dias") : []) {
    for (const h of L.rachaDias) {
      if (r.valor >= h) {
        const fin = sumarDiasISO(r.dia, h - 1);
        if (fin <= hoy) dar("racha_dias", `${h}-${r.dia}`, fin, { dias: h, desde: r.dia });
      }
    }
  }

  // Animador: aplausos y comentarios dados, acumulados por meses.
  for (const [tipo, hitos, nombre] of [
    ["aplausos_mes", L.aplausos, "aplausos"],
    ["comentarios_mes", L.comentarios, "comentarios"],
  ] as const) {
    const meses = mesesDe(logros, tipo);
    for (const h of hitos) {
      const mes = mesDelCruce(meses, h);
      if (mes) dar("animador", `${nombre}-${h}`, finMes(mes), { n: h });
    }
  }

  // Kilómetros del año y desnivel del mes, por deporte.
  for (const d of DEPORTES) {
    const km = mesesDe(logros, `km_mes_${d}`);
    const anios = [...new Set(km.map((m) => m.mes.slice(0, 4)))].sort();
    for (const anio of anios) {
      const delAnio = km.filter((m) => m.mes.startsWith(anio));
      for (const h of L.kmAnio[d]) {
        const mes = mesDelCruce(
          delAnio.map((m) => ({ mes: m.mes, valor: m.valor / 1000 })),
          h,
        );
        if (mes) dar("km_anio", `${d}-${h}-${anio}`, finMes(mes), { deporte: d, km: h, anio });
      }
    }
  }
  for (const d of ["carrera", "ciclismo"] as const) {
    for (const m of mesesDe(logros, `desn_mes_${d}`)) {
      for (const h of L.desnivelMes[d]) {
        if (m.valor >= h) dar("desnivel_mes", `${d}-${h}-${m.mes}`, finMes(m.mes), { deporte: d, metros: h, mes: m.mes });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Títulos
// ---------------------------------------------------------------------------

const EN: Record<string, string> = { natacion: "nadando", carrera: "corriendo", ciclismo: "en bici" };

const horas = (s: number): string => {
  const h = s / 3600;
  return Number.isInteger(h) ? `${h} h` : `${String(h).replace(".", ",")} h`;
};

/** El título de un logro ganado (feed y vitrina), o `null` si el periodo no tiene la forma esperada. */
export function tituloDeLogro(clave: ClaveDeLogro, periodo: string): string | null {
  const t = periodo.split("-");
  const n = Number(t[1]);
  switch (clave) {
    case "salida_larga":
      return EN[t[0]!] && n > 0 ? `${horas(n)} seguidas ${EN[t[0]!]}` : null;
    case "gran_fondo":
      // «ciclismo» (las de antes del 15-nov) era el de 100 km + 1.500 m.
      return n > 0 ? `Gran fondo · ${n} km` : "Gran fondo";
    case "brick":
      return Number(periodo) > 0 ? (Number(periodo) === 1 ? "Tu primer brick" : `${periodo} bricks`) : null;
    case "triatleta":
      return Number(periodo) > 0 ? (Number(periodo) === 1 ? "Semana de triatleta" : `${periodo} semanas de triatleta`) : null;
    case "aniversario":
      return Number(periodo) > 0 ? (Number(periodo) === 1 ? "1 año entrenando" : `${periodo} años entrenando`) : null;
    case "sesiones":
      return Number(periodo) > 0 ? `${periodo} sesiones hechas` : null;
    case "horario":
      return (t[0] === "alba" || t[0] === "noche") && n > 0 ? `${n} ${t[0] === "alba" ? "amaneceres" : "noches"} entrenando` : null;
    case "racha_dias":
      return Number(t[0]) > 0 ? `${t[0]} días seguidos` : null;
    case "animador":
      return (t[0] === "aplausos" || t[0] === "comentarios") && n > 0 ? `${n} ${t[0]} a tu grupo` : null;
    case "km_anio":
      return EN[t[0]!] && n > 0 && t[2] ? `${n.toLocaleString("es-ES")} km ${EN[t[0]!]} en ${t[2]}` : null;
    case "desnivel_mes":
      return (t[0] === "carrera" || t[0] === "ciclismo") && n > 0 ? `+${n.toLocaleString("es-ES")} m en un mes ${EN[t[0]!]}` : null;
  }
}

/** El periodo de un peldaño de «Gran fondo»: «ciclismo-130» (los km). */
export function periodoDeGranFondo(distanciaM: number): string {
  return `ciclismo-${Math.round(distanciaM / 1000)}`;
}

// ---------------------------------------------------------------------------
// La escalera de cada logro (su nivel; lo lee `escaleraDeInsignia`)
// ---------------------------------------------------------------------------

/** Una escalera sin montar: los valores de sus peldaños, el de esta insignia y cómo se escribe cada uno. */
export interface DefinicionDeEscalera {
  valores: readonly number[];
  /** El valor de ESTA insignia (en la unidad de `valores`); 0 si su periodo no lo dice. */
  valor: number;
  etiqueta: (v: number) => string;
  periodoDe: (v: number) => string;
}

const es = (n: number) => n.toLocaleString("es-ES");
const horasCortas = (s: number) => `${String(s / 3600).replace(".", ",")} h`;

/** La escalera de un logro a partir de su periodo; `null` si el periodo no tiene la forma esperada. */
export function escaleraDeLogro(clave: ClaveDeLogro, periodo: string, p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL): DefinicionDeEscalera | null {
  const L = p.logros;
  const t = periodo.split("-");
  const n = Number(t[1]);
  const simple = (valores: readonly number[], unidad = ""): DefinicionDeEscalera | null =>
    Number(periodo) > 0 ? { valores, valor: Number(periodo), etiqueta: (v) => `${es(v)}${unidad}`, periodoDe: (v) => String(v) } : null;
  switch (clave) {
    case "salida_larga": {
      const valores = L.salidaLargaSegundos[t[0] as DeporteDeLogro];
      return valores && n > 0 ? { valores, valor: n, etiqueta: horasCortas, periodoDe: (v) => `${t[0]}-${v}` } : null;
    }
    case "gran_fondo": {
      const valores = L.granFondo.map((g) => g.distanciaM / 1000);
      // «ciclismo» sin km: el peldaño de 100 km + 1.500 m, el único que había.
      return { valores, valor: n > 0 ? n : 100, etiqueta: (v) => `${es(v)} km`, periodoDe: (v) => periodoDeGranFondo(v * 1000) };
    }
    case "brick":
      return simple(L.brick);
    case "triatleta":
      return simple(L.triatleta);
    case "aniversario":
      return simple(L.aniversarioAnios, Number(periodo) === 1 ? " año" : " años");
    case "sesiones":
      return simple(L.sesiones);
    case "horario":
      return (t[0] === "alba" || t[0] === "noche") && n > 0
        ? { valores: L[t[0]], valor: n, etiqueta: es, periodoDe: (v) => `${t[0]}-${v}` }
        : null;
    case "racha_dias":
      return Number(t[0]) > 0 ? { valores: L.rachaDias, valor: Number(t[0]), etiqueta: (v) => `${v} d`, periodoDe: (v) => `${v}-${t.slice(1).join("-")}` } : null;
    case "animador":
      return (t[0] === "aplausos" || t[0] === "comentarios") && n > 0
        ? { valores: t[0] === "aplausos" ? L.aplausos : L.comentarios, valor: n, etiqueta: es, periodoDe: (v) => `${t[0]}-${v}` }
        : null;
    case "km_anio": {
      const valores = L.kmAnio[t[0] as DeporteDeLogro];
      return valores && n > 0 ? { valores, valor: n, etiqueta: (v) => `${es(v)} km`, periodoDe: (v) => `${t[0]}-${v}-${t[2] ?? ""}` } : null;
    }
    case "desnivel_mes": {
      const valores = t[0] === "carrera" || t[0] === "ciclismo" ? L.desnivelMes[t[0]] : undefined;
      return valores && n > 0 ? { valores, valor: n, etiqueta: (v) => `+${es(v)} m`, periodoDe: (v) => `${t[0]}-${v}-${t.slice(2).join("-")}` } : null;
    }
  }
}

// ---------------------------------------------------------------------------
// Próximas (la vitrina)
// ---------------------------------------------------------------------------

export interface ProximoLogro {
  clave: ClaveDeLogro;
  /** El periodo que tendrá al ganarla (para el dibujo). */
  periodo: string;
  titulo: string;
  progreso: string;
  fraccion: number;
}

/**
 * Lo que falta para los logros acumulados que se ven avanzar (sesiones,
 * brick, triatleta, kilómetros del año, animador). Solo el siguiente de cada
 * uno; lo que ya está al tope no sale.
 */
export function proximosLogros(
  logros: readonly LogroDeBase[],
  mesesPlan: readonly { mes: string; hechas: number }[],
  hoy: string,
  p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL,
): ProximoLogro[] {
  const L = p.logros;
  const out: ProximoLogro[] = [];
  const siguiente = (clave: ClaveDeLogro, periodo: (h: number) => string, actual: number, hitos: readonly number[], unidad: string) => {
    const h = hitos.find((x) => x > actual);
    if (h === undefined) return;
    const per = periodo(h);
    out.push({
      clave,
      periodo: per,
      titulo: tituloDeLogro(clave, per) ?? per,
      progreso: `${Math.floor(actual).toLocaleString("es-ES")} de ${h.toLocaleString("es-ES")}${unidad}`,
      fraccion: Math.min(1, actual / h),
    });
  };
  siguiente("sesiones", (h) => String(h), mesesPlan.reduce((s, m) => s + m.hechas, 0), L.sesiones, " sesiones");
  siguiente("brick", (h) => String(h), dias(logros, "brick").filter((d) => d <= hoy).length, L.brick, " bricks");
  siguiente("triatleta", (h) => String(h), dias(logros, "triatleta").filter((d) => d <= hoy).length, L.triatleta, " semanas");
  const anio = hoy.slice(0, 4);
  for (const d of DEPORTES) {
    const km = mesesDe(logros, `km_mes_${d}`)
      .filter((m) => m.mes.startsWith(anio))
      .reduce((s, m) => s + m.valor, 0) / 1000;
    if (km > 0) siguiente("km_anio", (h) => `${d}-${h}-${anio}`, km, L.kmAnio[d], " km");
  }
  const suma = (tipo: string) => mesesDe(logros, tipo).reduce((s, m) => s + m.valor, 0);
  siguiente("animador", (h) => `aplausos-${h}`, suma("aplausos_mes"), L.aplausos, " aplausos");
  siguiente("animador", (h) => `comentarios-${h}`, suma("comentarios_mes"), L.comentarios, " comentarios");
  return out;
}
