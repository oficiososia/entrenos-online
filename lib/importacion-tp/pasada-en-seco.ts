/**
 * LA PASADA EN SECO — paso 3 del importador: con los ficheros ya leídos y cada
 * uno asignado a su atleta, cuenta lo que ENTRARÍA, sin escribir nada.
 *
 * Una tarjeta por atleta con cifras: sesiones hechas que entran, días
 * planificados que irían al corpus, lo repetido entre ZIP (descartado), lo que
 * ya estaba de una importación anterior, el rango que cubre y las temporadas
 * que salen al cortar el 1-jul (`temporada.ts`, decisión B).
 *
 * Lo llama la pantalla de importación. Puro: recibe los ficheros ya leídos
 * (`filas.ts`) y las huellas ya importadas; no toca BD.
 *
 * ## El cruce con lo que el atleta ya tiene (F2b)
 *
 * Con `cruces` (lo que `cruce-core.ts` lee de cada atleta que ya existe: sus
 * sesiones vivas de Strava e intervals.icu y sus umbrales) cada tarjeta lleva
 * además `cruce`: cuántas sesiones nuevas se funden, cuántas entran solas y
 * cuántas de estas tendrán TSS (`cruce.ts`). Sin los datos de un atleta,
 * `cruce` es `null` (todavía no se han leído: la pantalla dice que está
 * comprobando, no inventa un cero). «Ya estaban» sale de `yaImportadas`: las
 * huellas que el atleta ya tiene guardadas (lo hecho y lo planificado del
 * corpus). Para un atleta que aún no existe no hay nada guardado ni nada vivo,
 * y la pantalla le pasa un cruce vacío.
 *
 * `filasAGuardar` es la otra cara: QUÉ filas hay que mandar al servidor (las que
 * traen una sesión hecha o un día planificado que no estaban), con el `orden`
 * que fija su huella. De una fila cuya parte hecha ya estaba solo viajan sus 6
 * columnas planificadas (`soloLoPlanificado`): ni se vuelve a mandar lo
 * ejecutado ni el servidor lo cuenta otra vez como «ya estaba».
 *
 * ## Qué es una «fila»
 *
 * La unidad es la fila del CSV (sin los Day Off). Una fila puede ser hecha,
 * planificada, las dos o ninguna (`filas.ts`), así que `hechasQueEntran` y
 * `planificadasQueEntran` no suman `filasUnicas`.
 */

import { cruzar, type CruceDeAtleta, type DatosDelCruce, type SesionNueva } from "./cruce";
import { soloLoPlanificado, type FilaTp } from "./filas";
import { unirFicheros } from "./huella";
import type { SesionAGuardar } from "./sesiones";
import { temporadaDe } from "./temporada";

/** Un fichero ya leído. */
export interface FicheroLeido {
  nombre: string;
  /** A quién pertenece (id del atleta o ref de su línea del paso 1); null = sin asignar. */
  atletaRef: string | null;
  filas: readonly FilaTp[];
  /** Day Off, filas sin fecha y filas vacías de `leerFilasDeTp`, para enseñarlas. */
  dayOff?: number;
  sinDia?: number;
}

/** Lo que ya está guardado de un atleta: las huellas de `trainingpeaks_activities` y las del corpus (con su id delante). */
export interface HuellasYaImportadas {
  hechas: ReadonlySet<string>;
  planificadas: ReadonlySet<string>;
}

export interface TemporadaCortada {
  inicio: string;
  fin: string;
  etiqueta: string;
  hechas: number;
  planificadas: number;
}

export interface TarjetaDeAtleta {
  atletaRef: string;
  ficheros: Array<{ nombre: string; filas: number; repetidas: number }>;
  /** Filas que traían los ficheros (sin Day Off ni sin fecha). */
  filasLeidas: number;
  /** Filas descartadas por repetir una huella (copias, solape de rangos). */
  repetidasEntreZip: number;
  /** Filas distintas tras quitar las repetidas. */
  filasUnicas: number;
  /** Sesiones hechas que entrarían como actividades. */
  hechasQueEntran: number;
  /** Sesiones hechas que ya estaban de una importación anterior (no se pisan). */
  hechasYaEstaban: number;
  /** Días planificados que irían al corpus. */
  planificadasQueEntran: number;
  planificadasYaEstaban: number;
  /** Filas conservadas sin nada que importar (solo un título). */
  sinContenido: number;
  dayOff: number;
  sinDia: number;
  /** Primer y último día de las filas únicas; null si no hay ninguna. */
  rango: { desde: string; hasta: string } | null;
  /** Las temporadas que salen, en orden, con lo que entra en cada una. */
  temporadas: TemporadaCortada[];
  /**
   * Qué pasará con las sesiones hechas que entran: cuántas se funden, cuántas
   * van solas, cuántas tendrán TSS. `null` si no se han leído los datos de este
   * atleta (la pantalla dice que está comprobando).
   */
  cruce: CruceDeAtleta | null;
}

export interface PasadaEnSeco {
  atletas: TarjetaDeAtleta[];
  /** Ficheros sin atleta asignado: no entran hasta que elija. */
  sinAsignar: Array<{ nombre: string; filas: number }>;
}

const VACIAS: HuellasYaImportadas = { hechas: new Set(), planificadas: new Set() };

/** Los ficheros asignados, agrupados por atleta (los sin asignar, aparte). */
function porAtleta(ficheros: readonly FicheroLeido[]): Map<string, FicheroLeido[]> {
  const out = new Map<string, FicheroLeido[]>();
  for (const f of ficheros) {
    if (f.atletaRef === null) continue;
    out.set(f.atletaRef, [...(out.get(f.atletaRef) ?? []), f]);
  }
  return out;
}

function unionDe(atletaRef: string, suyos: readonly FicheroLeido[]) {
  return unirFicheros(
    atletaRef,
    suyos.map((f) => ({ nombre: f.nombre, filas: f.filas })),
  );
}

export function pasadaEnSeco(
  ficheros: readonly FicheroLeido[],
  yaImportadas: ReadonlyMap<string, HuellasYaImportadas> = new Map(),
  cruces: ReadonlyMap<string, DatosDelCruce> = new Map(),
): PasadaEnSeco {
  const sinAsignar = ficheros
    .filter((f) => f.atletaRef === null)
    .map((f) => ({ nombre: f.nombre, filas: f.filas.length }));

  const atletas: TarjetaDeAtleta[] = [];
  for (const [atletaRef, suyos] of porAtleta(ficheros)) {
    const ya = yaImportadas.get(atletaRef) ?? VACIAS;
    const union = unionDe(atletaRef, suyos);
    const nuevas: SesionNueva[] = [];

    let hechasQueEntran = 0;
    let hechasYaEstaban = 0;
    let planificadasQueEntran = 0;
    let planificadasYaEstaban = 0;
    let sinContenido = 0;
    let desde: string | null = null;
    let hasta: string | null = null;
    const temporadas = new Map<string, TemporadaCortada>();

    for (const { fila, huella } of union.unicas) {
      if (desde === null || fila.dia < desde) desde = fila.dia;
      if (hasta === null || fila.dia > hasta) hasta = fila.dia;

      const t = temporadaDe(fila.dia);
      const tarjeta = temporadas.get(t.inicio) ?? { ...t, hechas: 0, planificadas: 0 };
      temporadas.set(t.inicio, tarjeta);

      if (!fila.hecho && !fila.planificado) sinContenido++;
      if (fila.hecho) {
        if (ya.hechas.has(huella)) hechasYaEstaban++;
        else {
          hechasQueEntran++;
          tarjeta.hechas++;
          nuevas.push({ fila, huella });
        }
      }
      if (fila.planificado) {
        if (ya.planificadas.has(huella)) planificadasYaEstaban++;
        else {
          planificadasQueEntran++;
          tarjeta.planificadas++;
        }
      }
    }

    atletas.push({
      atletaRef,
      ficheros: union.porFichero,
      filasLeidas: suyos.reduce((n, f) => n + f.filas.length, 0),
      repetidasEntreZip: union.repetidas,
      filasUnicas: union.unicas.length,
      hechasQueEntran,
      hechasYaEstaban,
      planificadasQueEntran,
      planificadasYaEstaban,
      sinContenido,
      dayOff: suyos.reduce((n, f) => n + (f.dayOff ?? 0), 0),
      sinDia: suyos.reduce((n, f) => n + (f.sinDia ?? 0), 0),
      rango: desde !== null && hasta !== null ? { desde, hasta } : null,
      temporadas: [...temporadas.values()].sort((a, b) => a.inicio.localeCompare(b.inicio)),
      cruce: cruces.has(atletaRef) ? cruzar(nuevas, cruces.get(atletaRef)!) : null,
    });
  }

  return { atletas, sinAsignar };
}

/**
 * Las filas que hay que MANDAR al servidor para guardar, por atleta: las que
 * traen una sesión hecha o un día planificado que el atleta no tiene guardado,
 * sin repetidas entre ZIP, con el `orden` que fija su huella. Es exactamente
 * lo que `pasadaEnSeco` cuenta como `hechasQueEntran` y `planificadasQueEntran`
 * (una fila puede llevar las dos). Si su parte hecha ya estaba, viajan solo sus
 * columnas planificadas.
 */
export function filasAGuardar(
  ficheros: readonly FicheroLeido[],
  yaImportadas: ReadonlyMap<string, HuellasYaImportadas> = new Map(),
): Map<string, SesionAGuardar[]> {
  const out = new Map<string, SesionAGuardar[]>();
  for (const [atletaRef, suyos] of porAtleta(ficheros)) {
    const ya = yaImportadas.get(atletaRef) ?? VACIAS;
    const sesiones: SesionAGuardar[] = [];
    for (const { fila, huella, orden } of unionDe(atletaRef, suyos).unicas) {
      const hecha = fila.hecho !== null && !ya.hechas.has(huella);
      const planificada = fila.planificado !== null && !ya.planificadas.has(huella);
      if (hecha) sesiones.push({ orden, crudo: fila.crudo });
      else if (planificada) sesiones.push({ orden, crudo: soloLoPlanificado(fila.crudo) });
    }
    if (sesiones.length > 0) out.set(atletaRef, sesiones);
  }
  return out;
}

/**
 * Las temporadas que reciben días planificados nuevos, sumadas entre atletas
 * (la misma temporada de dos atletas son dos temporadas del corpus).
 */
export function temporadasConPlanificadas(pasada: PasadaEnSeco): number {
  return pasada.atletas.reduce((n, a) => n + a.temporadas.filter((t) => t.planificadas > 0).length, 0);
}
