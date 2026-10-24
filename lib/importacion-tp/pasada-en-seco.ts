/**
 * LA PASADA EN SECO — paso 3 del importador: con los ficheros ya leídos y cada
 * uno asignado a su atleta, cuenta lo que ENTRARÍA, sin escribir nada.
 *
 * Una tarjeta por atleta con cifras: sesiones hechas que entran, días
 * planificados que irían al corpus, lo repetido entre ZIP (descartado), lo que
 * ya estaba de una importación anterior, el rango que cubre y las temporadas
 * que salen al cortar por `CORTE_DE_TEMPORADA` (`temporada.ts`, hoy el 1-nov).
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
 * `planDeGuardado` es la otra cara: QUÉ filas hay que mandar al servidor (las
 * que traen una sesión hecha o un día planificado que no estaban), con el
 * `orden` que fija su huella. De una fila cuya parte hecha ya estaba solo viajan
 * sus 6 columnas planificadas (`soloLoPlanificado`): no se vuelve a mandar lo
 * ejecutado.
 *
 * ## «Ya estaban»: UN número, el de la tarjeta
 *
 * Lo que ya estaba y no viaja, el servidor no lo ve y no puede contarlo. Por
 * eso `planDeGuardado` devuelve también cuánto se queda sin viajar
 * (`yaEstabanSinViajar`), y el resultado de importar EMPIEZA a contar «ya
 * estaban» desde ahí (`guardar-en-orden.ts`) y le suma lo que el servidor
 * reconozca de lo que sí viaja (un día planificado que ya estaba en una fila
 * cuya sesión hecha es nueva; o lo que otra pestaña guardó mientras tanto). Sin
 * carreras, la suma es exactamente `hechasYaEstaban` y `planificadasYaEstaban`
 * de la tarjeta: la pasada y el resultado dicen lo mismo (lo fija el test).
 *
 * ## Qué es una «fila»
 *
 * La unidad es la fila del CSV (sin los Day Off). Una fila puede ser hecha,
 * planificada, las dos o ninguna (`filas.ts`), así que `hechasQueEntran` y
 * `planificadasQueEntran` no suman `filasUnicas`.
 *
 * ## La misma sesión en dos filas (F1)
 *
 * Tras quitar lo repetido entre ZIP se quitan los DUPLICADOS: dos filas hechas
 * del mismo día, deporte, duración y distancia (`duplicados.ts`). Entra una
 * (la planificada) y la otra ni se cuenta ni viaja: `duplicadas` las enseña.
 * Si la descartada ya estaba guardada de una importación anterior (de antes
 * de esta regla), la parte hecha de la que se queda cuenta como «ya estaba»:
 * la sesión ya está en la carga y no entra otra vez.
 *
 * ## Las competiciones probables (F2)
 *
 * Con los ficheros .FIT de cada atleta (`entrenos`) y sus filas, la tarjeta
 * lleva las competiciones que detecta `competiciones.ts`, cada una con
 * `entraSola` (confianza alta: se guarda sola al importar; decisión del
 * entrenador, 20-oct-2026: «entran las seguras») y `yaEstaba` (el atleta ya
 * tiene una carrera ese día: `fechasDeCarreras` de lo ya guardado). Las demás
 * esperan a que el entrenador las marque. Nada se escribe aquí.
 */

import { detectarCompeticiones, type Competicion, type FicheroParaDetectar } from "./competiciones";
import { cruzar, type CruceDeAtleta, type DatosDelCruce, type SesionNueva } from "./cruce";
import { quitarDuplicados } from "./duplicados";
import { soloLoPlanificado, type FilaTp } from "./filas";
import { unirFicheros, type FilaUnica } from "./huella";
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
  /** Los días en que el atleta ya tiene una carrera (suya o de su grupo, también una baja); sin dato, ninguno. */
  fechasDeCarreras?: ReadonlySet<string>;
}

/** Una competición probable tal como la enseña la tarjeta. */
export interface CompeticionEnLaPasada extends Competicion {
  /** Confianza alta: se guarda sola al importar. Las demás, solo si el entrenador las marca. */
  entraSola: boolean;
  /** El atleta ya tiene una carrera ese día: no se guarda otra. */
  yaEstaba: boolean;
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
  /** La misma sesión en dos filas (`duplicados.ts`): de cada par entra una; estas son las que no. */
  duplicadas: Array<{ dia: string; tipo: string }>;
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
  /** Las competiciones probables (de sus filas y sus ficheros .FIT), en orden de fecha. */
  competiciones: CompeticionEnLaPasada[];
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

/**
 * Las filas que cuentan de un atleta: sin repetidas entre ZIP y sin
 * duplicados, y las huellas de las que se quedan cuya parte hecha ya está
 * guardada por su pareja descartada (ver la cabecera).
 */
function filasQueCuentan(atletaRef: string, suyos: readonly FicheroLeido[], ya: HuellasYaImportadas) {
  const union = unionDe(atletaRef, suyos);
  const sinDup = quitarDuplicados(union.unicas);
  const hechaCubierta = new Set<string>();
  for (const d of sinDup.duplicados) {
    if (ya.hechas.has(d.descartada.huella)) hechaCubierta.add(d.conservada.huella);
  }
  return { union, unicas: sinDup.unicas, duplicados: sinDup.duplicados, hechaCubierta };
}

const hechaYaGuardada = (u: FilaUnica<FilaTp>, ya: HuellasYaImportadas, cubierta: ReadonlySet<string>) =>
  ya.hechas.has(u.huella) || cubierta.has(u.huella);

export function pasadaEnSeco(
  ficheros: readonly FicheroLeido[],
  yaImportadas: ReadonlyMap<string, HuellasYaImportadas> = new Map(),
  cruces: ReadonlyMap<string, DatosDelCruce> = new Map(),
  /** Los ficheros .FIT de cada atleta (para la cadena multideporte del detector). */
  entrenos: ReadonlyMap<string, readonly FicheroParaDetectar[]> = new Map(),
): PasadaEnSeco {
  const sinAsignar = ficheros
    .filter((f) => f.atletaRef === null)
    .map((f) => ({ nombre: f.nombre, filas: f.filas.length }));

  const atletas: TarjetaDeAtleta[] = [];
  for (const [atletaRef, suyos] of porAtleta(ficheros)) {
    const ya = yaImportadas.get(atletaRef) ?? VACIAS;
    const { union, unicas, duplicados, hechaCubierta } = filasQueCuentan(atletaRef, suyos, ya);
    const nuevas: SesionNueva[] = [];

    let hechasQueEntran = 0;
    let hechasYaEstaban = 0;
    let planificadasQueEntran = 0;
    let planificadasYaEstaban = 0;
    let sinContenido = 0;
    let desde: string | null = null;
    let hasta: string | null = null;
    const temporadas = new Map<string, TemporadaCortada>();

    for (const u of unicas) {
      const { fila, huella } = u;
      if (desde === null || fila.dia < desde) desde = fila.dia;
      if (hasta === null || fila.dia > hasta) hasta = fila.dia;

      const t = temporadaDe(fila.dia);
      const tarjeta = temporadas.get(t.inicio) ?? { ...t, hechas: 0, planificadas: 0 };
      temporadas.set(t.inicio, tarjeta);

      if (!fila.hecho && !fila.planificado) sinContenido++;
      if (fila.hecho) {
        if (hechaYaGuardada(u, ya, hechaCubierta)) hechasYaEstaban++;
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
      duplicadas: duplicados.map((d) => ({ dia: d.descartada.fila.dia, tipo: d.descartada.fila.tipo })),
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
      // Con TODAS sus filas: la copia de una sesión duplicada es la que va sin plan.
      competiciones: detectarCompeticiones(
        union.unicas.map((x) => x.fila),
        entrenos.get(atletaRef) ?? [],
      ).map((c) => ({ ...c, entraSola: c.confianza === "alta", yaEstaba: ya.fechasDeCarreras?.has(c.dia) ?? false })),
    });
  }

  return { atletas, sinAsignar };
}

/** Lo que se manda a guardar de UN atleta y lo que se queda sin viajar porque ya estaba. */
export interface PlanDeAtleta {
  /** Las filas que viajan, sin repetidas entre ZIP y con el `orden` que fija su huella. */
  sesiones: SesionAGuardar[];
  /**
   * Lo que el atleta ya tenía guardado y por eso NO viaja: sesiones hechas, y
   * días planificados de filas que no viajan. El servidor no lo ve: el
   * resultado empieza a contar «ya estaban» desde aquí (ver la cabecera).
   */
  yaEstabanSinViajar: { hechas: number; planificadas: number };
}

/**
 * Lo que hay que MANDAR al servidor para guardar, por atleta: las filas que
 * traen una sesión hecha o un día planificado que el atleta no tiene guardado,
 * sin repetidas entre ZIP, con el `orden` que fija su huella. Son exactamente
 * las que `pasadaEnSeco` cuenta como `hechasQueEntran` y `planificadasQueEntran`
 * (una fila puede llevar las dos). Si su parte hecha ya estaba, viajan solo sus
 * columnas planificadas; si es su parte planificada la que ya estaba y la hecha
 * es nueva, viaja entera y el servidor cuenta ese día como «ya estaba».
 *
 * Sale un atleta si algo suyo viaja o si algo suyo ya estaba (para que el
 * resultado lo cuente aunque no mande nada).
 */
export function planDeGuardado(
  ficheros: readonly FicheroLeido[],
  yaImportadas: ReadonlyMap<string, HuellasYaImportadas> = new Map(),
): Map<string, PlanDeAtleta> {
  const out = new Map<string, PlanDeAtleta>();
  for (const [atletaRef, suyos] of porAtleta(ficheros)) {
    const ya = yaImportadas.get(atletaRef) ?? VACIAS;
    const sesiones: SesionAGuardar[] = [];
    const sinViajar = { hechas: 0, planificadas: 0 };
    const { unicas, hechaCubierta } = filasQueCuentan(atletaRef, suyos, ya);
    for (const u of unicas) {
      const { fila, huella, orden } = u;
      const hechaYaEstaba = fila.hecho !== null && hechaYaGuardada(u, ya, hechaCubierta);
      const planificadaYaEstaba = fila.planificado !== null && ya.planificadas.has(huella);
      if (hechaYaEstaba) sinViajar.hechas++;
      if (fila.hecho !== null && !hechaYaEstaba) {
        sesiones.push({ orden, crudo: fila.crudo });
      } else if (fila.planificado !== null && !planificadaYaEstaba) {
        sesiones.push({ orden, crudo: soloLoPlanificado(fila.crudo) });
      } else if (planificadaYaEstaba) {
        sinViajar.planificadas++;
      }
    }
    if (sesiones.length > 0 || sinViajar.hechas > 0 || sinViajar.planificadas > 0) {
      out.set(atletaRef, { sesiones, yaEstabanSinViajar: sinViajar });
    }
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

/** La clave con que la pantalla recuerda que el entrenador ha marcado una competición. */
export function claveDeCompeticion(atletaRef: string, dia: string): string {
  return `${atletaRef}|${dia}`;
}

/**
 * Las competiciones de una tarjeta que se GUARDAN al importar: las de confianza
 * alta siempre (entran solas) y las demás solo si el entrenador las ha marcado
 * (`marcadas`, claves de `claveDeCompeticion`); nunca las que ya estaban.
 */
export function competicionesQueEntran(t: TarjetaDeAtleta, marcadas: ReadonlySet<string>): CompeticionEnLaPasada[] {
  return t.competiciones.filter((c) => !c.yaEstaba && (c.entraSola || marcadas.has(claveDeCompeticion(t.atletaRef, c.dia))));
}

/**
 * Las filas de un atleta que la pasada descarta por repetidas: la misma huella
 * en dos ZIP (`repetidasEntreZip`) y la misma sesión en dos filas
 * (`duplicadas`). Es la columna «Duplicadas» del resultado por atleta. Sin
 * tarjeta, 0.
 */
export function duplicadasDeLaTarjeta(t: Pick<TarjetaDeAtleta, "repetidasEntreZip" | "duplicadas"> | undefined): number {
  return t ? t.repetidasEntreZip + t.duplicadas.length : 0;
}
