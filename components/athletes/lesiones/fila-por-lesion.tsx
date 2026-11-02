"use client";

/**
 * fila-por-lesion.tsx — UNA SESIÓN «POR LESIÓN» en cualquier vista previa que
 * pone entrenos («Aplicar» del grupo, «Poner la semana», «Duplicar», el «＋»
 * del atleta y el banner de lesión): lo de siempre y lo adaptado lado a lado
 * COMO ENTRENOS (2-nov-2026: tarjeta con su deporte y su estructura por
 * bloques, `TarjetaDeEntreno`), y Aceptar · Cambiar · Quitar · Sin adaptar
 * («Como el grupo» en el grupo). Lo adaptado en el mismo deporte enseña,
 * tachado, lo que quita de lo de siempre. El porqué va en una línea de marcas
 * (zona · etapa · «≤Z2», `marcasDelPorque`); la frase entera y las notas
 * enteras de cada opción, al tocarlas (`PorqueAlTocar`: el iPad no tiene hover). Su sesión de texto
 * (`elegir`): sus opciones a la vista —en otra disciplina · recortada—,
 * ninguna marcada hasta que elija, y la que no cabe con su porqué.
 * Presentacional: lo que se enseña lo arma `vistaPorLesion`
 * (lib/athletes/lesiones/por-lesion.ts) y la decisión la guarda quien lo
 * monta. iPad: 44 px, sin hover.
 */

import * as React from "react";

import { Button } from "@/components/ui/button";
import { TarjetaDeEntreno, deporteDelEntreno } from "@/components/workouts/tarjeta-de-entreno";
import { PorqueAlTocar } from "@/components/domain/porque-al-tocar";
import { marcasDelPorque } from "@/lib/athletes/marcas-del-porque";
import type { DecisionPorLesion, VistaPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import { cn } from "@/lib/utils";

export const COLOR_POR_LESION = "bg-rose-500/15 text-rose-800 dark:text-rose-200";

/** ¿Es esta la decisión que rige? */
function esLa(d: DecisionPorLesion | null, tipo: DecisionPorLesion["tipo"], id?: string): boolean {
  if (!d || d.tipo !== tipo) return false;
  return d.tipo !== "alternativa" || d.id === id;
}

/** «tu carrera recortada · sin lo que pasa de Z2» → «Tu carrera recortada» (entera, al tocar el porqué). */
function etiquetaCorta(texto: string, entera = false): string {
  const t = entera ? texto.trim() : texto.split(" · ")[0]!.trim();
  return t.charAt(0).toLocaleUpperCase("es") + t.slice(1);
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
  /** El porqué entero (y las notas enteras de cada opción), al tocar sus marcas: el iPad no tiene hover. */
  const [verPorque, setVerPorque] = React.useState(false);
  const d = v.decision;
  const otras = v.alternativas.filter((x) => x.id !== "quitar");
  const boton = "pointer-coarse:h-11";
  // Su sesión de texto: sus opciones a la vista, y elige él (ninguna por defecto).
  const eligiendo = v.accion === "elegir";
  const deporteOriginal = deporteDelEntreno(null, original);
  // Lo adaptado es un entreno (no «Se quita» ni la intención sin entreno suyo).
  const propuestaEsEntreno = v.accion !== "quitar" && v.accion !== "sin_propuesta";
  const marcas = marcasDelPorque(v.porque);
  const etiqueta = (t: string) => <span className="text-[11px] font-medium text-muted-foreground">{t}</span>;
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/5 px-2 py-1.5 text-sm" data-por-lesion>
      <PorqueAlTocar
        porque={v.porque}
        abierto={verPorque}
        onAbierto={setVerPorque}
        marcas={
          <>
            <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", COLOR_POR_LESION)}>Por lesión</span>
            {fecha ? <span className="font-mono text-xs tabular-nums text-muted-foreground">{fecha}</span> : null}
            {marcas.map((m) => (
              <span key={m} data-marca-del-porque className="rounded bg-background px-1.5 py-0.5 text-[11px] text-foreground ring-1 ring-border">
                {m}
              </span>
            ))}
            {!d ? <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-100">Por decidir</span> : null}
          </>
        }
      />
      <div
        className={cn("grid gap-1.5", eligiendo ? "sm:grid-cols-3" : "sm:grid-cols-2")}
        {...(eligiendo ? { role: "group", "aria-label": "Elige una", "data-opciones-de-su-sesion": "" } : {})}
      >
        <TarjetaDeEntreno data-original texto={original} cabecera={etiqueta(etiquetaOriginal)} />
        {!eligiendo ? (
          propuestaEsEntreno ? (
            <TarjetaDeEntreno
              data-propuesta
              texto={v.propuesta}
              frente={deporteDelEntreno(null, v.propuesta) === deporteOriginal ? original : null}
              conLasQueSalen
              cabecera={etiqueta("Adaptado")}
              className="border-rose-500/40"
            />
          ) : (
            <span className="rounded-md border border-rose-500/40 bg-background px-1.5 py-1 text-xs" data-propuesta>
              {v.propuesta}
            </span>
          )
        ) : (
          otras.map((o) => {
            const esta = esLa(d, "alternativa", o.id);
            // Su deporte: el que trae la opción (`VistaPorLesion.alternativas[].disciplina`); si no, el de su texto.
            const deporte = deporteDelEntreno(o.disciplina, o.titulo);
            const elegir = () => {
              if (!deshabilitado) onDecidir({ tipo: "alternativa", id: o.id });
            };
            return (
              <TarjetaDeEntreno
                key={o.id}
                role="button"
                tabIndex={deshabilitado ? -1 : 0}
                aria-pressed={esta}
                aria-disabled={deshabilitado || undefined}
                data-opcion={o.id}
                onClick={elegir}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    elegir();
                  }
                }}
                texto={o.titulo ?? o.texto}
                disciplina={deporte}
                // La recortada (mismo deporte): lo que quita, tachado debajo.
                frente={deporte != null && deporte === deporteOriginal ? original : null}
                conLasQueSalen
                cabecera={
                  <span data-nota-de-la-opcion className={cn("text-[11px] font-medium", esta ? "text-foreground" : "text-muted-foreground")}>
                    {etiquetaCorta(o.texto, verPorque)}
                  </span>
                }
                className={cn("min-h-11 cursor-pointer", esta ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted/50")}
              />
            );
          })
        )}
      </div>
      {(v.noCaben ?? []).map((x) => (
        <p key={x.id} className="text-xs text-muted-foreground" data-no-cabe={x.id}>
          <span className="first-letter:uppercase inline-block">{etiquetaCorta(x.texto, true)}</span>: {x.porque}
        </p>
      ))}
      {v.avisos.map((x) => (
        <p key={x} className="rounded bg-amber-500/10 px-1.5 py-1 text-xs text-amber-900 dark:text-amber-100">
          {x}
        </p>
      ))}
      {aviso ? <p className="rounded bg-sky-500/10 px-1.5 py-1 text-xs text-sky-900 dark:text-sky-100" data-aviso-de-dia>{aviso}</p> : null}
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
