"use client";

/**
 * rejilla-del-mapa.tsx — La REJILLA del mapa de temporada: una columna por
 * semana y, de arriba abajo, los meses, las carreras, un carril por deporte
 * (natación, bici, carrera y fuerza) con la casilla de cada bloque, la fila
 * de los bloques, el tipo de semana y las horas, y la FORMA PREVISTA
 * (CTL/ATL/TSB) alineada con las mismas semanas, con sus números escritos
 * debajo (en el iPad no hay hover: nada se lee solo al pasar el ratón; tocar
 * el gráfico escribe la semana entera con `ChartReadout`).
 *
 * Solo pinta: los gestos los decide `mapa-de-temporada.tsx`.
 */

import * as React from "react";
import { Bike, Dumbbell, Footprints, StickyNote, Waves, type LucideIcon } from "lucide-react";

import { ChartReadout } from "@/components/ui/chart-readout";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import {
  DEPORTES_DEL_MAPA,
  NOMBRE_DEL_DEPORTE,
  estadoDeCasilla,
  inicioDeBloque,
  nombreDeBloque,
  nombreDeFase,
  notaDeCasilla,
  semanasDelBorrador,
  textoDeCasilla,
  type BorradorDelMapa,
  type DeporteDelMapa,
} from "@/lib/periodization/mapa-temporada/borrador";
import type { MapaTemporada, SemanaMapa } from "@/lib/periodization/mapa-temporada/tipos";
import type { CarreraDelMapa } from "@/lib/grupos/mapa-del-grupo";

const ICONO: Record<DeporteDelMapa, LucideIcon> = { natacion: Waves, ciclismo: Bike, carrera: Footprints, gimnasio: Dumbbell };

const TINTE: Record<DeporteDelMapa, string> = {
  natacion: "bg-discipline-natacion/12 border-discipline-natacion/40",
  ciclismo: "bg-discipline-ciclismo/12 border-discipline-ciclismo/40",
  carrera: "bg-discipline-carrera/12 border-discipline-carrera/40",
  gimnasio: "bg-violet-500/12 border-violet-500/40",
};

const TEXTO_DEPORTE: Record<DeporteDelMapa, string> = {
  natacion: "text-discipline-natacion",
  ciclismo: "text-discipline-ciclismo",
  carrera: "text-discipline-carrera",
  gimnasio: "text-violet-600 dark:text-violet-300",
};

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Letra del tipo de semana: C carga, I impacto, D descarga. */
function letraDeSemana(s: SemanaMapa | undefined): { letra: string; titulo: string } {
  const tipos = Object.values(s?.tipos_de_semana ?? {});
  if (tipos.length === 0) return { letra: "·", titulo: "sin deportes de resistencia" };
  const t = tipos[0]!;
  if (t === "REC" || t === "RECU" || t === "AJUSTE") return { letra: "D", titulo: "descarga" };
  if (t === "IMPACTO") return { letra: "I", titulo: "impacto" };
  return { letra: "C", titulo: "carga" };
}

function signo(n: number): string {
  return n > 0 ? `+${formatNumber(n, 0)}` : formatNumber(n, 0);
}

export function RejillaDelMapa({
  borrador,
  mapa,
  carreras,
  seleccion,
  onSeleccionar,
  carreraAbierta,
  onAbrirCarrera,
  huecosPorLunes,
}: {
  borrador: BorradorDelMapa;
  mapa: MapaTemporada;
  carreras: CarreraDelMapa[];
  seleccion: { bloque: number; deporte: DeporteDelMapa | null } | null;
  onSeleccionar: (s: { bloque: number; deporte: DeporteDelMapa | null }) => void;
  carreraAbierta: string | null;
  onAbrirCarrera: (clave: string | null) => void;
  huecosPorLunes: Record<string, number> | null;
}) {
  const semanas = semanasDelBorrador(borrador);
  const n = semanas.length;
  // Ancho mínimo explícito (44 px por semana): con pocas semanas la rejilla
  // llena el panel; con muchas, se desplaza en horizontal dentro de él (nunca la
  // página). Sin `min-w-max`, que dejaba crecer las columnas con el contenido.
  const columnas = {
    gridTemplateColumns: `6.5rem repeat(${n}, minmax(2.75rem, 1fr))`,
    minWidth: `calc(6.5rem + ${n} * 2.75rem + 1rem)`,
  } as React.CSSProperties;
  const indiceDeLunes = new Map(semanas.map((s, i) => [s.lunes, i] as const));
  const semanaDe = (fecha: string): number | null => {
    for (let i = semanas.length - 1; i >= 0; i--) if (semanas[i]!.lunes <= fecha) return fecha <= addDias(semanas[i]!.lunes, 6) ? i : null;
    return null;
  };
  const carrerasEnMapa = carreras
    .map((c) => ({ c, semana: semanaDe(c.fecha) }))
    .filter((x): x is { c: CarreraDelMapa; semana: number } => x.semana != null);
  const porSemana = new Map<number, CarreraDelMapa[]>();
  for (const x of carrerasEnMapa) porSemana.set(x.semana, [...(porSemana.get(x.semana) ?? []), x.c]);
  const filasCarreras = Math.max(1, ...[...porSemana.values()].map((l) => l.length));

  const semanaDelMapa = (i: number): SemanaMapa | undefined => mapa.semanas.find((s) => s.inicio === semanas[i]?.lunes);

  return (
    <section aria-label="Mapa de bloques" className="rounded-lg border border-border bg-card">
      <div className="overflow-x-auto">
        <div className="grid w-full gap-y-1 p-2 text-xs tabular-nums" style={columnas} role="grid" aria-rowcount={9}>
          {/* Meses y lunes */}
          <div className="sticky left-0 z-10 bg-card pr-2 font-medium text-muted-foreground">Semana</div>
          {semanas.map((s, i) => {
            const d = new Date(`${s.lunes}T00:00:00Z`);
            const nuevoMes = i === 0 || d.getUTCDate() <= 7;
            return (
              <div key={s.lunes} className={cn("flex flex-col border-l border-border/60 pl-1", nuevoMes && "border-foreground/30")}>
                <span className={cn("font-medium", !nuevoMes && "invisible")}>{MESES[d.getUTCMonth()]}</span>
                <span className="text-muted-foreground">{d.getUTCDate()}</span>
                {huecosPorLunes?.[s.lunes] ? (
                  <span className="text-[10px] text-primary" title="huecos del plan del grupo en esta semana">
                    {huecosPorLunes[s.lunes]} h.
                  </span>
                ) : null}
              </div>
            );
          })}

          {/* Carreras */}
          <div className="sticky left-0 z-10 bg-card pr-2 font-medium text-muted-foreground">Carreras</div>
          {semanas.map((s, i) => (
            <div key={`c${s.lunes}`} className="flex min-w-0 flex-col gap-1" style={{ minHeight: `${filasCarreras * 2.25}rem` }}>
              {(porSemana.get(i) ?? []).map((c) => (
                <button
                  key={c.clave}
                  type="button"
                  onClick={() => onAbrirCarrera(carreraAbierta === c.clave ? null : c.clave)}
                  aria-pressed={carreraAbierta === c.clave}
                  title={`${c.nombre} · ${formatShortDate(c.fecha)}`}
                  className={cn(
                    "touch-target flex min-h-8 w-full items-center gap-0.5 overflow-hidden rounded border px-1 text-left text-[11px] leading-tight pointer-coarse:min-h-11",
                    c.delGrupo ? "border-destructive/60 text-destructive" : "border-dashed border-primary/60 text-primary",
                    carreraAbierta === c.clave && "bg-muted ring-2 ring-ring/50",
                  )}
                >
                  <b className="shrink-0">{c.prioridad}</b>
                  <span className="line-clamp-2 min-w-0">{c.nombre}</span>
                </button>
              ))}
            </div>
          ))}

          {/* Un carril por deporte */}
          {DEPORTES_DEL_MAPA.map((d) => {
            const Icono = ICONO[d];
            return (
              <React.Fragment key={d}>
                <div className={cn("sticky left-0 z-10 flex items-center gap-1 bg-card pr-2 font-medium", TEXTO_DEPORTE[d])}>
                  <Icono className="size-3.5" aria-hidden="true" />
                  {NOMBRE_DEL_DEPORTE[d]}
                </div>
                {borrador.bloques.map((b, i) => {
                  const estado = estadoDeCasilla(b.tipos, d);
                  const nota = notaDeCasilla(b.tipos, d);
                  const sel = seleccion?.bloque === i;
                  return (
                    <button
                      key={`${d}-${b.clave}`}
                      type="button"
                      style={{ gridColumn: `span ${b.semanas}` }}
                      onClick={() => onSeleccionar({ bloque: i, deporte: d })}
                      aria-label={`${nombreDeBloque(borrador, i)}, ${NOMBRE_DEL_DEPORTE[d]}: ${textoDeCasilla(b.tipos, d)}${nota ? `. Nota: ${nota}` : ""}`}
                      className={cn(
                        "touch-target mx-px flex min-h-11 items-center justify-center gap-1 overflow-hidden rounded-md border px-1 text-center leading-tight",
                        estado === "a_mano" && TINTE[d],
                        estado === "en_blanco" && "border-dashed border-border bg-background text-muted-foreground",
                        estado === "no_entra" &&
                          "border-border bg-[repeating-linear-gradient(45deg,transparent,transparent_5px,var(--color-border)_5px,var(--color-border)_7px)] text-muted-foreground line-through",
                        sel && "ring-2 ring-primary",
                        sel && seleccion?.deporte === d && "ring-[3px]",
                      )}
                    >
                      <span className="line-clamp-2">{textoDeCasilla(b.tipos, d)}</span>
                      {nota ? <StickyNote className="size-3 shrink-0" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </React.Fragment>
            );
          })}

          {/* Bloques */}
          <div className="sticky left-0 z-10 bg-card pr-2 font-medium text-muted-foreground">Bloque</div>
          {borrador.bloques.map((b, i) => {
            const sel = seleccion?.bloque === i;
            return (
              <button
                key={`b-${b.clave}`}
                type="button"
                style={{ gridColumn: `span ${b.semanas}` }}
                onClick={() => onSeleccionar({ bloque: i, deporte: null })}
                aria-pressed={sel}
                className={cn(
                  "touch-target mx-px flex min-h-11 flex-col items-center justify-center rounded-md border border-border bg-muted/40 px-1 text-center leading-tight",
                  sel && "border-primary bg-primary/10 text-primary",
                )}
              >
                <span className="line-clamp-1 font-medium">{nombreDeBloque(borrador, i)}</span>
                <span className="text-muted-foreground">
                  {b.semanas} sem · {formatShortDate(inicioDeBloque(borrador, i))}
                  {b.fase_sugerida ? ` · sug. ${nombreDeFase("natacion", b.fase_sugerida)}` : ""}
                </span>
              </button>
            );
          })}

          {/* Tipo de semana */}
          <div className="sticky left-0 z-10 bg-card pr-2 text-muted-foreground">Carga / descarga</div>
          {semanas.map((s, i) => {
            const t = letraDeSemana(semanaDelMapa(i));
            return (
              <div key={`t${s.lunes}`} className={cn("text-center", t.letra === "D" && "font-semibold text-emerald-700 dark:text-emerald-300")} aria-label={t.titulo}>
                {t.letra}
              </div>
            );
          })}

          {/* Horas */}
          <div className="sticky left-0 z-10 bg-card pr-2 text-muted-foreground">Horas</div>
          {semanas.map((s, i) => {
            const sm = semanaDelMapa(i);
            return (
              <div key={`h${s.lunes}`} className="text-center">
                {sm ? formatNumber(sm.horas_total, 1) : "—"}
              </div>
            );
          })}

          {/* Forma prevista */}
          <div className="sticky left-0 z-10 flex flex-col bg-card pr-2 text-muted-foreground">
            <span className="font-medium text-foreground">Forma</span>
            <span>prevista</span>
          </div>
          <div className="min-w-0" style={{ gridColumn: `span ${n}` }}>
            <FormaPrevista
              semanas={semanas.map((s, i) => semanaDelMapa(i) ?? null)}
              lunes={semanas.map((s) => s.lunes)}
              carreras={carrerasEnMapa.map((x) => ({ semana: x.semana, dia: diasDesde(semanas[x.semana]!.lunes, x.c.fecha), clave: x.c.clave }))}
              hayCtl={mapa.procedencia.ctl_inicial === "conocido"}
            />
          </div>

          {/* Números de la forma, escritos */}
          <div className="sticky left-0 z-10 bg-card pr-2 text-muted-foreground">
            CTL <span className="text-[10px]">(forma)</span>
          </div>
          {semanas.map((s, i) => {
            const sm = semanaDelMapa(i);
            return (
              <div key={`ctl${s.lunes}`} className="text-center">
                {sm?.ctl != null ? formatNumber(sm.ctl, 0) : "—"}
              </div>
            );
          })}
          <div className="sticky left-0 z-10 bg-card pr-2 text-muted-foreground">
            TSB <span className="text-[10px]">(frescura)</span>
          </div>
          {semanas.map((s, i) => {
            const sm = semanaDelMapa(i);
            const v = sm?.tsb ?? null;
            return (
              <div
                key={`tsb${s.lunes}`}
                className={cn("text-center", v != null && v < -20 && "font-semibold text-red-600 dark:text-red-400", v != null && v > 5 && "text-emerald-700 dark:text-emerald-300")}
              >
                {v != null ? signo(v) : "—"}
              </div>
            );
          })}
        </div>
      </div>
      <p className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
        Carreras: borde rojo = del grupo · discontinuo azul = de un subgrupo. Casillas: tinte = a mano · discontinua = en blanco
        (carga aproximada) · rayada = no entra. C carga · I impacto · D descarga. {indiceDeLunes.size} semanas.
      </p>
    </section>
  );
}

function addDias(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diasDesde(lunes: string, fecha: string): number {
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${lunes}T00:00:00Z`)) / 86_400_000);
}

/** CTL y ATL en líneas, TSB en barras sobre su cero; una x por semana, alineada con las columnas. */
function FormaPrevista({
  semanas,
  lunes,
  carreras,
  hayCtl,
}: {
  semanas: Array<SemanaMapa | null>;
  lunes: string[];
  carreras: Array<{ semana: number; dia: number; clave: string }>;
  hayCtl: boolean;
}) {
  const n = semanas.length;
  if (!hayCtl || n === 0) {
    return (
      <div className="flex min-h-20 items-center rounded-md border border-dashed border-border px-3 text-sm text-muted-foreground">
        Sin CTL de partida no se puede dibujar la forma: la carga y las horas sí están arriba. Elige «ver como» a un atleta
        con datos.
      </div>
    );
  }
  const W = n * 100;
  const H = 150;
  const arriba = 92; // alto del panel CTL/ATL
  const baseTsb = 122; // cero del TSB
  const ctl = semanas.map((s) => s?.ctl ?? null);
  const atl = semanas.map((s) => s?.atl ?? null);
  const tsb = semanas.map((s) => s?.tsb ?? null);
  const max = Math.max(10, ...ctl.filter((v): v is number => v != null), ...atl.filter((v): v is number => v != null));
  const maxTsb = Math.max(10, ...tsb.filter((v): v is number => v != null).map((v) => Math.abs(v)));
  const x = (i: number) => (i + 0.5) * 100;
  const y = (v: number) => 6 + (arriba - 6) * (1 - v / max);
  const linea = (vals: Array<number | null>) =>
    vals
      .map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
      .filter(Boolean)
      .join(" ");
  const textos = semanas.map((s, i) =>
    s
      ? `Semana del ${formatShortDate(lunes[i]!)} · CTL ${formatNumber(s.ctl ?? 0, 0)} · ATL ${formatNumber(s.atl ?? 0, 0)} · TSB ${signo(s.tsb ?? 0)} · ${formatNumber(s.horas_total, 1)} h · ${s.tss} TSS`
      : `Semana del ${formatShortDate(lunes[i]!)} · sin datos`,
  );
  return (
    <ChartReadout textos={textos} xs={semanas.map((_, i) => (i + 0.5) / n)} marcoClassName="[&>svg]:block">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-36 w-full text-foreground" role="img" aria-label="Forma prevista: CTL, ATL y TSB por semana">
        <line x1={0} x2={W} y1={baseTsb} y2={baseTsb} stroke="currentColor" strokeOpacity={0.25} vectorEffect="non-scaling-stroke" />
        {tsb.map((v, i) =>
          v == null ? null : (
            <rect
              key={`b${i}`}
              x={x(i) - 30}
              width={60}
              y={v >= 0 ? baseTsb - (v / maxTsb) * 26 : baseTsb}
              height={Math.max(0.5, (Math.abs(v) / maxTsb) * 26)}
              fill={v >= 0 ? "#10b981" : "#ef4444"}
              fillOpacity={0.55}
            >
              <title>{textos[i]}</title>
            </rect>
          ),
        )}
        {carreras.map((c) => (
          <line
            key={c.clave}
            x1={(c.semana + c.dia / 7) * 100}
            x2={(c.semana + c.dia / 7) * 100}
            y1={0}
            y2={H}
            stroke="var(--destructive)"
            strokeDasharray="3 4"
            strokeOpacity={0.7}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <polyline points={linea(atl)} fill="none" stroke="#ef4444" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <polyline points={linea(ctl)} fill="none" stroke="var(--primary)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span>
          <i className="mr-1 inline-block h-0.5 w-4 bg-primary align-middle" />
          CTL (forma)
        </span>
        <span>
          <i className="mr-1 inline-block h-0.5 w-4 bg-red-500 align-middle" />
          ATL (fatiga)
        </span>
        <span>
          <i className="mr-1 inline-block h-2 w-3 bg-emerald-500/60 align-middle" />
          TSB (frescura): verde fresco, rojo cargado
        </span>
        <span>Línea discontinua: día de carrera. Escala: CTL/ATL hasta {formatNumber(max, 0)}.</span>
      </div>
    </ChartReadout>
  );
}
