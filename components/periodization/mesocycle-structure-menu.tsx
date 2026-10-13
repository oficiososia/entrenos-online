"use client";

/**
 * mesocycle-structure-menu.tsx — Edición ESTRUCTURAL de mesociclos desde la
 * barra de la vista Gantt de /periodization/[id] (hueco #3 de docs/specs/
 * autoria-directa-entrenador/review-3-en-vivo-y-mcp.md §3): menú "⋯" por
 * bloque con Insertar después / Subir / Bajar / Eliminar, y un botón discreto
 * "Añadir bloque" al final de la barra. Nada de wizard: un diálogo mínimo
 * (fase + semanas + modo opcional) y un AlertDialog de borrado que cuenta la
 * VERDAD (conteos reales vía fetchMesocycleDeleteImpact, con su incertidumbre
 * si no se pudo verificar — filosofía fail-closed de 2ccf70d).
 *
 * VOCABULARIO (2026-08-29): en pantalla se dice SIEMPRE «bloque», que es la
 * palabra del entrenador para un mesociclo, y el código sigue diciendo
 * `mesocycle` (es el nombre de la tabla). El diálogo se titulaba «Añadir
 * mesociclo» y su propio botón de confirmar decía «Añadir bloque»: la misma
 * acción con dos nombres a diez centímetros de distancia. Manda «bloque»,
 * que es lo que dicen ya las otras 18 cadenas visibles de este fichero.
 *
 * Patrón visual: sigue a MesocycleBar (controles diminutos dentro de la
 * barra); patrón de mutación: action → toast → router.refresh() SIEMPRE (bug
 * conocido del repo: action OK pero vista sin refrescar).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  MoreVertical,
  Plus,
  Trash2,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";
import { BLOCK_MODE_LABELS, BLOCK_MODES, type BlockMode } from "@/lib/periodization/block-modes";
import {
  MAX_INSERT_WEEKS,
  type MesocycleDeleteImpact,
} from "@/lib/periodization/mesocycle-structure";
import {
  deleteMesocycleStructural,
  fetchMesocycleDeleteImpact,
  insertMesocycleAfter,
  swapMesocycleOrder,
} from "@/app/(app)/periodization/mesocycle-structure-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/* -------------------------------------------------------------------------- */
/* Diálogo de inserción (compartido por el menú "⋯" y "Añadir bloque")        */
/* -------------------------------------------------------------------------- */

interface InsertMesocycleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  periodizationId: string;
  /** `null` = añadir al FINAL del plan. */
  afterMesocycleId: string | null;
  /** Texto de contexto ("después de Base", "al final del plan"). */
  contextLabel: string;
  phases: TrainingPhaseRow[];
}

function InsertMesocycleDialog({
  open,
  onOpenChange,
  periodizationId,
  afterMesocycleId,
  contextLabel,
  phases,
}: InsertMesocycleDialogProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [phaseId, setPhaseId] = React.useState<string>(() => String(phases[0]?.id ?? ""));
  const [weeksDraft, setWeeksDraft] = React.useState("4");
  const [mode, setMode] = React.useState<string>("none");

  function handleOpenChange(next: boolean) {
    if (pending) return;
    if (!next) {
      // Al cerrar se resetea el borrador — la próxima apertura parte limpia.
      setPhaseId(String(phases[0]?.id ?? ""));
      setWeeksDraft("4");
      setMode("none");
    }
    onOpenChange(next);
  }

  function submit() {
    const weeks = Number(weeksDraft.trim());
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_INSERT_WEEKS) {
      toast.error(`Número de semanas no válido (1-${MAX_INSERT_WEEKS}).`);
      return;
    }
    const phase = Number(phaseId);
    if (!Number.isFinite(phase) || phase <= 0) {
      toast.error("Elige una fase para el bloque.");
      return;
    }
    startTransition(async () => {
      const res = await insertMesocycleAfter({
        periodization_id: periodizationId,
        after_mesocycle_id: afterMesocycleId,
        phase_id: phase,
        weeks,
        coach_block_mode: mode === "none" ? null : (mode as BlockMode),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Bloque añadido (${weeks} ${weeks === 1 ? "semana" : "semanas"}).`);
      handleOpenChange(false);
      router.refresh();
    });
  }

  const selectedPhase = phases.find((p) => String(p.id) === phaseId) ?? null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Añadir bloque</DialogTitle>
          <DialogDescription>
            Se insertará {contextLabel}. Los bloques posteriores se desplazan las semanas del
            bloque nuevo (sus sesiones planificadas viajan con ellos).
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ms-phase">Fase</Label>
            <Select value={phaseId} onValueChange={(v) => setPhaseId((v as string) ?? "")}>
              <SelectTrigger id="ms-phase" className="w-full">
                <SelectValue placeholder="Elige una fase">
                  {selectedPhase ? selectedPhase.name : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {phases.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ms-weeks">Semanas</Label>
            <Input
              id="ms-weeks"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_INSERT_WEEKS}
              step={1}
              value={weeksDraft}
              onChange={(e) => setWeeksDraft(e.target.value)}
              disabled={pending}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ms-mode">Modo de bloque (opcional)</Label>
            <Select value={mode} onValueChange={(v) => setMode((v as string) ?? "none")}>
              <SelectTrigger id="ms-mode" className="w-full">
                <SelectValue placeholder="Sin modo">
                  {mode === "none" ? "Sin modo" : BLOCK_MODE_LABELS[mode as BlockMode]}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin modo (hereda los diales del plan)</SelectItem>
                {BLOCK_MODES.map((m) => (
                  <SelectItem key={m} value={m}>
                    {BLOCK_MODE_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}
            Añadir bloque
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* AlertDialog de borrado — la confirmación cuenta la verdad                  */
/* -------------------------------------------------------------------------- */

interface DeleteMesocycleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mesocycleId: string;
  phaseName: string;
  /**
   * Impacto REAL cargado por quien ABRE el diálogo (evento de click en el
   * menú, no un effect — regla react-hooks/set-state-in-effect del repo).
   * `null` mientras carga; `impactFailed` cuando la lectura falló (fail-closed:
   * no se afirma "0", se dice que no se ha podido verificar).
   */
  impact: MesocycleDeleteImpact | null;
  impactFailed: boolean;
}

function DeleteMesocycleDialog({
  open,
  onOpenChange,
  mesocycleId,
  phaseName,
  impact,
  impactFailed,
}: DeleteMesocycleDialogProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function confirmDelete() {
    startTransition(async () => {
      const res = await deleteMesocycleStructural({ mesocycle_id: mesocycleId });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const gapNote = res.data?.gapNote ?? null;
      if (res.data?.closedGap) {
        toast.success("Bloque eliminado. Los bloques posteriores se han adelantado para cerrar el hueco.");
      } else if (gapNote) {
        toast.success(`Bloque eliminado. ${gapNote}`);
      } else {
        toast.success("Bloque eliminado.");
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  const loading = open && impact === null && !impactFailed;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar el bloque {phaseName}?</AlertDialogTitle>
          {/* Solo <span>/<strong> dentro: la descripción es un <p> por defecto. */}
          <AlertDialogDescription>
            {loading ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                Contando lo que se lleva por delante…
              </span>
            ) : (
              <span className="flex flex-col gap-1.5 text-left">
                {impactFailed || impact?.countsUncertain ? (
                  <span>
                    No se ha podido verificar todo el contenido del bloque — da por hecho que sus
                    semanas y sesiones se perderán.
                  </span>
                ) : null}
                {impact ? (
                  <span>
                    Se eliminar{impact.microcycleCount === 1 ? "á" : "án"}{" "}
                    <strong>
                      {impact.microcycleCount} {impact.microcycleCount === 1 ? "semana" : "semanas"}
                    </strong>{" "}
                    y{" "}
                    <strong>
                      {impact.assignmentCount}{" "}
                      {impact.assignmentCount === 1 ? "sesión asignada" : "sesiones asignadas"}
                    </strong>
                    {impact.countsUncertain ? " (como mínimo)" : ""}.
                  </span>
                ) : null}
                {impact && impact.historyCount > 0 ? (
                  <span className="font-medium text-destructive">
                    Ojo: {impact.historyCount}{" "}
                    {impact.historyCount === 1 ? "de ellas es" : "de ellas son"} historial real del
                    atleta (completadas o saltadas).
                  </span>
                ) : null}
                {impact && impact.tail.count > 0 ? (
                  impact.tail.willCloseGap ? (
                    <span>
                      Los {impact.tail.count}{" "}
                      {impact.tail.count === 1 ? "bloque posterior se adelantará" : "bloques posteriores se adelantarán"}{" "}
                      {impact.tail.weeksMoved}{" "}
                      {impact.tail.weeksMoved === 1 ? "semana" : "semanas"} para cerrar el hueco.
                    </span>
                  ) : impact.tail.note ? (
                    <span>{impact.tail.note}</span>
                  ) : null
                ) : null}
                <span>Esta acción no se puede deshacer.</span>
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirmDelete}
            disabled={pending || loading}
          >
            {pending ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 aria-hidden="true" />
            )}
            Eliminar bloque
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Menú "⋯" por mesociclo                                                     */
/* -------------------------------------------------------------------------- */

export interface MesocycleStructureMenuProps {
  periodizationId: string;
  mesocycleId: string;
  phaseName: string;
  /** Posición VISUAL (por fechas) — deshabilita Subir/Bajar en los bordes. */
  isFirst: boolean;
  isLast: boolean;
  phases: TrainingPhaseRow[];
}

export function MesocycleStructureMenu({
  periodizationId,
  mesocycleId,
  phaseName,
  isFirst,
  isLast,
  phases,
}: MesocycleStructureMenuProps) {
  const router = useRouter();
  const [movePending, startMove] = React.useTransition();
  const [insertOpen, setInsertOpen] = React.useState(false);

  // Borrado: el impacto se carga EN EL EVENTO de abrir (no en un effect) y el
  // ref de petición descarta respuestas obsoletas si se cierra/reabre rápido.
  const [deleteState, setDeleteState] = React.useState<{
    open: boolean;
    impact: MesocycleDeleteImpact | null;
    failed: boolean;
  }>({ open: false, impact: null, failed: false });
  const deleteReqRef = React.useRef(0);

  function openDeleteDialog() {
    const req = ++deleteReqRef.current;
    setDeleteState({ open: true, impact: null, failed: false });
    void fetchMesocycleDeleteImpact(mesocycleId).then((res) => {
      if (deleteReqRef.current !== req) return; // respuesta obsoleta
      setDeleteState((curr) => {
        if (!curr.open) return curr; // se cerró mientras cargaba
        return res.ok && res.data
          ? { ...curr, impact: res.data }
          : { ...curr, failed: true };
      });
    });
  }

  function setDeleteOpen(open: boolean) {
    if (open) {
      openDeleteDialog();
      return;
    }
    deleteReqRef.current++;
    setDeleteState({ open: false, impact: null, failed: false });
  }

  function swap(direction: "up" | "down") {
    startMove(async () => {
      const res = await swapMesocycleOrder({ mesocycle_id: mesocycleId, direction });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(direction === "up" ? "Bloque adelantado." : "Bloque retrasado.");
      router.refresh();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              title={`Estructura del bloque ${phaseName} — insertar, mover o eliminar`}
              aria-label={`Estructura del bloque ${phaseName}`}
              className={cn(
                "shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground touch-target",
                movePending && "pointer-events-none opacity-50",
              )}
            />
          }
        >
          {movePending ? (
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <MoreVertical className="size-3" aria-hidden="true" />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={() => setInsertOpen(true)}>
            <Plus aria-hidden="true" />
            Insertar bloque después
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isFirst || movePending} onClick={() => swap("up")}>
            <ArrowUp aria-hidden="true" />
            Adelantar (intercambiar con el anterior)
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isLast || movePending} onClick={() => swap("down")}>
            <ArrowDown aria-hidden="true" />
            Retrasar (intercambiar con el siguiente)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 aria-hidden="true" />
            Eliminar bloque…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <InsertMesocycleDialog
        open={insertOpen}
        onOpenChange={setInsertOpen}
        periodizationId={periodizationId}
        afterMesocycleId={mesocycleId}
        contextLabel={`después del bloque ${phaseName}`}
        phases={phases}
      />

      <DeleteMesocycleDialog
        open={deleteState.open}
        onOpenChange={setDeleteOpen}
        mesocycleId={mesocycleId}
        phaseName={phaseName}
        impact={deleteState.impact}
        impactFailed={deleteState.failed}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Botón "Añadir bloque" al final de la barra                                 */
/* -------------------------------------------------------------------------- */

export interface AddMesocycleButtonProps {
  periodizationId: string;
  phases: TrainingPhaseRow[];
}

export function AddMesocycleButton({ periodizationId, phases }: AddMesocycleButtonProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Añadir un bloque al final del plan"
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground transition-colors touch-target hover:bg-muted hover:text-foreground"
      >
        <Plus className="size-3" aria-hidden="true" />
        Añadir bloque
      </button>
      <InsertMesocycleDialog
        open={open}
        onOpenChange={setOpen}
        periodizationId={periodizationId}
        afterMesocycleId={null}
        contextLabel="al final del plan"
        phases={phases}
      />
    </>
  );
}
