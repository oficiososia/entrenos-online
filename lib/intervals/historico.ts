/**
 * historico.ts — las cuentas PURAS de la traída del HISTÓRICO de intervals.icu
 * (`scripts/traer-historico-icu.ts`): hacia atrás, por ventanas, reanudable.
 *
 * Por qué (20-dic-2026, «que todos los GPX se estén cargando»): la traída de
 * siempre mira 7 días (cron) o 90 (botón «Traer», tope 400) desde HOY, así que
 * lo anterior a la primera traída de cada atleta nunca entra en Nexo: ni la
 * actividad ni, por tanto, su recorrido en «Mis rutas». Todo lo que SÍ entró
 * con GPS tiene su traza (comprobado en la base el 20-dic).
 *
 * El histórico se recorre desde la actividad más antigua que ya hay hacia
 * atrás, una ventana cada vez (su API devuelve la lista entera, sin paginar:
 * ventanas cortas = respuestas ligeras), y se para tras varias ventanas
 * seguidas vacías o en la fecha que se pida. El estado (por dónde va cada
 * atleta y qué ha creado) se guarda en un JSON tras cada ventana: si se corta,
 * se relanza con el mismo `--estado` y sigue donde iba.
 */

export const VENTANA_DIAS = 30;
/** Ventanas vacías seguidas que dan por acabado el histórico de un atleta (~1 año sin nada). */
export const VACIAS_PARA_PARAR = 12;
/** Nunca más atrás de esto (intervals.icu no existía). */
export const SUELO = "2010-01-01";

export interface EstadoDelAtleta {
  /** Primer día (YYYY-MM-DD) YA recorrido: la siguiente ventana acaba el día antes. */
  frontera: string;
  vaciasSeguidas: number;
  acabado: boolean;
  /** Ids de intervals.icu que esta traída CREÓ en Nexo (lo que deshace `--deshacer`). */
  creadas: string[];
  cuentas: CuentasDelAtleta;
}

export interface CuentasDelAtleta {
  ventanas: number;
  recibidas: number;
  deStrava: number;
  yaEstaban: number;
  nuevas: number;
  nuevasAlAireLibre: number;
  conTraza: number;
  sinStreams: number;
}

export interface EstadoDelHistorico {
  version: 1;
  /** Si el estado es de una pasada en seco (no ha escrito nada: no hay qué deshacer). */
  enSeco: boolean;
  atletas: Record<string, EstadoDelAtleta>;
}

export const cuentasVacias = (): CuentasDelAtleta => ({
  ventanas: 0,
  recibidas: 0,
  deStrava: 0,
  yaEstaban: 0,
  nuevas: 0,
  nuevasAlAireLibre: 0,
  conTraza: 0,
  sinStreams: 0,
});

const DIA_MS = 86_400_000;
const esDia = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(`${s}T00:00:00Z`));
const sumarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

/** El estado de un atleta al empezar: su frontera es el día de su actividad más antigua (o mañana, si no tiene ninguna). */
export function estadoInicial(masAntigua: string | null, hoy: Date): EstadoDelAtleta {
  const frontera = masAntigua && esDia(masAntigua.slice(0, 10)) ? masAntigua.slice(0, 10) : sumarDias(hoy.toISOString().slice(0, 10), 1);
  return { frontera, vaciasSeguidas: 0, acabado: false, creadas: [], cuentas: cuentasVacias() };
}

/**
 * La siguiente ventana `[oldest, newest]` hacia atrás (ambos días incluidos), o
 * `null` si el atleta ya está acabado o se ha llegado al tope (`hasta` o el suelo).
 */
export function siguienteVentana(e: EstadoDelAtleta, opciones: { dias?: number; hasta?: string | null } = {}): { oldest: string; newest: string } | null {
  if (e.acabado) return null;
  const dias = Math.min(Math.max(Math.round(opciones.dias ?? VENTANA_DIAS), 1), 400);
  const tope = opciones.hasta && esDia(opciones.hasta) && opciones.hasta > SUELO ? opciones.hasta : SUELO;
  const newest = sumarDias(e.frontera, -1);
  if (newest < tope) return null;
  const oldest = sumarDias(e.frontera, -dias);
  return { oldest: oldest < tope ? tope : oldest, newest };
}

/** El estado tras recorrer una ventana con `recibidas` actividades (cualquiera, de Strava incluidas). */
export function trasLaVentana(
  e: EstadoDelAtleta,
  ventana: { oldest: string },
  recibidas: number,
  opciones: { vaciasParaParar?: number } = {},
): EstadoDelAtleta {
  const vaciasSeguidas = recibidas > 0 ? 0 : e.vaciasSeguidas + 1;
  return {
    ...e,
    frontera: ventana.oldest,
    vaciasSeguidas,
    acabado: vaciasSeguidas >= (opciones.vaciasParaParar ?? VACIAS_PARA_PARAR),
    cuentas: { ...e.cuentas, ventanas: e.cuentas.ventanas + 1, recibidas: e.cuentas.recibidas + recibidas },
  };
}

/** Lee un estado guardado; lo que no se entienda, `null` (se empieza de cero). */
export function leerEstado(texto: string): EstadoDelHistorico | null {
  try {
    const e = JSON.parse(texto) as Partial<EstadoDelHistorico>;
    if (e?.version !== 1 || typeof e.atletas !== "object" || e.atletas === null) return null;
    for (const a of Object.values(e.atletas)) {
      if (!a || !esDia(a.frontera) || !Array.isArray(a.creadas)) return null;
      a.cuentas = { ...cuentasVacias(), ...(a.cuentas ?? {}) };
    }
    return { version: 1, enSeco: e.enSeco === true, atletas: e.atletas as Record<string, EstadoDelAtleta> };
  } catch {
    return null;
  }
}
