"use client";

/**
 * tabla-del-mapa.tsx — LA TABLA del mapa de temporada (del grupo o de un
 * atleta), con el aspecto de la Foto del plan (`periodization-foto.tsx`,
 * mismas clases en `estilo-tabla-de-semanas.ts`): semanas en columnas
 * agrupadas por MES y, en filas, las carreras en su semana, el bloque de cada
 * deporte, el bloque, el tipo de semana, las horas, CTL, TSB y la gráfica de
 * forma (`forma-prevista.tsx`) alineada con las mismas columnas.
 *
 * Abarca la TEMPORADA entera (`semanasDeLaTemporada`): del inicio del plan a
 * la última carrera del grupo o de un subgrupo más su transición. Lo que el
 * plan aún no cubre sale rayado (sin texto: se crean solas al pasar de mes).
 *
 * Para PLANIFICAR (queja del entrenador, 15-oct-2026: «no se puede planificar
 * bien»): columnas-semana anchas (`SEMANA_PX`) con scroll horizontal SOLO
 * dentro de la tabla, la columna de etiquetas fija, ajuste por semana
 * (scroll-snap), ◀ ▶ y un selector de mes para saltar, y al abrir se centra
 * en la semana abierta, en hoy o en el inicio del plan.
 *
 * Gestos (los decide `mapa-de-temporada.tsx` con `onCambio`):
 *   · tocar la celda de un deporte → pop-up SOLO de ese deporte. Si está en
 *     blanco y en el bloque hay calidad puesta, enseña la zona deducida de lo
 *     puesto («Z5 · puesto», `casilla-deducida.ts`, `contenido-de-casilla.tsx`)
 *     y el pop-up la propone; si es suya y no cuadra, lleva un punto;
 *   · tocar la del bloque → el de sus semanas, descarga, nombre y horas, y
 *     además abre su MINI SEMANA debajo de la tabla (`onBloque`, si la
 *     pantalla la tiene: `mini-semana-del-bloque.tsx`);
 *   · ARRASTRAR el asa del límite de un bloque (dedo o ratón, 44 px, por
 *     semanas) → el mismo cambio que «semanas − N +» del pop-up
 *     (`cambiarSemanas` del borrador): se ve al momento y se guarda con
 *     «Guardar cambios…»;
 *   · tocar el lunes de una semana (o su CTL o TSB) → abre esa semana
 *     debajo (`onSemana`, si la pantalla tiene vista de semana);
 *   · tocar el tipo de una semana → carga ↔ descarga;
 *   · tocar sus HORAS → un campo pequeño anclado a la celda para ponerlas a
 *     mano (`ponerHorasDeSemana`, `horas-a-mano.ts`; vacío = lo calculado).
 *     La celda con horas a mano va subrayada, como el tipo a mano.
 *
 * LA TEMPORADA SIN COSTURA (23-oct-2026): las temporadas VECINAS del
 * contenedor abierto (`vecinas`, `temporadas-vecinas.ts`) salen seguidas, en
 * SOLO LECTURA: sus bloques y casillas, atenuados, y su tipo de semana. Tocar
 * uno pasa a esa temporada (`enlaceAVecina`, `?plan=` + `?mes=`). Los bloques
 * no cruzan de una a otra.
 */

import * as React from "react";
import Link from "next/link";
import { GripVertical } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { mascaraDeLados, useLadosDesplazables } from "@/components/ui/desplazamiento-horizontal";
import { formatHorasMinutos, formatNumber, formatNumberConSigno } from "@/lib/format";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import { formatShortDate, parseDate } from "@/lib/periodization/utils";
import {
  DEPORTES_DEL_MAPA,
  NOMBRE_DEL_DEPORTE,
  SEMANAS_MAX,
  alternarSemana,
  cambiarSemanas,
  estadoDeCasilla,
  finDeBloque,
  inicioDeBloque,
  nombreDeBloque,
  notaDeCasilla,
  ponerCasilla,
  ponerHorasDeSemana,
  semanasDelBorrador,
  semanasTotales,
  textoCortoDeCasilla,
  textoDeTramo,
  type BorradorDelMapa,
  type DeporteDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import { carrilesDeCarreras, lunesDe, semanaDeFecha, semanasDeLaTemporada } from "@/lib/periodization/mapa-temporada/temporada";
import type { MapaTemporada, SemanaMapa } from "@/lib/periodization/mapa-temporada/tipos";
import {
  esSemanaDeDescarga,
  siguienteSemanaAMano,
  textoDeSemanaAMano,
  tipoDeSemanaDelMapa,
} from "@/lib/periodization/mapa-temporada/descargas";
import type { CarreraDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import { horasFrenteAlMapa } from "@/lib/periodization/mapa-temporada/horas-de-la-mini-semana";
import {
  BLOCK_START_CLS,
  CELL_CLS,
  CLASE_TIPO_DE_SEMANA,
  EMPTY_CELL_CLS,
  LETRA_TIPO_DE_SEMANA,
  ROW_LABEL_CLS,
  ZEBRA_ROW_CLS,
} from "../estilo-tabla-de-semanas";
import { SEMANA_PX, SaltosDeSemanas, etiquetaDeMes, useDesplazamientoPorSemanas } from "../desplazamiento-por-semanas";
import { DetalleDeCarrera } from "./detalle-de-carrera";
import { avisosALaVista } from "./avisos-del-mapa";
import { EditorDeBloque, EditorDeCasilla, EditorDeHorasDeSemana } from "./editor-de-bloque";
import { COLOR_ATL, COLOR_CTL, COLOR_TSB_POSITIVO, FormaPrevista } from "./forma-prevista";
import { esEstimada, type LoPuestoPorZona } from "@/lib/periodization/carga-del-plan";
import { claveDeLectura, lecturasDelBorrador } from "@/lib/periodization/mapa-temporada/casilla-deducida";
import { ContenidoDeCasilla, etiquetaDeLectura } from "./contenido-de-casilla";
import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import {
  columnasVecinas,
  lunesDeLasVecinas,
  nombreDeBloqueVecino,
  type TemporadaVecina,
} from "@/lib/periodization/mapa-temporada/temporadas-vecinas";
import type { FormaDeSemanaVecina } from "@/lib/periodization/mapa-temporada/forma-de-las-vecinas";
import { focoDeLaMiniSemana, sesionesDelDeporte, tiposConMiniSemana } from "@/lib/periodization/mapa-temporada/mini-semana-del-mapa";

const SIN_VECINAS: ReadonlyArray<TemporadaVecina> = [];

/** Ancho de la columna de etiquetas (fija al desplazar). */
const ETIQUETA_PX = 96;

/** La etiqueta corta de cada deporte (la columna de etiquetas es estrecha). */
const ETIQUETA_DEPORTE: Record<DeporteDelMapa, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Fuerza",
};

const TINTE: Record<DeporteDelMapa, string> = {
  natacion: "bg-discipline-natacion/15",
  ciclismo: "bg-discipline-ciclismo/15",
  carrera: "bg-discipline-carrera/15",
  gimnasio: "bg-violet-500/15",
};

const RAYADO = "bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,var(--color-border)_4px,var(--color-border)_5px)]";

type Tramo =
  | { tipo: "bloque"; indice: number; desde: number; span: number }
  | { tipo: "sin_plan"; desde: number; span: number }
  | { tipo: "vecino"; vecina: number; bloque: number; desde: number; span: number };

/** Lo de una temporada vecina se ve, atenuado, y no se edita aquí. */
const VECINA_CLS = "bg-muted/20 text-muted-foreground";

/** El TSB y la rampa con su signo: el mismo formato que la Foto (`formatNumberConSigno`). */
const signo = (n: number) => formatNumberConSigno(n, 0);

export type SeleccionDelMapa = { bloque: number; deporte: DeporteDelMapa | null };

/** El arrastre del límite derecho del bloque `bloque`, `delta` semanas. */
type Arrastre = { bloque: number; x0: number; delta: number; min: number; max: number };

export function TablaDelMapa({
  borrador,
  mapa,
  carreras,
  seleccion,
  onSeleccionar,
  onCambio,
  horasDeReferencia,
  cicloPorDefecto,
  casillasCompletas,
  loPuesto = null,
  verComoNombre,
  hoy,
  semanaAbierta,
  onSemana,
  onBloque,
  miniSemanas = null,
  barra,
  vecinas = SIN_VECINAS,
  formaDeVecinas,
  enlaceAVecina,
}: {
  borrador: BorradorDelMapa;
  mapa: MapaTemporada;
  carreras: CarreraDelMapa[];
  seleccion: SeleccionDelMapa | null;
  onSeleccionar: (s: SeleccionDelMapa | null) => void;
  onCambio: (r: Resultado<BorradorDelMapa>) => boolean;
  horasDeReferencia: number | null;
  cicloPorDefecto: number | null;
  casillasCompletas: boolean;
  /** Lo puesto en el calendario del dueño, por zona: deduce las casillas en blanco. */
  loPuesto?: LoPuestoPorZona | null;
  verComoNombre: string | null;
  hoy: string;
  /** Lunes de la semana abierta debajo (o null). */
  semanaAbierta: string | null;
  /** Abrir una semana debajo; sin él, las semanas no se abren. */
  onSemana?: (lunes: string) => void;
  /** Tocar un bloque (además de su pop-up): abre su mini semana debajo. */
  onBloque?: (indice: number) => void;
  /**
   * La mini semana de cada bloque: en los que la tienen propia, la zona de foco
   * y «sin carga» de cada casilla son lo derivado de ella (solo lectura; tocar
   * la zona abre la mini semana), no lo que él escribió.
   */
  miniSemanas?: ReadonlyArray<MiniSemanaDelBloque> | null;
  /** Lo que va en la fila de los saltos, a su derecha («CTL de»). */
  barra?: React.ReactNode;
  /** Las temporadas vecinas del contenedor abierto, en solo lectura. */
  vecinas?: ReadonlyArray<TemporadaVecina>;
  /**
   * Por lunes, las horas (de sus bloques) y el CTL/TSB REAL de las semanas de
   * las vecinas (`formaDeLasVecinas`); atenuadas, en solo lectura. Sin dato, «·».
   */
  formaDeVecinas?: ReadonlyMap<string, FormaDeSemanaVecina>;
  /** A dónde lleva tocar la semana `lunes` de la vecina `planId` (su temporada). */
  enlaceAVecina?: (planId: string, lunes: string) => string;
}) {
  const [carreraAbierta, setCarreraAbierta] = React.useState<string | null>(null);
  const [arrastre, setArrastre] = React.useState<Arrastre | null>(null);
  /** Lunes de la semana con el campo de horas abierto. */
  const [horasAbiertas, setHorasAbiertas] = React.useState<string | null>(null);

  // Mientras se arrastra un límite, la tabla pinta el borrador con el límite
  // ya movido (el mismo gesto que se aplicará al soltar).
  const vista = React.useMemo(() => {
    if (!arrastre || arrastre.delta === 0) return borrador;
    const b = borrador.bloques[arrastre.bloque];
    const r = b ? cambiarSemanas(borrador, arrastre.bloque, b.semanas + arrastre.delta) : null;
    return r?.ok ? r.borrador : borrador;
  }, [arrastre, borrador]);

  const semanas = React.useMemo(
    () =>
      semanasDeLaTemporada({
        semanasDelPlan: semanasDelBorrador(vista),
        inicioDelPlan: vista.inicio,
        carreras: carreras.map((c) => ({ fecha: c.fecha, diasTransicion: c.transicion?.dias ?? 0 })),
        alcance: lunesDeLasVecinas(vecinas),
      }),
    [vista, carreras, vecinas],
  );
  /** Por lunes, la semana de una vecina (las que el plan abierto no tiene). */
  const deVecina = React.useMemo(() => columnasVecinas(vecinas), [vecinas]);
  const lunes = React.useMemo(() => semanas.map((s) => s.lunes), [semanas]);
  /** Las sesiones de la mini semana PROPIA de un bloque (por su id), o null. */
  const sesionesDeLaMiniSemana = React.useCallback(
    (id: string | null) => {
      const m = id ? miniSemanas?.find((x) => x.mesocicloId === id) : null;
      return m?.propia && m.sesiones.length > 0 ? m.sesiones : null;
    },
    [miniSemanas],
  );
  // Lo que se PINTA: con mini semana, la zona de foco y «sin carga» derivadas; lo escrito sigue en `vista`.
  const vistaPintada = React.useMemo(
    () =>
      miniSemanas
        ? { ...vista, bloques: vista.bloques.map((b) => ({ ...b, tipos: tiposConMiniSemana(b.tipos, sesionesDeLaMiniSemana(b.id)) })) }
        : vista,
    [vista, miniSemanas, sesionesDeLaMiniSemana],
  );
  // Horas de la mini semana frente al mapa: solo el número, en los bloques que la tienen propia.
  const frenteAlMapa = React.useMemo(
    () => (miniSemanas ? horasFrenteAlMapa(mapa, borrador, sesionesDeLaMiniSemana) : new Map<string, { excesoS: number; holguraS: number }>()),
    [mapa, borrador, miniSemanas, sesionesDeLaMiniSemana],
  );
  const lecturas = React.useMemo(() => lecturasDelBorrador(vistaPintada, loPuesto), [vistaPintada, loPuesto]);
  const n = semanas.length;

  const tramos = React.useMemo(() => {
    const out: Tramo[] = [];
    semanas.forEach((s, i) => {
      const ultimo = out[out.length - 1];
      const v = s.bloque == null ? deVecina.get(s.lunes) : undefined;
      if (v) {
        if (ultimo?.tipo === "vecino" && ultimo.vecina === v.vecina && ultimo.bloque === v.bloque) ultimo.span += 1;
        else out.push({ tipo: "vecino", vecina: v.vecina, bloque: v.bloque, desde: i, span: 1 });
      } else if (s.bloque == null) {
        if (ultimo?.tipo === "sin_plan") ultimo.span += 1;
        else out.push({ tipo: "sin_plan", desde: i, span: 1 });
      } else if (ultimo?.tipo === "bloque" && ultimo.indice === s.bloque) ultimo.span += 1;
      else out.push({ tipo: "bloque", indice: s.bloque, desde: i, span: 1 });
    });
    return out;
  }, [semanas, deVecina]);

  /** La celda de solo lectura de un tramo de una vecina: tocarla pasa a su temporada. */
  const celdaVecina = (t: Extract<Tramo, { tipo: "vecino" }>, contenido: React.ReactNode, etiqueta: string) => {
    const v = vecinas[t.vecina]!;
    const href = enlaceAVecina?.(v.id, lunes[t.desde]!);
    const cls = "flex min-h-11 w-full flex-col items-center justify-center overflow-hidden px-1 text-center text-xs leading-tight";
    return href ? (
      <Link href={href} scroll={false} aria-label={etiqueta} title={etiqueta} className={cls} data-temporada-vecina={v.id}>
        {contenido}
      </Link>
    ) : (
      <span title={etiqueta} className={cls}>
        {contenido}
      </span>
    );
  };

  const inicioDeTramo = new Set(tramos.map((t) => t.desde));
  const porSemana = new Map<number, CarreraDelMapa[]>();
  for (const c of [...carreras].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const i = semanaDeFecha(lunes, c.fecha);
    if (i != null) porSemana.set(i, [...(porSemana.get(i) ?? []), c]);
  }
  // Las banderas de las carreras: el ancho de su nombre, en columnas de SEMANA_PX.
  const carriles = carrilesDeCarreras(
    [...porSemana.entries()].flatMap(([semana, lista]) =>
      // Como mucho 4 semanas: el nombre se corta donde empieza la siguiente de su carril (entero en su pop-up).
      lista.map((c) => ({ item: c, semana, ancho: Math.min(4, Math.ceil((c.nombre.length * 6 + 24) / SEMANA_PX)), delGrupo: c.delGrupo })),
    ),
    n,
  ).map((carril) => carril.map((x) => ({ c: x.item, semana: x.semana, hasta: x.hasta })));
  if (carriles.length === 0) carriles.push([]);
  const semanaDelMapa = new Map(mapa.semanas.map((s) => [s.inicio, s] as const));
  const iAbierta = semanaAbierta ? lunes.indexOf(semanaAbierta) : -1;
  const columna = (i: number, extra?: string) =>
    cn(
      CELL_CLS,
      "px-0 text-center font-sans text-xs tabular-nums",
      inicioDeTramo.has(i) && BLOCK_START_CLS,
      porSemana.has(i) && "bg-destructive/[0.06]",
      i === iAbierta && "bg-primary/10",
      extra,
    );

  /* ---------------------------- scroll y saltos ---------------------------- */

  // La semana en la que se centra al abrir (solo al abrir: después manda él): la abierta, hoy, o el inicio del plan.
  const desplazamiento = useDesplazamientoPorSemanas({
    lunes,
    etiquetaPx: ETIQUETA_PX,
    hoy,
    candidatosIniciales: [semanaAbierta, lunesDe(hoy), vista.inicio],
  });
  const { scroller, leerMes, meses } = desplazamiento;
  // Solo el borde DERECHO se desvanece: a la izquierda va la columna fija de
  // etiquetas, y para saltar ya están ◀ ▶ arriba.
  const { derecha: hayMasALaDerecha } = useLadosDesplazables(scroller);

  /* ------------------------------- arrastre -------------------------------- */

  function empezarArrastre(e: React.PointerEvent<HTMLElement>, i: number) {
    const b = borrador.bloques[i];
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const siguiente = borrador.bloques[i + 1];
    setArrastre({
      bloque: i,
      x0: e.clientX,
      delta: 0,
      min: 1 - b.semanas,
      max: siguiente ? siguiente.semanas - 1 : SEMANAS_MAX - semanasTotales(borrador),
    });
  }
  function moverArrastre(e: React.PointerEvent<HTMLElement>) {
    if (!arrastre) return;
    const d = Math.max(arrastre.min, Math.min(arrastre.max, Math.round((e.clientX - arrastre.x0) / SEMANA_PX)));
    if (d !== arrastre.delta) setArrastre({ ...arrastre, delta: d });
  }
  function soltarArrastre() {
    const a = arrastre;
    setArrastre(null);
    if (!a || a.delta === 0) return;
    const b = borrador.bloques[a.bloque];
    if (b) onCambio(cambiarSemanas(borrador, a.bloque, b.semanas + a.delta));
  }

  /* -------------------------------- celdas --------------------------------- */

  const celdaDeSemana = (i: number, contenido: React.ReactNode, titulo?: string) =>
    onSemana ? (
      <button
        type="button"
        title={titulo}
        onClick={() => onSemana(lunes[i]!)}
        aria-label={`Semana del ${formatShortDate(lunes[i]!)}`}
        aria-pressed={i === iAbierta}
        className="block h-full min-h-6 w-full pointer-coarse:min-h-11"
      >
        {contenido}
      </button>
    ) : (
      contenido
    );

  const filaPorSemana = (etiqueta: React.ReactNode, celda: (i: number, s: SemanaMapa | undefined) => { texto: React.ReactNode; cls?: string; titulo?: string }) => (
    <tr className={ZEBRA_ROW_CLS}>
      <td className={ROW_LABEL_CLS}>{etiqueta}</td>
      {semanas.map((s, i) => {
        const c = celda(i, semanaDelMapa.get(s.lunes));
        return (
          <td key={s.lunes} className={columna(i, cn(onSemana && "p-0", c.cls))} title={onSemana ? undefined : c.titulo}>
            {celdaDeSemana(i, c.texto, c.titulo)}
          </td>
        );
      })}
    </tr>
  );

  /** La forma de la semana `i` si es de una vecina (el abierto no la tiene). */
  const vecinaDe = (i: number) => {
    const sem = semanas[i];
    return sem && sem.bloque == null ? formaDeVecinas?.get(sem.lunes) : undefined;
  };

  const hayForma = mapa.semanas.some((s) => s.ctl != null);
  const carrerasEnLaForma = [...porSemana.entries()].flatMap(([semana, lista]) =>
    lista.map((c) => ({
      clave: c.clave,
      semana,
      dia: Math.round((parseDate(c.fecha).getTime() - parseDate(lunes[semana]!).getTime()) / 86_400_000),
    })),
  );

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Saltos: ◀ mes ▶, y «CTL de» */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <SaltosDeSemanas d={desplazamiento} />
        {barra}
      </div>

      <div
        ref={scroller}
        data-mapa-scroll
        onScroll={leerMes}
        className="snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md border border-border"
        style={{ scrollPaddingLeft: ETIQUETA_PX, ...mascaraDeLados({ izquierda: false, derecha: hayMasALaDerecha }) }}
      >
        <table className="table-fixed border-collapse text-xs" style={{ width: ETIQUETA_PX + n * SEMANA_PX }}>
          <colgroup>
            <col style={{ width: ETIQUETA_PX }} />
            {semanas.map((s) => (
              <col key={s.lunes} style={{ width: SEMANA_PX }} />
            ))}
          </colgroup>
          <thead className="bg-background">
            <tr>
              <th className={cn(ROW_LABEL_CLS, "z-30")}>Mes</th>
              {meses.map((m, k) => (
                <th key={m.mes} colSpan={m.semanas} className={cn(CELL_CLS, BLOCK_START_CLS, "truncate text-left text-xs font-semibold")}>
                  <span className="sticky left-24 px-1">{etiquetaDeMes(m.mes, k)}</span>
                </th>
              ))}
            </tr>
            <tr>
              <th className={cn(ROW_LABEL_CLS, "z-30")}>Lunes</th>
              {semanas.map((s, i) => (
                <th key={s.lunes} data-lunes={s.lunes} className={columna(i, cn("snap-start font-normal", onSemana && "p-0", i === iAbierta ? "font-semibold text-primary" : "text-muted-foreground"))}>
                  {celdaDeSemana(i, Number(s.lunes.slice(8)))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Carreras, en su semana */}
            <tr>
              <td className={ROW_LABEL_CLS}>Carreras</td>
              <td colSpan={n} className={cn(CELL_CLS, "p-0")}>
                <div className="flex flex-col py-0.5">
                  {carriles.map((carril, k) => (
                    <div key={k} className="relative h-8 pointer-coarse:h-11">
                      {carril.map(({ c, semana, hasta }) => (
                        <Popover key={c.clave} open={carreraAbierta === c.clave} onOpenChange={(o) => setCarreraAbierta(o ? c.clave : null)}>
                          <PopoverTrigger
                            render={
                              <button
                                type="button"
                                title={`${c.nombre} · ${formatShortDate(c.fecha)}`}
                                aria-label={`${c.prioridad} · ${c.nombre} · ${formatShortDate(c.fecha)}`}
                                style={{ left: `${(semana / n) * 100}%`, maxWidth: `${((hasta - semana) / n) * 100}%` }}
                                className={cn(
                                  "absolute inset-y-0.5 flex items-center gap-1 overflow-hidden rounded-r-sm pointer-coarse:inset-y-0 border border-l-2 px-1 text-left text-[11px] leading-none whitespace-nowrap",
                                  c.delGrupo
                                    ? "border-destructive/50 border-l-destructive bg-destructive/10 text-destructive"
                                    : "border-dashed border-primary/60 border-l-primary bg-primary/5 text-primary",
                                  carreraAbierta === c.clave && "ring-2 ring-ring/50",
                                )}
                              >
                                <b className="shrink-0">{c.prioridad}</b>
                                <span className="truncate">{c.nombre}</span>
                              </button>
                            }
                          />
                          <PopoverContent className="w-72">
                            <DetalleDeCarrera
                              carrera={c}
                              delMotor={mapa.carreras.find((x) => x.carrera.id === c.clave) ?? null}
                              verComoNombre={verComoNombre}
                            />
                          </PopoverContent>
                        </Popover>
                      ))}
                    </div>
                  ))}
                </div>
              </td>
            </tr>

            {/* Un bloque por deporte */}
            {DEPORTES_DEL_MAPA.map((d) => (
              <tr key={d}>
                <td className={ROW_LABEL_CLS} data-ayuda={d === DEPORTES_DEL_MAPA[0] ? "mapa-deportes" : undefined}>
                  {ETIQUETA_DEPORTE[d]}
                </td>
                {tramos.map((t) => {
                  if (t.tipo === "sin_plan") {
                    return <td key={`s${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, RAYADO)} />;
                  }
                  if (t.tipo === "vecino") {
                    const v = vecinas[t.vecina]!;
                    const texto = textoCortoDeCasilla(v.guardado.bloques[t.bloque]!.tipos, d);
                    return (
                      <td key={`v${t.vecina}-${t.bloque}-${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "p-0", VECINA_CLS)}>
                        {celdaVecina(t, texto, `${NOMBRE_DEL_DEPORTE[d]}, ${nombreDeBloqueVecino(v, t.bloque)}: ${texto || "vacío"}`)}
                      </td>
                    );
                  }
                  const b = vista.bloques[t.indice]!;
                  const pintada = vistaPintada.bloques[t.indice]!.tipos;
                  const estado = estadoDeCasilla(pintada, d);
                  const texto = textoCortoDeCasilla(pintada, d);
                  const nota = notaDeCasilla(pintada, d);
                  const delasSesiones = d === "gimnasio" ? [] : sesionesDelDeporte(sesionesDeLaMiniSemana(b.id), d);
                  const derivada = delasSesiones.length > 0 ? focoDeLaMiniSemana(delasSesiones) : null;
                  const lectura = lecturas.get(claveDeLectura(t.indice, d));
                  const abierto = seleccion?.bloque === t.indice && seleccion.deporte === d;
                  const titulo = `${nombreDeBloque(vista, t.indice)} · ${textoDeTramo(inicioDeBloque(vista, t.indice), finDeBloque(vista, t.indice), b.semanas)}`;
                  return (
                    <td key={b.clave} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "p-0")}>
                      <Popover open={abierto && !arrastre} onOpenChange={(o) => onSeleccionar(o ? { bloque: t.indice, deporte: d } : null)}>
                        <PopoverTrigger
                          render={
                            <button
                              type="button"
                              title={[texto, nota].filter(Boolean).join(" · ") || undefined}
                              aria-label={`${NOMBRE_DEL_DEPORTE[d]}, ${nombreDeBloque(vista, t.indice)}: ${
                                estado === "no_entra" ? "no entra" : texto || "vacío"
                              }${nota ? `. Nota: ${nota}` : ""}${etiquetaDeLectura(lectura)}`}
                              className={cn(
                                "relative flex min-h-11 w-full items-center justify-center overflow-hidden px-1 text-center text-xs leading-tight",
                                estado === "a_mano" && TINTE[d],
                                estado === "no_entra" && cn(RAYADO, EMPTY_CELL_CLS),
                                abierto && "outline-2 -outline-offset-2 outline-primary",
                              )}
                            >
                              <ContenidoDeCasilla texto={texto} nota={nota} lectura={lectura} />
                            </button>
                          }
                        />
                        <PopoverContent className="w-80">
                          <EditorDeCasilla
                            key={`${b.clave}|${d}`}
                            deporte={d}
                            titulo={titulo}
                            casilla={b.tipos[d]}
                            onCambio={(c) => onCambio(ponerCasilla(borrador, t.indice, d, c))}
                            casillasCompletas={casillasCompletas}
                            zonaPropuesta={lectura?.tipo === "deducida" ? lectura.zonas : null}
                            derivada={derivada}
                            onAbrirMiniSemana={
                              derivada && onBloque
                                ? () => {
                                    onSeleccionar(null);
                                    onBloque(t.indice);
                                  }
                                : undefined
                            }
                          />
                        </PopoverContent>
                      </Popover>
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* Bloque: tocar abre su pop-up; el asa de su borde derecho se arrastra */}
            <tr className="border-b-2 border-b-border">
              <td className={ROW_LABEL_CLS} data-ayuda="mapa-bloques">
                Bloque
              </td>
              {tramos.map((t) => {
                if (t.tipo === "sin_plan") {
                  // Semanas que aún no existen: rayadas y sin texto (la temporada es
                  // continua desde el 23-oct-2026: se crean solas al pasar de mes).
                  return (
                    <td key={`s${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "text-center text-[11px]", EMPTY_CELL_CLS)} />
                  );
                }
                if (t.tipo === "vecino") {
                  const v = vecinas[t.vecina]!;
                  const nombre = nombreDeBloqueVecino(v, t.bloque);
                  return (
                    <td key={`v${t.vecina}-${t.bloque}-${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "p-0", VECINA_CLS)}>
                      {celdaVecina(
                        t,
                        <>
                          <span className="line-clamp-1 font-medium">{nombre}</span>
                          <span className="font-mono">{t.span}</span>
                        </>,
                        nombre,
                      )}
                    </td>
                  );
                }
                const b = vista.bloques[t.indice]!;
                const abierto = seleccion?.bloque === t.indice && seleccion.deporte == null;
                const arrastrando = arrastre?.bloque === t.indice;
                const semanasDelBloque = semanas
                  .filter((x) => x.bloque === t.indice)
                  .map((x) => {
                    const tipo = tipoDeSemanaDelMapa(semanaDelMapa.get(x.lunes));
                    return { lunes: x.lunes, tipo, aMano: borrador.semanas_a_mano?.[x.lunes] != null };
                  });
                const avisos = avisosALaVista(mapa.avisos)
                  .filter((a) => a.bloque === t.indice)
                  .map((a) => a.texto);
                const nombre = nombreDeBloque(vista, t.indice);
                return (
                  <td key={b.clave} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "relative p-0")}>
                    <Popover
                      open={abierto && !arrastre}
                      onOpenChange={(o) => {
                        onSeleccionar(o ? { bloque: t.indice, deporte: null } : null);
                        if (o) onBloque?.(t.indice);
                      }}
                    >
                      <PopoverTrigger
                        render={
                          <button
                            type="button"
                            title={nombre}
                            className={cn(
                              "flex min-h-11 w-full flex-col items-center justify-center overflow-hidden px-1 text-center text-xs leading-tight",
                              abierto || arrastrando ? "bg-primary/10 text-primary" : "bg-muted/40",
                            )}
                          >
                            <span className="line-clamp-1 font-medium">{nombre}</span>
                            <span className="font-mono text-muted-foreground">
                              {b.semanas}
                              {avisos.length > 0 ? <span className="ml-0.5 text-amber-600">!</span> : null}
                            </span>
                          </button>
                        }
                      />
                      <PopoverContent className="w-80">
                        <EditorDeBloque
                          key={`${b.clave}|${b.semanas}`}
                          borrador={borrador}
                          indice={t.indice}
                          horasDeReferencia={horasDeReferencia}
                          cicloPorDefecto={cicloPorDefecto}
                          semanas={semanasDelBloque}
                          avisos={avisos}
                          onCambio={onCambio}
                          onElegir={(i) => onSeleccionar({ bloque: i, deporte: null })}
                        />
                      </PopoverContent>
                    </Popover>
                    <button
                      type="button"
                      data-asa-limite={t.indice}
                      aria-label={`Límite de ${nombre}: ${b.semanas} ${b.semanas === 1 ? "semana" : "semanas"}`}
                      title={`${nombre} · ${b.semanas}`}
                      onPointerDown={(e) => empezarArrastre(e, t.indice)}
                      onPointerMove={moverArrastre}
                      onPointerUp={soltarArrastre}
                      onPointerCancel={() => setArrastre(null)}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                        e.preventDefault();
                        onCambio(cambiarSemanas(borrador, t.indice, b.semanas + (e.key === "ArrowRight" ? 1 : -1)));
                      }}
                      style={{ touchAction: "none" }}
                      className={cn(
                        "absolute inset-y-0 -right-[22px] z-10 flex w-11 cursor-ew-resize items-center justify-center",
                        "foco ",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex h-8 w-3.5 items-center justify-center rounded-sm border bg-background text-muted-foreground shadow-sm",
                          arrastrando ? "border-primary text-primary" : "border-border",
                        )}
                      >
                        <GripVertical className="size-3" />
                      </span>
                      {arrastrando && arrastre.delta !== 0 ? (
                        <span className="absolute -top-5 rounded bg-primary px-1 font-mono text-[11px] text-primary-foreground">
                          {arrastre.delta > 0 ? `+${arrastre.delta}` : arrastre.delta}
                        </span>
                      ) : null}
                    </button>
                  </td>
                );
              })}
            </tr>

            {/* Tipo de semana: tocar una semana recorre lo calculado → carga ↔ descarga → entrada → lo calculado */}
            <tr className={ZEBRA_ROW_CLS}>
              <td className={ROW_LABEL_CLS} data-ayuda="mapa-tipo">
                Tipo
              </td>
              {semanas.map((sem, i) => {
                const t = tipoDeSemanaDelMapa(semanaDelMapa.get(sem.lunes));
                const aMano = borrador.semanas_a_mano?.[sem.lunes] != null;
                const tipoVecino = sem.bloque == null ? deVecina.get(sem.lunes)?.tipo : null;
                if (tipoVecino && tipoVecino in LETRA_TIPO_DE_SEMANA) {
                  const tv = tipoVecino as keyof typeof LETRA_TIPO_DE_SEMANA;
                  return (
                    <td key={sem.lunes} className={columna(i, cn("font-mono opacity-60", CLASE_TIPO_DE_SEMANA[tv]))}>
                      {LETRA_TIPO_DE_SEMANA[tv]}
                    </td>
                  );
                }
                if (sem.bloque == null || !t) {
                  return (
                    <td key={sem.lunes} className={columna(i, EMPTY_CELL_CLS)}>
                      ·
                    </td>
                  );
                }
                const palabra = microcycleTypeLabel(t) ?? t;
                return (
                  <td key={sem.lunes} className={columna(i, "p-0")}>
                    <button
                      type="button"
                      title={palabra}
                      aria-label={`Semana del ${formatShortDate(sem.lunes)}: ${palabra.toLowerCase()}. Tocar: ${textoDeSemanaAMano(siguienteSemanaAMano(borrador.semanas_a_mano?.[sem.lunes], esSemanaDeDescarga(t)))}.`}
                      onClick={() => onCambio(alternarSemana(borrador, sem.lunes, esSemanaDeDescarga(t)))}
                      className={cn(
                        "block h-6 w-full font-mono text-xs pointer-coarse:h-11",
                        CLASE_TIPO_DE_SEMANA[t],
                        aMano && "underline decoration-2 underline-offset-2",
                      )}
                    >
                      {LETRA_TIPO_DE_SEMANA[t]}
                    </button>
                  </td>
                );
              })}
            </tr>
            {/* Horas: tocar una semana abre su campo para ponerlas a mano */}
            <tr className={ZEBRA_ROW_CLS}>
              <td className={ROW_LABEL_CLS} data-ayuda="mapa-horas">
                Horas
              </td>
              {semanas.map((sem, i) => {
                const s = semanaDelMapa.get(sem.lunes);
                const fv = sem.bloque == null ? formaDeVecinas?.get(sem.lunes) : undefined;
                if (fv) {
                  return (
                    <td key={sem.lunes} data-horas-vecina={sem.lunes} className={columna(i, cn("font-sans text-xs tabular-nums", VECINA_CLS))}>
                      {formatNumber(fv.horas_total, 1)}
                    </td>
                  );
                }
                if (sem.bloque == null || !s) {
                  return (
                    <td key={sem.lunes} className={columna(i, EMPTY_CELL_CLS)}>
                      ·
                    </td>
                  );
                }
                const aMano = borrador.horas_a_mano?.[sem.lunes] ?? null;
                const texto = formatNumber(s.horas_total, 1);
                const abierta = horasAbiertas === sem.lunes && !arrastre;
                const frente = frenteAlMapa.get(sem.lunes);
                const dif = frente ? (frente.excesoS > 0 ? `+${formatHorasMinutos(frente.excesoS)}` : `-${formatHorasMinutos(frente.holguraS)}`) : null;
                return (
                  <td key={sem.lunes} className={columna(i, "p-0")}>
                    <Popover open={abierta} onOpenChange={(o) => setHorasAbiertas(o ? sem.lunes : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            type="button"
                            data-horas-semana={sem.lunes}
                            title={`${texto} h`}
                            aria-label={`Horas de la semana del ${formatShortDate(sem.lunes)}: ${texto}${aMano != null ? ", a mano" : ""}${dif ? `, mini semana ${dif}` : ""}`}
                            className={cn(
                              "block min-h-11 w-full font-sans text-xs tabular-nums",
                              aMano != null && "font-semibold underline decoration-2 underline-offset-2",
                              abierta && "outline-2 -outline-offset-2 outline-primary",
                            )}
                          >
                            {texto}
                            {dif ? (
                              <span
                                data-horas-frente-al-mapa={frente!.excesoS > 0 ? "exceso" : "holgura"}
                                className={cn("block text-[11px] leading-none", frente!.excesoS > 0 ? "font-semibold text-red-700 dark:text-red-300" : "text-muted-foreground")}
                              >
                                {dif}
                              </span>
                            ) : null}
                          </button>
                        }
                      />
                      <PopoverContent className="w-44">
                        <EditorDeHorasDeSemana
                          key={`${sem.lunes}|${aMano ?? ""}`}
                          lunes={sem.lunes}
                          horas={aMano}
                          calculadas={aMano == null ? s.horas_total : null}
                          onCambio={(h) => onCambio(ponerHorasDeSemana(borrador, sem.lunes, h))}
                          onCerrar={() => setHorasAbiertas(null)}
                        />
                      </PopoverContent>
                    </Popover>
                  </td>
                );
              })}
            </tr>
            {filaPorSemana("CTL", (i, s) => {
              const fv = vecinaDe(i);
              if (fv) return fv.ctl != null ? { texto: formatNumber(fv.ctl, 0), cls: VECINA_CLS } : { texto: "·", cls: EMPTY_CELL_CLS };
              return s?.ctl != null ? { texto: formatNumber(s.ctl, 0) } : { texto: "·", cls: EMPTY_CELL_CLS };
            })}
            {filaPorSemana("TSB", (i, s) => {
              const fv = vecinaDe(i);
              if (fv) return fv.tsb != null ? { texto: signo(fv.tsb), cls: VECINA_CLS } : { texto: "·", cls: EMPTY_CELL_CLS };
              const v = s?.tsb ?? null;
              if (v == null) return { texto: "·", cls: EMPTY_CELL_CLS };
              // «≈»: algo de la semana se proyecta con la estimación de su bloque (o se supone).
              const estimada = s?.origen_forma === "prevista" && esEstimada(s.fuente_carga);
              return {
                texto: `${estimada ? "≈" : ""}${signo(v)}`,
                titulo: s?.origen_forma === "prevista" ? `${s.fuente_carga} · ${s.tss_forma} TSS` : undefined,
                cls: v < -20 ? "font-semibold text-red-700 dark:text-red-300" : v > 5 ? "font-semibold text-emerald-700 dark:text-emerald-300" : undefined,
              };
            })}

            {/* La forma, alineada con las mismas columnas */}
            <tr>
              <td className={cn(ROW_LABEL_CLS, "align-top")}>
                <span className="flex flex-col gap-0.5 font-semibold">
                  <span style={{ color: COLOR_CTL }}>CTL</span>
                  <span style={{ color: COLOR_ATL }}>ATL</span>
                  <span style={{ color: COLOR_TSB_POSITIVO }}>TSB</span>
                </span>
              </td>
              <td colSpan={n} className={cn(CELL_CLS, "p-0")}>
                {hayForma ? (
                  <FormaPrevista
                    semanas={semanas.map((s) => semanaDelMapa.get(s.lunes) ?? null)}
                    lunes={lunes}
                    carreras={carrerasEnLaForma}
                    seleccionada={iAbierta >= 0 ? iAbierta : null}
                  />
                ) : (
                  <span className={cn("sticky left-28 inline-block px-2 py-2", EMPTY_CELL_CLS)}>—</span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
