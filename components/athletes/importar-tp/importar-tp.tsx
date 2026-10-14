"use client";

/**
 * LA PANTALLA DE IMPORTACIÓN DE TRAININGPEAKS — los tres pasos en UNA página
 * (atletas · ficheros · pasada en seco), el resultado de crear con su
 * «Deshacer» y «Importaciones anteriores».
 *
 * Aquí vive solo el ESTADO y el cableado; las reglas están en
 * `lib/importacion-tp/` (qué estado tiene cada línea, a quién se asigna cada
 * fichero, qué cifras salen de la pasada en seco) y la pintura en los pasos.
 * Lo que sale de la página es TEXTO y banderas hacia `aplicarImportacionAction`:
 * los ZIP se abren en el navegador y no viajan (un server action admite 1 MB).
 *
 * ## Qué recalcula qué
 *
 *   texto + roster + grupos ──► líneas (leerAlta) ──► candidatos
 *   candidatos + ficheros + elecciones ──► asignación de cada fichero
 *   asignaciones ──► pasada en seco (solo cuando CAMBIA alguna asignación: con
 *   decenas de miles de filas no se recalcula por cada tecla del cuadro).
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
import { asignarFichero, candidatos, rellenarConLosZip, esRefDeLinea } from "@/lib/importacion-tp/asignar-ficheros";
import { CONSENTIMIENTO_VERSION } from "@/lib/importacion-tp/consentimiento";
import { leerFicheroDeTp } from "@/lib/importacion-tp/leer-fichero";
import { pasadaEnSeco } from "@/lib/importacion-tp/pasada-en-seco";
import { resumenDeLaPasada } from "@/lib/importacion-tp/resumen";
import { aplicarImportacionAction } from "@/app/(app)/athletes/importar/importar-actions";
import { ImportacionesAnteriores } from "./importaciones-anteriores";
import { PasoAtletas } from "./paso-atletas";
import { PasoFicheros, type FicheroConAsignacion, type FicheroEnPantalla } from "./paso-ficheros";
import { PasoPasada, type NombreDeAtleta } from "./paso-pasada";
import { ResultadoDeCrear } from "./resultado-de-crear";
import { plural } from "./formato";

export interface ImportarTpProps {
  roster: AtletaDelRoster[];
  grupos: GrupoExistente[];
  /** Grupo que llega en `?grupo=`: se da a las líneas que no traen uno. */
  grupoInicialId: string | null;
  avisoDelEnlace: string | null;
  anteriores: LecturaDeAnteriores;
  nombreDeLaMigracion: string;
}

const SEPARADOR_DE_CLAVE = "\u0001";

let contador = 0;
const idNuevo = () => `f${++contador}`;

export function ImportarTp({
  roster,
  grupos,
  grupoInicialId,
  avisoDelEnlace,
  anteriores,
  nombreDeLaMigracion,
}: ImportarTpProps) {
  const router = useRouter();

  const [texto, setTexto] = React.useState("");
  const [grupoPorDefectoId, setGrupoPorDefectoId] = React.useState(grupoInicialId ?? "");
  const [sinCrear, setSinCrear] = React.useState<string[]>([]);
  const [ficheros, setFicheros] = React.useState<FicheroEnPantalla[]>([]);
  const [leyendo, setLeyendo] = React.useState<{ hechos: number; total: number } | null>(null);
  const [avisosDeFicheros, setAvisosDeFicheros] = React.useState<string[]>([]);
  const [avisoRelleno, setAvisoRelleno] = React.useState<string | null>(null);
  const [consentimiento, setConsentimiento] = React.useState(false);
  const [resultado, setResultado] = React.useState<ResultadoAplicar | null>(null);
  const [creando, empezarACrear] = React.useTransition();
  const zonaDelResultado = React.useRef<HTMLDivElement>(null);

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
          f.fichero.lectura.ok ? (f.fichero.nombreDelZip?.palabras ?? null) : null,
          f.eleccion,
          lista,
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
        const fichero = await leerFicheroDeTp(archivo.name, await archivo.arrayBuffer());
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
          },
        });
      }
      setLeyendo({ hechos: i + 1, total: nuevosArchivos.length });
    }
    setFicheros((antes) => [...antes, ...leidos]);
    setLeyendo(null);
  }

  /* ---- Paso 3: la pasada en seco ------------------------------------ */
  // La pasada solo depende de QUÉ atleta tiene cada fichero: la clave evita
  // recalcular decenas de miles de filas por cada tecla del cuadro del paso 1.
  const claveDeAsignaciones = conAsignacion.map((f) => f.asignacion.ref ?? "").join(SEPARADOR_DE_CLAVE);
  const refsDeLaClave = React.useMemo(
    () => (claveDeAsignaciones === "" ? [] : claveDeAsignaciones.split(SEPARADOR_DE_CLAVE)),
    [claveDeAsignaciones],
  );
  const pasada = React.useMemo(
    () =>
      pasadaEnSeco(
        ficheros.flatMap((f, i) => {
          const l = f.fichero.lectura;
          if (!l.ok) return [];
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
      ),
    [ficheros, refsDeLaClave],
  );

  const nombres = React.useMemo(() => {
    const m = new Map<string, NombreDeAtleta>();
    for (const c of lista) {
      m.set(c.ref, { nombre: `${c.nombre} ${c.apellidos}`.trim(), nueva: esRefDeLinea(c.ref) });
    }
    return m;
  }, [lista]);

  const motivoApagado: string | null =
    anteriores.estado === "falta_migracion"
      ? `Falta aplicar la migración ${nombreDeLaMigracion}: sin ella no se puede apuntar la importación.`
      : errores > 0
        ? `Arregla ${plural(errores, "línea con error", "líneas con error")} del paso 1 antes de crear.`
        : nuevas === 0
          ? lineas.length === 0
            ? "Pega al menos un atleta en el paso 1."
            : "No hay atletas nuevos que crear: todos ya están en tu lista."
          : !consentimiento
            ? "Marca la casilla del consentimiento para poder crear."
            : null;

  function crear() {
    if (motivoApagado !== null) return;
    empezarACrear(async () => {
      try {
        const r = await aplicarImportacionAction({
          texto,
          grupoPorDefecto: nombreGrupoPorDefecto,
          gruposQueNoSeCrean: sinCrearVigentes,
          consentimiento: { declarado: consentimiento, version: CONSENTIMIENTO_VERSION },
          resumen: { ...resumenDeLaPasada(pasada) },
        });
        setResultado(r);
        // Lo declarado vale para esta importación: otra pide su propia casilla.
        if (r.ok || r.importacionId) setConsentimiento(false);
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

  function empezarDeNuevo() {
    setTexto("");
    setSinCrear([]);
    setFicheros([]);
    setAvisosDeFicheros([]);
    setAvisoRelleno(null);
    setConsentimiento(false);
    setResultado(null);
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
        consentimiento={consentimiento}
        onConsentimiento={setConsentimiento}
        motivoApagado={motivoApagado}
        creando={creando}
        onCrear={crear}
      />

      {resultado ? (
        <div ref={zonaDelResultado} className="scroll-mt-4">
          <ResultadoDeCrear resultado={resultado} grupos={grupos} onEmpezarDeNuevo={empezarDeNuevo} />
        </div>
      ) : null}

      <ImportacionesAnteriores anteriores={anteriores} nombreDeLaMigracion={nombreDeLaMigracion} />
    </div>
  );
}
