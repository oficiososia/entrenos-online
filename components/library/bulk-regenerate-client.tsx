"use client"

/**
 * Bulk-regenerate UI para `workout_blocks` con `structure IS NULL`.
 *
 * Flujo por bloque:
 *   pending → proposing → proposed → (accepted | rejected | error)
 *
 * Llama a:
 *   - POST /api/ai/regenerate-block-structure → propone structure (no persiste)
 *   - acceptStructure() server action → persiste structure en DB
 *   - rejectProposal() server action → no-op (limpia estado local)
 *
 * Concurrencia bulk: max 3 propuestas simultáneas (configurable en MAX_CONCURRENT).
 * No saturamos la IA y mantenemos la UI responsiva.
 */

import * as React from "react"
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  Sparkles,
  Check,
  X,
  RefreshCw,
  CircleCheck,
  CircleX,
} from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge"
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge"
import { LevelBadge } from "@/components/domain/level-badge"

import type { EmptyBlockRow } from "@/lib/library/fetch-empty-blocks"
import {
  acceptStructure,
  rejectProposal,
} from "@/app/(app)/library/admin/regenerate/actions"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

const MAX_CONCURRENT = 3

type BlockStatus =
  | "pending"
  | "proposing"
  | "proposed"
  | "accepting"
  | "accepted"
  | "rejected"
  | "error"

interface ProposalPayload {
  proposed_structure: { version: 1; steps: unknown[] }
  rationale: string
  examples_used: number
  primary_metric: "distance_m" | "duration_s"
}

interface BlockState {
  status: BlockStatus
  proposal?: ProposalPayload
  errorMessage?: string
}

interface BulkRegenerateClientProps {
  blocks: EmptyBlockRow[]
}

/* -------------------------------------------------------------------------- */
/* Helpers de presentación                                                     */
/* -------------------------------------------------------------------------- */

const KNOWN_DISCIPLINES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
])
const KNOWN_ZONES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
])

function isDiscipline(s: string): s is DisciplineCode {
  return KNOWN_DISCIPLINES.has(s as DisciplineCode)
}
function isZone(s: string): s is ZoneCode {
  return KNOWN_ZONES.has(s as ZoneCode)
}

interface GroupKey {
  discipline: string
  zone: string
}

interface Group {
  key: string
  discipline: string
  zone: string
  blocks: EmptyBlockRow[]
}

function groupByDisciplineZone(rows: EmptyBlockRow[]): Group[] {
  const map = new Map<string, Group>()
  for (const r of rows) {
    const key = `${r.discipline_code}__${r.zone_code}`
    let g = map.get(key)
    if (!g) {
      g = {
        key,
        discipline: r.discipline_code,
        zone: r.zone_code,
        blocks: [],
      }
      map.set(key, g)
    }
    g.blocks.push(r)
  }
  return [...map.values()]
}

/* -------------------------------------------------------------------------- */
/* Componente principal                                                        */
/* -------------------------------------------------------------------------- */

export function BulkRegenerateClient({ blocks }: BulkRegenerateClientProps) {
  // Estado: Map block_id → BlockState. Usamos React state con una versión
  // ref-based para mutaciones imperativas durante el loop de concurrencia.
  const [states, setStates] = React.useState<Map<number, BlockState>>(() => {
    const m = new Map<number, BlockState>()
    for (const b of blocks) m.set(b.block_id, { status: "pending" })
    return m
  })
  // Espejo ref de `states` para lecturas imperativas en handlers (acceptOne,
  // runBulk) sin recrear callbacks. Se sincroniza en un efecto (no durante el
  // render) para no escribir refs de forma impura (P2 / react-hooks/refs).
  const statesRef = React.useRef(states)
  React.useEffect(() => {
    statesRef.current = states
  }, [states])

  // Filtros
  const allDisciplines = React.useMemo(() => {
    return [...new Set(blocks.map((b) => b.discipline_code))].sort()
  }, [blocks])
  const allZones = React.useMemo(() => {
    return [...new Set(blocks.map((b) => b.zone_code))].sort()
  }, [blocks])

  const [discFilter, setDiscFilter] = React.useState<Set<string>>(new Set())
  const [zoneFilter, setZoneFilter] = React.useState<Set<string>>(new Set())

  const filteredBlocks = React.useMemo(() => {
    return blocks.filter((b) => {
      if (discFilter.size > 0 && !discFilter.has(b.discipline_code))
        return false
      if (zoneFilter.size > 0 && !zoneFilter.has(b.zone_code)) return false
      return true
    })
  }, [blocks, discFilter, zoneFilter])

  const groups = React.useMemo(
    () => groupByDisciplineZone(filteredBlocks),
    [filteredBlocks],
  )

  const [expandedGroups, setExpandedGroups] = React.useState<Set<string>>(
    () => new Set(groups.map((g) => g.key)),
  )

  // Stats agregadas
  const stats = React.useMemo(() => {
    let processed = 0
    let accepted = 0
    let rejected = 0
    let errored = 0
    let pending = 0
    for (const b of blocks) {
      const s = states.get(b.block_id)?.status ?? "pending"
      if (s === "accepted") {
        processed++
        accepted++
      } else if (s === "rejected") {
        processed++
        rejected++
      } else if (s === "error") {
        errored++
      } else if (s === "pending") {
        pending++
      }
    }
    return {
      total: blocks.length,
      processed,
      accepted,
      rejected,
      errored,
      pending,
    }
  }, [blocks, states])

  /* ------------------------------------------------------------------------ */
  /* Mutaciones de estado                                                      */
  /* ------------------------------------------------------------------------ */

  const updateBlock = React.useCallback(
    (blockId: number, patch: Partial<BlockState>) => {
      setStates((prev) => {
        const next = new Map(prev)
        const current = next.get(blockId) ?? { status: "pending" as const }
        next.set(blockId, { ...current, ...patch })
        return next
      })
    },
    [],
  )

  /* ------------------------------------------------------------------------ */
  /* Acción: proponer (POST /api/ai/regenerate-block-structure)               */
  /* ------------------------------------------------------------------------ */

  // Devuelve `true` solo si la propuesta se generó de verdad. runBulk usa ese
  // retorno para contar ÉXITOS reales (no intentos), evitando además depender
  // del timing del efecto que sincroniza `statesRef` (P1-10).
  const proposeOne = React.useCallback(
    async (blockId: number): Promise<boolean> => {
      updateBlock(blockId, { status: "proposing", errorMessage: undefined })
      try {
        const res = await fetch("/api/ai/regenerate-block-structure", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ block_id: blockId }),
        })
        if (!res.ok) {
          const errText = await res.text()
          updateBlock(blockId, {
            status: "error",
            errorMessage: errText || `HTTP ${res.status}`,
          })
          return false
        }
        const json = (await res.json()) as ProposalPayload
        updateBlock(blockId, {
          status: "proposed",
          proposal: json,
          errorMessage: undefined,
        })
        return true
      } catch (err) {
        updateBlock(blockId, {
          status: "error",
          errorMessage:
            err instanceof Error ? err.message : "Error de red inesperado.",
        })
        return false
      }
    },
    [updateBlock],
  )

  /* ------------------------------------------------------------------------ */
  /* Acción: aceptar (server action)                                           */
  /* ------------------------------------------------------------------------ */

  const acceptOne = React.useCallback(
    async (blockId: number) => {
      const proposal = statesRef.current.get(blockId)?.proposal
      if (!proposal) {
        toast.error("No hay propuesta para aceptar.")
        return
      }
      updateBlock(blockId, { status: "accepting" })
      const result = await acceptStructure({
        block_id: blockId,
        structure: proposal.proposed_structure,
      })
      if (result.ok) {
        updateBlock(blockId, { status: "accepted" })
        toast.success(`Block #${blockId} guardado.`)
      } else {
        updateBlock(blockId, {
          status: "error",
          errorMessage: result.error,
        })
        toast.error(result.error)
      }
    },
    [updateBlock],
  )

  /* ------------------------------------------------------------------------ */
  /* Acción: rechazar                                                          */
  /* ------------------------------------------------------------------------ */

  const rejectOne = React.useCallback(
    async (blockId: number) => {
      await rejectProposal({ block_id: blockId })
      updateBlock(blockId, {
        status: "rejected",
        proposal: undefined,
      })
    },
    [updateBlock],
  )

  /* ------------------------------------------------------------------------ */
  /* Bulk: regenerar todos los pendientes con concurrencia limitada           */
  /* ------------------------------------------------------------------------ */

  const [bulkRunning, setBulkRunning] = React.useState(false)

  const runBulk = React.useCallback(async () => {
    if (bulkRunning) return
    setBulkRunning(true)
    try {
      const pending = filteredBlocks.filter((b) => {
        const s = statesRef.current.get(b.block_id)?.status
        return s === "pending" || s === "error"
      })

      let cursor = 0
      let succeeded = 0
      const worker = async () => {
        while (cursor < pending.length) {
          const idx = cursor++
          if (idx >= pending.length) return
          // Single-threaded: el `++` tras el await no compite entre workers.
          if (await proposeOne(pending[idx].block_id)) succeeded++
        }
      }
      const workers = Array.from(
        { length: Math.min(MAX_CONCURRENT, pending.length) },
        () => worker(),
      )
      await Promise.all(workers)

      const failed = pending.length - succeeded
      const plural = (n: number) => (n === 1 ? "propuesta generada" : "propuestas generadas")
      if (failed === 0) {
        toast.success(
          `Bulk completado: ${succeeded} ${plural(succeeded)}. Revisa y acepta una a una.`,
        )
      } else if (succeeded === 0) {
        toast.error(
          `Bulk fallido: ${failed} ${failed === 1 ? "bloque falló" : "bloques fallaron"}. Reintenta los marcados con error.`,
        )
      } else {
        toast.warning(
          `Bulk parcial: ${succeeded} ${plural(succeeded)}, ${failed} con error. Reintenta los fallidos.`,
        )
      }
    } finally {
      setBulkRunning(false)
    }
  }, [bulkRunning, filteredBlocks, proposeOne])

  /* ------------------------------------------------------------------------ */
  /* Filtro toggles                                                            */
  /* ------------------------------------------------------------------------ */

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    value: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return next
    })
  }

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  /* ------------------------------------------------------------------------ */
  /* Empty state                                                                */
  /* ------------------------------------------------------------------------ */

  if (blocks.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <CircleCheck className="size-10 text-emerald-500" aria-hidden="true" />
          <p className="text-base font-medium">
            No hay estructuras por regenerar.
          </p>
          <p className="text-sm text-muted-foreground">
            ¡Catálogo completo!
          </p>
        </CardContent>
      </Card>
    )
  }

  /* ------------------------------------------------------------------------ */
  /* Render                                                                     */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="space-y-4">
      {/* Stats + bulk action */}
      <Card>
        <CardHeader className="border-b pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Progreso</CardTitle>
              <p className="text-sm text-muted-foreground">
                <span className="font-mono tabular-nums">
                  {stats.processed}
                </span>{" "}
                de{" "}
                <span className="font-mono tabular-nums">{stats.total}</span>{" "}
                procesados ·{" "}
                <span className="font-mono tabular-nums text-emerald-600">
                  {stats.accepted}
                </span>{" "}
                aceptados ·{" "}
                <span className="font-mono tabular-nums text-muted-foreground">
                  {stats.rejected}
                </span>{" "}
                rechazados
                {stats.errored > 0 ? (
                  <>
                    {" · "}
                    <span className="font-mono tabular-nums text-destructive">
                      {stats.errored}
                    </span>{" "}
                    con error
                  </>
                ) : null}
              </p>
            </div>
            <Button
              size="sm"
              onClick={runBulk}
              disabled={bulkRunning || stats.pending === 0}
            >
              {bulkRunning ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Generando…
                </>
              ) : (
                <>
                  <Sparkles className="size-4" aria-hidden="true" />
                  Regenerar TODOS los pendientes ({stats.pending})
                </>
              )}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 pt-3">
          {/* Discipline filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Disciplina:
            </span>
            {allDisciplines.map((d) => (
              <FilterChip
                key={d}
                active={discFilter.has(d)}
                onClick={() => toggleSetItem(setDiscFilter, d)}
                label={d}
              />
            ))}
            {discFilter.size > 0 ? (
              <button
                type="button"
                onClick={() => setDiscFilter(new Set())}
                className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              >
                limpiar
              </button>
            ) : null}
          </div>

          {/* Zone filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Zona:
            </span>
            {allZones.map((z) => (
              <FilterChip
                key={z}
                active={zoneFilter.has(z)}
                onClick={() => toggleSetItem(setZoneFilter, z)}
                label={z}
              />
            ))}
            {zoneFilter.size > 0 ? (
              <button
                type="button"
                onClick={() => setZoneFilter(new Set())}
                className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              >
                limpiar
              </button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Groups */}
      <div className="space-y-4">
        {groups.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              Ningún bloque coincide con los filtros activos.
            </CardContent>
          </Card>
        ) : null}

        {groups.map((group) => {
          const expanded = expandedGroups.has(group.key)
          return (
            <Card key={group.key}>
              <CardHeader className="border-b">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3">
                    {expanded ? (
                      <ChevronDown
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    {isDiscipline(group.discipline) ? (
                      <DisciplineBadge code={group.discipline} size="sm" />
                    ) : (
                      <span className="text-xs">{group.discipline}</span>
                    )}
                    {isZone(group.zone) ? (
                      <ZoneBadge code={group.zone} size="sm" />
                    ) : (
                      <span className="font-mono text-xs">{group.zone}</span>
                    )}
                    <span className="text-sm font-medium">
                      {group.blocks.length}{" "}
                      {group.blocks.length === 1 ? "bloque" : "bloques"}
                    </span>
                  </div>
                </button>
              </CardHeader>
              {expanded ? (
                <CardContent className="pt-3">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {group.blocks.map((b) => (
                      <BlockTile
                        key={b.block_id}
                        block={b}
                        state={
                          states.get(b.block_id) ?? { status: "pending" }
                        }
                        onPropose={() => proposeOne(b.block_id)}
                        onAccept={() => acceptOne(b.block_id)}
                        onReject={() => rejectOne(b.block_id)}
                      />
                    ))}
                  </div>
                </CardContent>
              ) : null}
            </Card>
          )
        })}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* BlockTile — card por bloque individual                                      */
/* -------------------------------------------------------------------------- */

interface BlockTileProps {
  block: EmptyBlockRow
  state: BlockState
  onPropose: () => void
  onAccept: () => void
  onReject: () => void
}

function BlockTile({
  block,
  state,
  onPropose,
  onAccept,
  onReject,
}: BlockTileProps) {
  const status = state.status

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 text-sm">
      {/* Header: badges + id */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted-foreground">
          #{block.block_id}
        </span>
        {isDiscipline(block.discipline_code) ? (
          <DisciplineBadge code={block.discipline_code} size="sm" />
        ) : (
          <span className="text-xs">{block.discipline_code}</span>
        )}
        {isZone(block.zone_code) ? (
          <ZoneBadge code={block.zone_code} size="sm" />
        ) : (
          <span className="font-mono text-xs">{block.zone_code}</span>
        )}
        <LevelBadge n={block.level_n} size="sm" />
        <Badge variant="secondary" className="font-normal">
          {block.objective_code}
        </Badge>
        <StatusPill status={status} />
      </div>

      {/* State-driven body */}
      {status === "pending" ? (
        <Button
          size="sm"
          variant="outline"
          onClick={onPropose}
          className="self-start"
        >
          <Sparkles className="size-4" aria-hidden="true" />
          Regenerar con IA
        </Button>
      ) : null}

      {status === "proposing" ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Pidiendo propuesta a la IA…
        </p>
      ) : null}

      {status === "proposed" && state.proposal ? (
        <ProposalReview
          proposal={state.proposal}
          onAccept={onAccept}
          onReject={onReject}
        />
      ) : null}

      {status === "accepting" ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Guardando…
        </p>
      ) : null}

      {status === "accepted" ? (
        <p className="flex items-center gap-2 text-xs font-medium text-emerald-600">
          <CircleCheck className="size-4" aria-hidden="true" />
          Estructura guardada.
        </p>
      ) : null}

      {status === "rejected" ? (
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <CircleX className="size-4" aria-hidden="true" />
            Propuesta descartada.
          </p>
          <Button size="sm" variant="ghost" onClick={onPropose}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reintentar
          </Button>
        </div>
      ) : null}

      {status === "error" ? (
        <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-2">
          <p className="text-xs text-destructive">
            {state.errorMessage ?? "Error desconocido."}
          </p>
          <Button size="sm" variant="outline" onClick={onPropose}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Reintentar
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* ProposalReview — UI de revisión cuando proposed                             */
/* -------------------------------------------------------------------------- */

function ProposalReview({
  proposal,
  onAccept,
  onReject,
}: {
  proposal: ProposalPayload
  onAccept: () => void
  onReject: () => void
}) {
  return (
    <div className="space-y-2">
      <div className="rounded-md bg-muted/40 px-3 py-2 text-xs">
        <p className="mb-1 font-medium text-foreground">Rationale</p>
        <p className="text-muted-foreground">{proposal.rationale}</p>
        <p className="mt-2 text-[10px] text-muted-foreground">
          Métrica:{" "}
          <code className="font-mono">{proposal.primary_metric}</code> ·
          ejemplos usados:{" "}
          <span className="font-mono">{proposal.examples_used}</span>
        </p>
      </div>
      <pre className="max-h-64 overflow-auto rounded-md border bg-muted/30 p-2 font-mono text-[11px] leading-snug">
        {JSON.stringify(proposal.proposed_structure, null, 2)}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onAccept}>
          <Check className="size-4" aria-hidden="true" />
          Aceptar y guardar
        </Button>
        <Button size="sm" variant="ghost" onClick={onReject}>
          <X className="size-4" aria-hidden="true" />
          Rechazar
        </Button>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Helpers de UI                                                                */
/* -------------------------------------------------------------------------- */

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-muted-foreground hover:bg-muted",
      )}
    >
      {label}
    </button>
  )
}

function StatusPill({ status }: { status: BlockStatus }) {
  const map: Record<BlockStatus, { label: string; className: string }> = {
    pending: {
      label: "pendiente",
      className: "bg-muted text-muted-foreground",
    },
    proposing: {
      label: "proponiendo",
      className: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200",
    },
    proposed: {
      label: "propuesta",
      className:
        "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
    },
    accepting: {
      label: "guardando",
      className: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200",
    },
    accepted: {
      label: "guardado",
      className:
        "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200",
    },
    rejected: {
      label: "rechazada",
      className: "bg-muted text-muted-foreground",
    },
    error: {
      label: "error",
      className:
        "bg-destructive/15 text-destructive",
    },
  }
  const cfg = map[status]
  return (
    <span
      className={cn(
        "ml-auto inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
        cfg.className,
      )}
    >
      {cfg.label}
    </span>
  )
}
