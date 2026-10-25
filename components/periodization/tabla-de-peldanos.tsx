"use client";

/**
 * tabla-de-peldanos.tsx — LA tabla de «Duplicar semana» con «Progresar»: una
 * fila por sesión (plan de un atleta) o por hueco (plan del grupo) de UNA
 * semana destino, con el día y el peldaño que se va a escribir. Donde hay
 * escalera, un selector con SUS peldaños de ese nivel en su orden («máquina»
 * en los que no escribió él, que solo entran eligiéndolos), y «Escribir otro»
 * si quien la monta lo ofrece (los dos lo hacen con `useEscribirOtroPeldano`,
 * escribir-otro-peldano.tsx) y la escalera tiene sitio en la rejilla de la
 * biblioteca (`coordenada`). Sin escalera, el texto de lo que se escribe (la
 * dosis de fuerza, un texto libre, el entreno de un hueco fijado): ni
 * selector ni «Escribir otro».
 *
 * No sabe de quién es el plan: recibe `LineaDeProyeccion` y
 * `EscalerasParaElegir` (proyectar-semana.ts), que sirve LA lectura del
 * selector (`cargarEscalerasParaElegir`, lib/periodization/escaleras-para-elegir.ts).
 * La montan `DuplicateWeekDialog` (atleta) y `DuplicarSemanaDelGrupo` (grupo),
 * y las dos guardan lo elegido con `useEleccionesDePeldano`.
 */

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

/** Etiqueta corta de por qué una casilla se queda donde está. */
function marcaDelMotivo(l: LineaDeProyeccion): string | null {
  // Un texto del grupo con «Progresar»: quién lo decidió (meseta, racha, regla).
  if (l.porQue) return l.porQue;
  if (l.motivo === "repite_fin_de_escalera") return "último";
  if (l.motivo === "repite_por_diseno") return "único";
  if (l.motivo === "repite_sin_suyos") return "sin tuyos";
  if (l.motivo === "fijado") return "fijado";
  return null;
}

/** Una fila por sesión o hueco: el día y el peldaño que se escribe, con su selector. */
export function TablaDePeldanos({
  semana,
  lineas,
  escaleras,
  deshabilitado,
  onElegir,
  onEscribirOtro,
}: {
  /** `microcycles.id` de la semana destino. */
  semana: string;
  lineas: readonly LineaDeProyeccion[];
  escaleras: EscalerasParaElegir;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  /** Sin él, el selector no ofrece «Escribir otro». */
  onEscribirOtro?: (casilla: CasillaAEscribir) => void;
}) {
  return (
    <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
      {lineas.map((l) => {
        const escalera = l.escalera ? escaleras[l.escalera] : undefined;
        const marca = marcaDelMotivo(l);
        return (
          <React.Fragment key={l.sourceId}>
            <span className="text-xs tabular-nums text-muted-foreground">{diaCorto(l.fecha)}</span>
            {escalera && l.workoutId != null ? (
              <SelectorDePeldano
                linea={l}
                escalera={escalera}
                deshabilitado={deshabilitado}
                onElegir={(workoutId) => onElegir(semana, l.sourceId, workoutId)}
                onEscribirOtro={
                  onEscribirOtro && escalera.coordenada
                    ? () => onEscribirOtro({ semana, origen: l.sourceId, coordenada: escalera.coordenada! })
                    : null
                }
              />
            ) : (
              <span className="flex min-w-0 items-center gap-1.5 py-1" data-testid="linea-sin-selector">
                <span className="min-w-0 break-words font-mono text-xs text-foreground">{l.titulo ?? "—"}</span>
                {marca ? <Badge variant="outline">{marca}</Badge> : null}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

/**
 * El selector de una casilla: sus peldaños de ese nivel, en su orden, con
 * «máquina» en los que no escribió él, y «Escribir otro» al final.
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
  const marca = marcaDelMotivo(linea);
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
        className="min-h-8 w-full py-1.5 whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none pointer-coarse:min-h-11"
        aria-label={`Peldaño del ${diaCorto(linea.fecha)}`}
        data-testid="selector-peldano"
      >
        <SelectValue>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
            <span className="shrink-0 tabular-nums text-muted-foreground">{actual?.indice ?? "?"}</span>
            <span className="min-w-0 break-words font-mono text-xs">{actual?.texto || "—"}</span>
            {actual?.maquina ? <Badge variant="secondary">máquina</Badge> : null}
            {marca ? <Badge variant="outline">{marca}</Badge> : null}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {escalera.peldanos.map((p) => (
          <SelectItem key={p.workoutId} value={String(p.workoutId)}>
            <span className="flex min-w-0 items-center gap-1.5 whitespace-normal">
              <span className="shrink-0 tabular-nums text-muted-foreground">{p.indice}</span>
              <span className="min-w-0 break-words font-mono text-xs">{p.texto || "—"}</span>
              {p.maquina ? <Badge variant="secondary">máquina</Badge> : null}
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
