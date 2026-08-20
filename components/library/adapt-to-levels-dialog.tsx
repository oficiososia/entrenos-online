"use client";

/**
 * AdaptToLevelsDialog — punto de entrada EXPLÍCITO a la propagación de familia.
 *
 * El motor propaga en silencio al guardar la semilla; este diálogo lo hace
 * visible y revisable sobre un entreno concreto:
 *
 *   abrir → getAdaptPreview (lee los 10 niveles actuales + nivel ancla) →
 *   "Adaptar a todos los niveles" → adaptToAllLevels (dispara propagateFamily
 *   anclado en el nivel del autor) → releer y pintar los 10 niveles.
 *
 * El preview es de SOLO LECTURA: para fijar/editar un nivel concreto se usa la
 * hoja del catálogo (que marca `level_locked`), no este diálogo. Mensajería
 * honesta: siempre dice en qué nivel del autor ancla (p.ej. "tu nivel N8 de
 * Natación"), dato que viene del resultado de la action.
 *
 * Estado "blocked" (`code: "no_scaling_rule"`): la familia no tiene regla de
 * escalado calibrada y el motor ABORTA sin escribir nada. No es un fallo
 * técnico, así que no se pinta como toast de error sino como estado explicativo
 * con la salida concreta (calibrar el escalado en esta misma ficha).
 *
 * Aviso de pérdida (`data.pending_deletions`): el motor BORRA en cada nivel
 * derivado los peldaños cuyo `variation_index` no existe en el ancla (paso 5d
 * de `propagateFamily`) — en silencio, salvo `peldano_locked`. Si el preview
 * trae algo en `pending_deletions`, el botón principal NO dispara la
 * propagación directamente: primero pasa por `DeletionConfirmView`, que lista
 * EXACTAMENTE qué se pierde (nivel + notación) y exige una confirmación
 * explícita. Sin pérdida, el flujo es el de siempre (cero fricción extra).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Layers,
  Loader2,
  Lock,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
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
  adaptToAllLevels,
  getAdaptPreview,
  type AdaptLevelPreview,
  type AdaptPendingDeletion,
  type AdaptPreviewData,
} from "@/app/(app)/library/adapt-levels-actions";

type Status = "loading" | "ready" | "empty" | "error" | "blocked";

interface AdaptToLevelsDialogProps {
  /** ID del bloque desde el que se abre (su coordenada define el entreno). */
  blockId: number;
  /**
   * Camino de vuelta al PASO 1 — la regla de escalado de la familia. Desde que
   * la cabecera tiene un solo control (`EscaladoDeLaFamilia`), calibrarla ya no
   * es un botón de al lado: se llega desde aquí, que es donde la regla es el
   * tema. `undefined` = no hay familia editable a la que volver, y entonces no
   * se pinta nada (nunca un camino que no lleva a ningún sitio).
   */
  onEditarEscalado?: () => void;
}

export function AdaptToLevelsDialog({
  blockId,
  onEditarEscalado,
}: AdaptToLevelsDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [status, setStatus] = React.useState<Status>("loading");
  const [data, setData] = React.useState<AdaptPreviewData | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  // Motivo del estado "blocked" (lo redacta el motor: mensaje único de la
  // contención). Se guarda aparte de `errorMsg` para no mezclar un fallo
  // técnico con una condición que el coach puede resolver.
  const [blockedMsg, setBlockedMsg] = React.useState<string | null>(null);
  const [adapting, setAdapting] = React.useState(false);
  // Resultado de la última propagación disparada desde aquí (estado "después").
  const [family, setFamily] = React.useState<{
    levels_written: number;
    levels_skipped: number;
  } | null>(null);
  // El coach ya vio el aviso de pérdida y está en la pantalla de confirmación
  // explícita (solo se entra aquí cuando `data.pending_deletions` NO está vacío).
  const [confirmingLoss, setConfirmingLoss] = React.useState(false);

  const load = React.useCallback(async () => {
    setStatus("loading");
    setErrorMsg(null);
    setBlockedMsg(null);
    setConfirmingLoss(false);
    const res = await getAdaptPreview({ block_id: blockId });
    if (!res.ok) {
      setErrorMsg(res.error);
      setStatus("error");
      return;
    }
    setData(res.data);
    setStatus(res.data.seed_exists ? "ready" : "empty");
  }, [blockId]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setFamily(null);
      void load();
    }
  }

  async function handleAdapt() {
    setAdapting(true);
    try {
      const res = await adaptToAllLevels({ block_id: blockId });
      if (!res.ok) {
        if (res.code === "no_scaling_rule") {
          // No se escribió NADA: la familia no está calibrada. Estado
          // explicativo (con la salida concreta), no toast de fallo.
          setBlockedMsg(res.error);
          setStatus("blocked");
          // La familia ya quedó resuelta/creada, así que la sección "Escalado
          // entre niveles" de la ficha existe: refrescar la deja visible al
          // cerrar el diálogo.
          router.refresh();
          return;
        }
        toast.error(res.error);
        return;
      }
      setData(res.data);
      setFamily(res.data.family);
      setStatus("ready");
      const { levels_written, levels_skipped } = res.data.family;
      /* «N fijados RESPETADOS» le atribuía una decisión que no tomó. Medido el
         2026-08-20: los 248 bloques con candado los puso EN MASA la migración
         `20260626000000_propagate_families_to_catalog_clean_groups.sql`, cuyo
         `SET level_locked=true` no lleva filtro de nivel y bloquea la columna
         entera. Ninguno lo fijó él: cero.

         Y cuando salen CERO niveles escritos, eso no es un éxito con matices:
         es que no ha pasado nada. Decirlo en verde con la palabra «respetados»
         convertía un no-op en una felicitación. */
      const nivel = (n: number) => `${n} nivel${n !== 1 ? "es" : ""}`;
      if (levels_written === 0 && levels_skipped > 0) {
        toast.warning(
          `No se ha generado ningún nivel: ${nivel(levels_skipped)} están fijados y la bajada los salta. Quítales el candado para que sigan a este nivel.`,
        );
      } else {
        toast.success(
          levels_skipped > 0
            ? `${nivel(levels_written)} generado${levels_written !== 1 ? "s" : ""} · ${nivel(levels_skipped)} sin tocar por estar fijados`
            : `${nivel(levels_written)} generado${levels_written !== 1 ? "s" : ""}`,
        );
      }
      // Refresca la vista de detalle (la escalera / familia leen del catálogo).
      router.refresh();
    } finally {
      setAdapting(false);
      setConfirmingLoss(false);
    }
  }

  /**
   * CTA principal: si hay algo que se perdería, la PRIMERA pulsación no
   * propaga — abre `DeletionConfirmView` con el detalle exacto. Solo una
   * segunda pulsación EXPLÍCITA (dentro de esa vista) dispara `handleAdapt`.
   * Sin pérdida, va directo (cero fricción cuando no hay nada que avisar).
   */
  function handlePrimaryClick() {
    const pending = data?.pending_deletions ?? [];
    if (!confirmingLoss && pending.length > 0) {
      setConfirmingLoss(true);
      return;
    }
    void handleAdapt();
  }

  // base-ui DialogTrigger usa render prop (no asChild); el Button va CON sus
  // children dentro del render, no vacío.
  const trigger = (
    <Button variant="outline" size="sm" className="gap-1.5">
      <Layers className="size-4" aria-hidden="true" />
      Adaptar a todos los niveles
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle className="text-base font-semibold leading-snug">
            Adaptar a todos los niveles
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            {data?.block_name
              ? `Genera los 10 niveles de "${data.block_name}" desde tu versión.`
              : "Genera los 10 niveles de este entreno desde tu versión."}
          </DialogDescription>
        </DialogHeader>

        {status === "loading" ? (
          <div
            className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16"
            aria-live="polite"
          >
            <Loader2 className="size-7 animate-spin text-muted-foreground" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">Cargando niveles…</span>
          </div>
        ) : null}

        {status === "error" ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <AlertCircle className="size-7 text-destructive" aria-hidden="true" />
            <p className="max-w-sm text-sm text-foreground">
              {errorMsg ?? "No se pudo cargar el preview."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Reintentar
            </Button>
          </div>
        ) : null}

        {status === "empty" && data ? (
          <>
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-14 text-center">
              <Layers className="size-7 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                Aún no hay semilla en tu nivel
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Todavía no has creado este entreno a tu nivel{" "}
                <span className="font-mono font-semibold">N{data.anchor_level}</span> de{" "}
                {data.discipline_label || data.discipline_code}. Créalo en la hoja del
                catálogo y vuelve para adaptarlo a todos los niveles.
              </p>
            </div>
            <DialogFooter className="border-t border-border px-6 py-4">
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Cerrar
              </Button>
            </DialogFooter>
          </>
        ) : null}

        {status === "blocked" ? (
          <>
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-14 text-center">
              <SlidersHorizontal
                className="size-7 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                Falta calibrar el escalado de esta familia
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                {blockedMsg ??
                  "Esta familia no tiene una regla de escalado calibrada, así que no se puede propagar."}
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  No se ha tocado ningún nivel
                </span>
                : tus entrenos siguen exactamente como estaban.
              </p>
            </div>
            <DialogFooter className="border-t border-border px-6 py-4">
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Cerrar
              </Button>
              {/* La salida es CALIBRARLA, y se llega desde aquí. Antes esto
                  decía «calíbrala en esta misma ficha» y había que cerrar,
                  buscar el botón de al lado y volver. */}
              {onEditarEscalado ? (
                <Button
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setOpen(false);
                    onEditarEscalado();
                  }}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  Calibrar el escalado
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => void load()}>
                  Volver al preview
                </Button>
              )}
            </DialogFooter>
          </>
        ) : null}

        {status === "ready" && data && confirmingLoss ? (
          <DeletionConfirmView
            deletions={data.pending_deletions}
            anchorLevel={data.anchor_level}
            disciplineLabel={data.discipline_label || data.discipline_code}
            adapting={adapting}
            onCancel={() => setConfirmingLoss(false)}
            onConfirm={handlePrimaryClick}
          />
        ) : null}

        {status === "ready" && data && !confirmingLoss ? (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {/* Banner honesto: en qué nivel del autor ancla la propagación. */}
              <div
                className={cn(
                  "mb-4 flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs",
                  family
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                    : "border-primary/30 bg-primary/5 text-foreground",
                )}
              >
                {family ? (
                  <Check className="mt-px size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Sparkles className="mt-px size-4 shrink-0 text-primary" aria-hidden="true" />
                )}
                <span className="leading-snug">
                  {family ? (
                    <>
                      Adaptado · {family.levels_written} nivel
                      {family.levels_written !== 1 ? "es" : ""} generado
                      {family.levels_written !== 1 ? "s" : ""} desde tu nivel{" "}
                      <span className="font-mono font-semibold">N{data.anchor_level}</span> de{" "}
                      {data.discipline_label || data.discipline_code}
                      {family.levels_skipped > 0 ? (
                        <>
                          {" "}
                          · {family.levels_skipped} nivel
                          {family.levels_skipped !== 1 ? "es" : ""} fijado
                          {family.levels_skipped !== 1 ? "s" : ""} sin tocar
                        </>
                      ) : null}
                      .
                    </>
                  ) : !data.familia_calibrada ? (
                    /* NO PROMETER LO QUE NO SE VA A HACER. Sin regla de escalado
                       `propagateFamily` aborta y no escribe ni un nivel — pasa
                       en 30 de sus 44 familias. Hasta el 2026-08-17 el diálogo
                       enumeraba aquí los nueve niveles que iba a generar, con su
                       notación y un «SIN GENERAR · se generará al adaptar», y el
                       entrenador solo descubría que no pasaba nada DESPUÉS de
                       pulsar. El dato ya se calculaba y se tiraba. */
                    <>
                      Esta familia todavía no tiene dicho{" "}
                      <strong className="font-semibold text-foreground">
                        cuánto cambia el entreno de un nivel al siguiente
                      </strong>
                      , así que adaptar no escribiría nada
                      {onEditarEscalado ? ": calíbralo aquí abajo" : ""}.
                    </>
                  ) : (
                    <>
                      Se anclará en tu nivel{" "}
                      <span className="font-mono font-semibold">N{data.anchor_level}</span> de{" "}
                      {data.discipline_label || data.discipline_code}: tu versión es la semilla
                      y el resto de niveles se generan por encima y por debajo.
                    </>
                  )}
                </span>
              </div>

              {/* Aviso de pérdida — solo cuando hay algo real que perder (si no,
                  cero ruido). El detalle exacto vive en DeletionConfirmView; aquí
                  solo se anticipa para que el paso extra al pulsar no sorprenda. */}
              {!family && data.pending_deletions.length > 0 ? (
                <div className="mb-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                  <AlertTriangle className="mt-px size-4 shrink-0" aria-hidden="true" />
                  <span className="leading-snug">
                    Adaptar ahora borraría{" "}
                    <span className="font-semibold">
                      {data.pending_deletions.length} peldaño
                      {data.pending_deletions.length !== 1 ? "s" : ""}
                    </span>{" "}
                    que no está{data.pending_deletions.length !== 1 ? "n" : ""} en tu
                    semilla. Antes de propagar te enseñamos exactamente cuáles.
                  </span>
                </div>
              ) : null}

              <div className="flex flex-col gap-3">
                {[...data.levels]
                  .sort((a, b) => b.level_n - a.level_n)
                  .map((lvl) => (
                    <LevelPreviewCard key={lvl.level_n} level={lvl} />
                  ))}
              </div>
            </div>

            <DialogFooter className="border-t border-border px-6 py-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={adapting}
              >
                Cerrar
              </Button>
              {/* EL PASO 1, DESDE EL PASO 2. La regla de escalado ya no tiene
                  botón propio en la cabecera: se llega desde aquí, tanto para
                  calibrarla la primera vez como para retocarla después. */}
              {onEditarEscalado ? (
                <Button
                  variant={data.familia_calibrada ? "ghost" : "default"}
                  size="sm"
                  className="gap-1.5"
                  disabled={adapting}
                  onClick={() => {
                    setOpen(false);
                    onEditarEscalado();
                  }}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  {data.familia_calibrada ? "Editar el escalado" : "Calibrar el escalado"}
                </Button>
              ) : null}
              {/* Sin regla calibrada este botón no escribiría nada, así que ni
                  se pinta: el que toca es el de calibrar, justo al lado. */}
              {!data.familia_calibrada && onEditarEscalado ? null : (
              <Button
                size="sm"
                onClick={handlePrimaryClick}
                /* Sin regla calibrada la acción no escribiría nada: el botón se
                   apaga en vez de dejarle pulsar para descubrirlo después. */
                disabled={adapting || !data.familia_calibrada}
                title={
                  data.familia_calibrada
                    ? undefined
                    : "Falta decir cuánto cambia el entreno de un nivel al siguiente."
                }
                className="gap-1.5"
              >
                {adapting ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3.5" aria-hidden="true" />
                )}
                {adapting
                  ? "Adaptando…"
                  : family
                    ? "Re-sincronizar"
                    : "Adaptar a todos los niveles"}
              </Button>
              )}
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Confirmación explícita de pérdida — antes de propagar de verdad             */
/* -------------------------------------------------------------------------- */

/**
 * Se entra aquí SOLO cuando `data.pending_deletions` no está vacío y el coach
 * ya pulsó el CTA una vez. Lista EXACTAMENTE qué se pierde (nivel + notación,
 * agrupado por nivel) — no un "¿seguro?" genérico — y exige una segunda
 * pulsación explícita antes de disparar `handleAdapt` de verdad.
 */
function DeletionConfirmView({
  deletions,
  anchorLevel,
  disciplineLabel,
  adapting,
  onCancel,
  onConfirm,
}: {
  deletions: AdaptPendingDeletion[];
  anchorLevel: number;
  disciplineLabel: string;
  adapting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const byLevel = React.useMemo(() => {
    const m = new Map<number, AdaptPendingDeletion[]>();
    for (const d of deletions) {
      const list = m.get(d.level_n);
      if (list) list.push(d);
      else m.set(d.level_n, [d]);
    }
    return [...m.entries()].sort((a, b) => b[0] - a[0]);
  }, [deletions]);

  const count = deletions.length;

  return (
    <>
      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-foreground">
          <AlertTriangle
            className="mt-px size-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <span className="leading-snug">
            Vas a perder{" "}
            <span className="font-semibold">
              {count} peldaño{count !== 1 ? "s" : ""}
            </span>
            . Al adaptar tu nivel{" "}
            <span className="font-mono font-semibold">N{anchorLevel}</span> de{" "}
            {disciplineLabel} al resto de niveles, estos peldaños NO están en
            tu semilla y se borrarían de sus niveles porque no están fijados.
          </span>
        </div>

        <div className="flex flex-col gap-3">
          {byLevel.map(([levelN, items]) => (
            <div
              key={levelN}
              className="flex flex-col gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3.5"
            >
              <div className="flex items-center gap-2 border-b border-destructive/10 pb-1.5">
                <span className="min-w-[2rem] font-mono text-sm font-semibold text-foreground">
                  N{levelN}
                </span>
                <span className="text-xs text-muted-foreground">
                  se pierde{items.length !== 1 ? "n" : ""} {items.length} peldaño
                  {items.length !== 1 ? "s" : ""}
                </span>
              </div>
              <ol className="flex flex-col gap-1.5">
                {items.map((d) => (
                  <li key={d.variation_index} className="flex items-start gap-2">
                    <span className="mt-0.5 min-w-[1.75rem] text-right font-mono text-xs font-medium text-muted-foreground">
                      P{d.variation_index}
                    </span>
                    <span className="flex-1 whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">
                      {d.text}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>

        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Los peldaños fijados no se tocan. Fíjalos desde la hoja del catálogo
          para conservarlos.
        </p>
      </div>

      <DialogFooter className="border-t border-border px-6 py-4">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={adapting}>
          Cancelar
        </Button>
        <Button
          size="sm"
          variant="destructive"
          onClick={onConfirm}
          disabled={adapting}
          className="gap-1.5"
        >
          {adapting ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-3.5" aria-hidden="true" />
          )}
          {adapting
            ? "Adaptando…"
            : `Sí, perder ${count} peldaño${count !== 1 ? "s" : ""} y adaptar`}
        </Button>
      </DialogFooter>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Tarjeta de nivel (solo lectura)                                             */
/* -------------------------------------------------------------------------- */

function LevelPreviewCard({ level }: { level: AdaptLevelPreview }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 rounded-lg border p-3.5",
        level.is_anchor
          ? "border-primary/40 bg-primary/5"
          : "border-border/50 bg-card/20",
      )}
    >
      <div className="flex items-center justify-between border-b border-border/40 pb-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-[2rem] font-mono text-sm font-semibold text-foreground">
            N{level.level_n}
          </span>
          {level.is_anchor ? (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-primary">
              Tu nivel · semilla
            </span>
          ) : null}
          {level.locked && !level.is_anchor ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <Lock className="size-2.5" aria-hidden="true" />
              Fijado
            </span>
          ) : null}
          {!level.exists ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Sin generar
            </span>
          ) : null}
        </div>
      </div>

      {level.peldanos.length === 0 ? (
        <div className="rounded-md border border-dashed border-border/30 bg-background/5 py-3 text-center text-xs text-muted-foreground">
          {level.exists
            ? "Sin peldaños en este nivel."
            : "Se generará al adaptar a todos los niveles."}
        </div>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {level.peldanos.map((peldano, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-0.5 min-w-[1.75rem] text-right font-mono text-xs font-medium text-muted-foreground">
                P{idx + 1}
              </span>
              <span className="flex-1 whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">
                {peldano}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
