/**
 * LA PASADA EN SECO DE LOS FICHEROS DE ENTRENO (.FIT) — paso 3 del importador:
 * de cada atleta, cuántos de sus ficheros casan con una sesión de
 * TrainingPeaks, cuántos traen potencia y se guardarán (su MMP, para la curva
 * de potencia), cuántos ya estaban, de cuántas sesiones la curva ya tiene la
 * potencia por intervals.icu y cuántos no casan con nada. Sin
 * escribir nada.
 *
 * Lo llama la pantalla de importación. Puro: recibe los ficheros ya leídos
 * (`fichero-de-entreno.ts`), los CSV del mismo atleta (sus sesiones NUEVAS
 * también son candidatas: se guardan antes que la potencia) y lo que el atleta
 * ya tiene (`cruce-core.ts`: sus sesiones de TrainingPeaks guardadas, con o sin
 * potencia, y sus sesiones vivas).
 *
 * ## Las mismas reglas que el servidor
 *
 *   · Casar: `casarEntrenos` (que es `emparejarTp`), contra las sesiones
 *     guardadas MÁS las nuevas de los CSV, sin repetir (por huella). Es lo que
 *     casará `guardarEntrenos` en el servidor contra la base, cuando las
 *     nuevas ya estén guardadas.
 *   · Un mismo fichero en dos ZIP (una copia «(1)», dos descargas que se
 *     solapan) es UNO: mismo comienzo y misma duración.
 *   · «Ya con potencia por intervals.icu»: la sesión se funde con una
 *     viva que trae vatios de potenciómetro (`emparejarTp` con las vivas,
 *     como el cruce). Su MMP se guarda IGUAL —si mañana se borra lo de Strava
 *     (su licencia lo exige al desconectar), la curva no pierde esa salida—,
 *     pero la curva usa los streams mientras estén (`curva-de-potencia.ts`).
 */

import { columnasDeActividad } from "./actividad-de-fila";
import { casarEntrenos, type SesionACasar } from "./casar-entrenos";
import { grupoDeViva, type VivaDelRango } from "./cruce";
import type { EntrenoLeido } from "./fichero-de-entreno";
import type { EntrenoConDetalle, EntrenoConTraza } from "./entrenos";
import type { FilaTp } from "./filas";
import { unirFicheros } from "./huella";
import { emparejarTp } from "@/lib/actividades/fusion";
import type { RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import type { MmpGuardada } from "@/lib/actividades/mmp-guardada";

/** Una sesión de TrainingPeaks ya GUARDADA, como la devuelve el cruce. */
export interface SesionGuardada extends SesionACasar {
  /** Su huella (la misma que calcula la pantalla para las filas del CSV). */
  huella: string;
  /** Ya tiene su MMP guardada (de una importación anterior). */
  conPotencia: boolean;
  /**
   * Lo que su fila guardada tiene (solo si `conPotencia`): sirve para anticipar
   * qué completará o corregirá un ZIP vuelto a dar (`completaLaFila`). Ausente
   * = no se sabe (la columna aún no existe): nada que completar.
   */
  /** Su NP guardada; `null` = vacía. */
  npGuardada?: number | null;
  ritmoVacio?: boolean;
  /** Su ritmo guardado (metros → segundos); `null` = sin ritmo. */
  ritmoGuardado?: RitmoGuardado | null;
  /** Su MMP guardada; `null` = fila sin MMP (solo ritmo). */
  mmpGuardada?: MmpGuardada | null;
  /** Ya tiene su recorrido (la traza resumida) guardado. Ausente = no se ha mirado. */
  conTraza?: boolean;
}

/**
 * ¿El ritmo recalculado del fichero CORRIGE el guardado? Sí si difiere en
 * algo: una distancia de más o de menos, o un tiempo distinto. El ritmo no lo
 * escribe nadie: sale ENTERO del fichero con `mejoresDeVelocidad`, así que la
 * misma cuenta sobre el mismo fichero da lo mismo, y un guardado distinto es de
 * una cuenta vieja. Los de antes del 25-oct (la «grabación inteligente» del
 * reloj) se quedaban cortos en distancia —una carrera de 19 km llegaba a 5 km—
 * y, en las MISMAS distancias, medían otro tramo (un 800 m de 2:30 que era de
 * 2:04): mirar solo si faltan distancias dejaba esos tiempos malos. Sin
 * guardado, nada que corregir (lo vacío lo rellena `ritmoVacio`). Pura; la
 * usan esta pasada y el servidor (`completarLoQueFalta`, `entrenos-core.ts`).
 */
export function ritmoQueCorrige(guardado: RitmoGuardado | null | undefined, nuevo: RitmoGuardado | null | undefined): boolean {
  if (!guardado || !nuevo) return false;
  const claves = Object.keys(nuevo);
  if (Object.keys(guardado).length !== claves.length) return true;
  return claves.some((k) => guardado[k] !== nuevo[k]);
}

/**
 * ¿La MMP recalculada del fichero CORRIGE la guardada? Devuelve la que hay que
 * escribir (la del fichero, ENTERA) o `null` si no hay nada que cambiar. Misma
 * regla que el ritmo (`ritmoQueCorrige`): la MMP no la escribe nadie, sale
 * entera del fichero con `mmpDeVatios`, así que una guardada distinta es de una
 * cuenta vieja — las de antes del 26-oct contaban cada muestra de la
 * «grabación inteligente» como 1 s (los «5 min» eran ~25 min y la hora no
 * salía), y las de antes del 20-oct acababan en 1 h. Sin guardada (fila solo
 * con ritmo), la del fichero entera. Pura; la usan esta pasada y el servidor
 * (`completarLoQueFalta`, `entrenos-core.ts`).
 */
export function mmpQueCorrige(guardada: MmpGuardada | null | undefined, nueva: MmpGuardada | null | undefined): MmpGuardada | null {
  if (!nueva || Object.keys(nueva).length === 0 || guardada === undefined) return null;
  if (!guardada) return nueva;
  const claves = Object.keys(nueva);
  if (Object.keys(guardada).length !== claves.length) return nueva;
  return claves.some((k) => guardada[k] !== nueva[k]) ? nueva : null;
}

/**
 * ¿La NP del fichero corrige la guardada? Sí si es válida y la guardada está
 * vacía o es otra (la misma razón que `mmpQueCorrige`: la NP sale del mismo
 * fichero con `potenciaNormalizada`). `guardada` ausente = no se sabe.
 */
export function npQueCorrige(guardada: number | null | undefined, nueva: unknown): boolean {
  const np = npValida(nueva);
  return guardada !== undefined && np != null && guardada !== np;
}

/** La NP que llega, si es un número razonable (el CHECK de la columna); si no, ninguna. */
export function npValida(np: unknown): number | null {
  return typeof np === "number" && Number.isInteger(np) && np > 0 && np < 2000 ? np : null;
}

/**
 * ¿Le AÑADE o CORRIGE algo el fichero a la fila ya guardada? La misma regla con
 * que el servidor completa (`completarLoQueFalta`): el ritmo donde está vacío o
 * era de una cuenta vieja (`ritmoQueCorrige`), y la MMP y la NP donde faltan o
 * difieren de lo que sale del fichero (`mmpQueCorrige`, `npQueCorrige`).
 */
export function completaLaFila(
  s: Pick<SesionGuardada, "npGuardada" | "ritmoVacio" | "mmpGuardada" | "ritmoGuardado">,
  e: Pick<EntrenoLeido, "mmp" | "np" | "ritmo">,
): boolean {
  if (e.mmp && npQueCorrige(s.npGuardada, e.np)) return true;
  if (e.ritmo && s.ritmoVacio) return true;
  if (ritmoQueCorrige(s.ritmoGuardado, e.ritmo)) return true;
  return mmpQueCorrige(s.mmpGuardada, e.mmp) != null;
}

/** Lo que se sabe de un atleta (del cruce). Para uno que aún no existe: nada guardado ni vivo. */
export interface DatosDeEntrenos {
  guardadas: readonly SesionGuardada[];
  vivas: readonly VivaDelRango[];
}

/** Un fichero con sus entrenos ya leídos y su atleta. */
export interface FicheroConEntrenos {
  atletaRef: string | null;
  entrenos: readonly EntrenoLeido[];
}

/** Un fichero de CSV del mismo atleta: sus sesiones hechas nuevas también son candidatas. */
export interface FicheroCsvDelAtleta {
  nombre: string;
  atletaRef: string | null;
  filas: readonly FilaTp[];
}

export interface EntrenosDeAtleta {
  /** Ficheros de entreno distintos (sin las copias). */
  ficheros: number;
  /** Copias del mismo fichero en otro ZIP (mismo comienzo y duración): se descartan. */
  repetidos: number;
  /** Casan con una sesión de TrainingPeaks. */
  casan: number;
  /** De los que casan, los que traen potencia (o, una carrera, su ritmo) y se guardarán. */
  aGuardar: number;
  /** De esos, los de sesiones que ya tienen la potencia por intervals.icu. */
  conPotenciaViva: number;
  /** De los que casan, los de una sesión que ya tenía su potencia guardada y no necesita nada de ellos. */
  yaEstaban: number;
  /** De los que casan, los de una sesión con potencia guardada a la que el fichero le COMPLETA o CORRIGE algo (NP, ritmo o MMP). */
  aCompletar: number;
  /** De los que casan, los que no traen potencia ni ritmo (nado, bici sin potenciómetro, carrera sin velocidad). */
  sinPotencia: number;
  /** No casan con ninguna sesión (otro día, otro deporte, otra duración, o la sesión no se importó). */
  sinCasar: number;
}

/**
 * A cuántas sesiones se les guardará la potencia, sumando atletas (uno que aún
 * se comprueba, `null`, no suma: con él el botón está apagado). UNA cuenta: la
 * del botón («Importar la potencia de N sesiones») y la del resumen que queda
 * apuntado en la importación (`resumen.ts`).
 */
export function potenciasQueEntran(entrenos: Iterable<EntrenosDeAtleta | null>): number {
  let n = 0;
  for (const e of entrenos) n += e?.aGuardar ?? 0;
  return n;
}

/**
 * A cuántas sesiones ya guardadas se les completará algo, sumando atletas. Es la
 * cifra de «se completarán N» de la pasada y del resumen.
 */
export function potenciasQueSeCompletan(entrenos: Iterable<EntrenosDeAtleta | null>): number {
  let n = 0;
  for (const e of entrenos) n += e?.aCompletar ?? 0;
  return n;
}

/** Lo que viaja al servidor de cada fichero: lo que casa y su MMP. */
export interface EntrenoAEnviar {
  dia: string;
  deporte: string | null;
  duracionS: number | null;
  mmp: EntrenoLeido["mmp"];
  /** Su potencia normalizada (W), para el TSS de bici; `null`/ausente = sin vatios. */
  np?: number | null;
  /** Si es carrera, su mejor tiempo por distancia (metros → segundos); `null`/ausente = no es carrera o sin velocidad. */
  ritmo?: EntrenoLeido["ritmo"];
}

/** Los entrenos de un atleta sin las copias (mismo comienzo y duración), en el orden en que llegaron. */
export function entrenosUnicos(ficheros: readonly FicheroConEntrenos[], atletaRef: string): { unicos: EntrenoLeido[]; repetidos: number } {
  const vistos = new Set<string>();
  const unicos: EntrenoLeido[] = [];
  let repetidos = 0;
  for (const f of ficheros) {
    if (f.atletaRef !== atletaRef) continue;
    for (const e of f.entrenos) {
      const clave = `${e.inicioMs}|${e.duracionS ?? ""}`;
      if (vistos.has(clave)) {
        repetidos++;
        continue;
      }
      vistos.add(clave);
      unicos.push(e);
    }
  }
  return { unicos, repetidos };
}

/** Lo que se manda al servidor de un atleta: TODOS sus entrenos distintos (el casado es uno a uno). */
export function entrenosAEnviar(ficheros: readonly FicheroConEntrenos[], atletaRef: string): EntrenoAEnviar[] {
  return entrenosUnicos(ficheros, atletaRef).unicos.map(({ dia, deporte, duracionS, mmp, np, ritmo }) => ({
    dia,
    deporte,
    duracionS,
    mmp,
    np: np ?? null,
    ritmo: ritmo ?? null,
  }));
}

/**
 * Lo que viaja para el DETALLE (mapa, parciales…; `detalles-core.ts`): TODOS
 * los ficheros del atleta, en el mismo orden y sin las copias, con su detalle o
 * `null` (uno sin detalle también ocupa su sesión al casar).
 */
export function entrenosConDetalleAEnviar(ficheros: readonly FicheroConEntrenos[], atletaRef: string): EntrenoConDetalle[] {
  return entrenosUnicos(ficheros, atletaRef).unicos.map(({ dia, deporte, duracionS, detalle }) => ({
    dia,
    deporte,
    duracionS,
    detalle: detalle ?? null,
  }));
}

/**
 * Lo que viaja para los RECORRIDOS (`trazas-core.ts`): TODOS los ficheros del
 * atleta, en el mismo orden y sin las copias, con su comienzo y su traza o
 * `null` (uno sin traza también ocupa su sesión al casar).
 */
export function entrenosConTrazaAEnviar(ficheros: readonly FicheroConEntrenos[], atletaRef: string): EntrenoConTraza[] {
  return entrenosUnicos(ficheros, atletaRef).unicos.map(({ dia, deporte, duracionS, inicioMs, traza }) => ({
    dia,
    deporte,
    duracionS,
    inicioMs,
    traza: traza ?? null,
  }));
}

/** Las sesiones hechas de los CSV del atleta, sin repetir, con la forma que casa (id = huella). */
function sesionesDeLosCsv(csv: readonly FicheroCsvDelAtleta[], atletaRef: string): SesionACasar[] {
  const suyos = csv.filter((f) => f.atletaRef === atletaRef);
  if (suyos.length === 0) return [];
  const out: SesionACasar[] = [];
  for (const { fila, huella } of unirFicheros(atletaRef, suyos.map((f) => ({ nombre: f.nombre, filas: f.filas }))).unicas) {
    if (!fila.hecho) continue;
    const columnas = columnasDeActividad({ ...fila, hecho: fila.hecho });
    if (columnas) out.push({ id: huella, dia: columnas.workout_day, deporte: columnas.sport_type, duracionS: columnas.moving_time_s });
  }
  return out;
}

type SesionDeLaPasada = SesionACasar & Pick<SesionGuardada, "conPotencia" | "npGuardada" | "ritmoVacio" | "mmpGuardada" | "ritmoGuardado" | "conTraza">;

/**
 * El casado de los ficheros de UN atleta con sus sesiones — las guardadas MÁS
 * las nuevas de los CSV, cada huella una vez (la guardada sabe lo que ya
 * tiene). UNA vez: de aquí salen las cifras de la potencia y las de los
 * recorridos.
 */
function casarLosDelAtleta(atletaRef: string, ficheros: readonly FicheroConEntrenos[], csv: readonly FicheroCsvDelAtleta[], datos: DatosDeEntrenos) {
  const { unicos, repetidos } = entrenosUnicos(ficheros, atletaRef);
  const porHuella = new Map<string, SesionDeLaPasada>();
  for (const s of datos.guardadas) {
    porHuella.set(s.huella, {
      id: s.huella,
      dia: s.dia,
      deporte: s.deporte,
      duracionS: s.duracionS,
      conPotencia: s.conPotencia,
      npGuardada: s.npGuardada,
      ritmoVacio: s.ritmoVacio,
      mmpGuardada: s.mmpGuardada,
      ritmoGuardado: s.ritmoGuardado,
      conTraza: s.conTraza,
    });
  }
  for (const s of sesionesDeLosCsv(csv, atletaRef)) if (!porHuella.has(s.id)) porHuella.set(s.id, { ...s, conPotencia: false });
  const sesiones = [...porHuella.values()];
  return { unicos, repetidos, porHuella, sesiones, casados: casarEntrenos(unicos, sesiones) };
}

/** Los recorridos (trazas resumidas) de los ficheros de UN atleta: solo bici y carrera al aire libre (decisión R4). */
export interface RecorridosDeAtleta {
  /** Con recorrido y casan con una sesión que aún no tiene el suyo: se guardarán. */
  nuevos: number;
  /** Con recorrido, de una sesión que ya lo tenía guardado. */
  yaEstaban: number;
  /** Con recorrido, pero sin sesión con que casar: no se guardan. */
  sinCasar: number;
  /** De bici o carrera en interior (rodillo, cinta, mundo virtual): no hay recorrido. */
  interior: number;
  /** De bici o carrera al aire libre sin GPS (o que no se mueve del sitio). */
  sinGps: number;
  /** Con varios deportes en un fichero (triatlón): no se guardan. */
  multideporte: number;
}

/**
 * Qué pasará con los recorridos de los ficheros de UN atleta, o `null` si aún
 * no se sabe lo que tiene. El MISMO casado que la potencia; el servidor
 * (`trazas-core.ts`) pide además que la hora del fichero sea la del detalle
 * guardado de su sesión.
 */
export function pasadaDeRecorridos(
  atletaRef: string,
  ficheros: readonly FicheroConEntrenos[],
  csv: readonly FicheroCsvDelAtleta[],
  datos: DatosDeEntrenos | null,
): RecorridosDeAtleta | null {
  if (!datos) return null;
  const { unicos, porHuella, casados } = casarLosDelAtleta(atletaRef, ficheros, csv, datos);
  const r: RecorridosDeAtleta = { nuevos: 0, yaEstaban: 0, sinCasar: 0, interior: 0, sinGps: 0, multideporte: 0 };
  unicos.forEach((e, i) => {
    if (!e.traza) {
      if (e.sinTraza === "interior") r.interior++;
      else if (e.sinTraza === "sin_recorrido") r.sinGps++;
      else if (e.sinTraza === "multideporte") r.multideporte++;
      return;
    }
    const id = casados[i];
    if (id == null) r.sinCasar++;
    else if (porHuella.get(id)?.conTraza) r.yaEstaban++;
    else r.nuevos++;
  });
  return r;
}

/** Cuántos recorridos se guardarán, sumando atletas (uno que aún se comprueba no suma). La cifra del botón y del resumen. */
export function recorridosQueEntran(recorridos: Iterable<RecorridosDeAtleta | null>): number {
  let n = 0;
  for (const r of recorridos) n += r?.nuevos ?? 0;
  return n;
}

/**
 * Las cifras de los ficheros de entreno de UN atleta, o `null` si todavía no
 * se sabe lo que tiene (la pantalla dice que está comprobando, no inventa un
 * cero).
 */
export function pasadaDeEntrenos(
  atletaRef: string,
  ficheros: readonly FicheroConEntrenos[],
  csv: readonly FicheroCsvDelAtleta[],
  datos: DatosDeEntrenos | null,
): EntrenosDeAtleta | null {
  if (!datos) return null;
  const { unicos, repetidos, porHuella, sesiones, casados } = casarLosDelAtleta(atletaRef, ficheros, csv, datos);

  // Qué sesiones se funden con una viva que ya trae potencia (la regla del cruce).
  const conVivaConPotencia = new Set<string>();
  if (datos.vivas.length > 0 && sesiones.length > 0) {
    const pareja = emparejarTp(
      datos.vivas.map(grupoDeViva),
      sesiones.map((s) => ({
        id: s.id,
        athlete_id: "sesion",
        workout_day: s.dia,
        start_date_local: `${s.dia}T00:00:00+00:00`,
        sport_type: s.deporte,
        moving_time_s: s.duracionS,
      })),
    );
    for (const [id, i] of pareja) if (i != null && datos.vivas[i].conPotencia) conVivaConPotencia.add(id);
  }

  const r: EntrenosDeAtleta = {
    ficheros: unicos.length,
    repetidos,
    casan: 0,
    aGuardar: 0,
    conPotenciaViva: 0,
    yaEstaban: 0,
    aCompletar: 0,
    sinPotencia: 0,
    sinCasar: 0,
  };
  unicos.forEach((e, i) => {
    const id = casados[i];
    if (id == null) {
      r.sinCasar++;
      return;
    }
    r.casan++;
    const guardada = porHuella.get(id);
    if (guardada?.conPotencia) {
      if (completaLaFila(guardada, e)) r.aCompletar++;
      else r.yaEstaban++;
    } else if (!e.mmp && !e.ritmo) r.sinPotencia++;
    else {
      r.aGuardar++;
      if (conVivaConPotencia.has(id)) r.conPotenciaViva++;
    }
  });
  return r;
}
