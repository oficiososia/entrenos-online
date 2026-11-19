"use client";

/**
 * LA PANTALLA DE IMPORTACIÓN DE TRAININGPEAKS — los tres pasos en UNA página
 * (atletas · ficheros · pasada en seco), el resultado de importar con su
 * «Deshacer» y «Importaciones anteriores».
 *
 * Aquí vive solo el ESTADO y el cableado; las reglas están en
 * `lib/importacion-tp/` (qué estado tiene cada línea, a quién se asigna cada
 * fichero, qué cifras salen de la pasada en seco y del cruce, cómo se guardan
 * las sesiones en orden) y la pintura en los pasos. Los ZIP se abren en el
 * navegador y NO viajan: al servidor llega TEXTO (los atletas) y, por trozos de
 * ~600 KB, las columnas de cada fila con una sesión hecha o un día planificado
 * nuevos (de un día planificado cuya sesión ya estaba, solo sus 6 columnas).
 * De los ficheros de entreno (.FIT) solo viaja lo que casa y su MMP
 * (`entrenosAEnviar`): sus series se quedan en el navegador.
 *
 * ## Qué recalcula qué
 *
 *   texto + roster + grupos ──► líneas (leerAlta) ──► candidatos
 *   candidatos + ficheros + elecciones ──► asignación de cada fichero
 *   asignaciones ──► qué atletas existentes hay que CRUZAR (`useCruces`: sus
 *   sesiones vivas, sus huellas ya importadas, sus umbrales)
 *   asignaciones + cruce ──► pasada en seco, con «ya estaban», «se funden» y TSS;
 *   y la de los ficheros de entreno (`pasadaDeEntrenos`): qué casa y qué potencia entra.
 *
 * ## Importar, de punta a punta
 *
 *   1. Foto del trabajo: las filas nuevas de cada atleta (sesiones hechas y días
 *      planificados), tal como las ve la pantalla en ese instante (lo que
 *      cambie mientras corre no lo toca).
 *   2. `aplicarImportacionAction`: crea los atletas y grupos nuevos y apunta la
 *      importación (también sin atletas nuevos si hay ficheros).
 *   3. Las referencias de línea nueva (`linea:N`) se traducen al id creado.
 *   4. `guardarEnOrden`: atleta por atleta y trozo por trozo, con barra de
 *      progreso; el último trozo de cada atleta calcula su carga. Si una llamada
 *      falla, para y dice cuál; «Reintentar» sigue desde ahí y no duplica (huella).
 *   5. Con las sesiones ya guardadas, la potencia de los ficheros de entreno
 *      (`guardarEntrenosEnOrden`): el servidor casa cada fichero con su sesión
 *      GUARDADA. Si las sesiones se paran, la potencia espera.
 *   5b. Con las sesiones guardadas, las COMPETICIONES detectadas
 *      (`guardarCompeticionesEnOrden`): las de confianza alta y las que el
 *      entrenador marcó en la pasada, atleta a atleta, como carreras suyas.
 *      Si las sesiones se paran, esperan.
 *   6. Al terminar (o parar), se vuelve a leer el cruce: las huellas guardadas
 *      (las de lo hecho y las del corpus) ya cuentan como «ya estaban», y las
 *      competiciones guardadas, como «ya estaba».
 *
 * «Ya estaban» del resultado es el de la tarjeta: lo que ya estaba no viaja, y
 * cada atleta empieza el resultado con esa cuenta (`planDeGuardado`).
 *
 * ## Quién manda en cada fichero
 *
 * La propuesta de `emparejar` (único candidato) o la elección a mano; una
 * elección a mano nunca se mueve sola a otra persona (ver `refDeLinea`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";

import {
  claveDeGrupo,
  gruposACrear,
  leerAlta,
  repetidasPorNombre,
  type AtletaDelRoster,
  type GrupoExistente,
} from "@/lib/importacion-tp/alta-en-bloque";
import type { ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import type { LecturaDeAnteriores } from "@/lib/importacion-tp/anteriores";
import {
  asignarFichero,
  candidatos,
  esRefDeLinea,
  numeroDeRefDeLinea,
  rellenarConLosZip,
} from "@/lib/importacion-tp/asignar-ficheros";
import { CONSENTIMIENTO_VERSION } from "@/lib/importacion-tp/consentimiento";
import type { DatosDelCruce } from "@/lib/importacion-tp/cruce";
import {
  CUENTA_DE_TRAZAS_VACIA,
  DETALLES_POR_LLAMADA,
  entrenosVaciosDe,
  guardarEntrenosEnOrden,
  pesoDeLaTraza,
  trocearEntrenos,
  trocearPorBytes,
  type EntrenoConDetalle,
  type EntrenoConTraza,
  type EntrenosDeAtletaGuardados,
  type TrabajoDeEntrenos,
} from "@/lib/importacion-tp/entrenos";
import { guardarEnOrden, vacioDe, type OpcionesDeGuardado, type TrabajoDeAtleta } from "@/lib/importacion-tp/guardar-en-orden";
import { leerFicheroDeTp, palabrasDelFichero } from "@/lib/importacion-tp/leer-fichero";
import {
  competicionesQueEntran,
  duplicadasDeLaTarjeta,
  pasadaEnSeco,
  planDeGuardado,
  temporadasConPlanificadas,
  type FicheroLeido,
} from "@/lib/importacion-tp/pasada-en-seco";
import {
  entrenosAEnviar,
  entrenosConDetalleAEnviar,
  entrenosConTrazaAEnviar,
  pasadaDeEntrenos,
  pasadaDeRecorridos,
  potenciasQueEntran,
  potenciasQueSeCompletan,
  recorridosQueEntran,
  type DatosDeEntrenos,
  type EntrenosDeAtleta,
  type FicheroConEntrenos,
  type RecorridosDeAtleta,
} from "@/lib/importacion-tp/pasada-entrenos";
import { resumenDeLaPasada } from "@/lib/importacion-tp/resumen";
import type { FicheroParaDetectar } from "@/lib/importacion-tp/competiciones";
import {
  guardarCompeticionesEnOrden,
  type TrabajoDeCompeticiones,
} from "@/lib/importacion-tp/competiciones-en-orden";
import { trocearSesiones } from "@/lib/importacion-tp/sesiones";
import type { EstadoDeLaTablaDeSesiones } from "@/lib/importacion-tp/sesiones-core";
import {
  aplicarImportacionAction,
  calcularUmbralesDelImportadoAction,
  guardarCompeticionesAction,
  guardarEntrenosAction,
  guardarDetallesAction,
  guardarSesionesAction,
  guardarTrazasAction,
} from "@/app/(app)/athletes/importar/importar-actions";
import { CompeticionesGuardadas, competicionesGuardadas, type EstadoDeCompeticiones } from "./competiciones-guardadas";
import { UmbralesCalculados, type EstadoDeUmbrales } from "./umbrales-calculados";
import { ImportacionesAnteriores } from "./importaciones-anteriores";
import { PasoAtletas } from "./paso-atletas";
import { PasoFicheros, type FicheroConAsignacion, type FicheroEnPantalla } from "./paso-ficheros";
import { PasoPasada, type NombreDeAtleta } from "./paso-pasada";
import { PotenciaImportada, actualizadasDeLaPotencia, potenciasGuardadas, type EstadoDePotencia } from "./potencia-importada";
import { RecorridosImportados, recorridosGuardados, type EstadoDeRecorridos } from "./recorridos-importados";
import { ResultadoDeCrear } from "./resultado-de-crear";
import type { EstadoDeSesiones } from "./sesiones-importadas";
import { useCruces, type NecesidadDeCruce } from "./use-cruces";
import { plural } from "./formato";

export interface ImportarTpProps {
  roster: AtletaDelRoster[];
  grupos: GrupoExistente[];
  /** Grupo que llega en `?grupo=`: se da a las líneas que no traen uno. */
  grupoInicialId: string | null;
  avisoDelEnlace: string | null;
  anteriores: LecturaDeAnteriores;
  /** ¿Se pueden leer `trainingpeaks_activities` y el corpus? Si no, no se pueden guardar las filas. */
  tablaDeSesiones: EstadoDeLaTablaDeSesiones;
}

const SEPARADOR_DE_CLAVE = "\u0001";

/** Sin atletas que cruzar (mientras se importa no se lee nada nuevo). */
const SIN_NECESIDADES: NecesidadDeCruce[] = [];

let contador = 0;
const idNuevo = () => `f${++contador}`;

/**
 * Por encima de este tamaño el fichero se abre POR TROZOS (`File.slice`) en
 * vez de cargarlo entero: un ZIP de ficheros de entreno de 12 meses son
 * cientos de MB, y la memoria del iPad no es la de un portátil.
 */
const LEER_POR_TROZOS_DESDE = 32 * 1024 * 1024;

/** Cada cuántos ficheros de entreno se repinta el avance (cada uno sería un render por fichero). */
const AVANCE_CADA = 5;

/** Lo que hace falta para REANUDAR el guardado si se para (se guarda al empezar). */
interface TrabajoEnCurso {
  importacionId: string;
  trabajos: TrabajoDeAtleta[];
  /** La potencia de los ficheros de entreno, que va DESPUÉS de las sesiones. */
  entrenos: TrabajoDeEntrenos[];
  /** Las competiciones detectadas que se guardan, DESPUÉS de las sesiones. */
  competiciones: TrabajoDeCompeticiones[];
  /** El detalle de los ficheros (mapa, parciales…), DESPUÉS de la potencia; accesorio: si falla, se avisa y sigue. */
  detalles?: Array<{ atletaId: string; nombre: string; llamadas: EntrenoConDetalle[][] }>;
  /** Los recorridos (trazas resumidas), DESPUÉS del detalle (su hora es la del detalle guardado); accesorio. */
  trazas?: Array<{ atletaId: string; nombre: string; llamadas: EntrenoConTraza[][] }>;
  avisos: string[];
}

/** Por dónde seguir al reintentar: las sesiones (y luego la potencia) o solo la potencia. */
type Reanudar =
  | { sesiones: NonNullable<OpcionesDeGuardado["reanudar"]> }
  | { entrenos: { porAtleta: readonly EntrenosDeAtletaGuardados[]; atleta: number; llamada: number } }
  | { competiciones: true };

export function ImportarTp({
  roster,
  grupos,
  grupoInicialId,
  avisoDelEnlace,
  anteriores,
  tablaDeSesiones,
}: ImportarTpProps) {
  const router = useRouter();

  const [texto, setTexto] = React.useState("");
  const [grupoPorDefectoId, setGrupoPorDefectoId] = React.useState(grupoInicialId ?? "");
  const [sinCrear, setSinCrear] = React.useState<string[]>([]);
  const [ficheros, setFicheros] = React.useState<FicheroEnPantalla[]>([]);
  const [leyendo, setLeyendo] = React.useState<{
    hechos: number;
    total: number;
    entrenos?: { hechos: number; total: number };
  } | null>(null);
  const [avisosDeFicheros, setAvisosDeFicheros] = React.useState<string[]>([]);
  const [avisoRelleno, setAvisoRelleno] = React.useState<string | null>(null);
  const [consentimiento, setConsentimiento] = React.useState(false);
  const [resultado, setResultado] = React.useState<ResultadoAplicar | null>(null);
  const [guardado, setGuardado] = React.useState<EstadoDeSesiones | null>(null);
  const [potencia, setPotencia] = React.useState<EstadoDePotencia | null>(null);
  const [recorridosImportados, setRecorridosImportados] = React.useState<EstadoDeRecorridos | null>(null);
  const [competiciones, setCompeticiones] = React.useState<EstadoDeCompeticiones | null>(null);
  const [umbrales, setUmbrales] = React.useState<EstadoDeUmbrales | null>(null);
  /** Las competiciones no seguras que el entrenador ha marcado para guardar (`claveDeCompeticion`). */
  const [marcadas, setMarcadas] = React.useState<ReadonlySet<string>>(() => new Set());
  const [creando, empezarACrear] = React.useTransition();
  const zonaDelResultado = React.useRef<HTMLDivElement>(null);
  const trabajoEnCurso = React.useRef<TrabajoEnCurso | null>(null);

  // El resultado sale debajo del botón: en el iPad hay que llevar la vista hasta él.
  React.useEffect(() => {
    if (resultado) zonaDelResultado.current?.scrollIntoView?.({ block: "start" });
  }, [resultado]);

  /* ---- Paso 1: las líneas ------------------------------------------- */
  const nombreGrupoPorDefecto = grupos.find((g) => g.id === grupoPorDefectoId)?.nombre ?? null;

  // Sin el «no crear»: de aquí salen los grupos nuevos que se ofrecen marcar
  // (si salieran de las líneas ya filtradas, al desmarcar uno desaparecería y
  // no se podría volver a marcar).
  const lineasSinFiltro = React.useMemo(
    () => leerAlta(texto, { roster, grupos, grupoPorDefecto: nombreGrupoPorDefecto }),
    [texto, roster, grupos, nombreGrupoPorDefecto],
  );
  const lineas = React.useMemo(
    () => leerAlta(texto, { roster, grupos, grupoPorDefecto: nombreGrupoPorDefecto, gruposQueNoSeCrean: sinCrear }),
    [texto, roster, grupos, nombreGrupoPorDefecto, sinCrear],
  );
  const repetidas = React.useMemo(() => repetidasPorNombre(lineas), [lineas]);
  const gruposNuevosDelTexto = React.useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const l of lineasSinFiltro) {
      if (l.estado === "nueva" && l.crearGrupo && l.grupo) {
        const k = claveDeGrupo(l.grupo);
        cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
      }
    }
    return gruposACrear(lineasSinFiltro).map((nombre) => ({
      clave: claveDeGrupo(nombre),
      nombre,
      atletas: cuenta.get(claveDeGrupo(nombre)) ?? 0,
    }));
  }, [lineasSinFiltro]);
  // Solo las desmarcadas que siguen existiendo en el cuadro.
  const sinCrearVigentes = React.useMemo(
    () => sinCrear.filter((k) => gruposNuevosDelTexto.some((g) => g.clave === k)),
    [sinCrear, gruposNuevosDelTexto],
  );

  const nuevas = lineas.filter((l) => l.estado === "nueva").length;
  const existen = lineas.filter((l) => l.estado === "ya_existe").length;
  const errores = lineas.filter((l) => l.estado === "error").length;
  const gruposQueSeCrean = gruposACrear(lineas).length;

  /* ---- Paso 2: los ficheros ----------------------------------------- */
  const lista = React.useMemo(() => candidatos(roster, lineas), [roster, lineas]);

  const conAsignacion = React.useMemo<FicheroConAsignacion[]>(
    () =>
      ficheros.map((f) => ({
        ...f,
        asignacion: asignarFichero(
          f.fichero.lectura?.ok !== false ? palabrasDelFichero(f.fichero) : null,
          f.eleccion,
          lista,
          f.fichero.nombreDelZip ? "tp" : "libre",
        ),
      })),
    [ficheros, lista],
  );

  async function anadirFicheros(archivos: File[]) {
    const yaEstaban = new Set(ficheros.map((f) => `${f.fichero.nombre}|${f.fichero.tamano}`));
    const nuevosArchivos = archivos.filter((a) => !yaEstaban.has(`${a.name}|${a.size}`));
    const repetidos = archivos.length - nuevosArchivos.length;
    setAvisosDeFicheros(
      repetidos > 0
        ? [`${plural(repetidos, "fichero ya estaba", "ficheros ya estaban")} en la lista y no se ha vuelto a añadir.`]
        : [],
    );
    if (nuevosArchivos.length === 0) return;

    const leidos: FicheroEnPantalla[] = [];
    setLeyendo({ hechos: 0, total: nuevosArchivos.length });
    for (const [i, archivo] of nuevosArchivos.entries()) {
      try {
        const origen = archivo.size > LEER_POR_TROZOS_DESDE ? archivo : await archivo.arrayBuffer();
        const fichero = await leerFicheroDeTp(archivo.name, origen, (hechos, total) => {
          if (hechos === total || hechos % AVANCE_CADA === 0) {
            setLeyendo({ hechos: i, total: nuevosArchivos.length, entrenos: { hechos, total } });
          }
        });
        leidos.push({ id: idNuevo(), fichero, eleccion: { tipo: "propuesta" } });
      } catch (err) {
        // `arrayBuffer()` puede fallar (fichero movido, sin permiso): se dice, no se salta.
        leidos.push({
          id: idNuevo(),
          eleccion: { tipo: "propuesta" },
          fichero: {
            nombre: archivo.name,
            tamano: archivo.size,
            eraZip: false,
            nombreDelZip: null,
            lectura: {
              ok: false,
              error: `No he podido leer «${archivo.name}»: ${err instanceof Error ? err.message : String(err)}`,
            },
            entrenos: null,
          },
        });
      }
      setLeyendo({ hechos: i + 1, total: nuevosArchivos.length });
    }
    setFicheros((antes) => [...antes, ...leidos]);
    setLeyendo(null);
  }

  /* ---- Paso 3: el cruce y la pasada en seco ------------------------- */
  // La pasada solo depende de QUÉ atleta tiene cada fichero: la clave evita
  // recalcular decenas de miles de filas por cada tecla del cuadro del paso 1.
  const claveDeAsignaciones = conAsignacion.map((f) => f.asignacion.ref ?? "").join(SEPARADOR_DE_CLAVE);
  const refsDeLaClave = React.useMemo(
    () => (claveDeAsignaciones === "" ? [] : claveDeAsignaciones.split(SEPARADOR_DE_CLAVE)),
    [claveDeAsignaciones],
  );

  const ficherosLeidos = React.useMemo<FicheroLeido[]>(
    () =>
      ficheros.flatMap((f, i) => {
        const l = f.fichero.lectura;
        if (!l?.ok) return [];
        return [
          {
            nombre: f.fichero.nombre,
            atletaRef: refsDeLaClave[i] ? refsDeLaClave[i] : null,
            filas: l.filas,
            dayOff: l.dayOff,
            sinDia: l.sinDia,
          },
        ];
      }),
    [ficheros, refsDeLaClave],
  );

  // De cada atleta que YA existe y tiene ficheros: qué días cubren.
  const necesidades = React.useMemo<NecesidadDeCruce[]>(() => {
    const porAtleta = new Map<string, NecesidadDeCruce>();
    ficheros.forEach((f, i) => {
      const ref = refsDeLaClave[i];
      const l = f.fichero.lectura;
      if (!ref || esRefDeLinea(ref) || l?.ok === false) return;
      const conEntrenos = (f.fichero.entrenos?.leidos.length ?? 0) > 0;
      for (const rango of [l?.rango, conEntrenos ? f.fichero.entrenos?.rango : null]) {
        if (!rango) continue;
        const antes = porAtleta.get(ref);
        porAtleta.set(ref, {
          atletaId: ref,
          desde: antes && antes.desde < rango.desde ? antes.desde : rango.desde,
          hasta: antes && antes.hasta > rango.hasta ? antes.hasta : rango.hasta,
          conEntrenos: (antes?.conEntrenos ?? false) || conEntrenos,
        });
      }
    });
    return [...porAtleta.values()];
  }, [ficheros, refsDeLaClave]);
  // Mientras se importa no se vuelve a leer: las huellas cambian a cada trozo y se leerán al terminar.
  const cruces = useCruces(creando ? SIN_NECESIDADES : necesidades);
  const { olvidar: olvidarCruces } = cruces;

  // Lo que cada atleta ya tiene importado, y el cruce de los que existen. Un
  // atleta que aún no existe no tiene nada vivo ni umbrales.
  const yaImportadas = React.useMemo(
    () =>
      new Map(
        [...cruces.datos].map(
          ([id, c]) =>
            [
              id,
              {
                hechas: new Set(c.huellas),
                planificadas: new Set(c.huellasPlanificadas),
                fechasDeCarreras: new Set(c.fechasDeCarreras ?? []),
              },
            ] as const,
        ),
      ),
    [cruces.datos],
  );
  const datosDelCruce = React.useMemo(() => {
    const m = new Map<string, DatosDelCruce>();
    for (const f of ficherosLeidos) {
      if (f.atletaRef === null) continue;
      if (esRefDeLinea(f.atletaRef)) m.set(f.atletaRef, { vivas: [], umbrales: null });
      else {
        const c = cruces.datos.get(f.atletaRef);
        if (c) m.set(f.atletaRef, { vivas: c.vivas, umbrales: c.umbrales });
      }
    }
    return m;
  }, [ficherosLeidos, cruces.datos]);

  // Los ficheros de entreno (.FIT): de quién son y qué pasará con ellos.
  const ficherosConEntrenos = React.useMemo<FicheroConEntrenos[]>(
    () =>
      ficheros.flatMap((f, i) =>
        f.fichero.entrenos && f.fichero.entrenos.leidos.length > 0 && f.fichero.lectura?.ok !== false
          ? [{ atletaRef: refsDeLaClave[i] ? refsDeLaClave[i] : null, entrenos: f.fichero.entrenos.leidos }]
          : [],
      ),
    [ficheros, refsDeLaClave],
  );
  // Los mismos, por atleta, para la cadena multideporte del detector de competiciones.
  const ficherosParaDetectar = React.useMemo(() => {
    const m = new Map<string, FicheroParaDetectar[]>();
    for (const f of ficherosConEntrenos) {
      if (!f.atletaRef) continue;
      m.set(f.atletaRef, [...(m.get(f.atletaRef) ?? []), ...f.entrenos]);
    }
    return m;
  }, [ficherosConEntrenos]);

  const pasada = React.useMemo(
    () => pasadaEnSeco(ficherosLeidos, yaImportadas, datosDelCruce, ficherosParaDetectar),
    [ficherosLeidos, yaImportadas, datosDelCruce, ficherosParaDetectar],
  );
  const aGuardar = React.useMemo(() => planDeGuardado(ficherosLeidos, yaImportadas), [ficherosLeidos, yaImportadas]);
  const entrenos = React.useMemo(() => {
    const m = new Map<string, EntrenosDeAtleta | null>();
    for (const ref of new Set(ficherosConEntrenos.flatMap((f) => (f.atletaRef ? [f.atletaRef] : [])))) {
      let datos: DatosDeEntrenos | null = null;
      if (esRefDeLinea(ref)) datos = { guardadas: [], vivas: [] };
      else {
        const c = cruces.datos.get(ref);
        if (c?.sesionesTp) datos = { guardadas: c.sesionesTp, vivas: c.vivas };
      }
      m.set(ref, pasadaDeEntrenos(ref, ficherosConEntrenos, ficherosLeidos, datos));
    }
    return m;
  }, [ficherosConEntrenos, ficherosLeidos, cruces.datos]);
  const entrenosSinAtleta = ficheros.flatMap((f, i) =>
    f.fichero.entrenos && f.fichero.entrenos.leidos.length > 0 && f.fichero.lectura?.ok !== false && !refsDeLaClave[i]
      ? [{ nombre: f.fichero.nombre, ficheros: f.fichero.entrenos.leidos.length }]
      : [],
  );
  // Los recorridos (trazas resumidas) de esos mismos ficheros: solo bici y carrera al aire libre.
  const recorridos = React.useMemo(() => {
    const m = new Map<string, RecorridosDeAtleta | null>();
    for (const ref of entrenos.keys()) {
      let datos: DatosDeEntrenos | null = null;
      if (esRefDeLinea(ref)) datos = { guardadas: [], vivas: [] };
      else {
        const c = cruces.datos.get(ref);
        if (c?.sesionesTp) datos = { guardadas: c.sesionesTp, vivas: c.vivas };
      }
      m.set(ref, pasadaDeRecorridos(ref, ficherosConEntrenos, ficherosLeidos, datos));
    }
    return m;
  }, [entrenos, ficherosConEntrenos, ficherosLeidos, cruces.datos]);
  // Sin la migración del sello no se guarda ninguno: no cuentan como algo nuevo.
  const recorridosSinMigracion = [...cruces.datos.values()].some((c) => c.recorridosSinMigracion === true);
  const recorridosNuevos = recorridosSinMigracion ? 0 : recorridosQueEntran(recorridos.values());
  const potenciasNuevas = potenciasQueEntran(entrenos.values());
  const potenciasACompletar = potenciasQueSeCompletan(entrenos.values());
  const sesionesNuevas = pasada.atletas.reduce((n, a) => n + a.hechasQueEntran, 0);
  const planificadasNuevas = pasada.atletas.reduce((n, a) => n + a.planificadasQueEntran, 0);
  const temporadasNuevas = temporadasConPlanificadas(pasada);
  const competicionesNuevas = pasada.atletas.reduce((n, a) => n + competicionesQueEntran(a, marcadas).length, 0);
  const hayFilasNuevas = sesionesNuevas > 0 || planificadasNuevas > 0;
  const hayAlgoNuevo = hayFilasNuevas || potenciasNuevas > 0 || potenciasACompletar > 0 || competicionesNuevas > 0 || recorridosNuevos > 0;

  const nombres = React.useMemo(() => {
    const m = new Map<string, NombreDeAtleta>();
    for (const c of lista) {
      m.set(c.ref, { nombre: `${c.nombre} ${c.apellidos}`.trim(), nueva: esRefDeLinea(c.ref) });
    }
    return m;
  }, [lista]);

  const hayFicherosAsignados = pasada.atletas.length > 0 || entrenos.size > 0;
  const motivoApagado: string | null =
    errores > 0
      ? `Arregla ${plural(errores, "línea con error", "líneas con error")} del paso 1 antes de importar.`
      : cruces.error
        ? "No he podido comprobar lo que ya tienen tus atletas (mira arriba): reintenta antes de importar."
        : cruces.cargando
          ? "Comprobando lo que ya tienen tus atletas en intervals.icu y TrainingPeaks…"
          : nuevas === 0 && !hayAlgoNuevo
            ? lineas.length === 0 && !hayFicherosAsignados
              ? "Pega al menos un atleta en el paso 1."
              : hayFicherosAsignados
                ? "No hay nada nuevo que importar: no hay atletas nuevos y las sesiones de tus ficheros ya estaban guardadas."
                : "No hay atletas nuevos que crear: todos ya están en tu lista."
            : hayFilasNuevas && tablaDeSesiones.estado === "error"
              ? `No he podido comprobar que se puedan guardar las sesiones (${tablaDeSesiones.error}). Recarga la página para reintentar.`
              : !consentimiento
                ? "Marca la casilla del consentimiento para poder importar."
                : null;

  /* ---- Importar ------------------------------------------------------ */

  /**
   * Recorre los trabajos (o los que faltan) y deja el estado al terminar o parar:
   * primero las sesiones y, si no se paran, la potencia de los ficheros de
   * entreno (se casa con las sesiones YA guardadas).
   */
  async function guardarLasSesiones(trabajo: TrabajoEnCurso, reanudar?: Reanudar) {
    trabajoEnCurso.current = trabajo;
    const { importacionId, trabajos, entrenos: deEntrenos, competiciones: deCompeticiones, detalles: deDetalles = [], trazas: deTrazas = [], avisos } = trabajo;

    let parado = false;
    // Los atletas a los que esta importación ha guardado algo: al terminar, sus umbrales.
    const tocados = new Map<string, string>();
    const soloCompeticiones = reanudar !== undefined && "competiciones" in reanudar;
    if (trabajos.length > 0 && !(reanudar && "entrenos" in reanudar) && !soloCompeticiones) {
      const desde = reanudar && "sesiones" in reanudar ? reanudar.sesiones : undefined;
      setGuardado({
        fase: "trabajando",
        progreso: null,
        porAtleta: desde ? [...desde.porAtleta] : trabajos.map(vacioDe),
        parada: null,
        avisos,
      });
      const salida = await guardarEnOrden(importacionId, trabajos, guardarSesionesAction, {
        reanudar: desde,
        alProgresar: (progreso, porAtleta) =>
          setGuardado({ fase: "trabajando", progreso, porAtleta: [...porAtleta], parada: null, avisos }),
      });
      setGuardado({
        fase: salida.parada ? "parado" : "terminado",
        progreso: null,
        porAtleta: salida.porAtleta,
        parada: salida.parada,
        avisos,
      });
      parado = salida.parada !== null;
      for (const a of salida.porAtleta) if (a.guardadas > 0) tocados.set(a.atletaId, a.nombre);
    }

    if (!parado && deEntrenos.length > 0 && !soloCompeticiones) {
      const desde = reanudar && "entrenos" in reanudar ? reanudar.entrenos : undefined;
      setPotencia({ fase: "trabajando", porAtleta: desde ? [...desde.porAtleta] : deEntrenos.map(entrenosVaciosDe), parada: null });
      const salida = await guardarEntrenosEnOrden(importacionId, deEntrenos, guardarEntrenosAction, {
        reanudar: desde,
        alProgresar: (porAtleta) => setPotencia({ fase: "trabajando", porAtleta: [...porAtleta], parada: null }),
      });
      setPotencia({ fase: salida.parada ? "parado" : "terminado", porAtleta: salida.porAtleta, parada: salida.parada });
      for (const a of salida.porAtleta) if (a.guardadas > 0 || a.completadas > 0) tocados.set(a.atletaId, a.nombre);
    }

    // El detalle de los ficheros (mapa, parciales, vueltas, largos), con las sesiones ya guardadas. Accesorio: un
    // fallo se dice como aviso y la importación sigue (reintentar no duplica: lo que ya estaba no se pisa).
    if (!parado && deDetalles.length > 0 && !soloCompeticiones) {
      const fallos: string[] = [];
      for (const d of deDetalles) {
        for (const llamada of d.llamadas) {
          let r: Awaited<ReturnType<typeof guardarDetallesAction>>;
          try {
            r = await guardarDetallesAction(importacionId, d.atletaId, llamada);
          } catch (e) {
            r = { ok: false, error: e instanceof Error ? e.message : "no he podido hablar con el servidor" };
          }
          if (!r.ok) {
            fallos.push(`${d.nombre}: ${r.error}`);
            break;
          }
          if (r.sinTabla) break;
        }
      }
      if (fallos.length > 0) {
        setGuardado((g) => (g ? { ...g, avisos: [...g.avisos, ...fallos.map((f) => `Sin mapa ni parciales de los ficheros de ${f}`)] } : g));
      }
    }

    // Los recorridos (la traza resumida de bici y carrera al aire libre), con el detalle ya guardado: su hora es la de
    // ese detalle. Accesorio como él: un fallo se dice y la importación sigue (volver a soltar el ZIP guarda los que falten).
    if (!parado && deTrazas.length > 0 && !soloCompeticiones) {
      const total = deTrazas.reduce((n, t) => n + t.llamadas.length, 0);
      const estado: EstadoDeRecorridos = { fase: "trabajando", hechas: 0, total, cuenta: { ...CUENTA_DE_TRAZAS_VACIA }, sinColumna: false, fallos: [] };
      setRecorridosImportados({ ...estado });
      atletas: for (const t of deTrazas) {
        for (const llamada of t.llamadas) {
          let r: Awaited<ReturnType<typeof guardarTrazasAction>>;
          try {
            r = await guardarTrazasAction(importacionId, t.atletaId, llamada);
          } catch (e) {
            r = { ok: false, error: e instanceof Error ? e.message : "no he podido hablar con el servidor" };
          }
          estado.hechas++;
          if (!r.ok) {
            estado.fallos = [...estado.fallos, `${t.nombre}: ${r.error}`];
            setRecorridosImportados({ ...estado });
            continue atletas;
          }
          if (r.sinColumna) {
            estado.sinColumna = true;
            break atletas;
          }
          estado.cuenta = {
            guardadas: estado.cuenta.guardadas + r.guardadas,
            yaEstaban: estado.cuenta.yaEstaban + r.yaEstaban,
            sinSuHora: estado.cuenta.sinSuHora + r.sinSuHora,
            pasos: estado.cuenta.pasos + r.pasos,
          };
          setRecorridosImportados({ ...estado });
        }
      }
      setRecorridosImportados({ ...estado, fase: "terminado" });
    }

    // Las competiciones, con las sesiones ya guardadas (reintentar no duplica: casan por fecha).
    if (!parado && deCompeticiones.length > 0) {
      setCompeticiones({ fase: "trabajando", porAtleta: [], parada: null });
      const salida = await guardarCompeticionesEnOrden(importacionId, deCompeticiones, guardarCompeticionesAction);
      setCompeticiones({ fase: salida.parada ? "parado" : "terminado", porAtleta: salida.porAtleta, parada: salida.parada });
      if (salida.parada) parado = true;
    }

    // Los umbrales de cada temporada de su histórico (la misma función que el botón «Calcular» de la ficha) y
    // el TSS con ellos. Uno a uno y solo si nada se paró; si uno falla, se dice y la importación sigue siendo buena.
    if (!parado) {
      // Al reanudar solo la potencia o solo las competiciones, lo ya guardado antes está en el estado de la pantalla.
      if (reanudar && ("entrenos" in reanudar || soloCompeticiones)) {
        for (const a of guardado?.porAtleta ?? []) if (a.guardadas > 0) tocados.set(a.atletaId, a.nombre);
      }
      if (soloCompeticiones) {
        for (const a of potencia?.porAtleta ?? []) if (a.guardadas > 0 || a.completadas > 0) tocados.set(a.atletaId, a.nombre);
      }
    }
    if (!parado && tocados.size > 0) {
      const porAtleta: EstadoDeUmbrales["porAtleta"] = [];
      for (const [atletaId, nombre] of tocados) {
        setUmbrales({ fase: "trabajando", enCurso: nombre, porAtleta: [...porAtleta] });
        let resultado: Awaited<ReturnType<typeof calcularUmbralesDelImportadoAction>>;
        try {
          resultado = await calcularUmbralesDelImportadoAction(importacionId, atletaId);
        } catch (e) {
          resultado = { ok: false, error: e instanceof Error ? e.message : "no he podido hablar con el servidor" };
        }
        porAtleta.push({ atletaId, nombre, resultado });
      }
      setUmbrales({ fase: "terminado", enCurso: null, porAtleta });
    }

    // Las huellas guardadas cuentan ya como «ya estaban», y las listas del servidor cambian.
    olvidarCruces();
    router.refresh();
  }

  function importar() {
    if (motivoApagado !== null) return;
    // La foto del trabajo, AHORA: lo que cambie en la pantalla mientras corre no lo toca.
    const plan = [...aGuardar].map(([ref, p]) => ({
      ref,
      sesiones: p.sesiones,
      yaEstabanSinViajar: p.yaEstabanSinViajar,
      duplicadas: duplicadasDeLaTarjeta(pasada.atletas.find((t) => t.atletaRef === ref)),
      nombre: nombres.get(ref)?.nombre ?? "Atleta",
      nuevo: esRefDeLinea(ref),
    }));
    // De los ficheros de entreno, los de los atletas con potencia que guardar O que completar (un ZIP vuelto a dar
    // cuyas sesiones ya estaban todas): TODOS sus ficheros (el casado es uno a uno).
    const planDeEntrenos = [...entrenos]
      .filter(([, e]) => (e?.aGuardar ?? 0) > 0 || (e?.aCompletar ?? 0) > 0)
      .map(([ref]) => ({ ref, entrenos: entrenosAEnviar(ficherosConEntrenos, ref), nombre: nombres.get(ref)?.nombre ?? "Atleta" }));
    // El detalle de los ficheros (mapa, parciales…): de TODOS los atletas con algún fichero que lo tenga.
    const planDeDetalles = [...entrenos.keys()]
      .map((ref) => ({ ref, entrenos: entrenosConDetalleAEnviar(ficherosConEntrenos, ref), nombre: nombres.get(ref)?.nombre ?? "Atleta" }))
      .filter((p) => p.entrenos.some((e) => e.detalle));
    // Los recorridos: de los atletas con alguno nuevo, TODOS sus ficheros (el casado es uno a uno).
    const planDeTrazas = recorridosSinMigracion
      ? []
      : [...recorridos]
          .filter(([, r]) => (r?.nuevos ?? 0) > 0)
          .map(([ref]) => ({ ref, entrenos: entrenosConTrazaAEnviar(ficherosConEntrenos, ref), nombre: nombres.get(ref)?.nombre ?? "Atleta" }));
    // Las competiciones que se guardan: las seguras y las marcadas, tal como están AHORA.
    const planDeCompeticiones = pasada.atletas
      .map((t) => ({
        ref: t.atletaRef,
        nombre: nombres.get(t.atletaRef)?.nombre ?? "Atleta",
        competiciones: competicionesQueEntran(t, marcadas).map(({ dia, tipo, duracionMin, tramos, confianza }) => ({
          dia,
          tipo,
          duracionMin,
          tramos,
          confianza,
        })),
      }))
      .filter((p) => p.competiciones.length > 0);
    const conFicheros = plan.some((p) => p.sesiones.length > 0) || planDeCompeticiones.length > 0;
    empezarACrear(async () => {
      setGuardado(null);
      setPotencia(null);
      setRecorridosImportados(null);
      setCompeticiones(null);
      setUmbrales(null);
      try {
        const r = await aplicarImportacionAction({
          texto,
          grupoPorDefecto: nombreGrupoPorDefecto,
          gruposQueNoSeCrean: sinCrearVigentes,
          consentimiento: { declarado: consentimiento, version: CONSENTIMIENTO_VERSION },
          resumen: { ...resumenDeLaPasada(pasada, entrenos.values(), recorridosSinMigracion ? [] : recorridos.values()) },
          conFicheros: conFicheros || planDeEntrenos.length > 0 || planDeTrazas.length > 0,
        });
        setResultado(r);
        // Lo declarado vale para esta importación: otra pide su propia casilla.
        if (r.ok || r.importacionId) setConsentimiento(false);
        if (!r.ok || (plan.length === 0 && planDeEntrenos.length === 0 && planDeCompeticiones.length === 0 && planDeTrazas.length === 0)) return;

        // Las líneas nuevas ya tienen id: se traducen sus referencias.
        const idDeLinea = new Map(r.atletas.map((a) => [a.linea, a.id]));
        const trabajos: TrabajoDeAtleta[] = [];
        const avisos: string[] = [];
        for (const p of plan) {
          const atletaId = p.nuevo ? idDeLinea.get(numeroDeRefDeLinea(p.ref) ?? -1) : p.ref;
          if (!atletaId) {
            avisos.push(
              `No he guardado las sesiones de ${p.nombre}: al crear los atletas esa línea ya existía y no sé a quién asignar los ficheros. Elige su atleta en el paso 2 e importa de nuevo.`,
            );
            continue;
          }
          trabajos.push({
            atletaId,
            nombre: p.nombre,
            nuevo: p.nuevo,
            llamadas: trocearSesiones(p.sesiones),
            yaEstabanSinViajar: p.yaEstabanSinViajar,
            duplicadas: p.duplicadas,
          });
        }
        const deEntrenos: TrabajoDeEntrenos[] = [];
        for (const p of planDeEntrenos) {
          const atletaId = esRefDeLinea(p.ref) ? idDeLinea.get(numeroDeRefDeLinea(p.ref) ?? -1) : p.ref;
          if (!atletaId) {
            avisos.push(
              `No he guardado la potencia de los ficheros de entreno de ${p.nombre}: al crear los atletas esa línea ya existía. Elige su atleta en el paso 2 e importa de nuevo.`,
            );
            continue;
          }
          deEntrenos.push({ atletaId, nombre: p.nombre, llamadas: trocearEntrenos(p.entrenos) });
        }
        const deDetalles: NonNullable<TrabajoEnCurso["detalles"]> = [];
        for (const p of planDeDetalles) {
          const atletaId = esRefDeLinea(p.ref) ? idDeLinea.get(numeroDeRefDeLinea(p.ref) ?? -1) : p.ref;
          if (atletaId) deDetalles.push({ atletaId, nombre: p.nombre, llamadas: trocearEntrenos(p.entrenos, DETALLES_POR_LLAMADA) });
        }
        const deTrazas: NonNullable<TrabajoEnCurso["trazas"]> = [];
        for (const p of planDeTrazas) {
          const atletaId = esRefDeLinea(p.ref) ? idDeLinea.get(numeroDeRefDeLinea(p.ref) ?? -1) : p.ref;
          if (atletaId) deTrazas.push({ atletaId, nombre: p.nombre, llamadas: trocearPorBytes(p.entrenos, pesoDeLaTraza) });
        }
        const deCompeticiones: TrabajoDeCompeticiones[] = [];
        for (const p of planDeCompeticiones) {
          const atletaId = esRefDeLinea(p.ref) ? idDeLinea.get(numeroDeRefDeLinea(p.ref) ?? -1) : p.ref;
          if (!atletaId) {
            avisos.push(
              `No he guardado las competiciones de ${p.nombre}: al crear los atletas esa línea ya existía. Elige su atleta en el paso 2 e importa de nuevo.`,
            );
            continue;
          }
          deCompeticiones.push({ atletaId, nombre: p.nombre, competiciones: p.competiciones });
        }
        if (trabajos.length === 0 && deEntrenos.length === 0 && deCompeticiones.length === 0 && deTrazas.length === 0) {
          setGuardado({ fase: "terminado", progreso: null, porAtleta: [], parada: null, avisos });
          return;
        }
        if (trabajos.length === 0 && avisos.length > 0) {
          setGuardado({ fase: "terminado", progreso: null, porAtleta: [], parada: null, avisos });
        }
        setMarcadas(new Set());
        await guardarLasSesiones({
          importacionId: r.importacionId,
          trabajos,
          entrenos: deEntrenos,
          competiciones: deCompeticiones,
          detalles: deDetalles,
          trazas: deTrazas,
          avisos,
        });
      } catch (err) {
        setResultado({
          ok: false,
          error: `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}). No sé si se llegó a crear algo: mira «Importaciones anteriores» antes de volver a intentarlo.`,
          importacionId: null,
          atletas: [],
          gruposCreados: [],
        });
        router.refresh();
      }
    });
  }

  function reintentarLasSesiones() {
    const trabajo = trabajoEnCurso.current;
    const parada = guardado?.parada;
    if (!trabajo || !parada || !guardado) return;
    empezarACrear(async () => {
      await guardarLasSesiones(trabajo, {
        sesiones: { porAtleta: guardado.porAtleta, atleta: parada.atleta, llamada: parada.llamada },
      });
    });
  }

  function reintentarLaPotencia() {
    const trabajo = trabajoEnCurso.current;
    const parada = potencia?.parada;
    if (!trabajo || !parada || !potencia) return;
    empezarACrear(async () => {
      await guardarLasSesiones(trabajo, {
        entrenos: { porAtleta: potencia.porAtleta, atleta: parada.atleta, llamada: parada.llamada },
      });
    });
  }

  function reintentarLasCompeticiones() {
    const trabajo = trabajoEnCurso.current;
    if (!trabajo || competiciones?.fase !== "parado") return;
    empezarACrear(async () => {
      await guardarLasSesiones(trabajo, { competiciones: true });
    });
  }

  function empezarDeNuevo() {
    setTexto("");
    setSinCrear([]);
    setFicheros([]);
    setAvisosDeFicheros([]);
    setAvisoRelleno(null);
    setConsentimiento(false);
    setResultado(null);
    setGuardado(null);
    setPotencia(null);
    setRecorridosImportados(null);
    setCompeticiones(null);
    setUmbrales(null);
    setMarcadas(new Set());
    trabajoEnCurso.current = null;
    olvidarCruces();
  }

  function rellenar() {
    const nombresDeZip = ficheros.flatMap((f) => (f.fichero.nombreDelZip ? [f.fichero.nombre] : []));
    const r = rellenarConLosZip(texto, nombresDeZip, { roster, grupos, grupoPorDefecto: nombreGrupoPorDefecto });
    setTexto(r.texto);
    setAvisoRelleno(
      r.anadidas.length > 0
        ? `He añadido ${plural(r.anadidas.length, "línea", "líneas")} con los nombres de los ZIP${
            r.yaEstaban > 0 ? `; ${plural(r.yaEstaban, "persona ya estaba", "personas ya estaban")} en tu lista o en el cuadro` : ""
          }. Completa el email y el grupo a mano.`
        : "No hay nadie nuevo en los nombres de los ZIP: todos están ya en tu lista o en el cuadro.",
    );
  }

  const zipConNombre = ficheros.filter((f) => f.fichero.nombreDelZip && f.fichero.nombreDelZip.palabras.length > 0).length;

  return (
    <div className="flex flex-col gap-6">
      <PasoAtletas
        texto={texto}
        onTexto={setTexto}
        lineas={lineas}
        repetidas={repetidas}
        gruposNuevos={gruposNuevosDelTexto}
        sinCrear={sinCrear}
        onCrearGrupo={(clave, crear) =>
          setSinCrear((antes) => (crear ? antes.filter((k) => k !== clave) : [...antes.filter((k) => k !== clave), clave]))
        }
        grupos={grupos}
        grupoPorDefectoId={grupoPorDefectoId}
        onGrupoPorDefecto={setGrupoPorDefectoId}
        zipConNombre={zipConNombre}
        onRellenar={rellenar}
        avisoRelleno={avisoRelleno}
        avisoDelEnlace={avisoDelEnlace}
      />

      <PasoFicheros
        ficheros={conAsignacion}
        lista={lista}
        onAnadir={anadirFicheros}
        onQuitar={(id) => setFicheros((antes) => antes.filter((f) => f.id !== id))}
        onElegir={(id, ref) =>
          setFicheros((antes) => antes.map((f) => (f.id === id ? { ...f, eleccion: { tipo: "mano", ref } } : f)))
        }
        leyendo={leyendo}
        avisos={avisosDeFicheros}
      />

      <PasoPasada
        pasada={pasada}
        nombres={nombres}
        nuevas={nuevas}
        existen={existen}
        gruposNuevos={gruposQueSeCrean}
        sesionesNuevas={sesionesNuevas}
        planificadasNuevas={planificadasNuevas}
        temporadasNuevas={temporadasNuevas}
        consentimiento={consentimiento}
        onConsentimiento={setConsentimiento}
        motivoApagado={motivoApagado}
        creando={creando}
        onCrear={importar}
        lectura={{ cargando: cruces.cargando, error: cruces.error, onReintentar: cruces.reintentar }}
        entrenos={entrenos}
        potenciasNuevas={potenciasNuevas}
        potenciasACompletar={potenciasACompletar}
        entrenosSinAtleta={entrenosSinAtleta}
        recorridos={recorridos}
        recorridosNuevos={recorridosNuevos}
        recorridosSinMigracion={recorridosSinMigracion}
        competicionesNuevas={competicionesNuevas}
        competicionesMarcadas={marcadas}
        onMarcarCompeticion={(clave, marcada) =>
          setMarcadas((antes) => {
            const nuevo = new Set(antes);
            if (marcada) nuevo.add(clave);
            else nuevo.delete(clave);
            return nuevo;
          })
        }
      />

      {resultado ? (
        <div ref={zonaDelResultado} className="scroll-mt-4">
          <ResultadoDeCrear
            resultado={resultado}
            grupos={grupos}
            onEmpezarDeNuevo={empezarDeNuevo}
            sesiones={guardado}
            onReintentarSesiones={reintentarLasSesiones}
            reintentando={creando}
            actualizadas={actualizadasDeLaPotencia(potencia)}
            ademas={
              potencia || recorridosImportados || competiciones || umbrales
                ? {
                    nodo: (
                      <>
                        {potencia ? (
                          <PotenciaImportada estado={potencia} onReintentar={reintentarLaPotencia} reintentando={creando} />
                        ) : null}
                        {recorridosImportados ? <RecorridosImportados estado={recorridosImportados} /> : null}
                        {competiciones ? (
                          <CompeticionesGuardadas
                            estado={competiciones}
                            onReintentar={reintentarLasCompeticiones}
                            reintentando={creando}
                          />
                        ) : null}
                        {umbrales ? <UmbralesCalculados estado={umbrales} /> : null}
                      </>
                    ),
                    guardado: potenciasGuardadas(potencia) + recorridosGuardados(recorridosImportados) + competicionesGuardadas(competiciones),
                    trabajando:
                      potencia?.fase === "trabajando" ||
                      recorridosImportados?.fase === "trabajando" ||
                      competiciones?.fase === "trabajando" ||
                      umbrales?.fase === "trabajando",
                  }
                : null
            }
          />
        </div>
      ) : null}

      <ImportacionesAnteriores anteriores={anteriores} />
    </div>
  );
}
