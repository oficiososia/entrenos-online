"use client";

/**
 * tabla-de-peldanos.tsx — LA tabla de «Duplicar semana» con «Progresar»: las
 * sesiones (plan de un atleta) o los huecos (plan del grupo) de UNA semana
 * destino, agrupadas por DÍA (una cabecera por día, sus sesiones debajo), cada
 * una como un ENTRENO (2-nov-2026, «la vista previa es un bloc de notas»): el
 * borde y el icono de su deporte, su medida y su estructura por bloques
 * (`TarjetaDeEntreno`, components/workouts/tarjeta-de-entreno.tsx). Lo que
 * cambia frente a la semana de origen va en marcas cortas («40′→45′», «4×→5×»,
 * «igual»: `cambioDeLaCopia`, lib/grupos/cambio-de-la-copia.ts) y con las
 * series que cambian marcadas en el bloque; la palabra técnica de por qué
 * (meseta, regla, fijado…) queda en el `title` de la marca. Donde hay escalera,
 * un selector «Peldaño N» con SUS peldaños de ese nivel en su orden («IA» en
 * los que no escribió él, que solo entran eligiéndolos), y «Escribir otro» si
 * quien la monta lo ofrece (los dos lo hacen con `useEscribirOtroPeldano`,
 * escribir-otro-peldano.tsx) y la escalera tiene sitio en la rejilla de la
 * biblioteca (`coordenada`). Sin escalera (la dosis de fuerza, un texto libre,
 * el entreno de un hueco fijado): ni selector ni «Escribir otro».
 *
 * No sabe de quién es el plan: recibe `LineaDeProyeccion` y
 * `EscalerasParaElegir` (proyectar-semana.ts), que sirve LA lectura del
 * selector (`cargarEscalerasParaElegir`, lib/periodization/escaleras-para-elegir.ts).
 * La montan `DuplicateWeekDialog` (atleta) y `DuplicarSemanaDelGrupo` (grupo),
 * y las dos guardan lo elegido con `useEleccionesDePeldano`. Con `origenDe`
 * (el grupo), cada copia se compara con su sesión de origen. Con `onEditar`
 * (el grupo), cada tarjeta se toca para editarla en el sitio, y se VE tocable
 * sin hover (iPad): borde, fondo y el lápiz siempre. Lo que la semana destino
 * tenía y se sustituye (`antes`, y las filas `sale` sin copia en su sitio) no
 * se intercala: va recogido en una línea «Se quitan N» al pie, que se abre
 * con un toque.
 */

import * as React from "react";
import { ChevronDown, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TarjetaDeEntreno } from "@/components/workouts/tarjeta-de-entreno";
import { medidaCorta } from "@/lib/workouts/medida-corta";
import { MarcaDeIA } from "@/components/workouts/marca-de-ia";
import { cambioDeLaCopia } from "@/lib/grupos/cambio-de-la-copia";
import { dayInitial, parseDate } from "@/lib/periodization/utils";
import type { EleccionDeSesion } from "@/lib/periodization/duplicar-semanas";
import type {
  CoordenadaDelNivel,
  EscaleraParaElegir,
  EscalerasParaElegir,
  LineaDeProyeccion,
} from "@/lib/periodization/proyectar-semana";

/** Valor del selector de peldaño que abre el panel de escribir. */
const ESCRIBIR_OTRO = "__escribir_otro";

/** Clave de una casilla de la tabla: semana destino × fila origen. */
const claveDeCasilla = (semana: string, origen: string) => `${semana}|${origen}`;

/** Lo que el panel de la biblioteca tiene que saber para escribir en esa casilla. */
export interface CasillaAEscribir {
  semana: string;
  origen: string;
  coordenada: CoordenadaDelNivel;
}

/** La sesión de la semana de origen de una copia: con ella se dice lo que cambia. */
export interface OrigenDeLaLinea {
  workoutId: number | null;
  /** Su texto libre (sin entreno de catálogo). */
  texto: string | null;
  duracionS: number | null;
  distanciaM: number | null;
}

/**
 * Lo que ha elegido él en la tabla, casilla a casilla. `vigentes` son las de
 * las semanas `destinos` (y ninguna si `activas` es falso: sin «Progresar» no
 * se elige), en orden estable; `firma` las resume para saber si una respuesta
 * corresponde a lo elegido ahora.
 */
export function useEleccionesDePeldano(destinos: readonly string[], activas: boolean) {
  const [porCasilla, setPorCasilla] = React.useState<Record<string, number>>({});

  const vigentes = React.useMemo<EleccionDeSesion[]>(() => {
    if (!activas) return [];
    const enDestino = new Set(destinos);
    return Object.entries(porCasilla)
      .map(([clave, workoutId]) => {
        const [semana = "", origen = ""] = clave.split("|");
        return { semana, origen, workoutId };
      })
      .filter((e) => enDestino.has(e.semana))
      .sort((a, b) => a.semana.localeCompare(b.semana) || a.origen.localeCompare(b.origen));
  }, [porCasilla, destinos, activas]);

  const firma = vigentes.map((e) => `${e.semana}:${e.origen}:${e.workoutId}`).join(",");

  const elegir = React.useCallback((semana: string, origen: string, workoutId: number) => {
    setPorCasilla((prev) => ({ ...prev, [claveDeCasilla(semana, origen)]: workoutId }));
  }, []);
  const limpiar = React.useCallback(() => setPorCasilla({}), []);

  return { vigentes, firma, elegir, limpiar };
}

/** «M 13»: inicial del día y número. */
function diaCorto(fecha: string): string {
  const d = parseDate(fecha);
  return `${dayInitial(d)} ${d.getUTCDate()}`;
}

/** La palabra técnica de por qué una casilla acaba como acaba: solo para el `title` de su marca. */
function porQueTecnico(l: LineaDeProyeccion): string | undefined {
  if (l.fueraPor === "cambios_individuales") return "tiene cambios individuales: no se pisa";
  if (l.porQue === "ia") return undefined;
  if (l.porQue) return l.porQue;
  if (l.motivo === "repite_fin_de_escalera") return "último peldaño";
  if (l.motivo === "repite_por_diseno") return "único peldaño";
  if (l.motivo === "repite_sin_suyos") return "sin peldaños tuyos";
  if (l.motivo === "fijado") return "fijado";
  return undefined;
}

type Tono = "cambia" | "igual" | "nueva" | "quitada";
interface Marca {
  texto: string;
  tono: Tono;
}

/** Las marcas de una casilla, en palabras suyas: lo que cambia frente a su origen, «igual», «nueva»… */
function marcasDeLaLinea(l: LineaDeProyeccion, origen: OrigenDeLaLinea | null, escalera: EscaleraParaElegir | undefined): Marca[] {
  if (l.fueraPor === "cambios_individuales") return [{ texto: "se queda la suya", tono: "igual" }];
  if (l.fuera) return [{ texto: "quitada", tono: "quitada" }];
  if (l.nueva) return [{ texto: "nueva", tono: "nueva" }];
  if (l.editado === "igual") return [{ texto: "igual", tono: "igual" }];
  if (origen) {
    const peldanoDe = (id: number | null) => (id != null ? escalera?.peldanos.find((p) => p.workoutId === id) : undefined);
    const delOrigen = peldanoDe(origen.workoutId);
    const c = cambioDeLaCopia(
      {
        texto: origen.workoutId != null ? (delOrigen?.texto ?? null) : origen.texto,
        duracionS: origen.duracionS,
        distanciaM: origen.distanciaM,
        peldano: delOrigen?.indice ?? null,
      },
      {
        texto: l.texto ?? l.titulo ?? peldanoDe(l.workoutId)?.texto ?? null,
        duracionS: l.duracionS,
        distanciaM: l.distanciaM,
        peldano: peldanoDe(l.workoutId)?.indice ?? null,
      },
      l.disciplina ?? escalera?.coordenada?.disciplina,
    );
    if (origen.workoutId != null && origen.workoutId === l.workoutId && c.tipo === "cambia" && c.marcas.length === 0) {
      return [{ texto: "igual", tono: "igual" }];
    }
    if (c.tipo === "igual") return [{ texto: "igual", tono: "igual" }];
    return c.marcas.length > 0 ? c.marcas.map((texto) => ({ texto, tono: "cambia" as const })) : [{ texto: "cambia", tono: "cambia" }];
  }
  // Sin su origen (el plan de un atleta): lo que repite, «igual»; lo que decidió «Progresar», «cambia».
  if (l.porQue) return [{ texto: "cambia", tono: "cambia" }];
  if (l.motivo === "repite_fin_de_escalera" || l.motivo === "repite_por_diseno" || l.motivo === "repite_sin_suyos" || l.motivo === "fijado") {
    return [{ texto: "igual", tono: "igual" }];
  }
  return [];
}

const TONO: Record<Tono, string> = {
  cambia: "bg-primary/10 text-foreground",
  igual: "text-muted-foreground",
  nueva: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
  quitada: "text-muted-foreground line-through",
};

function Marcas({ marcas, title, editada }: { marcas: readonly Marca[]; title?: string; editada?: boolean }) {
  if (marcas.length === 0) return null;
  return (
    <>
      {marcas.map((m) => (
        <span
          key={m.texto}
          data-marca={m.tono}
          title={title}
          className={cn(
            "whitespace-nowrap rounded px-1 font-mono text-[11px] leading-5 tabular-nums",
            TONO[m.tono],
            editada && m.tono === "cambia" && "bg-violet-500/15 text-violet-800 dark:text-violet-200",
          )}
        >
          {m.texto}
        </span>
      ))}
    </>
  );
}

/** Por día, en el orden en que llegan (ya vienen por día y orden). */
function porDia(lineas: readonly LineaDeProyeccion[]): Array<{ fecha: string; lineas: LineaDeProyeccion[] }> {
  const out: Array<{ fecha: string; lineas: LineaDeProyeccion[] }> = [];
  for (const l of lineas) {
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.fecha === l.fecha) ultimo.lineas.push(l);
    else out.push({ fecha: l.fecha, lineas: [l] });
  }
  return out;
}

/** Las sesiones de una semana destino, por día, cada una como un entreno. */
export function TablaDePeldanos({
  semana,
  lineas,
  escaleras,
  deshabilitado,
  onElegir,
  onEscribirOtro,
  onEditar,
  origenDe,
  editando = null,
  editor = null,
}: {
  /** `microcycles.id` de la semana destino. */
  semana: string;
  lineas: readonly LineaDeProyeccion[];
  escaleras: EscalerasParaElegir;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  /** Sin él, el selector no ofrece «Escribir otro». */
  onEscribirOtro?: (casilla: CasillaAEscribir) => void;
  /** Con él, cada fila se toca para editarla (el plan del grupo). */
  onEditar?: (origen: string) => void;
  /** La sesión de origen de cada copia (por `sourceId`): con ella, lo que cambia. */
  origenDe?: (sourceId: string) => OrigenDeLaLinea | null;
  /** La fila que se está editando (se marca). */
  editando?: string | null;
  /** El editor de la fila que se edita: va justo debajo de ella. */
  editor?: React.ReactNode;
}) {
  const entran = lineas.filter((l) => !l.sale);
  const salen = lineas
    .flatMap((l) =>
      l.sale
        ? [{ clave: l.sourceId, fecha: l.fecha, texto: l.titulo ?? "—", disciplina: l.disciplina ?? null, sinCopia: true }]
        : l.antes
          ? [{ clave: `antes:${l.sourceId}`, fecha: l.fecha, texto: l.antes, disciplina: l.disciplina ?? null, sinCopia: false }]
          : [],
    )
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return (
    <div data-testid="tabla-de-peldanos" className="flex flex-col">
      {porDia(entran).map(({ fecha, lineas: delDia }) => (
        // En el móvil el día va encima de sus tarjetas (la columna se comía el ancho); desde md, a su izquierda.
        <div key={fecha} data-dia={fecha} className="flex flex-col gap-0.5 border-t border-border/60 py-1 first:border-t-0 md:grid md:grid-cols-[2rem_minmax(0,1fr)] md:gap-x-1.5">
          <span className="text-xs font-medium tabular-nums text-muted-foreground md:pt-1">{diaCorto(fecha)}</span>
          <div className="grid min-w-0 grid-cols-1 items-start gap-1 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
            {delDia.map((l) => (
              <React.Fragment key={l.sourceId}>
                <CasillaDeLaTabla
                  l={l}
                  semana={semana}
                  escaleras={escaleras}
                  deshabilitado={deshabilitado}
                  onElegir={onElegir}
                  onEscribirOtro={onEscribirOtro}
                  onEditar={onEditar}
                  origen={origenDe ? origenDe(l.sourceId) : null}
                  editando={editando === l.sourceId}
                />
                {editor && editando === l.sourceId ? <div className="col-span-full">{editor}</div> : null}
              </React.Fragment>
            ))}
          </div>
        </div>
      ))}
      {salen.length > 0 ? <LoQueSeQuita salen={salen} /> : null}
    </div>
  );
}

/** Una sesión de la tabla: su entreno, lo que cambia y, si hay escalera, su selector. */
function CasillaDeLaTabla({
  l,
  semana,
  escaleras,
  deshabilitado,
  onElegir,
  onEscribirOtro,
  onEditar,
  origen,
  editando,
}: {
  l: LineaDeProyeccion;
  semana: string;
  escaleras: EscalerasParaElegir;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  onEscribirOtro?: (casilla: CasillaAEscribir) => void;
  onEditar?: (origen: string) => void;
  origen: OrigenDeLaLinea | null;
  editando: boolean;
}) {
  const escalera = l.escalera ? escaleras[l.escalera] : undefined;
  const conSelector = escalera != null && l.workoutId != null && !l.fuera;
  const actual = escalera?.peldanos.find((p) => p.workoutId === l.workoutId);
  const disciplina = l.disciplina ?? escalera?.coordenada?.disciplina ?? null;
  const texto = l.texto ?? l.titulo ?? actual?.texto ?? null;
  // Un peldaño de la biblioteca no trae medida pedida: la de su bloque.
  const medida = medidaCorta({
    disciplina,
    duracionS: l.duracionS ?? actual?.duracionS,
    distanciaM: l.distanciaM ?? actual?.distanciaM,
  });
  // La corrigió la IA («Revisar con IA»): su marca, que no tapa la de editada (las de la IA son ediciones «texto»).
  const deLaIA = l.porQue === "ia";
  const marcas = (
    <>
      {deLaIA ? <MarcaDeIA /> : null}
      <Marcas marcas={marcasDeLaLinea(l, origen, escalera)} title={porQueTecnico(l)} editada={l.editado === "texto" && !deLaIA} />
    </>
  );

  if (conSelector) {
    return (
      <TarjetaDeEntreno
        texto={texto}
        disciplina={disciplina}
        medida={medida}
        frente={origenTexto(origen, escalera)}
        data-testid="linea-con-selector"
        // La tarjeta entera abre su editor (iPad: sin apuntar al lápiz); el selector y los botones, lo suyo.
        onClick={
          onEditar
            ? (e) => {
                if (deshabilitado || (e.target as HTMLElement).closest(CONTROLES_DENTRO)) return;
                onEditar(l.sourceId);
              }
            : undefined
        }
        className={cn(onEditar && "cursor-pointer hover:bg-muted/50 active:bg-muted", editando && "border-primary/60 bg-primary/5")}
        cabeceraEnUnaLinea
        cabecera={
          <>
            {marcas}
            <SelectorDePeldano
              linea={l}
              escalera={escalera!}
              deshabilitado={deshabilitado}
              onElegir={(workoutId) => onElegir(semana, l.sourceId, workoutId)}
              onEscribirOtro={
                onEscribirOtro && escalera!.coordenada
                  ? () => onEscribirOtro({ semana, origen: l.sourceId, coordenada: escalera!.coordenada! })
                  : null
              }
            />
            {onEditar ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 shrink-0"
                aria-label={`Editar el ${diaCorto(l.fecha)}`}
                data-ayuda="duplicar-copia"
                disabled={deshabilitado}
                onClick={() => onEditar(l.sourceId)}
              >
                <Pencil aria-hidden="true" />
              </Button>
            ) : null}
          </>
        }
      />
    );
  }

  // Su día lo ocupa un hueco con cambios individuales: se enseña el que se queda, y no se edita.
  if (l.fueraPor) {
    return (
      <TarjetaDeEntreno data-testid="linea-que-se-queda" texto={l.queda ?? texto} disciplina={disciplina} cabecera={marcas} />
    );
  }

  if (onEditar) {
    const tocar = () => {
      if (!deshabilitado) onEditar(l.sourceId);
    };
    return (
      <TarjetaDeEntreno
        texto={texto}
        disciplina={disciplina}
        medida={medida}
        frente={l.fuera ? null : origenTexto(origen, escalera)}
        apagada={l.fuera}
        role="button"
        tabIndex={deshabilitado ? -1 : 0}
        aria-disabled={deshabilitado || undefined}
        aria-expanded={editando}
        data-testid="linea-sin-selector"
        data-editable
        data-fuera={l.fuera || undefined}
        data-nueva={l.nueva || undefined}
        data-ayuda={l.nueva ? "duplicar-nueva" : "duplicar-copia"}
        onClick={tocar}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            tocar();
          }
        }}
        className={cn(
          "cursor-pointer hover:bg-muted/50 active:bg-muted pointer-coarse:min-h-11",
          editando && "border-primary/60 bg-primary/5",
          l.nueva && "border-dashed border-emerald-600/50 bg-emerald-500/5",
          deshabilitado && "cursor-default",
        )}
        cabecera={
          <>
            {marcas}
            <Pencil className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </>
        }
      />
    );
  }

  return (
    <TarjetaDeEntreno data-testid="linea-sin-selector" texto={texto} disciplina={disciplina} medida={medida} frente={origenTexto(origen, escalera)} cabecera={marcas} />
  );
}

/** Lo que dentro de una tarjeta tocable hace lo suyo y no abre el editor (el selector se abre en un portal: sus opciones también). */
const CONTROLES_DENTRO = "button, a, input, select, textarea, [role=combobox], [role=listbox], [role=option]";

/** El texto de la sesión de origen, para marcar las series que cambian. */
function origenTexto(origen: OrigenDeLaLinea | null, escalera: EscaleraParaElegir | undefined): string | null {
  if (!origen) return null;
  if (origen.workoutId != null) return escalera?.peldanos.find((p) => p.workoutId === origen.workoutId)?.texto ?? null;
  return origen.texto;
}

/** «Se quitan N»: lo que la semana destino tenía y se sustituye, recogido; se abre con un toque. */
function LoQueSeQuita({
  salen,
}: {
  salen: ReadonlyArray<{ clave: string; fecha: string; texto: string; disciplina: string | null; sinCopia: boolean }>;
}) {
  const [abierto, setAbierto] = React.useState(false);
  return (
    <div className="border-t border-border/60 pt-1">
      <button
        type="button"
        aria-expanded={abierto}
        data-testid="se-quitan"
        onClick={() => setAbierto((x) => !x)}
        className="flex min-h-8 w-full items-center gap-1 rounded-md px-1 text-left text-xs text-muted-foreground hover:bg-muted/50 pointer-coarse:min-h-11"
      >
        <ChevronDown className={cn("size-3.5 transition-transform", !abierto && "-rotate-90")} aria-hidden="true" />
        Se quitan <span className="font-mono tabular-nums text-foreground">{salen.length}</span>
      </button>
      {abierto ? (
        <ul className="grid gap-1 pt-1 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
          {salen.map((s) => (
            <li
              key={s.clave}
              data-testid="lo-que-sale"
              data-sin-copia={s.sinCopia || undefined}
              className="grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-1.5"
            >
              <span className="pt-1 text-xs tabular-nums text-muted-foreground">{diaCorto(s.fecha)}</span>
              <TarjetaDeEntreno texto={s.texto} disciplina={s.disciplina} apagada />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}


/**
 * El selector de una casilla: «Peldaño N»; abierto, sus peldaños de ese
 * nivel, en su orden, con «IA» en los que no escribió él, y «Escribir otro»
 * al final.
 */
function SelectorDePeldano({
  linea,
  escalera,
  deshabilitado,
  onElegir,
  onEscribirOtro,
}: {
  linea: LineaDeProyeccion;
  escalera: EscaleraParaElegir;
  deshabilitado: boolean;
  onElegir: (workoutId: number) => void;
  onEscribirOtro: (() => void) | null;
}) {
  const actual = escalera.peldanos.find((p) => p.workoutId === linea.workoutId);
  return (
    <Select
      value={String(linea.workoutId)}
      onValueChange={(v) => {
        if (v === ESCRIBIR_OTRO) onEscribirOtro?.();
        else if (v != null) onElegir(Number(v));
      }}
      disabled={deshabilitado}
    >
      <SelectTrigger
        className="shrink-0 gap-1 px-2 text-xs pointer-coarse:data-[size=default]:h-11"
        aria-label={`Peldaño del ${diaCorto(linea.fecha)}`}
        data-testid="selector-peldano"
        data-peldano={actual?.indice}
      >
        <SelectValue>
          <span className="flex items-center gap-1">
            <span className="whitespace-nowrap">
              Peldaño <span className="font-mono tabular-nums">{actual?.indice ?? "?"}</span>
            </span>
            {actual?.maquina ? <MarcaDeIA /> : null}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {escalera.peldanos.map((p) => (
          <SelectItem key={p.workoutId} value={String(p.workoutId)}>
            <span className="flex min-w-0 items-center gap-1.5 whitespace-normal">
              <span className="shrink-0 tabular-nums text-muted-foreground">{p.indice}</span>
              <span className="min-w-0 break-words font-mono text-xs">{p.texto || "—"}</span>
              {p.maquina ? <MarcaDeIA /> : null}
            </span>
          </SelectItem>
        ))}
        {onEscribirOtro ? (
          <>
            <SelectSeparator />
            <SelectItem value={ESCRIBIR_OTRO}>Escribir otro</SelectItem>
          </>
        ) : null}
      </SelectContent>
    </Select>
  );
}
