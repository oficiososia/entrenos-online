"use client";

/**
 * selector-del-hueco.tsx — EL DIÁLOGO del «＋ Añadir» de un día, centrado (como
 * el «Add a Workout» de TrainingPeaks), y su selector de tres pasos: deporte
 * (baldosas grandes) → zona → tipo, SOLO con lo que existe en su biblioteca.
 * Con los tres elegidos, los peldaños de esa celda en N10 —el nivel en el que
 * él elige—, en SU orden; tocar uno abre su DETALLE en el mismo diálogo: el
 * entreno entero (`EntrenoEntero`) y cómo queda ese peldaño #k en cada nivel
 * (N10 de referencia y el del atleta, o los de los atletas del grupo, con sus
 * nombres). «Poner» pone la versión de su nivel (atleta) o la de N10 (grupo:
 * cada atleta recibe la suya al «Aplicar»).
 *
 * Lo componen el diálogo del atleta (`panel-del-hueco.tsx`) y el del grupo
 * (components/grupos/plan-del-grupo/panel-hueco-grupo.tsx). La lógica es pura
 * y vive en lib/periodization/selector-del-hueco.ts; el menú llega con las
 * sugerencias (una vez por apertura) y cada celda se lee una vez por apertura
 * (`useCeldasDelHueco`). Sin textos que expliquen la pantalla: etiquetas.
 */

import * as React from "react";
import { Bike, ChevronLeft, ChevronRight, Dumbbell, Footprints, Loader2, Waves, type LucideIcon } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LevelBadge } from "@/components/domain/level-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume, MEDIDA_MINIMA_CREIBLE_M, MEDIDA_MINIMA_CREIBLE_S } from "@/lib/format";
import { esDeMaquina } from "@/lib/library/version-lineage";
import { isZoneCode } from "@/lib/workouts/codigos";
import {
  DEPORTES_DEL_HUECO,
  NIVEL_DE_REFERENCIA,
  elegirEnElHueco,
  filasDelPeldano,
  peldanosDeReferencia,
  tiposDeLaZona,
  versionAPoner,
  zonasDelDeporte,
  type DeporteDelHueco,
  type MenuDeLaBiblioteca,
  type NivelConNombres,
  type SeleccionDelHueco,
} from "@/lib/periodization/selector-del-hueco";
import type { CeldaDelHueco } from "@/lib/periodization/selector-del-hueco-datos";
import { celdaParaElHueco } from "@/app/(app)/periodization/[id]/planificador-actions";
import { EntrenoEntero } from "./entreno-entero";

export const NOMBRE_DEL_DEPORTE: Record<DeporteDelHueco, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  fuerza: "Fuerza",
};

const ICONO_DEL_DEPORTE: Record<DeporteDelHueco, LucideIcon> = {
  natacion: Waves,
  ciclismo: Bike,
  carrera: Footprints,
  fuerza: Dumbbell,
};

/**
 * La medida que manda del principal: metros en natación, tiempo en bici y
 * carrera — y nunca un valor por debajo de lo creíble (`MEDIDA_MINIMA_CREIBLE_*`,
 * lib/format.ts): un «1 m» en una bici es un dato de catálogo sin rellenar.
 */
export function medidaDelPrincipal(
  disciplina: string,
  duracionS: number | null,
  volumenM: number | null,
): string | null {
  const metros = volumenM != null && volumenM >= MEDIDA_MINIMA_CREIBLE_M ? formatVolume(volumenM) : null;
  const tiempo = duracionS != null && duracionS >= MEDIDA_MINIMA_CREIBLE_S ? formatDuration(duracionS) : null;
  return disciplina === "natacion" ? (metros ?? tiempo) : (tiempo ?? metros);
}

/* -------------------------------------------------------------------------- */
/* El marco: el diálogo centrado                                               */
/* -------------------------------------------------------------------------- */

/**
 * El diálogo del hueco: centrado, ~900 px de ancho y como mucho el 90 % del
 * alto (cabe en un iPad horizontal, 1366×1024). Se cierra con ✕, Escape o
 * tocando fuera. Dentro van `CabeceraDelHueco` y `CuerpoDelHueco`, que es el
 * que lleva el scroll.
 */
export function DialogoDelHueco({
  abierto,
  onClose,
  children,
}: {
  abierto: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[900px]">
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** «Nueva sesión · <fecha>» y la semana. */
export function CabeceraDelHueco({ titulo, subtitulo }: { titulo: React.ReactNode; subtitulo: React.ReactNode }) {
  return (
    <DialogHeader className="border-b border-border p-4 pr-12">
      <DialogTitle>{titulo}</DialogTitle>
      <DialogDescription>{subtitulo}</DialogDescription>
    </DialogHeader>
  );
}

/** El cuerpo del diálogo, con su propio scroll. */
export function CuerpoDelHueco({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>;
}

/* -------------------------------------------------------------------------- */
/* Los tres pasos                                                              */
/* -------------------------------------------------------------------------- */

function FilaDeChips({
  etiqueta,
  opciones,
  elegido,
  onElegir,
}: {
  etiqueta: string;
  opciones: Array<{ valor: string; texto: string }>;
  elegido: string | null;
  onElegir: (valor: string) => void;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex gap-1.5 overflow-x-auto pb-1">
      {opciones.map((o) => (
        <Button
          key={o.valor}
          type="button"
          size="sm"
          variant={elegido === o.valor ? "default" : "outline"}
          aria-pressed={elegido === o.valor}
          onClick={() => onElegir(o.valor)}
          className="min-h-11 shrink-0"
        >
          {o.texto}
        </Button>
      ))}
    </div>
  );
}

/**
 * Deporte (baldosas) → zona → tipo. Cambiar un paso vacía los de debajo; tocar
 * el elegido lo quita (`elegirEnElHueco`). `menu`: `undefined` mientras llega,
 * `null` si no se pudo leer.
 */
export function SelectorDelHueco({
  menu,
  seleccion,
  onCambio,
}: {
  menu: MenuDeLaBiblioteca | null | undefined;
  seleccion: SeleccionDelHueco;
  onCambio: (s: SeleccionDelHueco) => void;
}) {
  const zonas = zonasDelDeporte(menu ?? null, seleccion.deporte);
  const tipos = tiposDeLaZona(menu ?? null, seleccion.deporte, seleccion.zona);
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Deporte" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {DEPORTES_DEL_HUECO.map((d) => {
          const Icono = ICONO_DEL_DEPORTE[d];
          const activo = seleccion.deporte === d;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={activo}
              onClick={() => onCambio(elegirEnElHueco(seleccion, "deporte", d))}
              className={cn(
                "flex min-h-[52px] items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activo
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              <Icono className="size-5" aria-hidden="true" />
              {NOMBRE_DEL_DEPORTE[d]}
            </button>
          );
        })}
      </div>
      {seleccion.deporte != null && seleccion.deporte !== "fuerza" && menu === null ? (
        <p className="text-xs text-muted-foreground">No he podido leer tus zonas.</p>
      ) : null}
      {zonas.length > 0 ? (
        <FilaDeChips
          etiqueta="Zona"
          opciones={zonas.map((z) => ({ valor: z.zona, texto: z.zona }))}
          elegido={seleccion.zona}
          onElegir={(v) => onCambio(elegirEnElHueco(seleccion, "zona", v))}
        />
      ) : null}
      {tipos.length > 0 ? (
        <FilaDeChips
          etiqueta="Tipo"
          opciones={tipos.map((t) => ({ valor: t.objetivo, texto: t.nombre }))}
          elegido={seleccion.objetivo}
          onElegir={(v) => onCambio(elegirEnElHueco(seleccion, "objetivo", v))}
        />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La celda elegida: sus peldaños en N10 y el detalle de uno                   */
/* -------------------------------------------------------------------------- */

type ResultadoCelda = { ok: true; data: CeldaDelHueco } | { ok: false; error: string };
type CoordDelHueco = { disciplina: "natacion" | "ciclismo" | "carrera"; zona: string; objetivo: string };

/** Lee cada celda UNA vez mientras el diálogo está abierto (un fallo se puede reintentar). */
export function useCeldasDelHueco(): (coord: CoordDelHueco) => Promise<ResultadoCelda> {
  const cache = React.useRef(new Map<string, Promise<ResultadoCelda>>());
  return React.useCallback((coord: CoordDelHueco) => {
    const clave = `${coord.disciplina}|${coord.zona}|${coord.objetivo}`;
    const hecha = cache.current.get(clave);
    if (hecha) return hecha;
    const p: Promise<ResultadoCelda> = celdaParaElHueco(coord)
      .catch((): ResultadoCelda => ({ ok: false, error: "No he podido leer esa celda." }))
      .then((r) => {
        if (!r.ok) cache.current.delete(clave);
        return r;
      });
    cache.current.set(clave, p);
    return p;
  }, []);
}

/** Para quién se pone: un atleta (su nivel) o el grupo (los niveles de sus atletas). */
export type ModoDelHueco = { tipo: "atleta"; nivel: number | null } | { tipo: "grupo"; niveles: NivelConNombres[] };

function MarcaDeMaquina() {
  return <Badge variant="secondary">máquina</Badge>;
}

/**
 * Los peldaños de la celda en N10, en su orden; tocar uno abre su detalle.
 * Sin peldaños en N10, nada.
 */
export function CeldaDelHuecoVista({
  coord,
  nombre,
  modo,
  cargar,
  alPoner,
}: {
  coord: CoordDelHueco;
  /** El nombre del tipo en su biblioteca («Desarrollo»…). */
  nombre: string;
  modo: ModoDelHueco;
  cargar: (coord: CoordDelHueco) => Promise<ResultadoCelda>;
  /** Pone ese entreno; `true` si quedó puesto. */
  alPoner: (workoutId: number) => Promise<boolean>;
}) {
  const [estado, setEstado] = React.useState<
    { tipo: "cargando" } | { tipo: "ok"; celda: CeldaDelHueco } | { tipo: "error"; error: string }
  >({ tipo: "cargando" });
  const [indice, setIndice] = React.useState<number | null>(null);
  const { disciplina, zona, objetivo } = coord;

  React.useEffect(() => {
    let vivo = true;
    void cargar({ disciplina, zona, objetivo }).then((r) => {
      if (vivo) setEstado(r.ok ? { tipo: "ok", celda: r.data } : { tipo: "error", error: r.error });
    });
    return () => {
      vivo = false;
    };
  }, [cargar, disciplina, zona, objetivo]);

  if (estado.tipo === "cargando") {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Cargando" />
      </div>
    );
  }
  if (estado.tipo === "error") {
    return <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">{estado.error}</p>;
  }
  const celda = estado.celda;

  if (indice != null) {
    return (
      <DetalleDelPeldano
        celda={celda}
        indice={indice}
        nombre={nombre}
        modo={modo}
        alPoner={alPoner}
        onVolver={() => setIndice(null)}
      />
    );
  }

  const peldanos = peldanosDeReferencia(celda);
  if (peldanos.length === 0) return null;
  return (
    <section aria-label={`Peldaños N${NIVEL_DE_REFERENCIA}`} className="flex flex-col gap-1.5">
      <LevelBadge n={NIVEL_DE_REFERENCIA} size="sm" />
      <ul className="flex flex-col gap-1.5">
        {peldanos.map((p) => {
          const f = celda.fichas[p.workout_id];
          const medida = medidaDelPrincipal(celda.disciplina, f?.duracionS ?? null, f?.volumenM ?? null);
          return (
            <li key={p.workout_id}>
              <button
                type="button"
                onClick={() => setIndice(p.variation_index)}
                className="flex min-h-11 w-full items-center gap-2 rounded-md border border-border bg-card p-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="w-7 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">#{p.variation_index}</span>
                <span className="line-clamp-2 min-w-0 flex-1 font-mono text-xs leading-tight text-foreground">{p.texto || "—"}</span>
                {medida ? <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{medida}</span> : null}
                {esDeMaquina(p.source) ? <MarcaDeMaquina /> : null}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Una fila de la tabla «nivel → texto». */
export interface FilaDeNivel {
  nivel: number;
  /** Quién está en ese nivel (el grupo); vacío para un atleta. */
  nombres: string[];
  /** Cómo queda en ese nivel; `null` = no existe («—»). */
  texto: string | null;
  maquina: boolean;
  /** La cadena de los niveles no llega aquí (lo propuesto en «Pide un entreno»): en rojo, nunca «—» en silencio. */
  sinDerivar?: boolean;
}

/**
 * LA tabla «nivel → texto»: cómo queda un entreno en cada nivel (N10 de
 * referencia y los del atleta o del grupo, con sus nombres). La usan el
 * detalle de un peldaño de su biblioteca y lo que propone «Pide un entreno»
 * (`components/library/pide-un-entreno.tsx`): una sola tabla.
 */
export function TablaDeNiveles({ filas, etiqueta = "Niveles" }: { filas: readonly FilaDeNivel[]; etiqueta?: string }) {
  return (
    <table aria-label={etiqueta} className="w-full border-collapse text-xs">
      <tbody>
        {filas.map((f) => (
          <tr key={f.nivel} className="border-t border-border">
            <th scope="row" className="whitespace-nowrap py-1.5 pr-3 text-left align-top font-medium text-foreground">
              N{f.nivel}
              {f.nombres.length > 0 ? ` · ${f.nombres.join(", ")}` : ""}
            </th>
            <td className="py-1.5 align-top font-mono leading-tight text-foreground">
              {f.sinDerivar && !f.texto ? <span className="font-sans text-destructive">sin derivar</span> : f.texto || "—"}
              {f.maquina ? (
                <span className="ml-1.5 inline-block align-middle">
                  <MarcaDeMaquina />
                </span>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * El detalle de un peldaño #k, de solo lectura: la versión que se pone (la del
 * nivel del atleta; en el grupo, la de N10), su entreno entero, y la tabla
 * «nivel → texto». Sin #k en el nivel del atleta, «Poner» no se puede.
 */
function DetalleDelPeldano({
  celda,
  indice,
  nombre,
  modo,
  alPoner,
  onVolver,
}: {
  celda: CeldaDelHueco;
  indice: number;
  nombre: string;
  modo: ModoDelHueco;
  alPoner: (workoutId: number) => Promise<boolean>;
  onVolver: () => void;
}) {
  const [pendiente, startTransition] = React.useTransition();
  const deporte = celda.disciplina as DeporteDelHueco;
  const Icono = ICONO_DEL_DEPORTE[deporte] ?? Dumbbell;
  const nivelAPoner = modo.tipo === "atleta" ? modo.nivel : NIVEL_DE_REFERENCIA;
  const aPoner = versionAPoner(celda, indice, nivelAPoner);
  const ensenado = aPoner ?? versionAPoner(celda, indice, NIVEL_DE_REFERENCIA);
  const ficha = ensenado ? celda.fichas[ensenado.workout_id] : undefined;
  const totales = [
    ficha?.duracionS != null && ficha.duracionS >= MEDIDA_MINIMA_CREIBLE_S ? formatDuration(ficha.duracionS) : null,
    ficha?.volumenM != null && ficha.volumenM >= MEDIDA_MINIMA_CREIBLE_M ? formatVolume(ficha.volumenM) : null,
    ficha?.tss ? `TSS ${Math.round(ficha.tss)}` : null,
  ].filter((x): x is string => x != null);
  const filas = filasDelPeldano(
    celda,
    indice,
    modo.tipo === "atleta" ? (modo.nivel != null ? [{ nivel: modo.nivel, nombres: [] }] : []) : modo.niveles,
  );

  return (
    <section aria-label={`Peldaño #${indice}`} className="flex flex-col gap-3">
      <Button type="button" variant="ghost" size="sm" className="min-h-11 self-start" onClick={onVolver}>
        <ChevronLeft aria-hidden="true" />
        Volver
      </Button>
      <div className="flex flex-wrap items-center gap-2">
        <Icono className="size-5 text-muted-foreground" aria-label={NOMBRE_DEL_DEPORTE[deporte]} />
        {isZoneCode(celda.zona) ? <ZoneBadge code={celda.zona} size="sm" /> : null}
        <span className="text-sm font-semibold text-foreground">{nombre}</span>
        <span className="font-mono text-sm tabular-nums text-foreground">#{indice}</span>
        {ensenado ? <LevelBadge n={ensenado.nivel} size="sm" /> : null}
        {ensenado && esDeMaquina(ensenado.source) ? <MarcaDeMaquina /> : null}
        {totales.length > 0 ? (
          <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">{totales.join(" · ")}</span>
        ) : null}
      </div>
      {ensenado ? (
        <EntrenoEntero
          key={ensenado.workout_id}
          workoutId={ensenado.workout_id}
          descripcion={ensenado.texto}
          duracionS={null}
          volumenM={null}
          tss={null}
        />
      ) : null}
      <TablaDeNiveles filas={filas.map((f) => ({ nivel: f.nivel, nombres: f.nombres, texto: f.peldano?.texto ?? null, maquina: f.maquina }))} />
      <Button
        type="button"
        className="min-h-11 self-start"
        disabled={aPoner == null || pendiente}
        data-ayuda="hueco-poner"
        onClick={() =>
          startTransition(async () => {
            if (aPoner) await alPoner(aPoner.workout_id);
          })
        }
      >
        {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        Poner
      </Button>
    </section>
  );
}
