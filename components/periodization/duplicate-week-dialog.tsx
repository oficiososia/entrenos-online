"use client";

/**
 * DuplicateWeekDialog — «Duplicar semana» a UNA o VARIAS semanas seguidas.
 * Vive en la cabecera de cada semana (microcycle-grid.tsx) y en el aviso de
 * semanas vacías (aviso-semanas-vacias.tsx), que lo abre ya apuntando a
 * las semanas vacías y con «Progresar». Nada se escribe hasta que confirma.
 *
 * Lo que enseña ANTES de escribir (`previewDuplicateWeeks`, solo lee), semana
 * a semana: si ya pasó, si tiene entrenos suyos, cuántos borraría «Reemplazar»
 * y, con «Progresar», la TABLA del bloque (`TablaDePeldanos`, la misma que en
 * el plan del grupo): cada sesión de cada semana con el peldaño que se va a
 * escribir. Ahí se MOLDEA el bloque (decisión del entrenador, 15-oct-2026):
 * cada casilla tiene un selector con sus peldaños de ese nivel, en su orden
 * («máquina» marcado), y lo que elige manda en esa casilla y en las semanas de
 * carga siguientes del bloque. «Escribir otro» (`useEscribirOtroPeldano`, el
 * mismo del plan del grupo) abre el panel de la biblioteca en esa celda y ese
 * nivel, el peldaño nuevo queda elegido para esa semana y se ofrece llevarlo a
 * los otros niveles con su vista previa. Lo que se escribe es
 * exactamente lo que enseña la tabla: el pegado recibe las mismas elecciones y
 * proyecta con la misma función. «Reemplazar» salta sus semanas; borrar
 * también lo suyo es otra opción con su propia confirmación. La lógica vive en
 * lib/periodization/duplicar-semanas.ts.
 *
 * LA TEMPORADA CONTINUA (23-oct-2026): el destino puede pasar del fin, hasta
 * `MAX_SEMANAS_DUPLICAR`, como en el grupo. Las semanas destino que aún no
 * existen (`lunesQueFaltan`) se crean solas, vacías y sin bloque
 * (`asegurarSemanasDesdeLaSemanaAction` → `asegurarSemanas`, el único camino),
 * y la página se vuelve a leer. Las que nacen en la temporada siguiente (otro
 * contenedor) no son de este plan: no reciben copia.
 */

import { FilaPorLesion } from "@/components/athletes/lesiones/fila-por-lesion";
import type { DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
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
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatShortDate } from "@/lib/periodization/utils";
import { MAX_SEMANAS_DUPLICAR as MAX_SEMANAS, lunesQueFaltan, semanasSeguidas } from "@/lib/periodization/duplicate-week";
import {
  duplicateMicrocycleAssignments,
  previewDuplicateWeeks,
} from "@/app/(app)/periodization/actions";
import { asegurarSemanasDesdeLaSemanaAction } from "@/app/(app)/periodization/semanas-actions";
import type {
  EleccionDeSesion,
  PrevisualizacionSemana,
} from "@/lib/periodization/duplicar-semanas";
import type { EscalerasParaElegir } from "@/lib/periodization/proyectar-semana";
import { toastConDeshacer } from "./toast-con-deshacer";
import { useEscribirOtroPeldano } from "./escribir-otro-peldano";
import { TablaDePeldanos, useEleccionesDePeldano, type CasillaAEscribir } from "./tabla-de-peldanos";

/** Semana del plan candidata a destino — subconjunto de MicrocycleRow. */
export interface DuplicateWeekTargetOption {
  id: string;
  week_start: string;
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
  /**
   * El botón a la altura de la barra donde va (44 px, texto de 14): en la
   * Temporada se sentaba con 24 px y texto de 12 junto a «Enviar al reloj» y
   * parecía desactivado aunque se pudiera usar (pulido 3, 21-dic-2026).
   */
  triggerDeBarra?: boolean;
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
  triggerDeBarra = false,
}: DuplicateWeekDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [replace, setReplace] = React.useState(false);
  const [reemplazarLoMio, setReemplazarLoMio] = React.useState(false);
  const [confirmoLoMio, setConfirmoLoMio] = React.useState(false);
  const [progresar, setProgresar] = React.useState(initialProgresar);
  const [cuantas, setCuantas] = React.useState(initialCuantas);
  /** Sube cuando la biblioteca cambia (peldaño nuevo o deshecho): se relee. */
  const [recarga, setRecarga] = React.useState(0);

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
    // Sin siguiente en el plan, la que viene, que se crea (temporada continua): "".
    return next?.id ?? "";
  }, [allMicrocycles, sourceMicrocycleId, targets, initialTargetId]);

  const [targetId, setTargetId] = React.useState(defaultTargetId);
  // Derivado en cada render: si la elegida ya no existe, cae al default.
  const effectiveTargetId = targets.some((t) => t.id === targetId) ? targetId : defaultTargetId;

  // La temporada es continua: no hay fin del plan que acote cuántas.
  const maxCuantas = MAX_SEMANAS;
  const cuantasEfectivas = Math.min(cuantas, maxCuantas);

  /** Las semanas destino que el plan aún no tiene: se crean al abrir o al pedir más. */
  const faltan = React.useMemo(
    () => lunesQueFaltan(allMicrocycles, sourceMicrocycleId, effectiveTargetId || null, cuantasEfectivas),
    [allMicrocycles, sourceMicrocycleId, effectiveTargetId, cuantasEfectivas],
  );
  const claveFaltan = faltan.join(",");
  /** Lo ya pedido: una semana que nace en otro contenedor no vuelve a pedirse. */
  const pedidas = React.useRef(new Set<string>());
  const [asegurando, startAsegurar] = React.useTransition();
  React.useEffect(() => {
    if (!open || !claveFaltan || pedidas.current.has(claveFaltan)) return;
    pedidas.current.add(claveFaltan);
    startAsegurar(async () => {
      try {
        const r = await asegurarSemanasDesdeLaSemanaAction(sourceMicrocycleId, claveFaltan.split(","));
        if (!r.ok) toast.error(r.error);
        else if (r.data.creadas > 0) router.refresh();
      } catch {
        toast.error("Sin conexión con el servidor.");
      }
    });
  }, [open, claveFaltan, sourceMicrocycleId, router]);

  const destinos = React.useMemo(
    () => semanasSeguidas(targets, effectiveTargetId, cuantasEfectivas),
    [targets, effectiveTargetId, cuantasEfectivas],
  );

  /** Lo que ha elegido él en la tabla: las de las semanas elegidas, y solo con «Progresar». */
  const {
    vigentes: eleccionesVigentes,
    firma: firmaDeElecciones,
    elegir,
    limpiar: limpiarElecciones,
  } = useEleccionesDePeldano(destinos, progresar);
  /** Lo que decide en las copias que cambia su lesión (clave de copia → decisión). */
  const [porLesion, setPorLesion] = React.useState<Record<string, DecisionPorLesion>>({});
  const firmaPorLesion = JSON.stringify(porLesion);
  /** «Escribir otro»: el peldaño nuevo queda elegido y se ofrece a los otros niveles. */
  const escribirOtro = useEscribirOtroPeldano({ elegir, alCambiar: () => setRecarga((n) => n + 1) });

  /** Qué se está enseñando: destinos y «Progresar» (sin las elecciones). */
  const claveBase = `${destinos.join(",")}|${progresar ? "p" : "-"}`;
  /** Y con las elecciones: lo que se va a escribir. */
  const claveDestinos = `${claveBase}|${firmaDeElecciones}|${recarga}|${firmaPorLesion}`;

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
      ...(Object.keys(porLesion).length > 0 ? { porLesion } : {}),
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
  }, [open, destinos, progresar, sourceMicrocycleId, claveDestinos, claveBase, eleccionesVigentes, porLesion]);

  const vigente = resultado?.clave === claveDestinos ? resultado : null;
  // Al cambiar un peldaño se sigue viendo la tabla anterior mientras llega la
  // nueva (mismas semanas, mismo «Progresar»): sin parpadeo en cada elección.
  const mostrado = resultado?.base === claveBase ? resultado : null;
  const cargando = open && (asegurando || (destinos.length > 0 && vigente == null));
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
    limpiarElecciones();
    escribirOtro.limpiar();
    setPorLesion({});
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
        ...(Object.keys(porLesion).length > 0 ? { porLesion } : {}),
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
            size={triggerDeBarra ? "default" : "sm"}
            disabled={sourceAssignmentsCount === 0}
            className={
              triggerDeBarra
                ? "min-h-11 gap-1.5 px-3 text-sm"
                : triggerProminente
                  ? "h-7 gap-1 text-xs"
                  : "h-6 gap-1 px-1.5 text-xs"
            }
            aria-label={triggerLabel}
            title={
              sourceAssignmentsCount === 0
                ? "Esta semana no tiene entrenos que duplicar"
                : undefined
            }
          >
            <Copy className={triggerDeBarra ? "size-4" : "size-3"} aria-hidden />
            {triggerLabel}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Origen: semana del {formatShortDate(sourceWeekStart)} · {sourceAssignmentsCount} entreno
            {sourceAssignmentsCount === 1 ? "" : "s"}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Primera semana de destino</span>
              <Select value={effectiveTargetId} onValueChange={(v) => setTargetId(v as string)}>
                <SelectTrigger size="sm" className="w-full" aria-label="Primera semana destino">
                  {/* @base-ui no deriva la etiqueta del trigger de los items del
                      popup: sin children explícitos pinta el UUID. */}
                  <SelectValue placeholder="Elige una semana">
                    {(() => {
                      const t = targets.find((x) => x.id === effectiveTargetId);
                      if (t) return `Semana del ${formatShortDate(t.week_start)}`;
                      // La origen es la última: la siguiente se está creando.
                      return faltan[0] ? `Semana del ${formatShortDate(faltan[0])}` : null;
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
            <span className="text-xs font-medium text-foreground">
              Reemplazar lo que haya en el destino
            </span>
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
            onEscribirOtro={escribirOtro.onEscribirOtro}
            onDecidirPorLesion={(clave, d) => setPorLesion((x) => ({ ...x, [clave]: d }))}
          />

          {escribirOtro.diezNiveles}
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

        {escribirOtro.panel}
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
  onDecidirPorLesion,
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
  onDecidirPorLesion: (clave: string, d: DecisionPorLesion) => void;
}) {
  if (cargando) {
    return (
      <div className="flex items-center justify-center py-4" role="status" aria-label="Cargando">
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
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
        // Etiquetas cortas, las mismas palabras que el duplicado del grupo.
        let estado: string | null = null;
        let tono = "text-foreground";
        const saltada = s.delEntrenador && replace && !reemplazarLoMio;
        if (s.vivida) {
          estado = "pasada";
          tono = "text-muted-foreground";
        } else if (saltada) {
          estado = `${s.existentes} tuyo${s.existentes === 1 ? "" : "s"} · se salta`;
          tono = "text-amber-700 dark:text-amber-400";
        } else if (replace && s.borrables > 0) {
          estado = `sustituye ${s.borrables}`;
          tono = s.delEntrenador ? "text-destructive" : "text-foreground";
        } else if (!replace && s.existentes > 0) {
          estado = `ya tiene ${s.existentes}`;
        }
        const p = !s.vivida && !saltada ? s.proyeccion : null;
        return (
          <li
            key={s.microcycleId}
            className="flex flex-col gap-1 rounded-md border border-border/60 px-2.5 py-2"
          >
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${tono}`}>
              <span className="font-medium">Semana del {formatShortDate(s.weekStart)}</span>
              {estado ? <span>{estado}</span> : null}
              {p?.esDescarga ? <Badge variant="outline">descarga</Badge> : null}
            </div>
            {p && p.lineas.length > 0 ? (
              <TablaDePeldanos
                semana={s.microcycleId}
                lineas={p.lineas}
                escaleras={escaleras}
                deshabilitado={deshabilitado}
                onElegir={onElegir}
                onEscribirOtro={onEscribirOtro}
              />
            ) : null}
            {!s.vivida && !saltada
              ? s.porLesion.map((c) => (
                  <FilaPorLesion
                    key={c.clave}
                    v={c.vista}
                    fecha={formatShortDate(c.fecha)}
                    original={c.original}
                    deshabilitado={deshabilitado}
                    onDecidir={(d) => onDecidirPorLesion(c.clave, d)}
                  />
                ))
              : null}
          </li>
        );
      })}
    </ul>
  );
}
