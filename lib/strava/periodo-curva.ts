/**
 * EL PERIODO DE LA PESTAÑA «CARGA» — qué días miran la tabla de volúmenes
 * (`volumenes.ts`) y la curva MMP de la pestaña «Carga»
 * (`app/(app)/athletes/[id]/analysis/page.tsx`), y contra qué días se
 * comparan. Nació para la curva, de ahí los nombres (`?curva=…`): se quedan
 * para no romper enlaces. Vive en la URL, así el enlace se comparte y todo se
 * pinta en el servidor.
 *
 * Periodos: 30 d · 90 d (el de siempre, por defecto) · 6 meses · 1 año ·
 * temporada actual · temporada anterior · todo · fechas (desde–hasta). La
 * temporada es la de `lib/importacion-tp/temporada.ts` (`CORTE_DE_TEMPORADA`,
 * hoy el 1-nov): no hay otra. Todos los rangos son de días enteros, ambos
 * extremos incluidos, y ninguno pasa de hoy (la temporada actual va del día
 * del corte a hoy).
 *
 * Comparación (`anteriorDelPeriodo`): la temporada en curso, con el mismo tramo
 * de la temporada pasada; el resto, con el periodo de la MISMA duración justo
 * antes (`anteriorDe`).
 * `comparar=no` la quita; en «todo» no hay anterior.
 *
 * Unas fechas que no valen no rompen la pantalla: la curva cae a 90 d y el
 * motivo viaja en `aviso` para que el formulario lo diga.
 *
 * Puro (sin BD ni Next). Lo llaman la página de análisis,
 * `components/strava/selector-periodo-curva.tsx` y `volumenes.ts`.
 */
import { temporadaDe } from "@/lib/importacion-tp/temporada";
import { daysBetween, formatDate, parseDate, shiftIso } from "@/lib/periodization/utils";

export const PRESETS_CURVA = [
  "30d",
  "90d",
  "6m",
  "1a",
  "temporada",
  "temporada-anterior",
  "todo",
  "fechas",
] as const;
export type PresetCurva = (typeof PRESETS_CURVA)[number];

export const PRESET_CURVA_POR_DEFECTO: PresetCurva = "90d";

/** Los nombres de los parámetros de la URL. */
export const PARAMS_CURVA = {
  preset: "curva",
  desde: "desde",
  hasta: "hasta",
  comparar: "comparar",
} as const;

/** Un rango de días `AAAA-MM-DD`, los dos extremos incluidos. */
export interface RangoDeDias {
  desde: string;
  hasta: string;
}

export interface PeriodoCurva {
  preset: PresetCurva;
  /** Primer día, `AAAA-MM-DD`; `null` = sin límite («todo»). */
  desde: string | null;
  /** Último día (incluido), `AAAA-MM-DD`. Nunca después de hoy. */
  hasta: string;
  /** El periodo de igual duración justo antes; `null` sin comparación o en «todo». */
  anterior: RangoDeDias | null;
  /** Lo que pidió el entrenador (en «todo» no hay con qué, pero se recuerda). */
  comparar: boolean;
  /** En «fechas», lo que vino en la URL tal cual (para volver a rellenar el formulario). */
  fechasPedidas: { desde: string; hasta: string } | null;
  /** Por qué las fechas pedidas no valen (la curva cae a 90 d). */
  aviso: string | null;
}

type ParametrosUrl = Record<string, string | string[] | undefined>;

function primero(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function esPreset(v: string | undefined): v is PresetCurva {
  return v != null && (PRESETS_CURVA as readonly string[]).includes(v);
}

/** ¿Es un día `AAAA-MM-DD` que existe? (`2026-02-30` no.) */
export function esDia(v: string | undefined): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  return formatDate(parseDate(v)) === v;
}

/** El mismo día `meses` meses antes; si ese mes no lo tiene, su último día. */
function mesesAntes(dia: string, meses: number): string {
  const anio = Number(dia.slice(0, 4));
  const mes = Number(dia.slice(5, 7)) - 1 - meses;
  const diaDelMes = Number(dia.slice(8, 10));
  const ultimoDelMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return formatDate(new Date(Date.UTC(anio, mes, Math.min(diaDelMes, ultimoDelMes), 12)));
}

/** Los días de un periodo fijo (todos menos «fechas»), visto desde `hoy`. */
export function rangoDelPreset(
  preset: Exclude<PresetCurva, "fechas">,
  hoy: string,
): { desde: string | null; hasta: string } {
  switch (preset) {
    case "30d":
      return { desde: shiftIso(hoy, -29), hasta: hoy };
    case "90d":
      return { desde: shiftIso(hoy, -89), hasta: hoy };
    case "6m":
      return { desde: shiftIso(mesesAntes(hoy, 6), 1), hasta: hoy };
    case "1a":
      return { desde: shiftIso(mesesAntes(hoy, 12), 1), hasta: hoy };
    case "temporada":
      return { desde: temporadaDe(hoy).inicio, hasta: hoy };
    case "temporada-anterior": {
      const t = temporadaDe(shiftIso(temporadaDe(hoy).inicio, -1));
      return { desde: t.inicio, hasta: t.fin };
    }
    case "todo":
      return { desde: null, hasta: hoy };
  }
}

/** El periodo de la MISMA duración (en días) que acaba justo antes de `rango`. */
export function anteriorDe(rango: RangoDeDias): RangoDeDias {
  const dias = daysBetween(parseDate(rango.desde), parseDate(rango.hasta));
  return { desde: shiftIso(rango.desde, -dias), hasta: shiftIso(rango.desde, -1) };
}

/**
 * Con qué se compara cada periodo, SIEMPRE con los mismos días. La temporada
 * en curso (del día del corte a hoy) se compara con el MISMO TRAMO de la temporada
 * pasada: los mismos días empezando un año antes, no los días justo antes
 * —que serían el final de la temporada pasada, otra fase del año—. El resto,
 * con el periodo de igual duración justo antes (`anteriorDe`).
 *
 * El rango no tiene por qué empezar el día del corte: la tabla de volúmenes
 * por semanas lo amplía al lunes (con el corte del 1-jul de 2026, el 29-jun), y
 * su anterior empieza ese mismo día de hace un año con los mismos días. Con un
 * 29 de febrero de por medio, el anterior acaba un día después del mismo día
 * de calendario: lo que manda es contar los mismos días.
 */
export function anteriorDelPeriodo(preset: PresetCurva, rango: RangoDeDias): RangoDeDias {
  if (preset === "temporada") {
    const dias = daysBetween(parseDate(rango.desde), parseDate(rango.hasta));
    const desde = mesesAntes(rango.desde, 12);
    return { desde, hasta: shiftIso(desde, dias - 1) };
  }
  return anteriorDe(rango);
}

/**
 * El primer día que se puede pedir en «Fechas» (el `min` de sus campos). Antes
 * no hay actividades que mirar, y un año absurdo (1026) llevaba las cuentas
 * del anterior a años de dos cifras y tumbaba la ficha entera.
 */
export const PRIMER_DIA_PEDIBLE = "2000-01-01";

/** Por qué unas fechas «desde–hasta» no valen, o `null` si valen. */
export function motivoFechasInvalidas(desde: string, hasta: string, hoy: string): string | null {
  if (!desde || !hasta) return "Faltan fechas.";
  if (!esDia(desde) || !esDia(hasta)) return "Fecha no válida.";
  if (desde < PRIMER_DIA_PEDIBLE) return "«Desde» es anterior a 2000.";
  if (desde > hasta) return "«Desde» va después de «hasta».";
  if (desde > hoy) return "«Desde» es posterior a hoy.";
  return null;
}

/** Lee el periodo de los parámetros de la URL. Lo que no se entienda cae a 90 d. */
export function leerPeriodoCurva(sp: ParametrosUrl, hoy: string): PeriodoCurva {
  const pedido = primero(sp[PARAMS_CURVA.preset]);
  const preset: PresetCurva = esPreset(pedido) ? pedido : PRESET_CURVA_POR_DEFECTO;
  const comparar = primero(sp[PARAMS_CURVA.comparar]) !== "no";

  let rango: { desde: string | null; hasta: string };
  let fechasPedidas: PeriodoCurva["fechasPedidas"] = null;
  let aviso: string | null = null;
  if (preset === "fechas") {
    const desde = (primero(sp[PARAMS_CURVA.desde]) ?? "").trim();
    const hasta = (primero(sp[PARAMS_CURVA.hasta]) ?? "").trim();
    fechasPedidas = { desde, hasta };
    aviso = motivoFechasInvalidas(desde, hasta, hoy);
    rango = aviso
      ? rangoDelPreset(PRESET_CURVA_POR_DEFECTO as Exclude<PresetCurva, "fechas">, hoy)
      : { desde, hasta: hasta > hoy ? hoy : hasta };
  } else {
    rango = rangoDelPreset(preset, hoy);
  }

  const anterior =
    comparar && rango.desde != null
      ? anteriorDelPeriodo(preset, { desde: rango.desde, hasta: rango.hasta })
      : null;
  return { preset, desde: rango.desde, hasta: rango.hasta, anterior, comparar, fechasPedidas, aviso };
}

/**
 * El enlace a un periodo. Lleva SIEMPRE `curva=`: la página abre la pestaña
 * «Carga» cuando lo ve, así un enlace compartido cae en la curva.
 */
export function hrefDelPeriodo(
  base: string,
  p: {
    preset: PresetCurva;
    comparar: boolean;
    desde?: string | null;
    hasta?: string | null;
    /** Otros parámetros de la pestaña que el enlace conserva (la agrupación de volúmenes, `vol`). */
    extra?: Readonly<Record<string, string>>;
  },
): string {
  const q = new URLSearchParams();
  q.set(PARAMS_CURVA.preset, p.preset);
  if (p.preset === "fechas") {
    if (p.desde) q.set(PARAMS_CURVA.desde, p.desde);
    if (p.hasta) q.set(PARAMS_CURVA.hasta, p.hasta);
  }
  if (!p.comparar) q.set(PARAMS_CURVA.comparar, "no");
  for (const [k, v] of Object.entries(p.extra ?? {})) q.set(k, v);
  return `${base}?${q.toString()}`;
}

/** ¿Viene la URL con un periodo de la curva? (La página abre entonces «Carga».) */
export function urlPideLaCurva(sp: ParametrosUrl): boolean {
  return primero(sp[PARAMS_CURVA.preset]) != null;
}

const FECHA_CORTA = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** `1 jul 2025`. */
export function fechaCorta(dia: string): string {
  return FECHA_CORTA.format(parseDate(dia));
}

/** `1 jul 2025 – 30 jun 2026`. */
export function textoDelRango(rango: RangoDeDias): string {
  return `${fechaCorta(rango.desde)} – ${fechaCorta(rango.hasta)}`;
}

/**
 * El periodo REAL que pinta la curva, para su título. En «todo» empieza en la
 * primera salida con potencia (`primera`); sin ninguna, «todo».
 */
export function textoDelPeriodo(periodo: Pick<PeriodoCurva, "desde" | "hasta">, primera: string | null): string {
  const desde = periodo.desde ?? primera;
  if (!desde) return "todo";
  return textoDelRango({ desde, hasta: periodo.hasta });
}

/** Los botones del selector, en orden: el texto corto y el nombre entero. */
export function opcionesDelSelector(hoy: string): Array<{ preset: PresetCurva; corta: string; larga: string }> {
  const actual = temporadaDe(hoy);
  const anterior = temporadaDe(shiftIso(actual.inicio, -1));
  return [
    { preset: "30d", corta: "30 d", larga: "Últimos 30 días" },
    { preset: "90d", corta: "90 d", larga: "Últimos 90 días" },
    { preset: "6m", corta: "6 m", larga: "Últimos 6 meses" },
    { preset: "1a", corta: "1 año", larga: "Último año" },
    { preset: "temporada", corta: `Temp. ${actual.etiqueta}`, larga: `Temporada actual (${actual.etiqueta})` },
    {
      preset: "temporada-anterior",
      corta: `Temp. ${anterior.etiqueta}`,
      larga: `Temporada anterior (${anterior.etiqueta})`,
    },
    { preset: "todo", corta: "Todo", larga: "Todo el histórico" },
    { preset: "fechas", corta: "Fechas", larga: "Elegir fechas" },
  ];
}
