"use client";

/**
 * DuplicateWeekDialog — «Duplicar semana» a UNA o VARIAS semanas seguidas.
 * Vive en la cabecera de cada semana (microcycle-grid.tsx) y en el aviso de
 * semanas vacías (aviso-semanas-vacias.tsx), que lo abre ya apuntando a
 * las semanas vacías y con «Progresar». Nada se escribe hasta que confirma.
 *
 * Lo que enseña ANTES de escribir (`previewDuplicateWeeks`, solo lee), semana
 * a semana: si ya pasó, si tiene entrenos suyos, cuántos borraría «Reemplazar»
 * y, con «Progresar», qué peldaño le toca a cada entreno. «Reemplazar» salta
 * sus semanas; borrar también lo suyo es otra opción con su propia
 * confirmación. La lógica vive en lib/periodization/duplicar-semanas.ts.
 */

import * as React from "react";
import { Copy, Loader2, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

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
import { semanasSeguidas } from "@/lib/periodization/duplicate-week";
import {
  duplicateMicrocycleAssignments,
  previewDuplicateWeeks,
} from "@/app/(app)/periodization/actions";
import type { PrevisualizacionSemana } from "@/lib/periodization/duplicar-semanas";
import { toastConDeshacer } from "./toast-con-deshacer";
import type { ResumenPrevioDeProyeccion } from "@/lib/periodization/proyectar-semana";

/** Semana del plan candidata a destino — subconjunto de MicrocycleRow. */
export interface DuplicateWeekTargetOption {
  id: string;
  week_start: string;
}

/** Tope del selector «¿cuántas semanas?» (el núcleo acepta como mucho 12). */
const MAX_SEMANAS = 12;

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
  const claveDestinos = `${destinos.join(",")}|${progresar ? "p" : "-"}`;

  /**
   * El resumen previo, ETIQUETADO con la selección a la que corresponde: así
   * «¿estoy esperando?» y «¿es de lo que hay elegido ahora?» se derivan de un
   * solo estado, y una respuesta tardía no pisa la de la selección actual.
   */
  const [resultado, setResultado] = React.useState<{
    clave: string;
    semanas: PrevisualizacionSemana[] | null;
    error: string | null;
  } | null>(null);

  React.useEffect(() => {
    if (!open || destinos.length === 0) return;
    let vivo = true;
    const clave = claveDestinos;
    previewDuplicateWeeks(sourceMicrocycleId, destinos, { progresar })
      .then((res) => {
        if (!vivo) return;
        setResultado(
          res.ok
            ? { clave, semanas: res.data?.semanas ?? [], error: null }
            : { clave, semanas: null, error: res.error },
        );
      })
      .catch(() => {
        if (vivo) setResultado({ clave, semanas: null, error: "No hemos podido calcular lo que va a pasar." });
      });
    return () => {
      vivo = false;
    };
  }, [open, destinos, progresar, sourceMicrocycleId, claveDestinos]);

  const vigente = resultado?.clave === claveDestinos ? resultado : null;
  const cargando = open && destinos.length > 0 && vigente == null;
  const semanasPrevias = vigente?.semanas ?? [];

  const suyasConEntrenos = semanasPrevias.filter((s) => s.delEntrenador);
  const tuyosABorrar = suyasConEntrenos.reduce((n, s) => n + s.borrables, 0);
  const necesitaConfirmar = replace && reemplazarLoMio && tuyosABorrar > 0;

  function reset() {
    setReplace(false);
    setReemplazarLoMio(false);
    setConfirmoLoMio(false);
    setProgresar(initialProgresar);
    setCuantas(initialCuantas);
  }

  function handleConfirm() {
    if (destinos.length === 0 || pending) return;
    if (necesitaConfirmar && !confirmoLoMio) return;
    startTransition(async () => {
      const res = await duplicateMicrocycleAssignments(sourceMicrocycleId, destinos, {
        replace,
        progresar,
        reemplazarLoMio: replace && reemplazarLoMio && confirmoLoMio,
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
      // Se dice SIEMPRE cuántos avanzaron, incluido el cero: Z1/Z2 no llevan
      // escalera por doctrina y un tercio de las casillas solo tiene un peldaño.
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

  const primeraProyeccion = semanasPrevias.find((s) => s.proyeccion)?.proyeccion ?? null;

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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Copia los {sourceAssignmentsCount} entreno{sourceAssignmentsCount === 1 ? "" : "s"} de
            la semana del {formatShortDate(sourceWeekStart)} a una o varias semanas seguidas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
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
                  ? "Activado: borra antes los entrenos planificados del destino. Las semanas con entrenos tuyos se saltan."
                  : "Desactivado: añade sin borrar nada de lo que ya haya."}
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
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-foreground">Reemplazar también lo tuyo</span>
                  <span className="text-xs text-muted-foreground">
                    Desactivado: las semanas donde ya pusiste entrenos se quedan como están.
                  </span>
                </div>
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
            <div className="flex flex-col">
              <span className="flex items-center gap-1 text-xs font-medium text-foreground">
                <TrendingUp className="size-3 text-muted-foreground" aria-hidden />
                Progresar los entrenos
              </span>
              <span className="text-xs text-muted-foreground">
                {progresar
                  ? "Activado: cada semana sube un peldaño más que la anterior (la siguiente +1, la otra +2…), sin pasar del último de su escalera; la descarga baja."
                  : "Desactivado: copia los mismos entrenos, sin cambiar de peldaño."}
              </span>
            </div>
            <Switch
              checked={progresar}
              onCheckedChange={setProgresar}
              size="sm"
              disabled={pending}
              aria-label="Progresar los entrenos"
            />
          </div>

          <ListaDeSemanas
            cargando={cargando}
            error={vigente?.error ?? null}
            semanas={semanasPrevias}
            replace={replace}
            reemplazarLoMio={reemplazarLoMio}
          />

          {progresar && primeraProyeccion ? <DetalleDeLaProyeccion resumen={primeraProyeccion} /> : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant={necesitaConfirmar ? "destructive" : "default"}
            onClick={handleConfirm}
            disabled={
              pending ||
              destinos.length === 0 ||
              // El resumen ya dice que no se puede (p.ej. todas las semanas ya pasaron).
              vigente?.error != null ||
              (necesitaConfirmar && !confirmoLoMio)
            }
          >
            {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            {pending
              ? "Duplicando…"
              : destinos.length === 1
                ? "Duplicar"
                : `Duplicar en ${destinos.length} semanas`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Una línea por semana destino: qué va a pasar en ella. */
function ListaDeSemanas({
  cargando,
  error,
  semanas,
  replace,
  reemplazarLoMio,
}: {
  cargando: boolean;
  error: string | null;
  semanas: PrevisualizacionSemana[];
  replace: boolean;
  reemplazarLoMio: boolean;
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
    <ul className="flex flex-col gap-1 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2" data-testid="duplicar-semanas-lista">
      {semanas.map((s) => {
        let estado: string;
        let tono = "text-foreground";
        if (s.vivida) {
          estado = "ya pasó — no se toca";
          tono = "text-muted-foreground";
        } else if (s.delEntrenador && replace && !reemplazarLoMio) {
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
        const p = s.proyeccion;
        const peldano = p
          ? p.esDescarga
            ? " · descarga: baja"
            : ` · +${p.pasosDesdeLaBase} peldaño${p.pasosDesdeLaBase === 1 ? "" : "s"} (${p.resumen.suben} suben)`
          : "";
        return (
          <li key={s.microcycleId} className={`text-xs ${tono}`}>
            <span className="font-medium">Semana del {formatShortDate(s.weekStart)}</span>: {estado}
            {s.vivida ? "" : peldano}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Lo que la escalera NO puede hacer y lo que se pisa en el gimnasio, dicho
 * antes. Los dos «se queda igual» no se conflactan: Z1/Z2 es doctrina; Z3+
 * con un solo peldaño es un hueco del catálogo.
 */
function DetalleDeLaProyeccion({ resumen }: { resumen: ResumenPrevioDeProyeccion }) {
  const r = resumen.resumen;
  const textoLibre = Math.max(0, r.fueraDeCatalogo - resumen.sesionesDeFuerza);
  const detalle: string[] = [];
  if (r.sinEscaleraPorDiseno > 0) {
    detalle.push(
      `${r.sinEscaleraPorDiseno} en Z1/Z2 por semana — no ${r.sinEscaleraPorDiseno === 1 ? "lleva" : "llevan"} escalera por doctrina: ahí la dosis la mueve el volumen de la semana.`,
    );
  }
  if (r.sinEscaleraPorCarencia > 0) {
    detalle.push(
      `${r.sinEscaleraPorCarencia} sin más peldaños en su casilla del catálogo — esa progresión no da más de sí.`,
    );
  }
  if (resumen.sesionesDeFuerza > 0) {
    detalle.push(
      `${resumen.sesionesDeFuerza} de gimnasio — se REESCRIBE la dosis del movimiento principal según la semana del bloque (series, repeticiones, %1RM y descanso), también si la pusiste tú. Los accesorios, el orden y las notas se conservan.`,
    );
  }
  if (textoLibre > 0) {
    detalle.push(
      `${textoLibre} de texto libre o sesión de biblioteca — se ${textoLibre === 1 ? "copia" : "copian"} tal cual.`,
    );
  }
  if (r.sinCelda > 0) {
    detalle.push(
      `${r.sinCelda} que no hemos podido situar en el catálogo — se ${r.sinCelda === 1 ? "copia" : "copian"} tal cual.`,
    );
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2">
      {detalle.length > 0 ? (
        <ul className="flex list-disc flex-col gap-0.5 pl-4 text-xs text-muted-foreground">
          {detalle.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
      <span className="text-xs text-muted-foreground">{resumen.aviso}</span>
    </div>
  );
}
