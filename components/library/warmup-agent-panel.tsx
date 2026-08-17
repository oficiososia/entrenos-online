"use client";

/**
 * EL AGENTE DE CALENTAMIENTOS, EN PANTALLA. Los tres verbos.
 *
 * El camino de datos estaba entero y probado en vivo; lo que faltaba era esto:
 * una pantalla desde la que invocarlo. Es el último eslabón del patrón que este
 * proyecto persigue —un motor que nadie puede llamar— aplicado a
 * `warmup-proposal-actions.ts` y `warmup-agent-actions.ts`.
 *
 * ── LA REGLA DURA: GUARDAR ES SIEMPRE UN CLIC SUYO ──────────────────────────
 * PROPONER, ENTENDER y MODIFICAR no escriben NADA en el catálogo (lo único que
 * toca la BD en toda la cadena es `ai_usage`, que es registro de coste). La
 * única escritura vive detrás del botón «Guardar en biblioteca», y una regla
 * INNEGOCIABLE rota lo deshabilita DICIENDO cuál.
 *
 * ── LO QUE SE PINTA, SE PINTA ENTERO ────────────────────────────────────────
 * Cada dato que la action devuelve tiene su sitio aquí: las comprobaciones con
 * su veredicto y su número, la banda con su procedencia, el contraste de metros
 * a tres bandas, `durasHeredadas` separadas de `durasIntroducidas`, el diff por
 * tramos y la NOTA DE FRONTERA. Ese último es el hallazgo estrella del arco: el
 * aviso rojo falso venía del corte que hizo la importación, no de la pieza — así
 * que se pinta en grande y aparte, no enterrado entre avisos.
 *
 * ── QUÉ DISCIPLINAS ─────────────────────────────────────────────────────────
 * PROPONER vale para las tres (`lib/library/warmup-proposal-for-block.ts`).
 * ENTENDER y MODIFICAR son de NATACIÓN: el agente vive en `lib/ai/swim/` y la
 * doctrina se ejecuta con `disciplineCode: "natacion"` cableado. No se disimula:
 * en bici y carrera se dice que no existen todavía.
 */

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Flame,
  Loader2,
  Save,
  ScissorsLineDashed,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  WarmupAvisos,
  WarmupChecksList,
  hayRechazadas,
} from "@/components/library/warmup-checks-list";
import { proposeWarmupsForBlock } from "@/app/(app)/library/warmup-proposal-actions";
import {
  entenderCalentamientoDePieza,
  modificarCalentamientoDePieza,
} from "@/app/(app)/library/warmup-agent-actions";
import { saveWarmupsToLibrary } from "@/app/(app)/library/warmup-save-actions";
import type { PropuestasParaBloque } from "@/lib/library/warmup-proposal-for-block";
import type { PiezaDeCalentamiento } from "@/lib/ai/swim/warmup-piece-source";
import type { ResultadoEntender } from "@/lib/ai/swim/warmup-understanding";
import type { ResultadoEntenderBikeRun } from "@/lib/ai/bike/warmup-understanding";
import type { ResultadoModificacionBikeRun } from "@/lib/ai/bike/warmup-modification";
import type {
  ClaveInstruccion,
  ResultadoModificacion,
} from "@/lib/ai/swim/warmup-modification";

/* ========================================================================== */
/* Las cinco instrucciones, en el idioma de la pantalla                       */
/* ========================================================================== */

/**
 * Las etiquetas viven aquí y no se importan de `warmup-modification.ts` a
 * propósito: ese módulo arrastra el SDK del modelo, supabase y zod, y meterlo en
 * el bundle del navegador por cinco cadenas de texto sería pagar el motor entero
 * para escribir un botón.
 *
 * El tipo `Record<ClaveInstruccion, …>` es lo que impide que se desincronicen:
 * si mañana `CLAVES_INSTRUCCION` gana una sexta, esto NO compila.
 */
const INSTRUCCIONES: Record<
  ClaveInstruccion,
  { etiqueta: string; pideArgumento: false | "texto" | "nivel"; ayuda: string }
> = {
  menos_tiempo: {
    etiqueta: "Menos tiempo",
    pideArgumento: false,
    ayuda: "Recorta quitando una serie entera o repeticiones, nunca encogiendo la notación.",
  },
  mas_continuo: {
    etiqueta: "Más continuo",
    pideArgumento: false,
    ayuda: "Mismo metraje, menos paradas: nados más largos.",
  },
  cambiar_foco_tecnico: {
    etiqueta: "Cambiar el foco técnico",
    pideArgumento: "texto",
    ayuda: "Los tramos de técnica pasan a trabajar el foco que escribas.",
  },
  escalar_a_nivel: {
    etiqueta: "Escalar a nivel",
    pideArgumento: "nivel",
    ayuda: "El nivel adapta TODO el volumen del calentamiento, no solo la activación.",
  },
  sin_poyete: {
    etiqueta: "Sin poyete",
    pideArgumento: false,
    ayuda: "Sustituye las salidas de bloque; los virajes y las salidas de pared se quedan.",
  },
};

const CLAVES = Object.keys(INSTRUCCIONES) as ClaveInstruccion[];

/* ========================================================================== */
/* Utilidades de presentación                                                 */
/* ========================================================================== */

/** Duración legible. Quién la midió se dice en cada sitio donde se enseña. */
function duracion(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

/** Metros o segundos, en la unidad que toque. `null` se ESCRIBE, no se calla. */
function cantidad(valor: number | null, measure: "meters" | "seconds" | null): string {
  if (valor == null) return "sin medir";
  if (measure === "seconds") {
    const min = Math.floor(valor / 60);
    const seg = valor % 60;
    return seg === 0 ? `${min}'` : `${min}'${String(seg).padStart(2, "0")}"`;
  }
  return `${valor} m`;
}

/* ========================================================================== */
/* Los dos motores, una sola vista                                            */
/* ========================================================================== */

/**
 * Natación y bici/carrera tienen motores GEMELOS con la unidad cambiada
 * (metros vs segundos) y con lo que solo existe en piscina (material, estilos,
 * foco técnico) frente a lo que solo existe fuera (el matiz de terreno). Las
 * actions devuelven cada una su forma —una unión discriminada, no una forma
 * aplanada, porque aplanarlas mezclaría metros con segundos en un mismo campo—
 * y aquí se traducen a UNA vista para no mantener dos pantallas que dirían lo
 * mismo. Lo que no existe en una disciplina llega como `null` y no se pinta.
 */
interface TramoVista {
  textoOriginal: string;
  papel: string;
  cantidad: number | null;
  zona: string | null;
  /** Material y estilos (natación) o el matiz de terreno (bici/carrera). */
  extras: string[];
  focoTecnico: string | null;
}

interface VistaDeLectura {
  /** Metros o segundos. Viaja con el dato para que el render no adivine. */
  measure: "meters" | "seconds";
  tramos: TramoVista[];
  lecturaGlobal: string;
  notaDeFrontera: string | null;
  /** Cuántas series de activación/aproximación ha leído. */
  nActivaciones: number;
  /** Solo natación: si la pieza es una escalera de longitud. `null` fuera. */
  esEscaleraDeLongitud: boolean | null;
  /** Solo natación. */
  focoTecnicoDominante: string | null;
  comprobaciones: ReadonlyArray<{
    id: string;
    estado: "ok" | "aviso" | "no_aplica";
    titulo: string;
    detalle: string;
  }>;
  avisos: string[];
  /** Las tres medidas del contraste, en la unidad de la disciplina. */
  contraste: {
    delAgente: number | null;
    declaradoPorElAgente: number | null;
    delParser: number | null;
    deLaRegex: number | null;
    parserPudoLeer: boolean;
    /** Solo bici/carrera: el parser leyó SOLO UNA PARTE y aun así dio un total. */
    parserSoloParcial: boolean;
  };
  coste: { costUsd: number; registrado: boolean } | null;
  latenciaMs: number;
}

function vistaDeLecturaNatacion(r: ResultadoEntender): VistaDeLectura {
  return {
    measure: "meters",
    tramos: r.lectura.tramos.map((t) => ({
      textoOriginal: t.textoOriginal,
      papel: t.papel,
      cantidad: t.metros ?? t.segundos,
      zona: t.zona,
      extras: [...t.material, ...t.estilos],
      focoTecnico: t.focoTecnico,
    })),
    lecturaGlobal: r.lectura.lecturaGlobal,
    notaDeFrontera: r.lectura.notaDeFrontera,
    nActivaciones: r.lectura.nActivaciones,
    esEscaleraDeLongitud: r.lectura.esEscaleraDeLongitud,
    focoTecnicoDominante: r.lectura.focoTecnicoDominante,
    comprobaciones: r.comprobaciones,
    avisos: r.avisos,
    contraste: {
      delAgente: r.contraste.metrosDelAgente,
      declaradoPorElAgente: r.contraste.metrosDeclaradosPorElAgente,
      delParser: r.contraste.metrosDelParser,
      deLaRegex: r.contraste.metrosDeLaRegex,
      parserPudoLeer: r.contraste.parserPudoLeer,
      parserSoloParcial: false,
    },
    coste: r.coste,
    latenciaMs: r.latenciaMs,
  };
}

function vistaDeLecturaBikeRun(r: ResultadoEntenderBikeRun): VistaDeLectura {
  return {
    measure: "seconds",
    tramos: r.lectura.tramos.map((t) => ({
      textoOriginal: t.textoOriginal,
      papel: t.papel,
      cantidad: t.segundos,
      zona: t.zona,
      extras: t.matizDeTerreno ? [t.matizDeTerreno] : [],
      focoTecnico: null,
    })),
    lecturaGlobal: r.lectura.lecturaGlobal,
    notaDeFrontera: r.lectura.notaDeFrontera,
    nActivaciones: r.lectura.nAproximaciones,
    esEscaleraDeLongitud: null,
    focoTecnicoDominante: null,
    comprobaciones: r.comprobaciones,
    avisos: r.avisos,
    contraste: {
      delAgente: r.contraste.segundosDelAgente,
      declaradoPorElAgente: r.contraste.segundosDeclaradosPorElAgente,
      delParser: r.contraste.segundosDelParser,
      deLaRegex: r.contraste.segundosDeLaRegex,
      parserPudoLeer: r.contraste.parserPudoLeer,
      parserSoloParcial: r.contraste.parserSoloParcial,
    },
    coste: r.coste,
    latenciaMs: r.latenciaMs,
  };
}

interface VistaDeModificacion {
  /** Metros o segundos. Viaja con el dato para que el render no adivine. */
  measure: "meters" | "seconds";
  estado: "aceptada" | "aceptada_con_reparos" | "rechazada";
  instruccion: { clave: string; etiqueta: string; argumento: string | null };
  textoDespues: string;
  totalAntes: number | null;
  totalDespues: number | null;
  banda: { min: number; max: number; objetivo: number } | null;
  /** De dónde sale la banda. En bici/carrera dice si fue por ZONA o el respaldo. */
  fuenteDeLaBanda: string | null;
  objetivoConNivel: number | null;
  durasHeredadas: string[];
  durasIntroducidas: string[];
  verificacion: {
    etiqueta: string;
    argumento: string | null;
    cumplida: boolean | null;
    detalle: string;
    medidaAntes: string | null;
    medidaDespues: string | null;
  };
  diff: Array<{
    antes: string | null;
    despues: string | null;
    cambio: string;
    cantidadAntes: number | null;
    cantidadDespues: number | null;
  }>;
  resumenDelCambio: string;
  loQueNoHeTocado: string;
  motivoRechazo: string | null;
  avisos: string[];
  comprobaciones: ReadonlyArray<{
    id: string;
    estado: "ok" | "aviso" | "no_aplica";
    titulo: string;
    detalle: string;
    dura: boolean;
  }>;
  coste: { costUsd: number; registrado: boolean } | null;
  latenciaMs: number;
}

function vistaDeModificacionNatacion(m: ResultadoModificacion): VistaDeModificacion {
  return {
    measure: "meters",
    estado: m.estado,
    instruccion: m.instruccion,
    textoDespues: m.textoDespues,
    totalAntes: m.totalAntes,
    totalDespues: m.totalDespues,
    banda: m.banda,
    fuenteDeLaBanda: null,
    objetivoConNivel: m.objetivoConNivel,
    durasHeredadas: m.durasHeredadas,
    durasIntroducidas: m.durasIntroducidas,
    verificacion: {
      etiqueta: m.verificacion.etiqueta,
      argumento: m.verificacion.argumento,
      cumplida: m.verificacion.cumplida,
      detalle: m.verificacion.detalle,
      medidaAntes: m.verificacion.medidaAntes,
      medidaDespues: m.verificacion.medidaDespues,
    },
    diff: m.diff.map((f) => ({
      antes: f.antes,
      despues: f.despues,
      cambio: f.cambio,
      cantidadAntes: f.metrosAntes,
      cantidadDespues: f.metrosDespues,
    })),
    resumenDelCambio: m.resumenDelCambio,
    loQueNoHeTocado: m.loQueNoHeTocado,
    motivoRechazo: m.motivoRechazo,
    avisos: m.avisos,
    comprobaciones: m.comprobaciones,
    coste: m.coste,
    latenciaMs: m.latenciaMs,
  };
}

function vistaDeModificacionBikeRun(m: ResultadoModificacionBikeRun): VistaDeModificacion {
  return {
    measure: "seconds",
    estado: m.estado,
    instruccion: m.instruccion,
    textoDespues: m.textoDespues,
    totalAntes: m.totalAntes,
    totalDespues: m.totalDespues,
    banda: m.banda?.banda ?? null,
    // En bici/carrera la banda sale de la ZONA del principal (su decisión del
    // 2026-08-16) y solo cae al ratio cuando no consta: eso se DICE.
    fuenteDeLaBanda:
      m.banda == null
        ? null
        : m.banda.fuente === "zona"
          ? "banda por ZONA del principal"
          : "ratio de respaldo (no consta la zona)",
    objetivoConNivel: m.objetivoConNivel,
    durasHeredadas: m.durasHeredadas,
    durasIntroducidas: m.durasIntroducidas,
    verificacion: {
      etiqueta: m.verificacion.etiqueta,
      argumento: m.verificacion.argumento,
      cumplida: m.verificacion.cumplida,
      detalle: m.verificacion.detalle,
      medidaAntes: m.verificacion.medidaAntes,
      medidaDespues: m.verificacion.medidaDespues,
    },
    diff: m.diff.map((f) => ({
      antes: f.antes,
      despues: f.despues,
      cambio: f.cambio,
      cantidadAntes: f.segundosAntes,
      cantidadDespues: f.segundosDespues,
    })),
    resumenDelCambio: m.resumenDelCambio,
    loQueNoHeTocado: m.loQueNoHeTocado,
    motivoRechazo: m.motivoRechazo,
    avisos: m.avisos,
    comprobaciones: m.comprobaciones,
    coste: m.coste,
    latenciaMs: m.latenciaMs,
  };
}

/** El estado de una llamada al agente. Cada fase tiene su pantalla. */
type Fase<T> =
  | { fase: "inicial" }
  | { fase: "cargando" }
  | { fase: "error"; mensaje: string }
  | { fase: "listo"; datos: T; ms: number };

type Verbo = "proponer" | "entender" | "modificar";

function Cargando({ texto }: { texto: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-4 text-sm text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" aria-hidden />
      {texto}
    </div>
  );
}

/**
 * Un fallo se enseña COMO FALLO. «La consulta falló» nunca puede salir vestido
 * de «no hay datos»: es la regla de la casa y el patrón que este repo persigue.
 */
function ErrorDeAction({ mensaje }: { mensaje: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
    >
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <div>
        <p className="font-medium">No se ha podido completar la llamada al agente.</p>
        <p className="mt-0.5 text-xs leading-relaxed">{mensaje}</p>
      </div>
    </div>
  );
}

/** Dólares con la precisión que hace falta: 4 decimales, coma decimal. */
function dolares(usd: number): string {
  return `$${usd.toFixed(4).replace(".", ",")}`;
}

/**
 * Suma los costes de las DOS llamadas de «modificar» (entender y modificar).
 *
 * Cuenta solo las que se pudieron medir y lo dice en `llamadas`: si una vino
 * sin coste, el total sería mentira presentado como si fueran dos. No se
 * importa `sumarCostes` de `lib/ai/usage-recorder` a propósito — ese módulo
 * arrastra supabase y la tabla de precios al bundle del navegador por una suma.
 */
function sumarCosteDeDos(
  a: { costUsd: number; registrado: boolean } | null | undefined,
  b: { costUsd: number; registrado: boolean } | null | undefined,
): { costUsd: number; llamadas: number; sinRegistrar: number } | null {
  const medidos = [a, b].filter((c): c is { costUsd: number; registrado: boolean } => c != null);
  if (medidos.length === 0) return null;
  return {
    costUsd: medidos.reduce((t, c) => t + c.costUsd, 0),
    llamadas: medidos.length,
    sinRegistrar: medidos.filter((c) => !c.registrado).length,
  };
}

/**
 * Lo que ha costado la llamada, al lado de lo que ha tardado.
 *
 * Se enseñan DOS latencias distintas y se dice cuál es cuál: la del servidor
 * (solo el modelo) y la del navegador (ida y vuelta entera). Restarlas a ojo es
 * lo único que permite ver si lo que tarda es el modelo o la red.
 */
function CosteYLatencia({
  ms,
  coste,
  latenciaServidorMs,
}: {
  ms: number;
  coste?: { costUsd: number; llamadas?: number; sinRegistrar?: number } | null;
  latenciaServidorMs?: number;
}) {
  const llamadas = coste?.llamadas ?? (coste ? 1 : 0);
  const sinRegistrar = coste?.sinRegistrar ?? 0;
  return (
    <span
      className="text-[10px] tabular-nums text-muted-foreground"
      title={
        coste
          ? `Coste real de ${llamadas} llamada(s), calculado con la tabla de precios y apuntado en ai_usage.${
              sinRegistrar > 0
                ? ` OJO: ${sinRegistrar} no se pudo apuntar (el coste es cierto, el registro falló).`
                : ""
            }`
          : "Esta respuesta no ha llamado al modelo (o no se pudo medir su coste): no hay coste que enseñar, que no es lo mismo que 0."
      }
    >
      {duracion(ms)} en el navegador
      {latenciaServidorMs != null ? ` · ${duracion(latenciaServidorMs)} el modelo` : ""}
      {" · "}
      {coste
        ? `${dolares(coste.costUsd)}${llamadas > 1 ? ` (${llamadas} llamadas)` : ""}${
            sinRegistrar > 0 ? " · sin apuntar" : ""
          }`
        : "coste sin medir"}
    </span>
  );
}

/* ========================================================================== */
/* El panel                                                                   */
/* ========================================================================== */

export interface WarmupAgentPanelProps {
  blockId: number;
  /** `natacion` | `ciclismo` | `carrera` | otro. */
  disciplineCode: string | null;
  /** Zona del principal (`"Z4"`). */
  mainZone: string | null;
  /**
   * Tamaño del principal EN LA MEDIDA DE SU DISCIPLINA: metros en natación,
   * SEGUNDOS en bici y carrera. El nombre viejo (`mainVolumeM`) obligaba a que
   * la ficha pasara `null` en bici para no mentir, y con él se perdía la banda.
   */
  mainAmount: number | null;
  levelN: number | null;
  /** Pieza de calentamiento asociada al bloque, si la hay. */
  warmupSessionId: string | null;
  warmupNombre?: string | null;
  /** Bloque canónico: se puede leer y proponer, pero no asociar. */
  readOnly?: boolean;
}

export function WarmupAgentPanel({
  blockId,
  disciplineCode,
  mainZone,
  mainAmount,
  levelN,
  warmupSessionId,
  warmupNombre,
  readOnly = false,
}: WarmupAgentPanelProps) {
  const esNatacion = disciplineCode === "natacion";
  const tienePieza = warmupSessionId != null;
  // Las tres disciplinas conocidas tienen motor; cualquier otra no.
  const disciplinaConMotor =
    disciplineCode === "natacion" || disciplineCode === "ciclismo" || disciplineCode === "carrera"
      ? disciplineCode
      : null;
  const measure: "meters" | "seconds" = esNatacion ? "meters" : "seconds";

  const [verbo, setVerbo] = React.useState<Verbo>(tienePieza ? "entender" : "proponer");
  const [piscina, setPiscina] = React.useState<25 | 50>(25);

  return (
    <section className="space-y-3 rounded-md border bg-muted/20 p-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Flame className="size-3.5" aria-hidden />
          Agente de calentamientos
        </p>
        <label className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
          Piscina
          <select
            value={piscina}
            onChange={(e) => setPiscina(Number(e.target.value) === 50 ? 50 : 25)}
            className="rounded border bg-background px-1.5 py-0.5 text-[10px] text-foreground"
            aria-label="Longitud de la piscina"
          >
            <option value={25}>25 m</option>
            <option value={50}>50 m</option>
          </select>
        </label>
      </header>

      {/* Los tres verbos. `Entender`/`Modificar` piden pieza; se dice por qué
          cuando no la hay, en vez de esconder el botón sin explicación. */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Verbos del agente">
        {(
          [
            ["proponer", "Proponer", true],
            ["entender", "Entender", tienePieza],
            ["modificar", "Modificar", tienePieza],
          ] as const
        ).map(([v, etiqueta, habilitado]) => (
          <Button
            key={v}
            type="button"
            role="tab"
            aria-selected={verbo === v}
            size="sm"
            variant={verbo === v ? "secondary" : "ghost"}
            disabled={!habilitado}
            title={
              habilitado
                ? undefined
                : "Este bloque no tiene calentamiento asociado: no hay pieza que leer ni que modificar."
            }
            onClick={() => setVerbo(v)}
          >
            {etiqueta}
          </Button>
        ))}
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Proponer, entender y modificar NO escriben nada en el catálogo. Lo único que se guarda es lo
        que tú guardes con su botón.
      </p>

      {verbo === "proponer" ? (
        <VerboProponer
          blockId={blockId}
          poolLengthM={piscina}
          esNatacion={esNatacion}
          readOnly={readOnly}
        />
      ) : null}

      {verbo === "entender" && warmupSessionId ? (
        disciplinaConMotor ? (
          <VerboEntender
            pieceId={warmupSessionId}
            nombre={warmupNombre ?? null}
            disciplineCode={disciplinaConMotor}
            measure={measure}
            mainZone={mainZone}
            mainAmount={mainAmount}
            levelN={levelN}
            poolLengthM={piscina}
          />
        ) : (
          <SinMotor disciplineCode={disciplineCode} />
        )
      ) : null}

      {verbo === "modificar" && warmupSessionId ? (
        disciplinaConMotor ? (
          <VerboModificar
            pieceId={warmupSessionId}
            disciplineCode={disciplinaConMotor}
            measure={measure}
            mainZone={mainZone}
            mainAmount={mainAmount}
            levelN={levelN}
            poolLengthM={piscina}
            blockId={blockId}
            readOnly={readOnly}
          />
        ) : (
          <SinMotor disciplineCode={disciplineCode} />
        )
      ) : null}
    </section>
  );
}

/* ========================================================================== */
/* VERBO 1 — PROPONER                                                          */
/* ========================================================================== */

function VerboProponer({
  blockId,
  poolLengthM,
  esNatacion,
  readOnly,
}: {
  blockId: number;
  poolLengthM: 25 | 50;
  esNatacion: boolean;
  readOnly: boolean;
}) {
  const [estado, setEstado] = React.useState<Fase<PropuestasParaBloque>>({ fase: "inicial" });
  const [count, setCount] = React.useState<2 | 3>(2);

  const pedir = async () => {
    setEstado({ fase: "cargando" });
    const t0 = performance.now();
    try {
      const res = await proposeWarmupsForBlock({
        block_id: blockId,
        count,
        pool_length_m: poolLengthM,
      });
      const ms = Math.round(performance.now() - t0);
      setEstado(
        res.ok
          ? { fase: "listo", datos: res.data, ms }
          : { fase: "error", mensaje: res.error },
      );
    } catch (err) {
      console.error("[WarmupAgentPanel] proponer:", err);
      setEstado({
        fase: "error",
        mensaje:
          err instanceof Error
            ? err.message
            : "La llamada a la action no llegó a devolver nada.",
      });
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={pedir} disabled={estado.fase === "cargando"}>
          {estado.fase === "cargando" ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Sparkles aria-hidden />
          )}
          {estado.fase === "listo" ? "Proponer otras" : "Proponer calentamientos"}
        </Button>
        <label className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
          Cuántas
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value) === 3 ? 3 : 2)}
            className="rounded border bg-background px-1.5 py-0.5 text-[10px] text-foreground"
            aria-label="Cuántas propuestas"
          >
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </label>
        {estado.fase === "listo" ? (
          <CosteYLatencia
            ms={estado.ms}
            coste={estado.datos.coste}
            latenciaServidorMs={estado.datos.latenciaMs}
          />
        ) : null}
      </div>

      {estado.fase === "cargando" ? <Cargando texto="Escribiendo calentamientos…" /> : null}
      {estado.fase === "error" ? <ErrorDeAction mensaje={estado.mensaje} /> : null}

      {estado.fase === "listo" ? (
        <PropuestasVista
          datos={estado.datos}
          blockId={blockId}
          esNatacion={esNatacion}
          readOnly={readOnly}
        />
      ) : null}
    </div>
  );
}

function PropuestasVista({
  datos,
  blockId,
  esNatacion,
  readOnly,
}: {
  datos: PropuestasParaBloque;
  blockId: number;
  esNatacion: boolean;
  readOnly: boolean;
}) {
  // `faltan_metros` y `sin_coordenada` NO son "no hay nada": son una PREGUNTA o
  // un fallo de lectura. Se enseñan como lo que son.
  if (datos.status !== "ok") {
    return (
      <div className="space-y-2">
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2.5">
          <p className="text-sm font-medium text-foreground">
            {datos.status === "faltan_metros"
              ? "Falta un dato antes de poder proponer"
              : "No se ha podido leer la coordenada del bloque"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {datos.question ?? "La action no ha dicho qué falta."}
          </p>
        </div>
        <WarmupAvisos avisos={datos.warnings} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* La BANDA con su procedencia. El objetivo y los límites son de SU
          doctrina; de dónde sale el número concreto lo cuentan los avisos. */}
      <p className="text-[11px] text-muted-foreground">
        {datos.disciplineCode ?? "sin disciplina"}
        {datos.mainZone ? ` · principal ${datos.mainZone}` : " · sin zona de principal"}
        {" · principal "}
        <span className="tabular-nums">{cantidad(datos.mainAmount, datos.measure)}</span>
        {datos.objetivo != null ? (
          <>
            {" · objetivo "}
            <span className="font-medium tabular-nums text-foreground">
              {cantidad(datos.objetivo, datos.measure)}
            </span>
          </>
        ) : null}
        {datos.banda ? (
          <>
            {" · banda "}
            <span className="tabular-nums">
              {cantidad(datos.banda.min, datos.measure)}–{cantidad(datos.banda.max, datos.measure)}
            </span>
          </>
        ) : (
          " · sin banda (no hay tamaño de principal del que derivarla)"
        )}
      </p>

      <WarmupAvisos avisos={datos.warnings} />

      {datos.propuestas.length === 0 ? (
        <p className="text-xs italic text-muted-foreground">
          La action ha respondido correctamente pero sin ninguna propuesta.
        </p>
      ) : null}

      {datos.propuestas.map((p) => (
        <PropuestaCard
          key={p.id}
          propuesta={p}
          measure={datos.measure}
          blockId={blockId}
          /* La disciplina sale de la RESPUESTA, no de la prop del panel: es la
             que resolvió el servidor leyendo el bloque, y es la que la action
             exige para escribir el total en la columna correcta. */
          disciplineCode={datos.disciplineCode}
          readOnly={readOnly}
        />
      ))}
    </div>
  );
}

type EstadoGuardado =
  | { fase: "idle" }
  | { fase: "guardando" }
  | { fase: "guardado"; asociada: boolean }
  | { fase: "error"; mensaje: string };

function PropuestaCard({
  propuesta,
  measure,
  blockId,
  disciplineCode,
  readOnly,
}: {
  propuesta: PropuestasParaBloque["propuestas"][number];
  measure: "meters" | "seconds" | null;
  blockId: number;
  disciplineCode: PropuestasParaBloque["disciplineCode"];
  readOnly: boolean;
}) {
  const [nombre, setNombre] = React.useState(propuesta.etiqueta);
  const [asociar, setAsociar] = React.useState(false);
  const [guardado, setGuardado] = React.useState<EstadoGuardado>({ fase: "idle" });

  const rechazada = hayRechazadas(propuesta.comprobaciones);
  // Desde el 2026-08-16 el guardado es de las TRES disciplinas
  // (`saveWarmupsToLibrary` recibe la disciplina y escribe el total en la
  // columna que toca: metros en natación, segundos en bici y carrera). Lo único
  // que bloquea guardar es la doctrina.
  const motivoBloqueo = rechazada
    ? "Incumple una regla INNEGOCIABLE de su doctrina (la ves marcada abajo). No se guarda."
    : disciplineCode == null
      ? "El servidor no ha podido resolver la disciplina de este bloque. Guardar sin disciplina metería la pieza en un sitio equivocado, así que no se guarda."
      : null;

  const guardar = async () => {
    setGuardado({ fase: "guardando" });
    try {
      if (disciplineCode == null) return; // el botón ya está bloqueado; guarda de red
      const res = await saveWarmupsToLibrary({
        discipline_code: disciplineCode,
        kind: "warmup",
        attach_to_block_id: asociar ? blockId : null,
        attach_index: 0,
        proposals: [
          {
            name: nombre.trim() || propuesta.etiqueta,
            text: propuesta.texto,
            // `cantidad` ya viene en la medida de la disciplina (metros en
            // natación, segundos en bici/carrera) y la action escribe en la
            // columna que toca: no hay conversión que hacer aquí.
            total_amount: propuesta.cantidad ?? undefined,
            rationale: propuesta.rationale || undefined,
          },
        ],
      });
      if (res.ok) {
        setGuardado({ fase: "guardado", asociada: res.data?.attached_block_id != null });
      } else {
        setGuardado({ fase: "error", mensaje: res.error });
      }
    } catch (err) {
      console.error("[WarmupAgentPanel] guardar propuesta:", err);
      setGuardado({
        fase: "error",
        mensaje: err instanceof Error ? err.message : "El guardado no devolvió respuesta.",
      });
    }
  };

  return (
    <article className="space-y-1.5 rounded-md border bg-background p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {propuesta.etiqueta}
        </span>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          {cantidad(propuesta.cantidad, measure)}
        </span>
      </div>

      <p className="whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">
        {propuesta.texto}
      </p>

      {propuesta.rationale ? (
        <p className="text-[11px] italic leading-relaxed text-muted-foreground">
          {propuesta.rationale}
        </p>
      ) : null}

      <WarmupChecksList
        comprobaciones={propuesta.comprobaciones}
        titulo="Comprobaciones de su doctrina"
      />
      <WarmupAvisos avisos={propuesta.warnings} />

      {/* GUARDAR — la única escritura de todo el panel. */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-1.5">
        {guardado.fase === "guardado" ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            <Check className="size-3.5" aria-hidden />
            Guardada en la biblioteca
            {guardado.asociada ? " y asociada a este bloque" : ""}
          </span>
        ) : (
          <>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="h-7 min-w-40 flex-1 rounded border bg-background px-2 text-xs text-foreground"
              placeholder="Nombre de la pieza"
              aria-label="Nombre con el que se guarda la pieza"
              disabled={guardado.fase === "guardando" || motivoBloqueo != null}
            />
            {/* Asociar no depende de la disciplina: `updateBlockWarmupCooldown`
                no mira el código de disciplina en ningún sitio — solo la
                propiedad del bloque, que es lo que `readOnly` ya recoge. */}
            {!readOnly ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={asociar}
                  onChange={(e) => setAsociar(e.target.checked)}
                  disabled={guardado.fase === "guardando" || motivoBloqueo != null}
                  className="size-3"
                />
                y asociarla a este bloque
              </label>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={guardar}
              disabled={guardado.fase === "guardando" || motivoBloqueo != null}
              title={motivoBloqueo ?? undefined}
            >
              {guardado.fase === "guardando" ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Save aria-hidden />
              )}
              {guardado.fase === "error" ? "Reintentar" : "Guardar en biblioteca"}
            </Button>
          </>
        )}
      </div>

      {/* El motivo por el que NO se puede guardar se DICE, no se deja adivinar
          por un botón gris. */}
      {motivoBloqueo ? (
        <p
          className={cn(
            "text-[10px] leading-relaxed",
            rechazada ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {motivoBloqueo}
        </p>
      ) : null}
      {guardado.fase === "error" ? <ErrorDeAction mensaje={guardado.mensaje} /> : null}
    </article>
  );
}

/* ========================================================================== */
/* VERBO 2 — ENTENDER                                                          */
/* ========================================================================== */

function VerboEntender({
  pieceId,
  nombre,
  disciplineCode,
  measure,
  mainZone,
  mainAmount,
  levelN,
  poolLengthM,
}: {
  pieceId: string;
  nombre: string | null;
  disciplineCode: "natacion" | "ciclismo" | "carrera";
  measure: "meters" | "seconds";
  mainZone: string | null;
  /** Metros en natación, SEGUNDOS en bici y carrera. */
  mainAmount: number | null;
  levelN: number | null;
  poolLengthM: 25 | 50;
}) {
  const [estado, setEstado] = React.useState<
    Fase<{ pieza: PiezaDeCalentamiento; lectura: VistaDeLectura }>
  >({ fase: "inicial" });

  const pedir = async () => {
    setEstado({ fase: "cargando" });
    const t0 = performance.now();
    try {
      const res = await entenderCalentamientoDePieza({
        piece_id: pieceId,
        discipline_code: disciplineCode,
        main_zone: mainZone,
        main_amount: mainAmount,
        level_n: levelN,
        pool_length_m: poolLengthM,
      });
      const ms = Math.round(performance.now() - t0);
      setEstado(
        res.ok
          ? {
              fase: "listo",
              datos: {
                pieza: res.pieza,
                lectura:
                  res.disciplina === "natacion"
                    ? vistaDeLecturaNatacion(res.lectura)
                    : vistaDeLecturaBikeRun(res.lectura),
              },
              ms,
            }
          : { fase: "error", mensaje: res.error },
      );
    } catch (err) {
      console.error("[WarmupAgentPanel] entender:", err);
      setEstado({
        fase: "error",
        mensaje:
          err instanceof Error ? err.message : "La llamada a la action no devolvió nada.",
      });
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={pedir} disabled={estado.fase === "cargando"}>
          {estado.fase === "cargando" ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Sparkles aria-hidden />
          )}
          {estado.fase === "listo" ? "Volver a leer" : "Entender esta pieza"}
        </Button>
        {nombre ? (
          <span className="text-[11px] text-muted-foreground">{nombre}</span>
        ) : null}
        {estado.fase === "listo" ? (
          <CosteYLatencia
            ms={estado.ms}
            coste={estado.datos.lectura.coste}
            latenciaServidorMs={estado.datos.lectura.latenciaMs}
          />
        ) : null}
      </div>

      {estado.fase === "cargando" ? <Cargando texto="Leyendo la pieza entera…" /> : null}
      {estado.fase === "error" ? <ErrorDeAction mensaje={estado.mensaje} /> : null}
      {estado.fase === "listo" ? (
        <LecturaVista pieza={estado.datos.pieza} lectura={estado.datos.lectura} />
      ) : null}
    </div>
  );
}

/**
 * Hay motor para natación, ciclismo y carrera. Cualquier otra disciplina (o un
 * bloque cuya disciplina no se pudo leer) se dice, en vez de enseñar botones
 * que llamarían a un motor que no existe.
 */
function SinMotor({ disciplineCode }: { disciplineCode: string | null }) {
  return (
    <div className="rounded-md border bg-muted/20 px-3 py-2.5">
      <p className="text-sm font-medium text-foreground">
        No hay agente para «{disciplineCode ?? "disciplina desconocida"}»
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Los motores medidos son natación (<code className="font-mono">lib/ai/swim/</code>, en
        metros) y ciclismo/carrera (<code className="font-mono">lib/ai/bike/</code>, en segundos).
        Fuera de esas tres no hay doctrina de calentamiento medida contra su histórico.
      </p>
    </div>
  );
}

function LecturaVista({
  pieza,
  lectura,
}: {
  pieza: PiezaDeCalentamiento;
  /** Ya traducida: aquí no se sabe (ni hace falta) de qué motor viene. */
  lectura: VistaDeLectura;
}) {
  const { comprobaciones, contraste, avisos, measure } = lectura;
  const l = lectura;

  return (
    <div className="space-y-2">
      {/* ── LA NOTA DE FRONTERA — el hallazgo estrella, en grande ─────────── */}
      {l.notaDeFrontera ? (
        <div className="flex items-start gap-2 rounded-md border-2 border-amber-500/60 bg-amber-500/10 px-3 py-2.5">
          <ScissorsLineDashed
            className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-500"
            aria-hidden
          />
          <div>
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-400">
              Sospecha de corte: el trozo puede partir una serie por la mitad
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-foreground">{l.notaDeFrontera}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
              {pieza.notaDeProcedencia}
            </p>
          </div>
        </div>
      ) : null}

      <div className="rounded-md border bg-background p-2.5">
        <p className="text-[11px] font-medium text-muted-foreground">Lectura global</p>
        <p className="mt-0.5 text-xs leading-relaxed text-foreground">{l.lecturaGlobal}</p>
        <p className="mt-1 text-[10px] text-muted-foreground">
          {pieza.series.length} serie(s) en el catálogo
          {pieza.usosHistoricos != null ? ` · ${pieza.usosHistoricos} usos suyos` : ""}
          {" · "}
          {l.nActivaciones} activación(es) leída(s)
          {l.esEscaleraDeLongitud ? " · ES escalera de longitud" : ""}
          {l.focoTecnicoDominante ? ` · foco: ${l.focoTecnicoDominante}` : ""}
        </p>
      </div>

      {/* ── LOS TRAMOS, VERBATIM ──────────────────────────────────────────── */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-xs">
          <caption className="sr-only">
            Tramos leídos por el agente, con su papel, medida, zona y material.
          </caption>
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-muted-foreground">
              <th scope="col" className="py-1 pr-2 font-medium">papel</th>
              <th scope="col" className="py-1 pr-2 font-medium">su texto (verbatim)</th>
              <th scope="col" className="py-1 pr-2 font-medium">medida</th>
              <th scope="col" className="py-1 font-medium">zona · material · foco</th>
            </tr>
          </thead>
          <tbody>
            {l.tramos.map((t, i) => (
              <tr key={i} className="border-t border-border/60 align-top">
                <td className="py-1 pr-2 text-[10px] text-muted-foreground">{t.papel}</td>
                <td className="py-1 pr-2">
                  <code className="break-words font-mono text-[11px] text-foreground">
                    {t.textoOriginal}
                  </code>
                </td>
                <td className="py-1 pr-2 tabular-nums text-[11px] text-muted-foreground">
                  {cantidad(t.cantidad, measure)}
                </td>
                <td className="py-1 text-[10px] text-muted-foreground">
                  {/* `extras` es material y estilos en natación, y el matiz de
                      terreno («cuesta 5-7%») en bici y carrera. */}
                  {[t.zona, t.extras.length ? t.extras.join(" ") : null, t.focoTecnico]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── EL CONTRASTE A TRES BANDAS: nadie es oráculo ──────────────────── */}
      <div className="rounded-md border bg-background p-2.5">
        <p className="text-[11px] font-medium text-muted-foreground">
          {measure === "meters" ? "Metros" : "Segundos"} medidos por tres vías (ninguna es la
          verdad)
        </p>
        <ul className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
          {(
            [
              ["agente (suma de tramos)", contraste.delAgente],
              ["agente (total declarado)", contraste.declaradoPorElAgente],
              ["parser", contraste.delParser],
              ["regex de respaldo", contraste.deLaRegex],
            ] as const
          ).map(([etiqueta, valor]) => (
            <li key={etiqueta} className="rounded border bg-muted/40 px-1.5 py-0.5">
              {etiqueta}{" "}
              <span className="font-medium tabular-nums text-foreground">
                {valor == null ? "no consta" : cantidad(valor, measure)}
              </span>
            </li>
          ))}
        </ul>
        {!contraste.parserPudoLeer ? (
          <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-500">
            El parser genérico NO ha podido leer esta pieza: aquí no hay contraste posible.
          </p>
        ) : null}
        {/* Peor que no leer: leer LA MITAD y dar un total igualmente. Medido en
            bici/carrera con su « - » (`10'Z1 - 5'Z2` sale como 360 s en vez de
            1.260). Si esto sale, el número del parser está corto y no lo dice
            por sí mismo. */}
        {contraste.parserSoloParcial ? (
          <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-500">
            El parser solo ha leído PARTE de la pieza y aun así ha dado un total: ese número se
            deja fuera lo que no supo leer. Fíate antes de la regex o del agente.
          </p>
        ) : null}
      </div>

      <WarmupChecksList
        comprobaciones={comprobaciones}
        titulo="La lectura, comprobada contra su texto"
      />
      <WarmupAvisos avisos={avisos} />

      {!l.notaDeFrontera ? (
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          {pieza.notaDeProcedencia}
        </p>
      ) : null}
    </div>
  );
}

/* ========================================================================== */
/* VERBO 3 — MODIFICAR                                                         */
/* ========================================================================== */

function VerboModificar({
  pieceId,
  disciplineCode,
  measure,
  mainZone,
  mainAmount,
  levelN,
  poolLengthM,
  blockId,
  readOnly,
}: {
  pieceId: string;
  disciplineCode: "natacion" | "ciclismo" | "carrera";
  measure: "meters" | "seconds";
  mainZone: string | null;
  /** Metros en natación, SEGUNDOS en bici y carrera. */
  mainAmount: number | null;
  levelN: number | null;
  poolLengthM: 25 | 50;
  blockId: number;
  readOnly: boolean;
}) {
  const esNatacion = disciplineCode === "natacion";
  const [clave, setClave] = React.useState<ClaveInstruccion>("menos_tiempo");
  const [argumento, setArgumento] = React.useState("");
  const [estado, setEstado] = React.useState<
    Fase<{ lectura: VistaDeLectura; modificacion: VistaDeModificacion }>
  >({ fase: "inicial" });

  const inst = INSTRUCCIONES[clave];
  const faltaArgumento = inst.pideArgumento !== false && argumento.trim() === "";

  const pedir = async () => {
    setEstado({ fase: "cargando" });
    const t0 = performance.now();
    try {
      const res = await modificarCalentamientoDePieza({
        piece_id: pieceId,
        discipline_code: disciplineCode,
        main_zone: mainZone,
        main_amount: mainAmount,
        level_n: levelN,
        pool_length_m: poolLengthM,
        instruccion: clave,
        argumento: argumento.trim() || null,
      });
      const ms = Math.round(performance.now() - t0);
      setEstado(
        res.ok
          ? {
              fase: "listo",
              // Se guarda TAMBIÉN la lectura: «modificar» son dos llamadas al
              // modelo y enseñar solo el coste de la segunda escondería la
              // mitad del gasto.
              datos:
                res.disciplina === "natacion"
                  ? {
                      lectura: vistaDeLecturaNatacion(res.lectura),
                      modificacion: vistaDeModificacionNatacion(res.modificacion),
                    }
                  : {
                      lectura: vistaDeLecturaBikeRun(res.lectura),
                      modificacion: vistaDeModificacionBikeRun(res.modificacion),
                    },
              ms,
            }
          : { fase: "error", mensaje: res.error },
      );
    } catch (err) {
      console.error("[WarmupAgentPanel] modificar:", err);
      setEstado({
        fase: "error",
        mensaje:
          err instanceof Error ? err.message : "La llamada a la action no devolvió nada.",
      });
    }
  };

  return (
    <div className="space-y-2">
      {/* Las CINCO instrucciones, como controles simples. */}
      <div className="flex flex-wrap gap-1.5">
        {CLAVES.map((c) => (
          <Button
            key={c}
            type="button"
            size="xs"
            variant={clave === c ? "secondary" : "outline"}
            aria-pressed={clave === c}
            title={INSTRUCCIONES[c].ayuda}
            onClick={() => {
              setClave(c);
              setArgumento("");
            }}
          >
            {INSTRUCCIONES[c].etiqueta}
          </Button>
        ))}
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">{inst.ayuda}</p>

      <div className="flex flex-wrap items-center gap-2">
        {inst.pideArgumento === "texto" ? (
          <input
            type="text"
            value={argumento}
            onChange={(e) => setArgumento(e.target.value)}
            placeholder="El foco nuevo, en tu vocabulario"
            aria-label="Foco técnico nuevo"
            className="h-7 min-w-48 flex-1 rounded border bg-background px-2 text-xs text-foreground"
          />
        ) : null}
        {inst.pideArgumento === "nivel" ? (
          <label className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
            Nivel destino
            <select
              value={argumento}
              onChange={(e) => setArgumento(e.target.value)}
              aria-label="Nivel destino"
              className="rounded border bg-background px-1.5 py-0.5 text-[10px] text-foreground"
            >
              <option value="">—</option>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={`N${n}`}>
                  N{n}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={pedir}
          disabled={estado.fase === "cargando" || faltaArgumento}
          title={faltaArgumento ? "Esta instrucción necesita que digas a qué." : undefined}
        >
          {estado.fase === "cargando" ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <ArrowRight aria-hidden />
          )}
          Modificar
        </Button>
        {estado.fase === "listo" ? (
          <CosteYLatencia
            ms={estado.ms}
            /* Modificar son DOS llamadas: entender y después modificar. Se
               suman y se dice cuántas son — enseñar solo la segunda escondería
               la mitad del gasto. */
            coste={sumarCosteDeDos(
              estado.datos.lectura.coste,
              estado.datos.modificacion.coste,
            )}
            latenciaServidorMs={
              estado.datos.lectura.latenciaMs + estado.datos.modificacion.latenciaMs
            }
          />
        ) : null}
      </div>

      {estado.fase === "cargando" ? (
        <Cargando texto="Leyendo la pieza y después modificándola…" />
      ) : null}
      {estado.fase === "error" ? <ErrorDeAction mensaje={estado.mensaje} /> : null}
      {estado.fase === "listo" ? (
        <ModificacionVista
          modificacion={estado.datos.modificacion}
          blockId={blockId}
          readOnly={readOnly}
        />
      ) : null}
    </div>
  );
}

const ESTADO_MODIFICACION: Record<
  ResultadoModificacion["estado"],
  { etiqueta: string; clase: string }
> = {
  aceptada: {
    etiqueta: "Aceptada",
    clase: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  aceptada_con_reparos: {
    etiqueta: "Aceptada con reparos",
    clase: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-500",
  },
  rechazada: {
    etiqueta: "Rechazada",
    clase: "border-destructive/40 bg-destructive/10 text-destructive",
  },
};

function ModificacionVista({
  modificacion: m,
  blockId,
  readOnly,
}: {
  /** Ya traducida: la unidad la trae el propio dato. */
  modificacion: VistaDeModificacion;
  blockId: number;
  readOnly: boolean;
}) {
  const [nombre, setNombre] = React.useState(
    `${m.instruccion.etiqueta}${m.instruccion.argumento ? ` · ${m.instruccion.argumento}` : ""}`,
  );
  const [asociar, setAsociar] = React.useState(false);
  const [guardado, setGuardado] = React.useState<EstadoGuardado>({ fase: "idle" });

  const bloqueada = m.estado === "rechazada";
  const est = ESTADO_MODIFICACION[m.estado];

  const guardar = async () => {
    setGuardado({ fase: "guardando" });
    try {
      const res = await saveWarmupsToLibrary({
        // El agente que modifica vive en `lib/ai/swim/`: lo que sale de aquí es
        // natación por construcción, y se declara en vez de deducirse.
        discipline_code: "natacion",
        kind: "warmup",
        attach_to_block_id: asociar ? blockId : null,
        attach_index: 0,
        proposals: [
          {
            name: nombre.trim() || m.instruccion.etiqueta,
            text: m.textoDespues,
            total_amount: m.totalDespues ?? undefined,
            rationale: m.resumenDelCambio || undefined,
          },
        ],
      });
      if (res.ok) {
        setGuardado({ fase: "guardado", asociada: res.data?.attached_block_id != null });
      } else {
        setGuardado({ fase: "error", mensaje: res.error });
      }
    } catch (err) {
      console.error("[WarmupAgentPanel] guardar modificación:", err);
      setGuardado({
        fase: "error",
        mensaje: err instanceof Error ? err.message : "El guardado no devolvió respuesta.",
      });
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-medium", est.clase)}>
          {est.etiqueta}
        </span>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {m.totalAntes == null ? "sin medir" : `${m.totalAntes} m`} →{" "}
          <span className="font-medium text-foreground">
            {m.totalDespues == null ? "sin medir" : `${m.totalDespues} m`}
          </span>
          {m.objetivoConNivel != null ? ` · objetivo ${m.objetivoConNivel} m` : ""}
          {m.banda ? ` · banda ${m.banda.min}–${m.banda.max} m` : " · sin banda"}
        </span>
      </div>

      {m.motivoRechazo ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive"
        >
          {m.motivoRechazo}
        </div>
      ) : null}

      {/* HEREDADAS vs INTRODUCIDAS. No es lo mismo que su pieza ya viniera rota
          que que la haya roto el agente, y por eso llegan separadas. */}
      {m.durasHeredadas.length > 0 || m.durasIntroducidas.length > 0 ? (
        <div className="grid gap-1.5 sm:grid-cols-2">
          <div className="rounded border border-border/60 bg-background px-2 py-1.5">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Ya venía rota de su pieza
            </p>
            <p className="text-[11px] leading-snug text-foreground">
              {m.durasHeredadas.length > 0 ? m.durasHeredadas.join(" · ") : "ninguna"}
            </p>
          </div>
          <div className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5">
            <p className="text-[10px] font-medium uppercase tracking-wide text-destructive">
              La ha roto la modificación
            </p>
            <p className="text-[11px] leading-snug text-foreground">
              {m.durasIntroducidas.length > 0 ? m.durasIntroducidas.join(" · ") : "ninguna"}
            </p>
          </div>
        </div>
      ) : null}

      {/* ── ¿SE HA HECHO LO QUE SE PIDIÓ? Con números. ────────────────────── */}
      <div className="rounded-md border bg-background p-2.5">
        <p className="text-[11px] font-medium text-foreground">
          {m.verificacion.etiqueta}
          {m.verificacion.argumento ? `: ${m.verificacion.argumento}` : ""} —{" "}
          <span
            className={cn(
              m.verificacion.cumplida === true
                ? "text-emerald-700 dark:text-emerald-400"
                : m.verificacion.cumplida === false
                  ? "text-destructive"
                  : "text-muted-foreground",
            )}
          >
            {m.verificacion.cumplida === true
              ? "cumplida"
              : m.verificacion.cumplida === false
                ? "NO cumplida"
                : "no se ha podido medir"}
          </span>
        </p>
        <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
          {m.verificacion.detalle}
        </p>
        {m.verificacion.medidaAntes || m.verificacion.medidaDespues ? (
          <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
            antes {m.verificacion.medidaAntes ?? "—"} · después{" "}
            {m.verificacion.medidaDespues ?? "—"}
          </p>
        ) : null}
      </div>

      {/* ── EL DIFF POR TRAMOS ───────────────────────────────────────────── */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-xs">
          <caption className="sr-only">Diff por tramos: antes, después y qué pasó con cada uno.</caption>
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-muted-foreground">
              <th scope="col" className="py-1 pr-2 font-medium">antes</th>
              <th scope="col" className="py-1 pr-2 font-medium">después</th>
              <th scope="col" className="py-1 font-medium">cambio</th>
            </tr>
          </thead>
          <tbody>
            {m.diff.map((f, i) => (
              <tr key={i} className="border-t border-border/60 align-top">
                <td className="py-1 pr-2">
                  <code className="break-words font-mono text-[11px] text-muted-foreground">
                    {f.antes ?? "—"}
                  </code>
                  {f.cantidadAntes != null ? (
                    <span className="ml-1 text-[10px] tabular-nums text-muted-foreground">
                      ({f.cantidadAntes} m)
                    </span>
                  ) : null}
                </td>
                <td className="py-1 pr-2">
                  <code className="break-words font-mono text-[11px] text-foreground">
                    {f.despues ?? "—"}
                  </code>
                  {f.cantidadDespues != null ? (
                    <span className="ml-1 text-[10px] tabular-nums text-muted-foreground">
                      ({f.cantidadDespues} m)
                    </span>
                  ) : null}
                </td>
                <td className="py-1 text-[10px]">
                  <span
                    className={cn(
                      "rounded px-1 py-px",
                      f.cambio === "conservado"
                        ? "bg-muted text-muted-foreground"
                        : f.cambio === "quitado"
                          ? "bg-destructive/10 text-destructive"
                          : "bg-amber-500/10 text-amber-700 dark:text-amber-500",
                    )}
                  >
                    {f.cambio}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-md border bg-background p-2.5">
        <p className="text-[11px] font-medium text-muted-foreground">La pieza modificada</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">
          {m.textoDespues}
        </p>
        <p className="mt-1 text-[11px] italic leading-relaxed text-muted-foreground">
          {m.resumenDelCambio}
        </p>
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Sin tocar: {m.loQueNoHeTocado}
        </p>
      </div>

      <WarmupChecksList
        comprobaciones={m.comprobaciones}
        titulo="Su doctrina, ejecutada sobre la pieza modificada"
      />
      <WarmupAvisos avisos={m.avisos} />

      {/* GUARDAR — bloqueado si hay reglas duras rotas. */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-1.5">
        {guardado.fase === "guardado" ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            <Check className="size-3.5" aria-hidden />
            Guardada en la biblioteca
            {guardado.asociada ? " y asociada a este bloque" : ""}
          </span>
        ) : (
          <>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="h-7 min-w-40 flex-1 rounded border bg-background px-2 text-xs text-foreground"
              placeholder="Nombre de la pieza"
              aria-label="Nombre con el que se guarda la pieza modificada"
              disabled={bloqueada || guardado.fase === "guardando"}
            />
            {!readOnly ? (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={asociar}
                  onChange={(e) => setAsociar(e.target.checked)}
                  disabled={bloqueada || guardado.fase === "guardando"}
                  className="size-3"
                />
                y asociarla a este bloque
              </label>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={guardar}
              disabled={bloqueada || guardado.fase === "guardando"}
              title={
                bloqueada
                  ? "La modificación rompe una regla INNEGOCIABLE: no se puede guardar."
                  : undefined
              }
            >
              {guardado.fase === "guardando" ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Save aria-hidden />
              )}
              {bloqueada
                ? "No se puede guardar: hay reglas rotas"
                : guardado.fase === "error"
                  ? "Reintentar"
                  : "Guardar en biblioteca"}
            </Button>
          </>
        )}
      </div>
      {guardado.fase === "error" ? <ErrorDeAction mensaje={guardado.mensaje} /> : null}
    </div>
  );
}
