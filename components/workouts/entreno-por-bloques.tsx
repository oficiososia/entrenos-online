"use client";

/**
 * entreno-por-bloques.tsx — EL ENTRENO POR BLOQUES: una fila por serie
 * (veces × dosis, descanso, zona con su color, material y técnica como
 * etiquetas, piezas, total) en vez de la tira de texto de TrainingPeaks.
 *
 * La maqueta la decide `entrenoPorBloques` (lib/workouts/entreno-por-bloques.ts,
 * espejo idéntico en la app del atleta, que la pinta en «Hoy» y en el día);
 * aquí solo se pinta. Lo que el lector no leyó sale tal cual, en su sitio.
 * Sin nada legible no pinta nada (el texto ya está en su campo).
 *
 * Lo usa el modal del hueco del grupo (`modal-del-hueco.tsx`): debajo del
 * campo «Estructura» y, `compacto`, en la columna «Sesión» de los niveles; y
 * el entreno escrito con su marco (`marco-del-entreno.tsx`), que pone encima y
 * debajo las filas del marco.
 * Encima de los bloques (no en `compacto`), la línea del material de todo el
 * entreno con sus metros (`lib/workouts/material-de-sesion.ts`).
 */

import * as React from "react";

import { ZoneBadge } from "@/components/domain/zone-badge";
import { cn } from "@/lib/utils";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";
import {
  entrenoPorBloques,
  tiempoCorto,
  type EntrenoPorBloques,
  type Fila,
  type FilaSerie,
  type PiezaDeSerie,
} from "@/lib/workouts/entreno-por-bloques";

const ZONA_BORDE: Record<string, string> = {
  Z1: "border-l-zone-z1",
  Z2: "border-l-zone-z2",
  Z3: "border-l-zone-z3",
  Z4: "border-l-zone-z4",
  Z5: "border-l-zone-z5",
  Z6: "border-l-zone-z6",
  Z7: "border-l-zone-z7",
  Z8: "border-l-zone-z8",
};

/** El entreno de un texto (con o sin la cabecera «Natación» del Libre), por bloques. */
export function EntrenoPorBloquesDeTexto({
  texto,
  disciplina,
  compacto = false,
  fallback = null,
  className,
}: {
  texto: string | null | undefined;
  disciplina: string;
  compacto?: boolean;
  /** Lo que se pinta si no hay nada legible. */
  fallback?: React.ReactNode;
  className?: string;
}) {
  const entreno = React.useMemo(
    () => (isDisciplineCode(disciplina) && texto ? entrenoPorBloques(partirLibre(texto).cuerpo, disciplina) : null),
    [texto, disciplina],
  );
  if (!entreno) return <>{fallback}</>;
  return <VistaPorBloques entreno={entreno} compacto={compacto} className={className} />;
}

export function VistaPorBloques({
  entreno,
  compacto = false,
  sinTotal = false,
  className,
}: {
  entreno: EntrenoPorBloques;
  compacto?: boolean;
  /** Sin la línea del total: la pone quien la envuelve (el total con el marco, `marco-del-entreno.tsx`). */
  sinTotal?: boolean;
  className?: string;
}) {
  return (
    <div
      data-testid="entreno-por-bloques"
      className={cn("flex min-w-0 flex-col font-mono tabular-nums", compacto ? "gap-1 text-[11px] leading-snug" : "gap-2 text-sm", className)}
    >
      {!compacto && entreno.material.length > 0 ? <LineaDeMaterial material={entreno.material} /> : null}
      {entreno.secciones.map((s, i) => (
        <section key={i} className={cn("flex min-w-0 flex-col", compacto ? "gap-0.5" : "gap-1", i > 0 && "border-t border-dashed border-border pt-2")}>
          {s.titulo || (s.total && !compacto) ? (
            <div className="flex items-baseline justify-between gap-2 font-sans text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              <span>{s.titulo}</span>
              {s.total && !compacto ? <span className="font-mono normal-case tracking-normal">{s.total}</span> : null}
            </div>
          ) : null}
          <Filas filas={s.filas} compacto={compacto} />
        </section>
      ))}
      {entreno.total && !compacto && !sinTotal ? (
        <div className="flex justify-end border-t border-border pt-1.5 font-semibold text-foreground">{entreno.total}</div>
      ) : null}
    </div>
  );
}

/** «Pull 800 m · Palas 800 m · Tubo 800 m»: el material de TODO el entreno, encima de los bloques. */
function LineaDeMaterial({ material }: { material: EntrenoPorBloques["material"] }) {
  return (
    <ul data-testid="material-de-sesion" aria-label="Material" className="flex min-w-0 flex-wrap items-center gap-1">
      {material.map((x) => (
        <li key={x.material} className="inline-flex items-baseline gap-1 rounded border border-border bg-muted/60 px-1.5 font-sans text-[11px] leading-5 text-foreground">
          <span className="font-medium">{x.etiqueta}</span>
          {x.metros != null ? <span className="font-mono tabular-nums text-muted-foreground">{x.metros} m</span> : x.segundos != null ? <span className="font-mono tabular-nums text-muted-foreground">{tiempoCorto(x.segundos)}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function Filas({ filas, compacto }: { filas: readonly Fila[]; compacto: boolean }) {
  return (
    <ol className={cn("flex min-w-0 flex-col", compacto ? "gap-0.5" : "gap-1")}>
      {filas.map((f, i) =>
        f.tipo === "texto" ? (
          <li key={i} className="whitespace-pre-wrap break-words rounded border border-dashed border-border px-2 py-1 font-sans text-muted-foreground">
            {f.texto}
          </li>
        ) : f.tipo === "grupo" ? (
          <li key={i} className="flex min-w-0 flex-col gap-0.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-foreground">{f.veces}×</span>
              {f.total && !compacto ? <span className="text-muted-foreground">{f.total}</span> : null}
            </div>
            <div className="border-l-2 border-foreground/30 pl-2">
              <Filas filas={f.filas} compacto={compacto} />
            </div>
          </li>
        ) : (
          <FilaDeSerie key={i} f={f} compacto={compacto} />
        ),
      )}
    </ol>
  );
}

function Zona({ zona, hasta }: { zona: string | null; hasta: string | null }) {
  if (!zona && !hasta) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {zona && isZoneCode(zona) ? <ZoneBadge code={zona} size="sm" /> : zona ? <span>{zona}</span> : null}
      {hasta ? (
        <>
          <span aria-hidden="true" className="text-muted-foreground">
            →
          </span>
          {isZoneCode(hasta) ? <ZoneBadge code={hasta} size="sm" /> : <span>{hasta}</span>}
        </>
      ) : null}
    </span>
  );
}

function Etiqueta({ children }: { children: React.ReactNode }) {
  return <span className="rounded border border-border bg-muted/60 px-1 font-sans text-[11px] leading-5 text-foreground">{children}</span>;
}

function Pieza({ p }: { p: PiezaDeSerie }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {p.dosis ? <span className="text-foreground">{p.dosis}</span> : null}
      <Zona zona={p.zona} hasta={p.zonaHasta} />
      {p.etiquetas.map((e) => (
        <Etiqueta key={e}>{e}</Etiqueta>
      ))}
      {p.nota ? <span className="font-sans text-foreground">{p.nota}</span> : null}
    </span>
  );
}

function FilaDeSerie({ f, compacto }: { f: FilaSerie; compacto: boolean }) {
  const zonaColor = f.zona && ZONA_BORDE[f.zona] ? ZONA_BORDE[f.zona] : "border-l-border";
  return (
    <li
      data-fila-serie
      className={cn(
        "grid min-w-0 items-baseline gap-x-2 rounded-sm border-l-4 bg-muted/30",
        compacto ? "grid-cols-[auto_minmax(0,1fr)] px-1.5 py-0.5" : "min-h-9 grid-cols-[auto_minmax(0,1fr)_auto] px-2 py-1",
        zonaColor,
      )}
    >
      <span className="whitespace-nowrap font-semibold text-foreground">
        {f.veces != null ? `${f.veces} × ` : ""}
        {f.dosis ?? ""}
        {f.descanso ? <span className="font-normal text-muted-foreground"> /{f.descanso}</span> : null}
        {f.salida ? <span className="font-normal text-muted-foreground"> {f.salida}</span> : null}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-1">
        <Zona zona={f.zona} hasta={f.zonaHasta} />
        {f.etiquetas.map((e) => (
          <Etiqueta key={e}>{e}</Etiqueta>
        ))}
        {f.nota ? <span className="break-words font-sans text-foreground">{f.nota}</span> : null}
        {f.piezas.map((p, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <span className="text-muted-foreground">·</span> : null}
            <Pieza p={p} />
          </React.Fragment>
        ))}
        {f.alternas?.map((a, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <span className="text-muted-foreground">|</span> : null}
            {a.map((p, j) => (
              <React.Fragment key={j}>
                {j > 0 ? <span className="text-muted-foreground">·</span> : null}
                <Pieza p={p} />
              </React.Fragment>
            ))}
          </React.Fragment>
        ))}
      </span>
      {compacto ? null : <span className="whitespace-nowrap text-right text-muted-foreground">{f.total}</span>}
    </li>
  );
}
