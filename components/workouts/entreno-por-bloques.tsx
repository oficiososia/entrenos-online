"use client";

/**
 * entreno-por-bloques.tsx — EL ENTRENO POR BLOQUES: una fila por serie, en vez
 * de la tira de texto de TrainingPeaks. La misma jerarquía en los cuatro
 * deportes (petición del dueño, 26-oct-2026: «que se muestre más sencillo, no
 * con tanta etiqueta… meter la descripción de un bloque dentro de la misma
 * línea»):
 *
 *   8 × 75 /10″   25 estilos patada – 50 ● Z1                 600 m
 *   └ la dosis,   └ el reparto o la descripción, en texto     └ el total
 *     mono y        normal: la zona es un punto de color con
 *     negrita       su código, el material y la técnica son
 *                   palabras sueltas (sin cajitas)
 *
 * Los grupos («2x …») van sangrados y las secciones («-----») con un
 * separador fino. La maqueta la decide `entrenoPorBloques`
 * (lib/workouts/entreno-por-bloques.ts, espejo idéntico en la app del atleta,
 * que la pinta igual en `components/entreno-por-bloques.tsx`); aquí solo se
 * pinta. Lo que el lector no leyó sale tal cual, en su sitio. Sin nada legible
 * no pinta nada (el texto ya está en su campo).
 *
 * Lo usa el modal del hueco del grupo (`modal-del-hueco.tsx`): debajo del
 * campo «Estructura» y, `compacto`, en la columna «Sesión» de los niveles (una
 * línea por serie y, con `referencia`, solo las series que cambian respecto a
 * ella); y el entreno escrito con su marco (`marco-del-entreno.tsx`).
 * Encima de los bloques (no en `compacto`), la línea discreta del material de
 * todo el entreno con sus metros (`lib/workouts/material-de-sesion.ts`).
 *
 * Con `frente` (2-nov-2026), el entreno ENTERO con las series que no están en
 * ese otro texto marcadas (`data-cambia`): la copia de «Duplicar semana» frente
 * a la semana de origen; y con `conLasQueSalen`, debajo y tachadas, las del
 * otro que aquí ya no están (la opción «por lesión» frente a la del grupo).
 * `envolver`: en compacto, las filas parten de línea en vez de cortarse (lo
 * que el lector no leyó nunca se pierde). En tarjeta, con su deporte y su
 * medida: `TarjetaDeEntreno` (tarjeta-de-entreno.tsx).
 */

import * as React from "react";

import { cn } from "@/lib/utils";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import {
  entrenoPorBloques,
  filasQueCambian,
  tiempoCorto,
  type EntrenoPorBloques,
  type Fila,
  type FilaSerie,
  type PiezaDeSerie,
} from "@/lib/workouts/entreno-por-bloques";

const ZONA_PUNTO: Record<string, string> = {
  Z1: "bg-zone-z1",
  Z2: "bg-zone-z2",
  Z3: "bg-zone-z3",
  Z4: "bg-zone-z4",
  Z5: "bg-zone-z5",
  Z6: "bg-zone-z6",
  Z7: "bg-zone-z7",
  Z8: "bg-zone-z8",
};

/** El entreno de un texto (con o sin la cabecera «Natación» del Libre), por bloques. */
export function EntrenoPorBloquesDeTexto({
  texto,
  disciplina,
  compacto = false,
  referencia,
  frente,
  conLasQueSalen = false,
  envolver = false,
  fallback = null,
  className,
}: {
  texto: string | null | undefined;
  disciplina: string;
  compacto?: boolean;
  /** Solo las series que cambian respecto a este texto (la sesión del nivel de referencia). */
  referencia?: string | null;
  /** El entreno entero, con las series que no están en este otro texto marcadas. */
  frente?: string | null;
  /** Con `frente`: también las series del otro que aquí no están, tachadas. */
  conLasQueSalen?: boolean;
  /** En compacto, las filas parten de línea en vez de cortarse. */
  envolver?: boolean;
  /** Lo que se pinta si no hay nada legible. */
  fallback?: React.ReactNode;
  className?: string;
}) {
  const leer = React.useCallback(
    (t: string | null | undefined) => (isDisciplineCode(disciplina) && t ? entrenoPorBloques(partirLibre(t).cuerpo, disciplina) : null),
    [disciplina],
  );
  const entreno = React.useMemo(() => leer(texto), [leer, texto]);
  const deReferencia = React.useMemo(() => (referencia != null ? leer(referencia) : undefined), [leer, referencia]);
  const delFrente = React.useMemo(() => (frente != null ? leer(frente) : null), [leer, frente]);
  const cambian = React.useMemo(() => {
    if (!entreno || !delFrente) return undefined;
    // `filasQueCambian` filtra sin copiar: las filas que quedan SON las del entreno.
    return new Set(filasQueCambian(entreno, delFrente)?.secciones.flatMap((s) => s.filas) ?? []);
  }, [entreno, delFrente]);
  const salen = React.useMemo(
    () => (conLasQueSalen && entreno && delFrente ? filasQueCambian(delFrente, entreno) : null),
    [conLasQueSalen, entreno, delFrente],
  );
  const igual = (
    <span data-testid="entreno-por-bloques" data-igual className={cn("text-muted-foreground", className)}>
      Igual
    </span>
  );
  if (!entreno) {
    // Sin nada legible (la fuerza, un texto libre): también «Igual» si es la sesión de referencia,
    // y en compacto, una sola línea como las demás.
    if (referencia != null && (texto ?? "").trim() === referencia.trim()) return igual;
    if (compacto && texto?.trim()) {
      return envolver ? (
        <span data-testid="entreno-sin-leer" className={cn("block whitespace-pre-wrap break-words font-mono text-[11px] text-foreground", className)}>
          {texto.trim()}
        </span>
      ) : (
        <span className={cn("block truncate text-[11px] text-foreground", className)} title={texto}>
          {texto.replace(/\s+/g, " ")}
        </span>
      );
    }
    return <>{fallback}</>;
  }
  if (deReferencia !== undefined) {
    const cambia = filasQueCambian(entreno, deReferencia);
    if (!cambia) return igual;
    return <VistaPorBloques entreno={cambia} compacto={compacto} className={className} />;
  }
  return <VistaPorBloques entreno={entreno} compacto={compacto} envolver={envolver} cambian={cambian} salen={salen} className={className} />;
}

export function VistaPorBloques({
  entreno,
  compacto = false,
  sinTotal = false,
  envolver = false,
  cambian,
  salen = null,
  className,
}: {
  entreno: EntrenoPorBloques;
  compacto?: boolean;
  /** Sin la línea del total: la pone quien la envuelve (el total con el marco, `marco-del-entreno.tsx`). */
  sinTotal?: boolean;
  /** En compacto, las filas parten de línea en vez de cortarse. */
  envolver?: boolean;
  /** Las filas que cambian frente a otro entreno: van marcadas. */
  cambian?: ReadonlySet<Fila>;
  /** Las filas de otro entreno que aquí ya no están: debajo, tachadas. */
  salen?: EntrenoPorBloques | null;
  className?: string;
}) {
  const corta = compacto && !envolver;
  return (
    <div
      data-testid="entreno-por-bloques"
      className={cn("flex min-w-0 flex-col", compacto ? "text-[11px] leading-snug" : "gap-1.5 text-sm leading-snug", className)}
    >
      {!compacto && entreno.material.length > 0 ? <LineaDeMaterial material={entreno.material} /> : null}
      {entreno.secciones.map((s, i) => (
        <section key={i} className={cn("flex min-w-0 flex-col", i > 0 && (compacto ? "mt-0.5 border-t border-border pt-0.5" : "mt-1 border-t border-border pt-1.5"))}>
          {(s.titulo || s.total) && !compacto ? (
            <div className="flex items-baseline justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>{s.titulo}</span>
              {s.total ? <span className="font-mono normal-case tabular-nums tracking-normal">{s.total}</span> : null}
            </div>
          ) : null}
          <Filas filas={s.filas} compacto={compacto} corta={corta} cambian={cambian} />
        </section>
      ))}
      {salen ? (
        <section data-testid="filas-que-salen" className={cn("flex min-w-0 flex-col text-muted-foreground opacity-80 line-through [&_*]:line-through", compacto ? "mt-0.5" : "mt-1")}>
          {salen.secciones.map((s, i) => (
            <Filas key={i} filas={s.filas} compacto={compacto} corta={corta} />
          ))}
        </section>
      ) : null}
      {entreno.total && !compacto && !sinTotal ? (
        <div className="flex justify-end border-t border-border pt-1 font-mono font-semibold tabular-nums text-foreground">{entreno.total}</div>
      ) : null}
    </div>
  );
}

/** «Aletas 600 m · Palas 800 m»: el material de TODO el entreno, en una línea discreta encima de los bloques. */
function LineaDeMaterial({ material }: { material: EntrenoPorBloques["material"] }) {
  return (
    <ul data-testid="material-de-sesion" aria-label="Material" className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-xs text-muted-foreground">
      {material.map((x) => (
        <li key={x.material} className="inline-flex items-baseline gap-1">
          <span className="text-foreground">{x.etiqueta}</span>
          {x.metros != null ? (
            <span className="font-mono tabular-nums">{x.metros} m</span>
          ) : x.segundos != null ? (
            <span className="font-mono tabular-nums">{tiempoCorto(x.segundos)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** La marca de una fila que cambia frente a otro entreno. */
const CLASE_CAMBIA = "rounded-sm bg-primary/10";

function Filas({
  filas,
  compacto,
  corta = compacto,
  cambian,
}: {
  filas: readonly Fila[];
  compacto: boolean;
  /** Las filas se cortan con «…» en vez de partir de línea. */
  corta?: boolean;
  cambian?: ReadonlySet<Fila>;
}) {
  return (
    // Una rejilla para todas las filas de la lista (subgrid): las dosis quedan en columna.
    <ol className={cn("grid min-w-0 gap-x-3", compacto ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[auto_minmax(0,1fr)_auto]")}>
      {filas.map((f, i) =>
        f.tipo === "texto" ? (
          <li
            key={i}
            data-cambia={cambian?.has(f) || undefined}
            className={cn("col-span-full min-w-0 text-muted-foreground", corta ? "truncate" : "whitespace-pre-wrap break-words", !compacto && "py-0.5", cambian?.has(f) && CLASE_CAMBIA)}
            title={corta ? f.texto : undefined}
          >
            {f.texto}
          </li>
        ) : f.tipo === "grupo" && compacto && f.filas.length === 1 && f.filas[0]!.tipo === "serie" ? (
          // En compacto, un grupo de una sola serie va en SU línea: «3× 3 × 300 /20″ …».
          <FilaDeSerie key={i} f={f.filas[0]!} compacto corta={corta} cambia={cambian?.has(f)} prefijo={`${f.veces}× `} />
        ) : f.tipo === "grupo" ? (
          <li key={i} data-cambia={cambian?.has(f) || undefined} className={cn("col-span-full flex min-w-0 flex-col", cambian?.has(f) && CLASE_CAMBIA)}>
            <div className={cn("flex items-baseline justify-between gap-2", !compacto && "py-0.5")}>
              <span className="font-mono font-semibold tabular-nums text-foreground">{f.veces}×</span>
              {f.total && !compacto ? <span className="font-mono text-xs tabular-nums text-muted-foreground">{f.total}</span> : null}
            </div>
            <div className={cn("border-l border-border", compacto ? "ml-1 pl-2" : "ml-1.5 pl-3")}>
              <Filas filas={f.filas} compacto={compacto} corta={corta} />
            </div>
          </li>
        ) : (
          <FilaDeSerie key={i} f={f} compacto={compacto} corta={corta} cambia={cambian?.has(f)} />
        ),
      )}
    </ol>
  );
}

/** La zona: un punto de su color y su código, pequeño; con rampa, «Z1→Z3». */
function Zona({ zona, hasta }: { zona: string | null; hasta: string | null }) {
  if (!zona && !hasta) return null;
  const punto = zona ?? hasta;
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap font-mono text-[0.85em] font-medium text-foreground">
      <span aria-hidden="true" className={cn("inline-block size-2 shrink-0 self-center rounded-full", (punto && ZONA_PUNTO[punto]) || "bg-muted-foreground")} />
      {zona ?? ""}
      {hasta ? `→${hasta}` : ""}
    </span>
  );
}

/** Una pieza en texto corrido: «25 estilos patada», «50 ● Z1», «100 resp C3-C5». */
function Pieza({ p }: { p: PiezaDeSerie }) {
  return (
    <span className="inline">
      {/* La cifra y su zona no se separan al partir la línea. */}
      <span className="whitespace-nowrap">
        {p.dosis ? <span className="font-mono tabular-nums text-foreground">{p.dosis}</span> : null}
        {p.zona || p.zonaHasta ? (
          <>
            {" "}
            <Zona zona={p.zona} hasta={p.zonaHasta} />
          </>
        ) : null}
      </span>
      {p.etiquetas.length > 0 ? ` ${p.etiquetas.join(" ")}` : ""}
      {p.nota ? ` ${p.nota}` : ""}
    </span>
  );
}

/** Lo que va detrás de la dosis: zona, material y técnica de toda la fila, su nota y su reparto. */
function Descripcion({ f }: { f: FilaSerie }) {
  const partes: React.ReactNode[] = [];
  if (f.zona || f.zonaHasta) partes.push(<Zona key="z" zona={f.zona} hasta={f.zonaHasta} />);
  const palabras = [...f.etiquetas, f.nota].filter((x): x is string => !!x).join(" ");
  if (palabras) partes.push(<span key="e">{palabras}</span>);
  if (f.piezas.length > 0) {
    partes.push(
      <span key="p">
        {f.piezas.map((p, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <span className="text-muted-foreground"> – </span> : null}
            <Pieza p={p} />
          </React.Fragment>
        ))}
      </span>,
    );
  }
  if (f.alternas) {
    partes.push(
      <span key="a">
        {f.alternas.map((a, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <span className="text-muted-foreground"> / </span> : null}
            {a.map((p, j) => (
              <React.Fragment key={j}>
                {j > 0 ? <span className="text-muted-foreground"> – </span> : null}
                <Pieza p={p} />
              </React.Fragment>
            ))}
          </React.Fragment>
        ))}
      </span>,
    );
  }
  return (
    <>
      {partes.map((x, i) => (
        <React.Fragment key={i}>
          {i > 0 ? " " : null}
          {x}
        </React.Fragment>
      ))}
    </>
  );
}

function FilaDeSerie({
  f,
  compacto,
  corta = compacto,
  cambia = false,
  prefijo,
}: {
  f: FilaSerie;
  compacto: boolean;
  corta?: boolean;
  cambia?: boolean;
  prefijo?: string;
}) {
  return (
    <li
      data-fila-serie
      data-cambia={cambia || undefined}
      className={cn(
        "col-span-full grid min-w-0 grid-cols-subgrid items-baseline",
        !compacto && "py-0.5",
        cambia && CLASE_CAMBIA,
      )}
    >
      <span className="whitespace-nowrap font-mono font-semibold tabular-nums text-foreground">
        {prefijo ?? ""}
        {f.veces != null ? `${f.veces} × ` : ""}
        {f.dosis ?? ""}
        {f.descanso ? <span className="font-normal text-muted-foreground"> /{f.descanso}</span> : null}
        {f.salida ? <span className="font-normal text-muted-foreground"> {f.salida}</span> : null}
      </span>
      <span className={cn("min-w-0 text-foreground", corta ? "truncate" : "break-words")}>
        <Descripcion f={f} />
      </span>
      {compacto ? null : <span className="whitespace-nowrap text-right font-mono text-xs tabular-nums text-muted-foreground">{f.total}</span>}
    </li>
  );
}
