"use client";

/**
 * CellLevelsScreen — la ESCALERA de una coordenada, en pantalla propia.
 *
 * Es el segundo piso del catálogo: mapa (zona × objetivo) → esta pantalla (los
 * 10 niveles de una coordenada) → bloque (un nivel, con su editor completo).
 *
 * Aquí los 10 niveles son FILAS, no columnas. Es el mismo dato que la hoja
 * vieja apretaba en 10 columnas de 90px, pero en vertical el ancho es gratis:
 * cada nivel puede enseñar su progresión entera a tamaño legible en vez de
 * `1500m / 1 peldaño / sin progresión / auto` a 10px.
 *
 * Y aquí es donde vive el selector de los tres modos de progresión: como barra
 * global de la hoja no significaba nada; aquí responde a una pregunta concreta
 * — cuánto quiero ver de ESTA escalera.
 */

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowLeft,
  CornerDownLeft,
  ExternalLink,
  LayoutGrid,
  Lock,
  MessagesSquare,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NotationInput } from "@/components/library/notation-input";
import type { NotationDisciplineCode } from "@/components/library/notation-input";
import { CellMatrixPanel } from "@/components/library/cell-matrix-panel";
import {
  upsertCatalogCell,
  upsertCatalogCellsBatch,
  clearCatalogCell,
} from "@/app/(app)/library/catalog-cell-actions";
// GUARDAR NO DESTRUYE: enseña cuánto se perdería y reintenta solo si él acepta.
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";
import { cn } from "@/lib/utils";
import {
  LadderPreview,
  LADDER_VIEW_LABELS,
  type LadderViewMode,
} from "@/components/library/ladder-preview";
import { LadderCurve } from "@/components/library/ladder-curve";
import { useLadderMode, LADDER_MODES } from "@/components/library/use-ladder-mode";
import { LADDER_HEALTH_TOKENS } from "@/components/library/ladder-health-tokens";
import { summarizeLadder } from "@/lib/library/ladder-summary";
import { buildLadderBars } from "@/lib/library/ladder-bars";
import {
  ETIQUETA_HUECO,
  EXPLICACION_HUECO,
  esHuecoSinRellenar,
} from "@/lib/library/hueco-sin-rellenar";
import { cellVolumeLabel } from "@/lib/library/catalog-volume";
import { SCAFFOLD_LEVELS, type ScaffoldObjective } from "@/lib/library/catalog-scaffold";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { LadderDisc } from "@/lib/library/types";

const DISC_LABELS: Record<LadderDisc, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

const DISC_TO_NOTATION: Record<LadderDisc, NotationDisciplineCode> = {
  natacion: "natacion",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

interface CellLevelsScreenProps {
  disc: LadderDisc;
  zone: ZoneCode;
  objective: ScaffoldObjective;
  /** Las filas de ESTA coordenada, como mucho 10 (una por nivel). */
  rows: CatalogSheetRow[];
  /** Nombre de la pieza, ya resuelto desde el canónico. */
  name: string | null;
}

export function CellLevelsScreen({
  disc,
  zone,
  objective,
  rows,
  name,
}: CellLevelsScreenProps) {
  const [mode, setMode] = useLadderMode();

  const byLevel = React.useMemo(() => {
    const m = new Map<number, CatalogSheetRow>();
    for (const row of rows) m.set(row.level_n, row);
    return m;
  }, [rows]);

  const filledCount = byLevel.size;
  const backHref = `/library?type=block&disc=${disc}`;

  /* ---- Edición: crear, editar, vaciar y rellenar hacia abajo -------------
     Vivía sólo en la hoja de 400 celdas, y por eso la hoja no se podía
     retirar. El flujo rápido que la hacía buena (Enter guarda y baja al
     siguiente nivel) se conserva tal cual. */
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [editing, setEditing] = React.useState<number | null>(null);
  const [draft, setDraft] = React.useState("");
  const [pending, startTransition] = React.useTransition();

  /* ---- La MATRIZ de un nivel ---------------------------------------------
     La celda no es una lista de peldaños: es una rejilla (continuidad ×
     volumen). El motor que la construye existía desde hacía días y solo se
     podía ejecutar con `npx tsx scripts/eval/…`; esto es la puerta desde la
     interfaz. Abre uno cada vez: dos rejillas a la vez no se comparan, se
     estorban. */
  const [matrizAbierta, setMatrizAbierta] = React.useState<number | null>(null);

  const coordOf = React.useCallback(
    (n: number) => ({
      discipline_code: disc,
      zone_code: zone,
      objective_code: objective.code,
      level_n: n,
    }),
    [disc, zone, objective.code],
  );

  /** El texto editable de un nivel es el de su peldaño base. */
  const textOf = React.useCallback(
    (n: number) => {
      const row = byLevel.get(n);
      return row?.peldanos?.[0]?.text ?? row?.description ?? "";
    },
    [byLevel],
  );

  const startEdit = React.useCallback(
    (n: number) => {
      setDraft(textOf(n));
      setEditing(n);
    },
    [textOf],
  );

  const cancelEdit = React.useCallback(() => {
    setEditing(null);
    setDraft("");
  }, []);

  /* ---- Hablar de un peldaño con el copiloto -------------------------------
     Mismo mecanismo que `catalog-sheet.tsx::talkAbout` (`?about=<workoutId>`,
     resuelto en servidor: texto + coordenada + dureza, ver
     `copilot-about-actions.ts`), pero disponible POR PELDAÑO en vez de solo
     para celdas de un único peldaño — aquí el nivel es una fila con espacio de
     sobra, así que no hace falta esa limitación. */
  const talkAbout = React.useCallback(
    (workoutId: number) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("about", String(workoutId));
      params.delete("improve");
      const base = pathname ?? "/library";
      router.push(`${base}?${params.toString()}`, { scroll: false });
      cancelEdit();
    },
    [router, pathname, searchParams, cancelEdit],
  );

  /** Cuenta la propagación de familia cuando se guarda el canónico. */
  function toastSave(n: number, family?: { levels_written: number; levels_skipped: number }) {
    if (!family) {
      toast.success(`N${n} guardado`);
      return;
    }
    toast.success(
      family.levels_skipped > 0
        ? `N${n} guardado · ${family.levels_written} niveles propagados, ${family.levels_skipped} bloqueados a mano`
        : `N${n} guardado · ${family.levels_written} niveles propagados`,
    );
  }

  function save(n: number, advance: boolean) {
    const text = draft.trim();
    if (!text) {
      toast.error("Escribe el contenido del nivel.");
      return;
    }
    startTransition(async () => {
      const res = await guardarAunquePierda((confirmar_perdida) =>
        upsertCatalogCell({ ...coordOf(n), text, confirmar_perdida }),
      );
      if (!res) return; // el entrenador ha dicho que no quiere perderlo
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toastSave(n, res.data?.family);
      router.refresh();
      // Enter guarda y BAJA: el flujo de tecleado rápido de la hoja.
      if (advance && n < SCAFFOLD_LEVELS.length) startEdit(n + 1);
      else cancelEdit();
    });
  }

  function clear(n: number) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`¿Vaciar N${n}? Se borra el entreno de ese nivel.`)
    ) {
      return;
    }
    startTransition(async () => {
      const res = await clearCatalogCell(coordOf(n));
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`N${n} vaciado`);
      router.refresh();
      cancelEdit();
    });
  }

  /** Aplica el texto del borrador a este nivel y a TODOS los de debajo. */
  function fillDown(n: number) {
    const text = draft.trim();
    if (!text) {
      toast.error("Escribe el contenido antes de rellenar.");
      return;
    }
    const cells: Array<{
      zone_code: string;
      objective_code: string;
      level_n: number;
      text: string;
    }> = [];
    for (let l = n; l >= 1; l--) {
      cells.push({
        zone_code: zone as string,
        objective_code: objective.code,
        level_n: l,
        text,
      });
    }
    startTransition(async () => {
      const res = await upsertCatalogCellsBatch({
        discipline_code: disc,
        cells,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Rellenados N${n} → N1 (${cells.length} niveles)`);
      // GUARDAR NO DESTRUYE: el lote omite las celdas que perderían contenido
      // en vez de abortar; aquí se dice cuáles y cuánto.
      if (res.data?.aviso) toast.warning(res.data.aviso, { duration: 12000 });
      router.refresh();
      cancelEdit();
    });
  }

  /**
   * El veredicto de salud se dice UNA vez, aquí. Repetirlo en rojo en las diez
   * filas no informa de nada: si todas son iguales, el color deja de señalar y
   * solo grita. En la fila queda lo que DIFERENCIA a ese nivel.
   */
  const planos = React.useMemo(
    () => rows.filter((r) => summarizeLadder(r.peldanos).isDegenerate).length,
    [rows],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Cabecera --------------------------------------------------------- */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Catálogo de {DISC_LABELS[disc]}
          </Link>

          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <ZoneBadge code={zone} />
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {objective.name}
            </h1>
          </div>

          <p className="mt-1 text-sm text-muted-foreground">
            {name ? (
              <span className="font-medium text-foreground">{name}</span>
            ) : (
              <span className="italic">Sin nombre</span>
            )}
            <span className="mx-2 text-muted-foreground">·</span>
            <span className="tabular-nums">{filledCount}/10</span> niveles con
            contenido
            {planos > 0 ? (
              <>
                <span className="mx-2 text-muted-foreground">·</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-xs",
                    LADDER_HEALTH_TOKENS.plana.cell,
                  )}
                  title="Un solo peldaño, o varios con el mismo texto: no hay con qué variar el entreno."
                >
                  {planos === filledCount
                    ? "ningún nivel tiene variantes"
                    : `${planos} niveles sin variantes`}
                </span>
              </>
            ) : null}
          </p>
        </div>

        <ModeSwitcher mode={mode} onChange={setMode} />
      </div>

      {/* Los 10 niveles --------------------------------------------------- */}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border">
        <ul className="divide-y">
          {SCAFFOLD_LEVELS.map((n) => (
            <LevelRow
              key={n}
              n={n}
              zona={zone}
              row={byLevel.get(n) ?? null}
              mode={mode}
              disc={disc}
              isEditing={editing === n}
              draft={draft}
              pending={pending}
              onDraftChange={setDraft}
              onStartEdit={() => startEdit(n)}
              onCancel={cancelEdit}
              onSave={(advance) => save(n, advance)}
              onClear={() => clear(n)}
              onFillDown={() => fillDown(n)}
              onTalkAbout={talkAbout}
              matrizAbierta={matrizAbierta === n}
              onToggleMatriz={() => setMatrizAbierta((prev) => (prev === n ? null : n))}
            />
          ))}
        </ul>
      </div>

      {/* Decía «N10 es el peldaño canónico … la familia propaga hacia abajo».
          Tres palabras de dentro del programa en una frase de catorce. */}
      <p className="text-xs text-muted-foreground">
        N10 es el nivel de referencia: al guardarlo, los de debajo se copian de
        él, salvo los que hayas escrito tú a mano.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Los tres modos — aquí sí significan algo                                    */
/* -------------------------------------------------------------------------- */

function ModeSwitcher({
  mode,
  onChange,
}: {
  mode: LadderViewMode;
  onChange: (next: LadderViewMode) => void;
}) {
  return (
    <div className="shrink-0">
      {/* La app le habla de TÚ: «enseño» ponía a la pantalla a hablar de sí misma. */}
      <p className="mb-1 text-xs text-muted-foreground">Cuánto ves de cada nivel</p>
      <div
        role="radiogroup"
        aria-label="Detalle de la progresión"
        className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {LADDER_MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => onChange(m)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              mode === m
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {LADDER_VIEW_LABELS[m]}
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Un nivel                                                                    */
/* -------------------------------------------------------------------------- */

interface LevelRowProps {
  n: number;
  row: CatalogSheetRow | null;
  /** Zona de la celda: hace falta para reconocer los huecos de la siembra. */
  zona: string;
  mode: LadderViewMode;
  disc: LadderDisc;
  isEditing: boolean;
  draft: string;
  pending: boolean;
  onDraftChange: (text: string) => void;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: (advance: boolean) => void;
  onClear: () => void;
  onFillDown: () => void;
  /** Lleva UN peldaño concreto (workouts.id) a la conversación del copiloto. */
  onTalkAbout: (workoutId: number) => void;
  /** ¿Está desplegada la matriz (continuidad × volumen) de este nivel? */
  matrizAbierta: boolean;
  onToggleMatriz: () => void;
}

function LevelRow(props: LevelRowProps) {
  const { n, row, mode, isEditing } = props;

  if (isEditing) return <LevelEditor {...props} />;

  if (!row) {
    return (
      <li className="flex items-center gap-4 px-4 py-3">
        <LevelBadge n={n} size="sm" className="shrink-0 opacity-40" />
        <span className="text-sm text-muted-foreground">Vacío</span>
        <button
          type="button"
          onClick={props.onStartEdit}
          className="ml-auto inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="size-3.5" aria-hidden />
          Crear N{n}
        </button>
      </li>
    );
  }

  const summary = summarizeLadder(row.peldanos);
  const semantics = row.progression_semantics ?? null;
  const esHueco =
    summary.count <= 1 &&
    esHuecoSinRellenar((row.peldanos[0]?.text ?? "").trim(), row.zone_volume_meters, props.zona);
  const steps = row.peldanos
    .map((p) => (p.text ?? "").trim())
    .filter((t) => t.length > 0);
  const bars =
    row.peldanos.length > 0
      ? buildLadderBars(
          row.peldanos.map((p) => ({
            idx: p.idx,
            text: p.text,
            hardness: p.hardness,
            zoneAmount: p.zone_amount ?? null,
          })),
          semantics,
        )
      : null;
  const colgadas = row.colgadas?.length ?? 0;
  /** La semilla de la matriz: el peldaño base de este nivel. */
  const semillaId = row.peldanos[0]?.id ?? null;

  return (
    <li className="px-4 py-3 transition-colors hover:bg-muted/30">
      <div className="flex gap-4">
      <div className="flex w-24 shrink-0 flex-col items-start gap-1">
        <LevelBadge n={n} size="sm" />
        <span className="text-sm font-medium tabular-nums text-foreground">
          {cellVolumeLabel(row)}
        </span>
      </div>

      {/* El contenido manda: el texto del entreno primero y pegado a la
          izquierda. `LadderPreview` centra su contenido en modo compacto, que
          con una escalera de un solo peldaño dejaba el texto flotando en mitad
          de la fila; con un peldaño no hay progresión que resumir, así que se
          pinta el texto tal cual. */}
      <div className="min-w-0 flex-1 space-y-1">
        {/* EL HUECO NO SE DISFRAZA DE ENTRENO (2026-08-17). `1900m continuo Z4`
            se lee como una prescripción y es el volumen del nivel escrito por
            la siembra: él lo confirmó — «son huecos que le faltan al entrenador
            por rellenar». Se sigue enseñando el texto, porque dice cuánto toca,
            pero apagado y con la etiqueta delante para que no cuente como
            contenido. */}
        {esHueco ? (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium leading-tight text-muted-foreground"
              title={EXPLICACION_HUECO}
            >
              {ETIQUETA_HUECO}
            </span>
            <p className="truncate font-mono text-sm text-muted-foreground">
              {steps[0]}
            </p>
          </div>
        ) : mode === "off" || summary.count <= 1 ? (
          <p className="truncate font-mono text-sm text-foreground">
            {steps[0] ?? "—"}
          </p>
        ) : (
          <div className="[&>div]:items-start">
            <LadderPreview
              summary={summary}
              mode={mode}
              steps={steps}
              bars={bars}
              semantics={semantics}
            />
          </div>
        )}

        {/* Solo lo que DIFERENCIA a este nivel del resto. */}
        {summary.count > 1 || colgadas > 0 || row.level_locked ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {summary.count > 1 ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {summary.count} peldaños
              </span>
            ) : null}
            {colgadas > 0 ? (
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs leading-tight text-muted-foreground">
                {colgadas} alternativas
              </span>
            ) : null}
            {row.level_locked ? (
              <span
                title="Editado a mano: la propagación desde N10 no lo pisa."
                className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs leading-tight text-muted-foreground"
              >
                <Lock className="size-3" aria-hidden />
                bloqueado
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex w-44 shrink-0 flex-col items-end gap-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={props.onStartEdit}
            className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Pencil className="size-3" aria-hidden />
            Editar
          </button>
          <Link
            href={`/library/blocks/${row.id}`}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            title="Ficha completa del bloque: peldaños, progresión y estructura"
          >
            Ficha
            <ExternalLink className="size-3" aria-hidden />
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <TalkAboutControl peldanos={row.peldanos} onTalkAbout={props.onTalkAbout} />
          {semillaId !== null ? (
            <button
              type="button"
              onClick={props.onToggleMatriz}
              aria-expanded={props.matrizAbierta}
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                props.matrizAbierta
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
              title="La celda es una MATRIZ: filas hacia el esfuerzo más continuo, columnas subiendo la dosis. Solo lectura."
            >
              <LayoutGrid className="size-3" aria-hidden />
              Matriz
            </button>
          ) : null}
        </div>
        {row.peldanos.length > 1 ? (
          <div className="w-full">
            <LadderCurve rungs={row.peldanos} />
          </div>
        ) : null}
      </div>
      </div>

      {props.matrizAbierta && semillaId !== null ? (
        <div className="mt-3">
          <CellMatrixPanel workoutId={semillaId} />
        </div>
      ) : null}
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* Hablar de este entreno — por peldaño                                       */
/* -------------------------------------------------------------------------- */

/**
 * Con un único peldaño es un botón directo. Con varios (el caso que la hoja
 * vieja no cubría — ver `catalog-sheet.tsx::talkAbout`), un desplegable para
 * elegir CUÁL: "hablar de este entreno" tiene que apuntar a un `workouts.id`
 * concreto, no a la fila entera.
 */
function TalkAboutControl({
  peldanos,
  onTalkAbout,
}: {
  peldanos: CatalogSheetRow["peldanos"];
  onTalkAbout: (workoutId: number) => void;
}) {
  if (peldanos.length === 0) return null;

  const triggerClass =
    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  if (peldanos.length === 1) {
    const p = peldanos[0]!;
    return (
      <button
        type="button"
        onClick={() => onTalkAbout(p.id)}
        className={triggerClass}
        title="Abrir el copiloto con este entreno como contexto"
      >
        <MessagesSquare className="size-3" aria-hidden />
        Hablar
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={triggerClass}
            title="Hablar de un peldaño concreto con el copiloto"
          >
            <MessagesSquare className="size-3" aria-hidden />
            Hablar
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-64">
        {peldanos.map((p) => (
          <DropdownMenuItem key={p.id} onClick={() => onTalkAbout(p.id)}>
            <span className="mr-1.5 shrink-0 font-mono text-xs text-muted-foreground">
              P{p.idx}
            </span>
            <span className="truncate font-mono text-xs">{p.text || "—"}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* -------------------------------------------------------------------------- */
/* Editor de un nivel — lo que antes obligaba a volver a la hoja               */
/* -------------------------------------------------------------------------- */

function LevelEditor({
  n,
  row,
  disc,
  draft,
  pending,
  onDraftChange,
  onCancel,
  onSave,
  onClear,
  onFillDown,
}: LevelRowProps) {
  const esCanonico = n === SCAFFOLD_LEVELS.length;

  return (
    <li className="bg-muted/40 px-4 py-3">
      <div className="flex items-center gap-3">
        <LevelBadge n={n} size="sm" />
        <span className="text-sm font-medium text-foreground">
          {row ? `Editando N${n}` : `Creando N${n}`}
        </span>
        {esCanonico ? (
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs leading-tight text-muted-foreground">
            canónico · al guardar propaga hacia abajo
          </span>
        ) : null}
      </div>

      {/* Enter guarda y baja; Shift+Enter escribe un salto de línea; Esc sale.
          Es el flujo de tecleado rápido de la hoja, que era su mejor virtud. */}
      <div
        className="mt-2"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSave(true);
          }
        }}
      >
        <NotationInput
          value={draft}
          onChange={onDraftChange}
          disciplineCode={DISC_TO_NOTATION[disc]}
          rows={3}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => onSave(false)} disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
        {/* En N1 no hay nada debajo: el botón decía «Rellenar N1 → N1» y
            rellenaba el nivel sobre sí mismo. Mismo guardarraíl que la hoja
            del catálogo (`catalog-sheet.tsx`, `coord.level > 1`). */}
        {n > 1 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onFillDown}
            disabled={pending}
            title={`Escribe este texto en N${n} y en todos los niveles por debajo`}
          >
            <ArrowDownToLine className="size-3.5" aria-hidden />
            Rellenar N{n} → N1
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        {row ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onClear}
            disabled={pending}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Vaciar
          </Button>
        ) : null}
        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
          <CornerDownLeft className="size-3" aria-hidden />
          Enter guarda y baja
        </span>
      </div>
    </li>
  );
}
