"use client";

/**
 * DuplicateWeekDialog — «Duplicar semana» a UNA o VARIAS semanas seguidas.
 * Vive en la cabecera de cada semana (microcycle-grid.tsx) y en el aviso de
 * semanas vacías (aviso-semanas-vacias.tsx), que lo abre ya apuntando a
 * las semanas vacías y con «Progresar». Nada se escribe hasta que confirma.
 *
 * Lo que enseña ANTES de escribir (`previewDuplicateWeeks`, solo lee), semana
 * a semana: si ya pasó, si tiene entrenos suyos, cuántos borraría «Reemplazar»
 * y, con «Progresar», la TABLA del bloque: cada sesión de cada semana con el
 * peldaño que se va a escribir. Ahí se MOLDEA el bloque (decisión del
 * entrenador, 15-oct-2026): cada casilla tiene un selector con sus peldaños de
 * ese nivel, en su orden («máquina» marcado), y lo que elige manda en esa
 * casilla y en las semanas de carga siguientes del bloque. «Escribir otro» abre
 * el panel de la biblioteca (`EscribirEntrenoPanel`) en esa celda y ese nivel,
 * el peldaño nuevo queda elegido para esa semana y se ofrece llevarlo a los
 * otros niveles con su vista previa (`DiezNivelesDelPeldano`). Lo que se escribe es
 * exactamente lo que enseña la tabla: el pegado recibe las mismas elecciones y
 * proyecta con la misma función. «Reemplazar» salta sus semanas; borrar
 * también lo suyo es otra opción con su propia confirmación. La lógica vive en
 * lib/periodization/duplicar-semanas.ts.
 */

import * as React from "react";
import { Copy, Loader2, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  EscribirEntrenoPanel,
  type PeldanoEscritoEnElPanel,
} from "@/components/library/escribir-entreno-panel";
import { dayInitial, formatShortDate, parseDate } from "@/lib/periodization/utils";
import { MAX_SEMANAS_DUPLICAR as MAX_SEMANAS, semanasSeguidas } from "@/lib/periodization/duplicate-week";
import {
  duplicateMicrocycleAssignments,
  previewDuplicateWeeks,
} from "@/app/(app)/periodization/actions";
import type {
  EleccionDeSesion,
  PrevisualizacionSemana,
} from "@/lib/periodization/duplicar-semanas";
import type {
  CoordenadaDelNivel,
  EscaleraParaElegir,
  EscalerasParaElegir,
  LineaDeProyeccion,
} from "@/lib/periodization/proyectar-semana";
import { toastConDeshacer } from "./toast-con-deshacer";
import { DiezNivelesDelPeldano } from "./diez-niveles-del-peldano";

/** Semana del plan candidata a destino — subconjunto de MicrocycleRow. */
export interface DuplicateWeekTargetOption {
  id: string;
  week_start: string;
}

/** Valor del selector de peldaño que abre el panel de escribir. */
const ESCRIBIR_OTRO = "__escribir_otro";

/** Clave de una casilla de la tabla: semana destino × sesión de la semana base. */
const claveDeCasilla = (semana: string, origen: string) => `${semana}|${origen}`;

/** Lo que el panel tiene que saber para escribir en esa casilla. */
interface CasillaAEscribir {
  semana: string;
  origen: string;
  coordenada: CoordenadaDelNivel;
}

interface DuplicateWeekDialogProps {
  sourceMicrocycleId: string;
  sourceWeekStart: string;
  /** Nº de asignaciones de la semana origen (lo tiene el timeline, evita otra query). */
  sourceAssignmentsCount: number;
  /** TODAS las semanas del plan, ordenadas por `week_start`. */
  allMicrocycles: DuplicateWeekTargetOption[];
  /**
   * Para abrirlo YA apuntando a algo (el aviso de semanas vacías): primera
   * semana destino, cuántas seguidas y si «Progresar» arranca encendido. Sin
   * ellas, lo de siempre: la semana siguiente, una, sin progresar.
   */
  initialTargetId?: string;
  initialCuantas?: number;
  initialProgresar?: boolean;
  /** Texto del botón que lo abre. Por defecto «Duplicar semana». */
  triggerLabel?: string;
  /** Botón principal (relleno) en vez del contorno pequeño de la cabecera. */
  triggerProminente?: boolean;
}

export function DuplicateWeekDialog({
  sourceMicrocycleId,
  sourceWeekStart,
  sourceAssignmentsCount,
  allMicrocycles,
  initialTargetId,
  initialCuantas = 1,
  initialProgresar = false,
  triggerLabel = "Duplicar semana",
  triggerProminente = false,
}: DuplicateWeekDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [replace, setReplace] = React.useState(false);
  const [reemplazarLoMio, setReemplazarLoMio] = React.useState(false);
  const [confirmoLoMio, setConfirmoLoMio] = React.useState(false);
  const [progresar, setProgresar] = React.useState(initialProgresar);
  const [cuantas, setCuantas] = React.useState(initialCuantas);
  /** Lo que ha elegido él en la tabla, por casilla (`claveDeCasilla`). */
  const [elecciones, setElecciones] = React.useState<Record<string, number>>({});
  /** La casilla para la que está escribiendo un peldaño nuevo. */
  const [escribiendo, setEscribiendo] = React.useState<CasillaAEscribir | null>(null);
  /** Sube cuando la biblioteca cambia (peldaño nuevo o deshecho): se relee. */
  const [recarga, setRecarga] = React.useState(0);
  /** El peldaño nuevo que se ofrece llevar a los otros niveles (`generarParaDiezNiveles`). */
  const [paraLosDiez, setParaLosDiez] = React.useState<number | null>(null);

  // Cualquier semana del plan EXCEPTO la origen.
  const targets = React.useMemo(
    () => allMicrocycles.filter((m) => m.id !== sourceMicrocycleId),
    [allMicrocycles, sourceMicrocycleId],
  );

  // Por defecto, la semana SIGUIENTE a la origen («repite esta semana la que viene»).
  const defaultTargetId = React.useMemo(() => {
    const sourceIdx = allMicrocycles.findIndex((m) => m.id === sourceMicrocycleId);
    const next = sourceIdx >= 0 ? allMicrocycles[sourceIdx + 1] : undefined;
    if (initialTargetId && targets.some((t) => t.id === initialTargetId)) return initialTargetId;
    return next?.id ?? targets[0]?.id ?? "";
  }, [allMicrocycles, sourceMicrocycleId, targets, initialTargetId]);

  const [targetId, setTargetId] = React.useState(defaultTargetId);
  // Derivado en cada render: si la elegida ya no existe, cae al default.
  const effectiveTargetId = targets.some((t) => t.id === targetId) ? targetId : defaultTargetId;

  /** Cuántas semanas caben desde la primera elegida hasta el final del plan. */
  const maxCuantas = React.useMemo(() => {
    const i = targets.findIndex((t) => t.id === effectiveTargetId);
    return i < 0 ? 1 : Math.max(1, Math.min(MAX_SEMANAS, targets.length - i));
  }, [targets, effectiveTargetId]);
  const cuantasEfectivas = Math.min(cuantas, maxCuantas);

  const destinos = React.useMemo(
    () => semanasSeguidas(targets, effectiveTargetId, cuantasEfectivas),
    [targets, effectiveTargetId, cuantasEfectivas],
  );

  /** Las elecciones que cuentan: las de las semanas elegidas, y solo con «Progresar». */
  const eleccionesVigentes = React.useMemo<EleccionDeSesion[]>(() => {
    if (!progresar) return [];
    const enDestino = new Set(destinos);
    return Object.entries(elecciones)
      .map(([clave, workoutId]) => {
        const [semana = "", origen = ""] = clave.split("|");
        return { semana, origen, workoutId };
      })
      .filter((e) => enDestino.has(e.semana))
      .sort((a, b) => a.semana.localeCompare(b.semana) || a.origen.localeCompare(b.origen));
  }, [elecciones, destinos, progresar]);

  /** Qué se está enseñando: destinos y «Progresar» (sin las elecciones). */
  const claveBase = `${destinos.join(",")}|${progresar ? "p" : "-"}`;
  /** Y con las elecciones: lo que se va a escribir. */
  const claveDestinos = `${claveBase}|${eleccionesVigentes
    .map((e) => `${e.semana}:${e.origen}:${e.workoutId}`)
    .join(",")}|${recarga}`;

  /**
   * El resumen previo, ETIQUETADO con la selección a la que corresponde: así
   * «¿estoy esperando?» y «¿es de lo que hay elegido ahora?» se derivan de un
   * solo estado, y una respuesta tardía no pisa la de la selección actual.
   */
  const [resultado, setResultado] = React.useState<{
    clave: string;
    base: string;
    semanas: PrevisualizacionSemana[] | null;
    escaleras: EscalerasParaElegir;
    error: string | null;
  } | null>(null);

  React.useEffect(() => {
    if (!open || destinos.length === 0) return;
    let vivo = true;
    const clave = claveDestinos;
    const base = claveBase;
    previewDuplicateWeeks(sourceMicrocycleId, destinos, {
      progresar,
      ...(eleccionesVigentes.length > 0 ? { elecciones: eleccionesVigentes } : {}),
    })
      .then((res) => {
        if (!vivo) return;
        setResultado(
          res.ok
            ? {
                clave,
                base,
                semanas: res.data?.semanas ?? [],
                escaleras: res.data?.escaleras ?? {},
                error: null,
              }
            : { clave, base, semanas: null, escaleras: {}, error: res.error },
        );
      })
      .catch(() => {
        if (vivo) {
          setResultado({
            clave,
            base,
            semanas: null,
            escaleras: {},
            error: "No hemos podido calcular lo que va a pasar.",
          });
        }
      });
    return () => {
      vivo = false;
    };
  }, [open, destinos, progresar, sourceMicrocycleId, claveDestinos, claveBase, eleccionesVigentes]);

  const vigente = resultado?.clave === claveDestinos ? resultado : null;
  // Al cambiar un peldaño se sigue viendo la tabla anterior mientras llega la
  // nueva (mismas semanas, mismo «Progresar»): sin parpadeo en cada elección.
  const mostrado = resultado?.base === claveBase ? resultado : null;
  const cargando = open && destinos.length > 0 && vigente == null;
  const semanasPrevias = mostrado?.semanas ?? [];

  /**
   * TODAS las casillas de peldaño que enseña la tabla vigente: van al pegado
   * como elecciones, así que lo que se escribe es lo que se ve; si la
   * biblioteca cambió entre medias, el pegado se para y lo dice.
   */
  const casillasEnsenadas = React.useMemo<EleccionDeSesion[]>(() => {
    if (!progresar || !vigente?.semanas) return [];
    return vigente.semanas.flatMap((s) =>
      (s.proyeccion?.lineas ?? []).flatMap((l) =>
        l.escalera != null && l.workoutId != null
          ? [{ semana: s.microcycleId, origen: l.sourceId, workoutId: l.workoutId }]
          : [],
      ),
    );
  }, [progresar, vigente]);

  const suyasConEntrenos = semanasPrevias.filter((s) => s.delEntrenador);
  const tuyosABorrar = suyasConEntrenos.reduce((n, s) => n + s.borrables, 0);
  const necesitaConfirmar = replace && reemplazarLoMio && tuyosABorrar > 0;

  function reset() {
    setReplace(false);
    setReemplazarLoMio(false);
    setConfirmoLoMio(false);
    setProgresar(initialProgresar);
    setCuantas(initialCuantas);
    setElecciones({});
    setEscribiendo(null);
    setParaLosDiez(null);
  }

  function elegir(semana: string, origen: string, workoutId: number) {
    setElecciones((prev) => ({ ...prev, [claveDeCasilla(semana, origen)]: workoutId }));
  }

  /**
   * El panel de la biblioteca ha guardado un peldaño nuevo en esa celda y ese
   * nivel: queda elegido para esa semana, y se ofrece llevarlo a los otros
   * nueve niveles con su vista previa (`generarParaDiezNiveles`); no se escribe
   * nada hasta que lo pulse.
   */
  function alEscribirOtro(casilla: CasillaAEscribir, escrito: PeldanoEscritoEnElPanel) {
    elegir(casilla.semana, casilla.origen, escrito.workoutId);
    setRecarga((n) => n + 1);
    setParaLosDiez(escrito.workoutId);
  }

  function handleConfirm() {
    if (destinos.length === 0 || pending || cargando) return;
    if (necesitaConfirmar && !confirmoLoMio) return;
    startTransition(async () => {
      const res = await duplicateMicrocycleAssignments(sourceMicrocycleId, destinos, {
        replace,
        progresar,
        reemplazarLoMio: replace && reemplazarLoMio && confirmoLoMio,
        ...(casillasEnsenadas.length > 0 ? { elecciones: casillasEnsenadas } : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        router.refresh();
        return;
      }
      const d = res.data!;
      const copiadas = d.semanas.filter((s) => s.estado === "copiada");
      const tuyas = d.semanas.filter((s) => s.estado === "saltada_tuya");
      const vividas = d.semanas.filter((s) => s.estado === "saltada_vivida");
      const sumadas = copiadas.filter((s) => s.yaHabia > 0);
      const partes = [
        `${d.copied} entreno${d.copied === 1 ? "" : "s"} copiado${d.copied === 1 ? "" : "s"} a ${copiadas.length} semana${copiadas.length === 1 ? "" : "s"}` +
          (copiadas.length > 0 ? ` (${copiadas.map((s) => formatShortDate(s.weekStart)).join(", ")}).` : "."),
      ];
      // Se dice SIEMPRE cuántos cambian, incluido el cero.
      if (progresar) partes.push(`${d.progresados} de ${d.copied} cambian de peldaño.`);
      if (tuyas.length > 0) {
        partes.push(
          `No he tocado ${tuyas.length === 1 ? "la semana" : "las semanas"} del ${tuyas
            .map((s) => formatShortDate(s.weekStart))
            .join(", ")}: ya tenía${tuyas.length === 1 ? "" : "n"} entrenos tuyos.`,
        );
      }
      if (vividas.length > 0) {
        partes.push(`${vividas.length === 1 ? "Una semana ya había" : `${vividas.length} semanas ya habían`} pasado y no se ${vividas.length === 1 ? "tocó" : "tocaron"}.`);
      }
      if (sumadas.length > 0) {
        partes.push(
          `En ${sumadas.length === 1 ? "1 semana" : `${sumadas.length} semanas`} se sumaron a lo que ya había.`,
        );
      }
      toastConDeshacer(partes.join(" "), d.loteId, () => router.refresh());
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  if (targets.length === 0) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant={triggerProminente ? "default" : "outline"}
            size="sm"
            disabled={sourceAssignmentsCount === 0}
            className={triggerProminente ? "h-7 gap-1 text-xs" : "h-6 gap-1 px-1.5 text-xs"}
            aria-label={triggerLabel}
            title={
              sourceAssignmentsCount === 0
                ? "Esta semana no tiene entrenos que duplicar"
                : undefined
            }
          >
            <Copy className="size-3" aria-hidden />
            {triggerLabel}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            {sourceAssignmentsCount} entreno{sourceAssignmentsCount === 1 ? "" : "s"} · semana del{" "}
            {formatShortDate(sourceWeekStart)}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Desde la semana</span>
              <Select value={effectiveTargetId} onValueChange={(v) => setTargetId(v as string)}>
                <SelectTrigger size="sm" className="w-full" aria-label="Primera semana destino">
                  {/* @base-ui no deriva la etiqueta del trigger de los items del
                      popup: sin children explícitos pinta el UUID. */}
                  <SelectValue placeholder="Elige una semana">
                    {(() => {
                      const t = targets.find((x) => x.id === effectiveTargetId);
                      return t ? `Semana del ${formatShortDate(t.week_start)}` : null;
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {targets.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      Semana del {formatShortDate(m.week_start)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Nº de semanas</span>
              <Select
                value={String(cuantasEfectivas)}
                onValueChange={(v) => setCuantas(Number(v))}
              >
                <SelectTrigger size="sm" className="w-24" aria-label="Número de semanas">
                  <SelectValue>{String(cuantasEfectivas)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: maxCuantas }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2">
            <div className="flex flex-col">
              <span className="text-xs font-medium text-foreground">
                Reemplazar lo que haya en el destino
              </span>
              <span className={replace ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                {replace
                  ? "Borra lo planificado del destino · lo tuyo se salta"
                  : "Suma sin borrar"}
              </span>
            </div>
            <Switch
              checked={replace}
              onCheckedChange={(v) => {
                setReplace(v);
                if (!v) {
                  setReemplazarLoMio(false);
                  setConfirmoLoMio(false);
                }
              }}
              size="sm"
              disabled={pending}
              aria-label="Reemplazar lo que haya en el destino"
            />
          </div>

          {replace ? (
            <div className="flex flex-col gap-2 rounded-md border border-destructive/30 px-2.5 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-foreground">Reemplazar también lo tuyo</span>
                <Switch
                  checked={reemplazarLoMio}
                  onCheckedChange={(v) => {
                    setReemplazarLoMio(v);
                    setConfirmoLoMio(false);
                  }}
                  size="sm"
                  disabled={pending}
                  aria-label="Reemplazar también lo tuyo"
                />
              </div>
              {necesitaConfirmar ? (
                <label className="flex items-start gap-2 text-xs text-destructive pointer-coarse:min-h-11">
                  <input
                    type="checkbox"
                    className="mt-0.5 pointer-coarse:size-5"
                    checked={confirmoLoMio}
                    onChange={(e) => setConfirmoLoMio(e.target.checked)}
                    disabled={pending}
                  />
                  <span>
                    Sí, borra los {tuyosABorrar} entreno{tuyosABorrar === 1 ? "" : "s"} que pusiste tú en{" "}
                    {suyasConEntrenos.length === 1 ? "la semana" : "las semanas"} del{" "}
                    {suyasConEntrenos.map((s) => formatShortDate(s.weekStart)).join(", ")}.
                  </span>
                </label>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2">
            <span className="flex items-center gap-1 text-xs font-medium text-foreground">
              <TrendingUp className="size-3 text-muted-foreground" aria-hidden />
              Progresar los entrenos
            </span>
            <Switch
              checked={progresar}
              onCheckedChange={setProgresar}
              size="sm"
              disabled={pending}
              aria-label="Progresar los entrenos"
            />
          </div>

          <ListaDeSemanas
            cargando={cargando && mostrado == null}
            error={mostrado?.error ?? null}
            semanas={semanasPrevias}
            escaleras={mostrado?.escaleras ?? {}}
            replace={replace}
            reemplazarLoMio={reemplazarLoMio}
            deshabilitado={pending}
            onElegir={elegir}
            onEscribirOtro={setEscribiendo}
          />

          {paraLosDiez != null ? (
            <DiezNivelesDelPeldano
              key={paraLosDiez}
              workoutId={paraLosDiez}
              onCerrar={() => setParaLosDiez(null)}
              onCambio={() => setRecarga((n) => n + 1)}
            />
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:min-h-11"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            className="pointer-coarse:min-h-11"
            variant={necesitaConfirmar ? "destructive" : "default"}
            onClick={handleConfirm}
            disabled={
              pending ||
              cargando ||
              destinos.length === 0 ||
              // El resumen ya dice que no se puede (p.ej. todas las semanas ya pasaron).
              vigente?.error != null ||
              (necesitaConfirmar && !confirmoLoMio)
            }
          >
            {pending || cargando ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            {pending
              ? "Duplicando…"
              : destinos.length === 1
                ? "Duplicar"
                : `Duplicar en ${destinos.length} semanas`}
          </Button>
        </DialogFooter>

        {escribiendo ? (
          <EscribirEntrenoPanel
            peticion={{
              coordenada: escribiendo.coordenada,
              onGuardado: () => setRecarga((n) => n + 1),
              onEscrito: (escrito) => alEscribirOtro(escribiendo, escrito),
            }}
            onCerrar={() => setEscribiendo(null)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* La lista: una entrada por semana destino y, con «Progresar», su tabla       */
/* -------------------------------------------------------------------------- */

function ListaDeSemanas({
  cargando,
  error,
  semanas,
  escaleras,
  replace,
  reemplazarLoMio,
  deshabilitado,
  onElegir,
  onEscribirOtro,
}: {
  cargando: boolean;
  error: string | null;
  semanas: PrevisualizacionSemana[];
  escaleras: EscalerasParaElegir;
  replace: boolean;
  reemplazarLoMio: boolean;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  onEscribirOtro: (casilla: CasillaAEscribir) => void;
}) {
  if (cargando) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        Mirando las semanas destino…
      </div>
    );
  }
  if (error) {
    // «La consulta falló» NUNCA se pinta como «no hay datos».
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
        {error}
      </div>
    );
  }
  if (semanas.length === 0) return null;

  return (
    <ul className="flex flex-col gap-2" data-testid="duplicar-semanas-lista">
      {semanas.map((s) => {
        let estado: string;
        let tono = "text-foreground";
        const saltada = s.delEntrenador && replace && !reemplazarLoMio;
        if (s.vivida) {
          estado = "ya pasó — no se toca";
          tono = "text-muted-foreground";
        } else if (saltada) {
          estado = `tiene ${s.existentes} entreno${s.existentes === 1 ? "" : "s"} tuyo${s.existentes === 1 ? "" : "s"} — se salta`;
          tono = "text-amber-700 dark:text-amber-400";
        } else if (replace && s.borrables > 0) {
          estado = `se borran ${s.borrables} y se pega`;
          tono = s.delEntrenador ? "text-destructive" : "text-foreground";
        } else if (!replace && s.existentes > 0) {
          estado = `ya tiene ${s.existentes} — se suman`;
        } else {
          estado = "vacía — se pega";
        }
        const p = !s.vivida && !saltada ? s.proyeccion : null;
        return (
          <li
            key={s.microcycleId}
            className="flex flex-col gap-1 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2"
          >
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${tono}`}>
              <span className="font-medium">Semana del {formatShortDate(s.weekStart)}</span>
              <span>{estado}</span>
              {p?.esDescarga ? <Badge variant="outline">descarga</Badge> : null}
            </div>
            {p && p.lineas.length > 0 ? (
              <TablaDeLaSemana
                semana={s.microcycleId}
                lineas={p.lineas}
                escaleras={escaleras}
                deshabilitado={deshabilitado}
                onElegir={onElegir}
                onEscribirOtro={onEscribirOtro}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** «M 13»: inicial del día y número. */
function diaCorto(fecha: string): string {
  const d = parseDate(fecha);
  return `${dayInitial(d)} ${d.getUTCDate()}`;
}

/** Una fila por sesión: el día y el peldaño que se escribe, con su selector. */
function TablaDeLaSemana({
  semana,
  lineas,
  escaleras,
  deshabilitado,
  onElegir,
  onEscribirOtro,
}: {
  semana: string;
  lineas: LineaDeProyeccion[];
  escaleras: EscalerasParaElegir;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  onEscribirOtro: (casilla: CasillaAEscribir) => void;
}) {
  return (
    <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
      {lineas.map((l) => {
        const escalera = l.escalera ? escaleras[l.escalera] : undefined;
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
                  escalera.coordenada
                    ? () => onEscribirOtro({ semana, origen: l.sourceId, coordenada: escalera.coordenada! })
                    : null
                }
              />
            ) : (
              <span className="min-w-0 break-words py-1 font-mono text-xs text-foreground">
                {l.titulo ?? "—"}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

/** Etiqueta corta de por qué una casilla se queda donde está. */
function marcaDelMotivo(l: LineaDeProyeccion): string | null {
  if (l.motivo === "repite_fin_de_escalera") return "último";
  if (l.motivo === "repite_por_diseno") return "único";
  if (l.motivo === "repite_sin_suyos") return "sin tuyos";
  return null;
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
