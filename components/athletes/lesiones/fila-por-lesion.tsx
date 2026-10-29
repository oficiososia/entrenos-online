"use client";

/**
 * fila-por-lesion.tsx — UNA SESIÓN «POR LESIÓN» en cualquier vista previa que
 * pone entrenos («Aplicar» del grupo, «Poner la semana», «Duplicar» y el «＋»
 * del atleta): lo de siempre y lo adaptado lado a lado, el porqué, y Aceptar ·
 * Cambiar · Quitar · Sin adaptar («Como el grupo» en el grupo). Su sesión de
 * texto (`elegir`): sus dos opciones a la vista —en otra disciplina ·
 * recortada—, ninguna marcada hasta que elija, y la que no cabe con su porqué. Presentacional:
 * lo que se enseña lo arma `vistaPorLesion` (lib/athletes/lesiones/por-lesion.ts)
 * y la decisión la guarda quien lo monta. iPad: 44 px, sin hover.
 */

import * as React from "react";

import { Button } from "@/components/ui/button";
import type { DecisionPorLesion, VistaPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import { cn } from "@/lib/utils";

export const COLOR_POR_LESION = "bg-rose-500/15 text-rose-800 dark:text-rose-200";

/** ¿Es esta la decisión que rige? */
function esLa(d: DecisionPorLesion | null, tipo: DecisionPorLesion["tipo"], id?: string): boolean {
  if (!d || d.tipo !== tipo) return false;
  return d.tipo !== "alternativa" || d.id === id;
}

export function FilaPorLesion({
  v,
  fecha,
  original,
  etiquetaOriginal = "Sin lesión",
  etiquetaSinAdaptar = "Sin adaptar",
  aviso,
  onDecidir,
  deshabilitado,
}: {
  v: VistaPorLesion;
  /** La fecha ya en palabras (la pone quien la monta). */
  fecha: string | null;
  /** Lo de siempre: lo que pondría sin la lesión. */
  original: string | null;
  etiquetaOriginal?: string;
  etiquetaSinAdaptar?: string;
  aviso?: string | null;
  onDecidir: (d: DecisionPorLesion) => void;
  deshabilitado?: boolean;
}) {
  const [cambiando, setCambiando] = React.useState(false);
  const d = v.decision;
  const otras = v.alternativas.filter((x) => x.id !== "quitar");
  const boton = "pointer-coarse:h-11";
  // Su sesión de texto: sus opciones a la vista, y elige él (ninguna por defecto).
  const eligiendo = v.accion === "elegir";
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/5 px-2 py-1.5 text-sm" data-por-lesion>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", COLOR_POR_LESION)}>Por lesión</span>
        {fecha ? <span className="font-mono text-xs tabular-nums text-muted-foreground">{fecha}</span> : null}
        {!d ? <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-100">Por decidir</span> : null}
      </div>
      <p className="text-xs text-muted-foreground" data-porque>
        {v.porque}
      </p>
      <div className={cn("grid gap-1 text-xs", !eligiendo && "sm:grid-cols-2")}>
        <span className="rounded border border-border bg-background px-1.5 py-1">
          <span className="text-muted-foreground">{etiquetaOriginal}: </span>
          {original ?? "—"}
        </span>
        {!eligiendo ? (
          <span className="rounded border border-rose-500/40 bg-background px-1.5 py-1" data-propuesta>
            <span className="text-muted-foreground">Adaptado: </span>
            {v.propuesta}
          </span>
        ) : null}
      </div>
      {eligiendo ? (
        <div className="grid gap-1.5 sm:grid-cols-2" role="group" aria-label="Elige una" data-opciones-de-su-sesion>
          {otras.map((o) => {
            const esta = esLa(d, "alternativa", o.id);
            return (
              <Button
                key={o.id}
                size="sm"
                disabled={deshabilitado}
                className="h-auto min-h-11 flex-col items-start justify-start gap-0.5 py-2 text-left whitespace-normal"
                variant={esta ? "default" : "outline"}
                aria-pressed={esta}
                data-opcion={o.id}
                onClick={() => onDecidir({ tipo: "alternativa", id: o.id })}
              >
                <span className="font-medium first-letter:uppercase">{o.texto}</span>
                {o.titulo ? <span className="font-mono text-[11px] font-normal whitespace-pre-line opacity-80">{o.titulo}</span> : null}
              </Button>
            );
          })}
        </div>
      ) : null}
      {(v.noCaben ?? []).map((x) => (
        <p key={x.id} className="text-xs text-muted-foreground" data-no-cabe={x.id}>
          <span className="first-letter:uppercase inline-block">{x.texto}</span>: {x.porque}
        </p>
      ))}
      {v.avisos.map((x) => (
        <p key={x} className="rounded bg-amber-500/10 px-1.5 py-1 text-xs text-amber-900 dark:text-amber-100">
          {x}
        </p>
      ))}
      {aviso ? <p className="rounded bg-sky-500/10 px-1.5 py-1 text-xs text-sky-900 dark:text-sky-100">{aviso}</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {v.accion !== "sin_propuesta" && !eligiendo ? (
          <Button
            size="sm"
            className={boton}
            disabled={deshabilitado}
            variant={esLa(d, "aceptar") ? "default" : "outline"}
            aria-pressed={esLa(d, "aceptar")}
            onClick={() => onDecidir({ tipo: "aceptar" })}
          >
            Aceptar
          </Button>
        ) : null}
        {otras.length > 0 && !eligiendo ? (
          <Button
            size="sm"
            className={boton}
            disabled={deshabilitado}
            variant={d?.tipo === "alternativa" ? "default" : "outline"}
            aria-pressed={d?.tipo === "alternativa"}
            aria-expanded={cambiando}
            onClick={() => setCambiando((x) => !x)}
          >
            Cambiar
          </Button>
        ) : null}
        <Button
          size="sm"
          className={boton}
          disabled={deshabilitado}
          variant={esLa(d, "quitar") ? "default" : "outline"}
          aria-pressed={esLa(d, "quitar")}
          onClick={() => onDecidir({ tipo: "quitar" })}
        >
          Quitar
        </Button>
        <Button
          size="sm"
          className={boton}
          disabled={deshabilitado}
          variant={esLa(d, "sin_adaptar") ? "default" : "outline"}
          aria-pressed={esLa(d, "sin_adaptar")}
          onClick={() => onDecidir({ tipo: "sin_adaptar" })}
        >
          {etiquetaSinAdaptar}
        </Button>
      </div>
      {cambiando && otras.length > 0 && !eligiendo ? (
        <div className="flex flex-col gap-1" role="group" aria-label="Otras opciones">
          {otras.map((o) => (
            <Button
              key={o.id}
              size="sm"
              disabled={deshabilitado}
              className={cn("h-auto justify-start py-1.5 text-left whitespace-normal", boton)}
              variant={esLa(d, "alternativa", o.id) ? "default" : "outline"}
              aria-pressed={esLa(d, "alternativa", o.id)}
              onClick={() => {
                onDecidir({ tipo: "alternativa", id: o.id });
                setCambiando(false);
              }}
            >
              {o.titulo ? `${o.titulo} · ${o.texto}` : o.texto}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
