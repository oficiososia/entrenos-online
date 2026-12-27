/**
 * CÓMO VA la importación de intervals.icu de cada atleta y CUÁNDO se avisa al
 * entrenador. Puro: los datos los lee `estado-de-la-traida-queries.ts`; lo
 * pintan el aviso de Inicio (`components/intervals/aviso-de-importacion.tsx`),
 * el número junto a «Ajustes» en el menú y la lista de Ajustes › Integraciones
 * (`components/intervals/estado-de-la-importacion.tsx`).
 *
 * SE AVISA cuando seguro que algo no va:
 *  · `sin_permiso` y `rechazado`: no puede funcionar. En el acto.
 *  · `fallo`: tiene permiso y no se ha podido importar en `DIAS_DE_FALLO` días
 *    seguidos (intervals.icu caído, la base o el propio cron parado). Una noche
 *    mala no avisa: el cron mira 7 días atrás y la siguiente lo recupera.
 *  · `no_llega`: se puede importar, y hay prueba de que HA ENTRENADO y no llega:
 *    días que el atleta marcó como hechos (o subió su .FIT a mano) sin ninguna
 *    actividad de intervals.icu.
 *
 * NO SE AVISA por llevar días sin actividades, por muchos que sean: descansar,
 * estar de vacaciones o no tener plan se ven igual que un reloj desenchufado, y
 * un aviso falso enseña a no leerlos. Eso es la línea callada (`callado`) de la
 * lista, y solo cuando pasa de lo que ESE atleta suele parar.
 *
 * El listón de `no_llega` es la costumbre del atleta: hay quien nada o va al
 * gimnasio sin reloj y lo marca a mano. Hacen falta `DIAS_ENTRENADOS_SIN_LLEGAR`
 * días, y MÁS de los que suele encadenar así entre dos actividades. Los dos
 * últimos días no cuentan (el reloj puede no haber sincronizado), ni nada de
 * antes de que la conexión funcionara: por eso una conexión nueva no avisa.
 */

import type { ResultadoDeTraida } from "@/lib/intervals/resultado-de-la-traida";
import { formatShortDate, hoyEnMadrid, parseDate, shiftIso } from "@/lib/periodization/utils";

/** Días seguidos sin poder importar para avisar. */
export const DIAS_DE_FALLO = 3;
/** Días entrenados sin que llegue nada para avisar, como poco. */
export const DIAS_ENTRENADOS_SIN_LLEGAR = 2;
/** Lo de ayer y hoy aún puede estar por sincronizar. */
export const DIAS_DE_MARGEN = 2;
/** Días sin actividades para decirlo en la lista (callado), como poco. */
export const DIAS_CALLADO = 7;
/** Hasta dónde se mira la costumbre del atleta. */
export const DIAS_DE_COSTUMBRE = 90;
/** Lo que dura «Ocultar 7 días». Es también lo que el cron mira hacia atrás: pasados, se empiezan a perder días. */
export const DIAS_OCULTO = 7;

/** Lo que apuntó la última importación (`private.icu_traida_estado`). */
export interface UltimaImportacion {
  resultado: ResultadoDeTraida;
  comprobadoEn: string;
  desde: string;
  funcionaDesde: string | null;
  ultimaOkEn: string | null;
}

export interface AtletaConectado {
  athleteId: string;
  nombre: string;
  tienePermiso: boolean;
  /** `null` = nunca se ha importado con esto puesto, o la migración no está. */
  ultima: UltimaImportacion | null;
  /** Día (`YYYY-MM-DD`) de su última actividad DE intervals.icu. */
  ultimaActividad: string | null;
  /** Días con actividad de intervals.icu, de los últimos `DIAS_DE_COSTUMBRE`. Solo se leen si lleva días callado. */
  diasConActividad?: readonly string[];
  /** Días que dio por hechos él (marcados o con su .FIT a mano), de los mismos. */
  diasEntrenadosAMano?: readonly string[];
}

export type Situacion =
  | "sin_permiso"
  | "rechazado"
  | "fallo"
  | "no_llega"
  | "reintento"
  | "sin_comprobar"
  | "esperando"
  | "callado"
  | "al_dia";

/** Las que se le dicen al entrenador sin que pregunte. */
const AVISAN: ReadonlySet<Situacion> = new Set(["sin_permiso", "rechazado", "fallo", "no_llega"]);

export interface EstadoDelAtleta {
  athleteId: string;
  nombre: string;
  situacion: Situacion;
  /** Desde qué día está así, si se sabe. */
  desde: string | null;
  ultimaActividad: string | null;
}

const diaDe = (instante: string): string => hoyEnMadrid(new Date(instante));
const diasEntre = (a: string, b: string): number => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);
const elMasReciente = (...dias: Array<string | null>): string | null =>
  dias.reduce<string | null>((m, d) => (d && (!m || d > m) ? d : m), null);

/** El hueco más largo entre dos días con actividad: lo que suele parar. `null` con menos de 4 días. */
export function huecoHabitual(diasConActividad: readonly string[]): number | null {
  const dias = [...new Set(diasConActividad)].sort();
  if (dias.length < 4) return null;
  let max = 0;
  for (let i = 1; i < dias.length; i++) max = Math.max(max, diasEntre(dias[i - 1]!, dias[i]!));
  return max;
}

/** Los días que suele encadenar entrenando a mano entre dos actividades. */
export function rachaHabitualAMano(diasConActividad: readonly string[], aMano: readonly string[]): number {
  const con = [...new Set(diasConActividad)].sort();
  const sueltos = [...new Set(aMano)].filter((d) => !con.includes(d));
  let max = 0;
  for (let i = 1; i < con.length; i++) {
    max = Math.max(max, sueltos.filter((d) => d > con[i - 1]! && d < con[i]!).length);
  }
  return max;
}

export function estadoDelAtleta(a: AtletaConectado, hoy: string): EstadoDelAtleta {
  const base = { athleteId: a.athleteId, nombre: a.nombre, ultimaActividad: a.ultimaActividad };
  const es = (situacion: Situacion, desde: string | null = null): EstadoDelAtleta => ({ ...base, situacion, desde });

  if (!a.tienePermiso) return es("sin_permiso");
  if (!a.ultima) return es("sin_comprobar");
  if (a.ultima.resultado === "sin_permiso") {
    // Acaba de conectar: lo apuntado es de cuando no tenía permiso. Si es de hace días, el cron está parado.
    const comprobado = diaDe(a.ultima.comprobadoEn);
    return diasEntre(comprobado, hoy) >= DIAS_DE_FALLO ? es("fallo", comprobado) : es("sin_comprobar");
  }
  if (a.ultima.resultado === "permiso_rechazado") return es("rechazado", diaDe(a.ultima.desde));

  // Sin `funcionaDesde`, este permiso aún no ha funcionado nunca: el último éxito era del anterior.
  const bien = diaDe(a.ultima.funcionaDesde && a.ultima.ultimaOkEn ? a.ultima.ultimaOkEn : a.ultima.desde);
  if (diasEntre(bien, hoy) >= DIAS_DE_FALLO) return es("fallo", bien);

  const con = a.diasConActividad ?? [];
  const aMano = a.diasEntrenadosAMano ?? [];
  const desdeCuando = elMasReciente(a.ultimaActividad, a.ultima.funcionaDesde ? diaDe(a.ultima.funcionaDesde) : hoy)!;
  const limite = shiftIso(hoy, -DIAS_DE_MARGEN);
  const sinLlegar = new Set(aMano.filter((d) => d > desdeCuando && d <= limite)).size;
  if (sinLlegar >= DIAS_ENTRENADOS_SIN_LLEGAR && sinLlegar > rachaHabitualAMano(con, aMano)) return es("no_llega", desdeCuando);

  if (a.ultima.resultado === "error_proveedor" || a.ultima.resultado === "error_nexo") return es("reintento");
  if (!a.ultimaActividad) return es("esperando");
  if (diasEntre(a.ultimaActividad, hoy) > Math.max(DIAS_CALLADO, huecoHabitual(con) ?? 0)) return es("callado", a.ultimaActividad);
  return es("al_dia");
}

/** ¿Hay que mirar su costumbre? Solo si lleva callado más que el margen: casi nunca. */
export function hayQueMirarSuCostumbre(a: Pick<AtletaConectado, "tienePermiso" | "ultima" | "ultimaActividad">, hoy: string): boolean {
  if (!a.tienePermiso || !a.ultima?.funcionaDesde) return false;
  return !a.ultimaActividad || diasEntre(a.ultimaActividad, hoy) > DIAS_DE_MARGEN;
}

/* --------------------------------------------------------------- El aviso */

const NOMBRES_A_LA_VISTA = 6;

/** «Ana», «Ana y Luis», «Ana, Luis y Marta»; de más de seis, «… y 4 más». */
export function listaDeNombres(nombres: readonly string[]): string {
  const vistos = nombres.length > NOMBRES_A_LA_VISTA ? nombres.slice(0, NOMBRES_A_LA_VISTA) : [...nombres];
  const resto = nombres.length - vistos.length;
  if (resto > 0) return `${vistos.join(", ")} y ${resto} más`;
  if (vistos.length <= 1) return vistos[0] ?? "";
  return `${vistos.slice(0, -1).join(", ")} y ${vistos.at(-1)}`;
}

export interface LineaDelAviso {
  clave: "registro" | "sin_permiso" | "rechazado" | "no_llega" | "fallo";
  nombres: string;
  texto: string;
}

export interface AvisoDeImportacion {
  titulo: string;
  lineas: LineaDelAviso[];
  atletas: number;
  /** Una por atleta y motivo: lo que se guarda al ocultarlo (`sinLoOculto`). */
  claves: string[];
}

/** Qué se le dice de cada grupo. En plural si son varios. */
function textoDe(clave: LineaDelAviso["clave"], varios: boolean, desde: string | null, administraNexo: boolean): string {
  const dia = desde ? formatShortDate(desde) : null;
  switch (clave) {
    case "registro":
      // Registrar Nexo es cosa de quien la administra; a los demás entrenadores, lo que sí pueden hacer.
      return `aún no ${varios ? "pueden" : "puede"} conectar intervals.icu${administraNexo ? ", falta registrar Nexo allí" : ""}. Mientras tanto, ${varios ? "pueden subir sus .FIT" : "puede subir su .FIT"} desde su app: Actividades → Subir actividad.`;
    case "sin_permiso":
      return `${varios ? "tienen" : "tiene"} que dar permiso. En su app: Integraciones → «Conectar intervals.icu».`;
    case "rechazado":
      // Con un permiso guardado, su app da el paso por hecho: primero hay que quitarlo.
      return `intervals.icu ya no acepta su permiso. En su app: Integraciones → «⋯» → Desconectar, y luego «Conectar intervals.icu».`;
    case "no_llega":
      return `${varios ? "han hecho entrenos y no llegan sus actividades" : `ha hecho entrenos y no llega ninguna actividad${dia ? ` desde el ${dia}` : ""}`}. ${varios ? "Que miren" : "Que mire"} en intervals.icu si su reloj sigue conectado.`;
    case "fallo":
      return `no se ha podido importar${dia ? ` desde el ${dia}` : ""}. Se reintenta cada noche; si mañana sigue igual, avisa a quien administra Nexo.`;
  }
}

/** La inicial del motivo en su clave. Ojo: van en una cookie, sin puntos ni comas. */
const INICIAL: Record<LineaDelAviso["clave"], string> = { registro: "g", sin_permiso: "p", rechazado: "r", no_llega: "n", fallo: "f" };

/**
 * UN aviso para todos sus atletas, o `null` si no hay nada que decir.
 * `registroHecho`: ¿está Nexo dada de alta en intervals.icu? Si no, no se le
 * pide a nadie que pulse un botón que no existe. `administraNexo`: solo al super
 * admin se le dice que falta ese registro.
 */
export function avisoDeImportacion(
  estados: readonly EstadoDelAtleta[],
  registroHecho: boolean,
  administraNexo = false,
): AvisoDeImportacion | null {
  const malos = estados.filter((e) => AVISAN.has(e.situacion));
  if (malos.length === 0) return null;

  const grupoDe = (e: EstadoDelAtleta): LineaDelAviso["clave"] =>
    e.situacion === "sin_permiso" ? (registroHecho ? "sin_permiso" : "registro") : (e.situacion as "rechazado" | "fallo" | "no_llega");

  const lineas: LineaDelAviso[] = [];
  for (const clave of ["registro", "sin_permiso", "rechazado", "no_llega", "fallo"] as const) {
    const suyos = malos.filter((e) => grupoDe(e) === clave);
    if (suyos.length === 0) continue;
    const desde = suyos.reduce<string | null>((m, e) => (e.desde && (!m || e.desde < m) ? e.desde : m), null);
    lineas.push({ clave, nombres: listaDeNombres(suyos.map((e) => e.nombre)), texto: textoDe(clave, suyos.length > 1, desde, administraNexo) });
  }

  return {
    titulo: malos.length === 1 ? `No entran las actividades de ${malos[0]!.nombre}` : `No entran las actividades de ${malos.length} atletas`,
    lineas,
    atletas: malos.length,
    // Con su fecha: si se arregla y vuelve a pasar, es otra vez y se avisa.
    claves: malos.map((e) => `${INICIAL[grupoDe(e)]}${e.athleteId.slice(0, 8)}${e.desde ? e.desde.replaceAll("-", "") : ""}`),
  };
}

/* ------------------------------------------------------ «Ocultar 7 días» */

/** La cookie de lo ocultado. Dura `DIAS_OCULTO`: al caducar, el aviso vuelve si sigue igual. */
export const COOKIE_AVISO_OCULTO = "nexo-aviso-importacion";

const CLAVE_VALIDA = /^[gprnf][0-9a-f]{8}(\d{8})?$/;
/** Con esto la cookie no pasa de 3 KB. */
const CLAVES_MAXIMAS = 160;

export function valorDeLoOculto(userId: string, claves: readonly string[]): string {
  return [userId.slice(0, 8), ...claves.filter((c) => CLAVE_VALIDA.test(c)).slice(0, CLAVES_MAXIMAS)].join(".");
}

/**
 * El aviso, o `null` si el entrenador ya lo ocultó. Vuelve en cuanto hay ALGO
 * que no vio (otro atleta, otro motivo, o que ya se pueda conectar); que se
 * arregle uno de los ocultos no lo trae de vuelta.
 */
export function sinLoOculto(aviso: AvisoDeImportacion | null, cookie: string | undefined, userId: string): AvisoDeImportacion | null {
  if (!aviso || !cookie) return aviso;
  const [de, ...vistas] = cookie.split(".");
  if (de !== userId.slice(0, 8)) return aviso;
  return aviso.claves.every((c) => vistas.includes(c)) ? null : aviso;
}

/* --------------------------------------------------------------- La lista */

export interface FilaDeEstado {
  etiqueta: string;
  tono: "exito" | "aviso" | "error" | "neutro";
  detalle: string;
}

/** Lo que dice la lista de Ajustes › Integraciones de cada atleta. */
export function filaDeEstado(e: EstadoDelAtleta, registroHecho: boolean, hoy: string): FilaDeEstado {
  const ultima = e.ultimaActividad ? `Última actividad: ${formatShortDate(e.ultimaActividad)}` : "Sin actividades todavía";
  switch (e.situacion) {
    case "sin_permiso":
      return { etiqueta: "Sin permiso", tono: "aviso", detalle: `${ultima}. ${registroHecho ? "Falta que conecte intervals.icu en su app." : "Aún no se puede conectar."}` };
    case "rechazado":
      return { etiqueta: "Permiso rechazado", tono: "error", detalle: `${ultima}. Tiene que volver a conectar intervals.icu en su app.` };
    case "fallo":
      return { etiqueta: "No se puede importar", tono: "error", detalle: `${ultima}. Falla desde el ${formatShortDate(e.desde!)}.` };
    case "no_llega":
      return { etiqueta: "No llega nada", tono: "aviso", detalle: `${ultima}. Ha hecho entrenos después: que mire si su reloj sigue conectado.` };
    case "reintento":
      return { etiqueta: "Se reintenta", tono: "neutro", detalle: `${ultima}. La última importación falló; se repite esta noche.` };
    case "sin_comprobar":
      return { etiqueta: "Conectado", tono: "neutro", detalle: `${ultima}. Se comprueba esta noche.` };
    case "esperando":
      return { etiqueta: "Conectado", tono: "neutro", detalle: `${ultima}.` };
    case "callado":
      return { etiqueta: "Sin novedades", tono: "neutro", detalle: `${ultima}, hace ${diasEntre(e.ultimaActividad!, hoy)} días. Puede estar descansando.` };
    case "al_dia":
      return { etiqueta: "Al día", tono: "exito", detalle: `${ultima}.` };
  }
}

const ORDEN: Record<Situacion, number> = { rechazado: 0, sin_permiso: 1, fallo: 2, no_llega: 3, reintento: 4, callado: 5, sin_comprobar: 6, esperando: 7, al_dia: 8 };

/** Lo que pide algo, arriba; luego por nombre. */
export function ordenarEstados(estados: readonly EstadoDelAtleta[]): EstadoDelAtleta[] {
  return [...estados].sort((a, b) => ORDEN[a.situacion] - ORDEN[b.situacion] || a.nombre.localeCompare(b.nombre, "es"));
}
