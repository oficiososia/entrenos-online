"use client";

/**
 * tabla-del-mapa.tsx — LA TABLA del mapa de temporada del grupo, con el
 * aspecto de la Foto del plan (`periodization-foto.tsx`, mismas clases en
 * `estilo-tabla-de-semanas.ts`): semanas en columnas agrupadas por MES y, en
 * filas, las carreras en su semana, el bloque de cada deporte, el bloque, el
 * tipo de semana, las horas, CTL y TSB.
 *
 * Abarca la TEMPORADA entera (`semanasDeLaTemporada`): del inicio del plan a
 * la última carrera del grupo o de un subgrupo más su transición. Lo que el
 * plan aún no cubre sale rayado («sin plan»).
 *
 * Tocar la celda de un deporte abre un pop-up SOLO de ese deporte; tocar la
 * del bloque, el de sus límites, nombre y horas; tocar una carrera, su
 * detalle. Los gestos los decide `mapa-de-temporada.tsx` (`onCambio`).
 */

import * as React from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import { formatShortDate } from "@/lib/periodization/utils";
import {
  DEPORTES_DEL_MAPA,
  NOMBRE_DEL_DEPORTE,
  alternarSemana,
  estadoDeCasilla,
  finDeBloque,
  inicioDeBloque,
  nombreDeBloque,
  notaDeCasilla,
  ponerCasilla,
  semanasDelBorrador,
  textoCortoDeCasilla,
  textoDeTramo,
  type BorradorDelMapa,
  type DeporteDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import { carrilesDeCarreras, mesesDeLasSemanas, semanaDeFecha, semanasDeLaTemporada } from "@/lib/periodization/mapa-temporada/temporada";
import type { MapaTemporada, SemanaMapa } from "@/lib/periodization/mapa-temporada/tipos";
import { esSemanaDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";
import type { CarreraDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import {
  BLOCK_START_CLS,
  CELL_CLS,
  CLASE_TIPO_DE_SEMANA,
  EMPTY_CELL_CLS,
  LETRA_TIPO_DE_SEMANA,
  ROW_LABEL_CLS,
  ZEBRA_ROW_CLS,
} from "../estilo-tabla-de-semanas";
import { DetalleDeCarrera } from "./detalle-de-carrera";
import { avisosALaVista } from "./avisos-del-mapa";
import { EditorDeBloque, EditorDeCasilla } from "./editor-de-bloque";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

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

type Tramo = { tipo: "bloque"; indice: number; desde: number; span: number } | { tipo: "sin_plan"; desde: number; span: number };

function signo(n: number): string {
  return n > 0 ? `+${formatNumber(n, 0)}` : formatNumber(n, 0);
}

function tipoDeSemana(s: SemanaMapa | undefined): MicrocycleType | null {
  const tipos = Object.values(s?.tipos_de_semana ?? {});
  return tipos.length > 0 ? tipos[0]! : null;
}

export type SeleccionDelMapa = { bloque: number; deporte: DeporteDelMapa | null };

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
  verComoNombre,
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
  verComoNombre: string | null;
}) {
  const [carreraAbierta, setCarreraAbierta] = React.useState<string | null>(null);

  const semanas = React.useMemo(
    () =>
      semanasDeLaTemporada({
        semanasDelPlan: semanasDelBorrador(borrador),
        inicioDelPlan: borrador.inicio,
        carreras: carreras.map((c) => ({ fecha: c.fecha, diasTransicion: c.transicion?.dias ?? 0 })),
      }),
    [borrador, carreras],
  );
  const lunes = semanas.map((s) => s.lunes);
  const n = semanas.length;
  const meses = mesesDeLasSemanas(lunes);

  const tramos = React.useMemo(() => {
    const out: Tramo[] = [];
    semanas.forEach((s, i) => {
      const ultimo = out[out.length - 1];
      if (s.bloque == null) {
        if (ultimo?.tipo === "sin_plan") ultimo.span += 1;
        else out.push({ tipo: "sin_plan", desde: i, span: 1 });
      } else if (ultimo?.tipo === "bloque" && ultimo.indice === s.bloque) ultimo.span += 1;
      else out.push({ tipo: "bloque", indice: s.bloque, desde: i, span: 1 });
    });
    return out;
  }, [semanas]);

  const inicioDeTramo = new Set(tramos.map((t) => t.desde));
  const porSemana = new Map<number, CarreraDelMapa[]>();
  for (const c of [...carreras].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const i = semanaDeFecha(lunes, c.fecha);
    if (i != null) porSemana.set(i, [...(porSemana.get(i) ?? []), c]);
  }
  // Las banderas de las carreras: el ancho de su nombre, en semanas de ~20 px.
  const carriles = carrilesDeCarreras(
    [...porSemana.entries()].flatMap(([semana, lista]) =>
      // Como mucho 6 semanas: el nombre se corta donde empieza la siguiente de su carril (entero en su pop-up).
      lista.map((c) => ({ item: c, semana, ancho: Math.min(6, Math.ceil((c.nombre.length * 6 + 24) / 20)), delGrupo: c.delGrupo })),
    ),
    n,
  ).map((carril) => carril.map((x) => ({ c: x.item, semana: x.semana, hasta: x.hasta })));
  if (carriles.length === 0) carriles.push([]);
  const semanaDelMapa = new Map(mapa.semanas.map((s) => [s.inicio, s] as const));
  const columna = (i: number, extra?: string) =>
    cn(CELL_CLS, "px-0 text-center font-sans text-[10px] tracking-tighter tabular-nums", inicioDeTramo.has(i) && BLOCK_START_CLS, porSemana.has(i) && "bg-destructive/[0.06]", extra);

  const filaPorSemana = (etiqueta: string, celda: (i: number, s: SemanaMapa | undefined) => { texto: React.ReactNode; cls?: string; titulo?: string }) => (
    <tr className={ZEBRA_ROW_CLS}>
      <td className={ROW_LABEL_CLS}>{etiqueta}</td>
      {semanas.map((s, i) => {
        const c = celda(i, semanaDelMapa.get(s.lunes));
        return (
          <td key={s.lunes} className={columna(i, c.cls)} title={c.titulo}>
            {c.texto}
          </td>
        );
      })}
    </tr>
  );

  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full table-fixed border-collapse text-xs" style={{ minWidth: `calc(5.5rem + ${n} * 1.125rem)` }}>
        <colgroup>
          <col style={{ width: "5.5rem" }} />
          {semanas.map((s) => (
            <col key={s.lunes} />
          ))}
        </colgroup>
        <thead className="bg-background">
          <tr>
            <th className={cn(ROW_LABEL_CLS, "z-30")}>Mes</th>
            {meses.map((m, k) => {
              const d = new Date(`${m.mes}T00:00:00Z`);
              const conAno = k === 0 || d.getUTCMonth() === 0;
              return (
                <th key={m.mes} colSpan={m.semanas} className={cn(CELL_CLS, BLOCK_START_CLS, "truncate text-center text-xs font-semibold uppercase")}>
                  {MESES[d.getUTCMonth()]}
                  {conAno && m.semanas >= 4 ? ` ${String(d.getUTCFullYear()).slice(2)}` : ""}
                </th>
              );
            })}
          </tr>
          <tr>
            <th className={cn(ROW_LABEL_CLS, "z-30")}>Lunes</th>
            {semanas.map((s, i) => (
              <th key={s.lunes} className={columna(i, "font-normal text-muted-foreground")}>
                {Number(s.lunes.slice(8))}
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
              <td className={ROW_LABEL_CLS}>{ETIQUETA_DEPORTE[d]}</td>
              {tramos.map((t) => {
                if (t.tipo === "sin_plan") {
                  return <td key={`s${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, RAYADO)} />;
                }
                const b = borrador.bloques[t.indice]!;
                const estado = estadoDeCasilla(b.tipos, d);
                const texto = textoCortoDeCasilla(b.tipos, d);
                const nota = notaDeCasilla(b.tipos, d);
                const abierto = seleccion?.bloque === t.indice && seleccion.deporte === d;
                const titulo = `${nombreDeBloque(borrador, t.indice)} · ${textoDeTramo(inicioDeBloque(borrador, t.indice), finDeBloque(borrador, t.indice), b.semanas)}`;
                return (
                  <td key={b.clave} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "p-0")}>
                    <Popover open={abierto} onOpenChange={(o) => onSeleccionar(o ? { bloque: t.indice, deporte: d } : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            type="button"
                            title={[texto, nota].filter(Boolean).join(" · ") || undefined}
                            aria-label={`${NOMBRE_DEL_DEPORTE[d]}, ${nombreDeBloque(borrador, t.indice)}: ${
                              estado === "no_entra" ? "no entra" : texto || "vacío"
                            }${nota ? `. Nota: ${nota}` : ""}`}
                            className={cn(
                              "flex min-h-11 w-full items-center justify-center overflow-hidden px-0.5 text-center text-[11px] leading-tight",
                              estado === "a_mano" && TINTE[d],
                              estado === "no_entra" && cn(RAYADO, EMPTY_CELL_CLS),
                              abierto && "outline-2 -outline-offset-2 outline-primary",
                            )}
                          >
                            <span className="line-clamp-2 break-words">
                              {texto}
                              {nota ? <sup className="ml-px text-primary">•</sup> : null}
                            </span>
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
                        />
                      </PopoverContent>
                    </Popover>
                  </td>
                );
              })}
            </tr>
          ))}

          {/* Bloque */}
          <tr className="border-b-2 border-b-border">
            <td className={ROW_LABEL_CLS}>Bloque</td>
            {tramos.map((t) => {
              if (t.tipo === "sin_plan") {
                return (
                  <td key={`s${t.desde}`} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "text-center text-[11px]", EMPTY_CELL_CLS)}>
                    sin plan
                  </td>
                );
              }
              const b = borrador.bloques[t.indice]!;
              const abierto = seleccion?.bloque === t.indice && seleccion.deporte == null;
              const semanasDelBloque = semanas
                .filter((x) => x.bloque === t.indice)
                .map((x) => {
                  const tipo = tipoDeSemana(semanaDelMapa.get(x.lunes));
                  return { lunes: x.lunes, tipo, aMano: borrador.semanas_a_mano?.[x.lunes] != null };
                });
              const avisos = avisosALaVista(mapa.avisos)
                .filter((a) => a.bloque === t.indice)
                .map((a) => a.texto);
              return (
                <td key={b.clave} colSpan={t.span} className={cn(CELL_CLS, BLOCK_START_CLS, "p-0")}>
                  <Popover open={abierto} onOpenChange={(o) => onSeleccionar(o ? { bloque: t.indice, deporte: null } : null)}>
                    <PopoverTrigger
                      render={
                        <button
                          type="button"
                          title={nombreDeBloque(borrador, t.indice)}
                          className={cn(
                            "flex min-h-11 w-full flex-col items-center justify-center overflow-hidden px-0.5 text-center text-[11px] leading-tight",
                            abierto ? "bg-primary/10 text-primary" : "bg-muted/40",
                          )}
                        >
                          <span className="line-clamp-1 font-medium">{nombreDeBloque(borrador, t.indice)}</span>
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
                </td>
              );
            })}
          </tr>

          {/* Tipo de semana: tocar una semana del plan la pasa de carga a descarga o al revés */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Tipo</td>
            {semanas.map((sem, i) => {
              const t = tipoDeSemana(semanaDelMapa.get(sem.lunes));
              const aMano = borrador.semanas_a_mano?.[sem.lunes] != null;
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
                    aria-label={`Semana del ${formatShortDate(sem.lunes)}: ${palabra.toLowerCase()}. Tocar: ${esSemanaDeDescarga(t) ? "carga" : "descarga"}.`}
                    onClick={() => onCambio(alternarSemana(borrador, sem.lunes, esSemanaDeDescarga(t)))}
                    className={cn(
                      // Sin touch-target: con columnas de ~19 px su área de 44 px taparía a las
                      // vecinas y el dedo cambiaría otra semana. En el pop-up del bloque están
                      // las mismas semanas con dianas de 44 px.
                      "block h-6 w-full font-mono text-[11px] pointer-coarse:h-11",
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
          {filaPorSemana("Horas", (_, s) =>
            s ? { texto: formatNumber(s.horas_total, 0), titulo: `${formatNumber(s.horas_total, 1)} h` } : { texto: "·", cls: EMPTY_CELL_CLS },
          )}
          {filaPorSemana("CTL", (_, s) => (s?.ctl != null ? { texto: formatNumber(s.ctl, 0) } : { texto: "·", cls: EMPTY_CELL_CLS }))}
          {filaPorSemana("TSB", (_, s) => {
            const v = s?.tsb ?? null;
            if (v == null) return { texto: "·", cls: EMPTY_CELL_CLS };
            return {
              texto: signo(v),
              cls: v < -20 ? "font-semibold text-red-700 dark:text-red-300" : v > 5 ? "font-semibold text-emerald-700 dark:text-emerald-300" : undefined,
            };
          })}
        </tbody>
      </table>
    </div>
  );
}
