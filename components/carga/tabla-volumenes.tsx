import Link from "next/link";

import { cn } from "@/lib/utils";
import { RegionDesplazable } from "@/components/ui/desplazamiento-horizontal";
import { TextoDeEnlacePendiente } from "@/components/carga/enlace-pendiente";
import {
  BLOCK_START_CLS,
  CELL_CLS,
  EMPTY_CELL_CLS,
  ROW_LABEL_CLS,
  ZEBRA_ROW_CLS,
} from "@/components/periodization/estilo-tabla-de-semanas";
import type { PeriodoCurva } from "@/lib/carga/periodo-curva";
import { periodosEntre, type PeriodoDeLesion } from "@/lib/athletes/lesiones/para-el-atleta";
import type { LecturaDeVolumenes } from "@/lib/carga/volumenes-queries";
import {
  celdaVacia,
  hrefDeAgrupacion,
  muestraPlan,
  textoDeDelta,
  textoDeDeltaHoras,
  textoDeDeltaSesiones,
  conUnidad,
  textoDePctDelta,
  textoDeHoras,
  textoDeKm,
  textoDeMetros,
  textoDeSesiones,
  textoDeTss,
  type Agrupacion,
  type ColumnaDeVolumen,
  type Volumenes,
} from "@/lib/carga/volumenes";

/**
 * LA TABLA DE VOLÚMENES — lo hecho frente a lo planificado del atleta, por
 * semana o por mes (las cuentas, en `lib/carga/volumenes.ts`). Server
 * component, sin estado: el conmutador Semanas | Meses son dos enlaces
 * (`?vol=…`), como el selector de periodo. De la familia de la Foto: tabla
 * densa, etiquetas cortas, la primera columna fija al desplazar en horizontal
 * (la tabla desplaza dentro de su caja, nunca el documento).
 *
 * Cada celda: lo hecho y, si en esa fila hay al menos una sesión planificada
 * de ese deporte (o, en el Total, alguna), debajo y atenuado lo planificado
 * (`muestraPlan`; la etiqueta de la fila lo dice: «plan» en su segunda línea,
 * solo si alguna celda la pinta).
 * Nada depende de pasar el dedo por encima: es un iPad.
 *
 * Las semanas (o meses) con una lesión llevan una marca junto a su etiqueta;
 * al tocarla, su zona y su etapa (`periodosDeLesion`, la regla que comparte
 * con la PMC de las dos apps).
 *
 * Lo pinta `app/(app)/athletes/[id]/carga/page.tsx`.
 */

const SEGMENTO =
  "touch-target inline-flex h-8 items-center justify-center pointer-coarse:h-11 pointer-coarse:min-w-11 px-3 text-xs font-medium whitespace-nowrap outline-none transition-colors foco focus-visible:ring-inset ";

/** El conmutador Semanas | Meses: dos enlaces al mismo periodo. */
export function ConmutadorDeAgrupacion({
  base,
  periodo,
  agrupacion,
}: {
  base: string;
  periodo: PeriodoCurva;
  agrupacion: Agrupacion;
}) {
  const opciones: Array<{ valor: Agrupacion; texto: string }> = [
    { valor: "semanas", texto: "Semanas" },
    { valor: "meses", texto: "Meses" },
  ];
  return (
    <nav aria-label="Agrupación" className="inline-flex overflow-hidden rounded-lg border border-border">
      {opciones.map((o, i) => {
        const activo = o.valor === agrupacion;
        return (
          <Link
            key={o.valor}
            href={hrefDeAgrupacion(base, periodo, o.valor)}
            scroll={false}
            aria-current={activo ? "page" : undefined}
            className={cn(
              SEGMENTO,
              i > 0 && "border-l border-border",
              activo ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <TextoDeEnlacePendiente>{o.texto}</TextoDeEnlacePendiente>
          </Link>
        );
      })}
    </nav>
  );
}

/* --------------------------------------------------------------- Columnas */

/** Cómo se pinta un dato: en una fila o en el total («fila»), o en la media. */
type Modo = "fila" | "media";

interface Columna {
  /** Su cabecera corta. */
  cab: string;
  hecho: (v: Volumenes, modo: Modo) => string;
  /** Sin `plan`, la columna no lo tiene (el D+, «otros»). */
  plan?: (v: Volumenes, modo: Modo) => string;
  delta: (actual: Volumenes, anterior: Volumenes) => string;
  /** La unidad que acompaña a su Δ («h», «km», «m», «ses», «TSS»): la fila Δ va lejos de la cabecera. */
  unidad: string;
  /** El número de la columna, para el % de su Δ. */
  num: (v: Volumenes) => number;
}

interface Grupo {
  titulo: string;
  /** El deporte cuyas sesiones deciden si la celda va vacía; `null` = el total (siempre se pinta). */
  deporte: ColumnaDeVolumen | null;
  columnas: Columna[];
}

const horas = (c: ColumnaDeVolumen): Columna => ({
  cab: "h:mm",
  hecho: (v) => textoDeHoras(v.columnas[c].segundos),
  plan: (v) => textoDeHoras(v.columnas[c].segundos),
  delta: (a, b) => textoDeDeltaHoras(a.columnas[c].segundos, b.columnas[c].segundos),
  unidad: "h",
  num: (v) => v.columnas[c].segundos.valor,
});
const sesiones = (c: ColumnaDeVolumen): Columna => ({
  cab: "ses",
  hecho: (v, modo) => textoDeSesiones(v.columnas[c].sesiones, modo === "media"),
  plan: (v, modo) => textoDeSesiones(v.columnas[c].sesiones, modo === "media"),
  delta: (a, b) => textoDeDeltaSesiones(a.columnas[c].sesiones, b.columnas[c].sesiones),
  unidad: "ses",
  num: (v) => v.columnas[c].sesiones,
});
const km = (c: ColumnaDeVolumen): Columna => ({
  cab: "km",
  hecho: (v) => textoDeKm(v.columnas[c].metros),
  plan: (v) => textoDeKm(v.columnas[c].metros),
  delta: (a, b) => textoDeDelta(a.columnas[c].metros, b.columnas[c].metros, "km"),
  unidad: "km",
  num: (v) => v.columnas[c].metros.valor,
});
const desnivel = (c: ColumnaDeVolumen): Columna => ({
  cab: "D+",
  hecho: (v) => textoDeMetros(v.columnas[c].desnivel),
  delta: (a, b) => textoDeDelta(a.columnas[c].desnivel, b.columnas[c].desnivel),
  unidad: "m",
  num: (v) => v.columnas[c].desnivel.valor,
});

function grupos(hayOtros: boolean): Grupo[] {
  const lista: Grupo[] = [
    {
      titulo: "Nado",
      deporte: "natacion",
      columnas: [
        horas("natacion"),
        {
          cab: "m",
          hecho: (v) => textoDeMetros(v.columnas.natacion.metros),
          plan: (v) => textoDeMetros(v.columnas.natacion.metros),
          delta: (a, b) => textoDeDelta(a.columnas.natacion.metros, b.columnas.natacion.metros),
          unidad: "m",
          num: (v) => v.columnas.natacion.metros.valor,
        },
        sesiones("natacion"),
      ],
    },
    { titulo: "Bici", deporte: "ciclismo", columnas: [horas("ciclismo"), km("ciclismo"), desnivel("ciclismo"), sesiones("ciclismo")] },
    { titulo: "Carrera", deporte: "carrera", columnas: [horas("carrera"), km("carrera"), desnivel("carrera"), sesiones("carrera")] },
    { titulo: "Fuerza", deporte: "fuerza", columnas: [sesiones("fuerza"), horas("fuerza")] },
  ];
  if (hayOtros) {
    const otros = horas("otros");
    lista.push({ titulo: "Otros", deporte: "otros", columnas: [{ ...otros, plan: undefined }] });
  }
  lista.push({
    titulo: "Total",
    deporte: null,
    columnas: [
      {
        cab: "h:mm",
        hecho: (v) => textoDeHoras(v.segundos),
        plan: (v) => textoDeHoras(v.segundos),
        delta: (a, b) => textoDeDeltaHoras(a.segundos, b.segundos),
        unidad: "h",
        num: (v) => v.segundos.valor,
      },
      {
        cab: "ses",
        hecho: (v, modo) => textoDeSesiones(v.sesiones, modo === "media"),
        plan: (v, modo) => textoDeSesiones(v.sesiones, modo === "media"),
        delta: (a, b) => textoDeDeltaSesiones(a.sesiones, b.sesiones),
        unidad: "ses",
        num: (v) => v.sesiones,
      },
      {
        cab: "TSS",
        hecho: (v, modo) => textoDeTss(v.tss, { conSin: modo === "fila" }),
        plan: (v, modo) => textoDeTss(v.tss, { conSin: modo === "fila" }),
        delta: (a, b) => textoDeDelta(a.tss, b.tss),
        unidad: "TSS",
        num: (v) => v.tss.valor,
      },
    ],
  });
  return lista;
}

/** ¿Va vacía la celda? Nada de ese deporte (sesiones, horas ni distancia) a ningún lado (`celdaVacia`). */
function vacia(g: Grupo, hecho: Volumenes, plan: Volumenes | null): boolean {
  return g.deporte != null && celdaVacia(hecho, plan, g.deporte);
}

/** ¿Pinta esta columna la línea del plan? Si la tiene y su grupo tiene sesiones planificadas (`muestraPlan`). */
function pintaPlan(g: Grupo, c: Columna, plan: Volumenes | null): plan is Volumenes {
  return c.plan != null && muestraPlan(plan, g.deporte);
}

const NUM_CLS = "text-right font-mono tabular-nums whitespace-nowrap align-top";
const PLAN_CLS = "text-muted-foreground";

/* ------------------------------------------------------------------ Filas */

function FilaDeDatos({
  etiqueta,
  subetiqueta,
  hecho,
  plan,
  modo,
  lista,
  className,
  lesiones,
}: {
  etiqueta: string;
  /** Segunda línea de la etiqueta que no es «plan» (el rango del anterior). */
  subetiqueta?: string | null;
  hecho: Volumenes;
  plan: Volumenes | null;
  modo: Modo;
  lista: Grupo[];
  className?: string;
  /** Los tramos de lesión que tocan esta fila. */
  lesiones?: readonly PeriodoDeLesion[];
}) {
  // «plan» en la etiqueta solo si alguna celda de la fila pinta su línea.
  const conPlan = lista.some((g) => g.columnas.some((c) => pintaPlan(g, c, plan)));
  const segunda = conPlan ? "plan" : (subetiqueta ?? null);
  return (
    <tr className={className}>
      <th scope="row" className={cn(ROW_LABEL_CLS, "align-top font-mono normal-case tracking-normal has-[details[open]]:z-50")}>
        <div className="flex items-center gap-1 leading-tight">
          {etiqueta}
          {lesiones && lesiones.length > 0 ? <MarcaDeLesion lesiones={lesiones} /> : null}
        </div>
        {segunda ? (
          // Estrecha a propósito: el rango del anterior («8 abr 2026 – 12 jul
          // 2026») parte en dos líneas en vez de ensanchar la columna fija, que
          // a 1024 de ancho empujaba el TSS fuera de la pantalla.
          <div className={cn("max-w-24 text-[11px] leading-tight font-normal whitespace-normal", PLAN_CLS)}>{segunda}</div>
        ) : null}
      </th>
      {lista.map((g) =>
        g.columnas.map((c, i) => {
          const sinNada = vacia(g, hecho, plan);
          // Sesiones marcadas sin datos, contadas con lo planificado (`Volumenes.segunPlan`): «≈».
          const texto = c.hecho(hecho, modo);
          const segunPlan = (g.deporte ? hecho.columnas[g.deporte].segunPlan : hecho.segunPlan) > 0 && !texto.startsWith("—");
          return (
            <td key={`${g.titulo}-${c.cab}`} className={cn(CELL_CLS, NUM_CLS, i === 0 && BLOCK_START_CLS)}>
              {sinNada ? null : (
                <>
                  <div
                    className="leading-tight"
                    data-segun-plan={segunPlan || undefined}
                    title={segunPlan ? "Incluye lo planificado de sesiones marcadas sin datos" : undefined}
                  >
                    {segunPlan ? <span className={PLAN_CLS}>≈</span> : null}
                    {texto}
                  </div>
                  {pintaPlan(g, c, plan) ? <div className={cn("leading-tight", PLAN_CLS)}>{c.plan!(plan, modo)}</div> : null}
                </>
              )}
            </td>
          );
        }),
      )}
    </tr>
  );
}

/** La marca de lesión de una fila: un punto; al tocarlo, su zona y su etapa. Sin JS (`<details>`). */
function MarcaDeLesion({ lesiones }: { lesiones: readonly PeriodoDeLesion[] }) {
  return (
    <details className="relative inline-block" data-lesion-semana>
      <summary
        aria-label="Lesión"
        className="touch-target flex size-4 cursor-pointer list-none items-center justify-center rounded-full outline-none foco [&::-webkit-details-marker]:hidden"
      >
        <span className="size-2 rounded-full" style={{ backgroundColor: "var(--carga-lesion)" }} />
      </summary>
      <div className="absolute top-full left-0 z-40 mt-1 flex flex-col gap-0.5 rounded-md border border-border bg-popover px-2 py-1 font-sans text-[11px] whitespace-nowrap text-popover-foreground shadow-md">
        {lesiones.map((l) => (
          <span key={`${l.injuryId}-${l.desde}`}>
            {l.zona} · {l.etapaEnPalabras}
          </span>
        ))}
      </div>
    </details>
  );
}

function FilaDelta({ actual, anterior, lista }: { actual: Volumenes; anterior: Volumenes; lista: Grupo[] }) {
  return (
    <tr>
      <th scope="row" className={cn(ROW_LABEL_CLS, "align-top")}>
        Δ
      </th>
      {lista.map((g) =>
        g.columnas.map((c, i) => {
          const sinNada = g.deporte != null && actual.columnas[g.deporte].sesiones === 0 && anterior.columnas[g.deporte].sesiones === 0;
          return (
            <td key={`${g.titulo}-${c.cab}`} className={cn(CELL_CLS, NUM_CLS, "font-medium", i === 0 && BLOCK_START_CLS)}>
              {sinNada ? null : (
                <>
                  <div className="leading-tight">{conUnidad(c.delta(actual, anterior), c.unidad)}</div>
                  <div className={cn("leading-tight font-normal", PLAN_CLS)}>{textoDePctDelta(c.num(actual), c.num(anterior))}</div>
                </>
              )}
            </td>
          );
        }),
      )}
    </tr>
  );
}

/* ------------------------------------------------------------------ Tabla */

export function TablaVolumenes({ lectura, lesiones }: { lectura: LecturaDeVolumenes; lesiones?: readonly PeriodoDeLesion[] }) {
  if (!lectura.ok) {
    return (
      <p role="alert" className="text-sm text-destructive">
        No se pudieron leer los volúmenes: {lectura.error}
      </p>
    );
  }
  const { tabla, errorDelPlan } = lectura;
  const lista = grupos(tabla.hayOtros);
  const semanas = tabla.agrupacion === "semanas";

  return (
    <div className="flex flex-col gap-2">
      {errorDelPlan ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer el plan: {errorDelPlan}
        </p>
      ) : null}
      {tabla.filas.length === 0 ? (
        <p className={cn("text-sm", EMPTY_CELL_CLS)}>Sin actividades en este periodo.</p>
      ) : (
        <RegionDesplazable etiqueta="Volúmenes" className="rounded-md border border-border" data-testid="tabla-volumenes">
          <table className="w-max min-w-full border-collapse text-xs">
            <thead>
              <tr>
                <th rowSpan={2} scope="col" className={cn(ROW_LABEL_CLS, "z-30 align-bottom")}>
                  {semanas ? "Semana" : "Mes"}
                </th>
                {lista.map((g) => (
                  <th
                    key={g.titulo}
                    colSpan={g.columnas.length}
                    scope="colgroup"
                    className={cn(CELL_CLS, BLOCK_START_CLS, "px-2 py-1 text-center font-medium text-foreground/70")}
                  >
                    {g.titulo}
                  </th>
                ))}
              </tr>
              <tr>
                {lista.map((g) =>
                  g.columnas.map((c, i) => (
                    <th
                      key={`${g.titulo}-${c.cab}`}
                      scope="col"
                      className={cn(CELL_CLS, "text-right font-normal whitespace-nowrap text-muted-foreground", i === 0 && BLOCK_START_CLS)}
                    >
                      {c.cab}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {tabla.filas.map((f) => (
                <FilaDeDatos
                  key={f.inicio}
                  etiqueta={f.etiqueta}
                  hecho={f.hecho}
                  plan={f.plan}
                  modo="fila"
                  lista={lista}
                  className={ZEBRA_ROW_CLS}
                  lesiones={lesiones ? periodosEntre(lesiones, f.inicio, f.fin) : undefined}
                />
              ))}
            </tbody>
            <tfoot className="border-t-2 border-t-border">
              <FilaDeDatos
                etiqueta="Total"
                hecho={tabla.total.hecho}
                plan={tabla.total.plan}
                modo="fila"
                lista={lista}
                className="bg-muted/30 font-medium"
              />
              {tabla.media ? (
                <FilaDeDatos
                  etiqueta="Media"
                  hecho={tabla.media.hecho}
                  plan={tabla.media.plan}
                  modo="media"
                  lista={lista}
                />
              ) : null}
              {tabla.anterior ? (
                <>
                  <FilaDeDatos
                    etiqueta="Anterior"
                    subetiqueta={tabla.anterior.etiqueta}
                    hecho={tabla.anterior.hecho}
                    plan={null}
                    modo="fila"
                    lista={lista}
                    className="border-t border-t-border"
                  />
                  <FilaDelta actual={tabla.total.hecho} anterior={tabla.anterior.hecho} lista={lista} />
                </>
              ) : null}
            </tfoot>
          </table>
        </RegionDesplazable>
      )}
    </div>
  );
}
