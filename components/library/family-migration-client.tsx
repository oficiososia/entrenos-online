"use client"

/**
 * F5 — Panel de revisión de familias candidatas.
 *
 * Flujo de uso:
 *   1. Coach elige disciplina y hace clic en "Proponer familias".
 *   2. La acción `proposeFamilyMigration` devuelve familias candidatas agrupadas
 *      por status (ready / ambiguous / conflict / singleton).
 *   3. Para cada familia "ready", el coach puede:
 *      - Confirmar → llama `confirmFamilyMigration` → vincula bloques.
 *      - Posponer → la tarjeta queda en gris (sin acción en la DB).
 *   4. Las familias "ambiguous", "conflict" y "singleton" se muestran con
 *      indicaciones de qué falta y no se pueden confirmar directamente.
 *
 * Principios de diseño (mismo sistema que el resto de library):
 *   - Tabular-nums, font-mono para ids/números.
 *   - Badge para status.
 *   - Card por familia.
 *   - Sin emojis.
 *   - Lucide icons.
 *   - Toast de resultado vía sonner.
 */

import * as React from "react"
import {
  CheckCircle,
  Clock,
  AlertTriangle,
  GitBranch,
  Loader2,
  ChevronDown,
  ChevronRight,
} from "lucide-react"
import { toast } from "sonner"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import type {
  CandidateFamily,
  ClusteringResult,
  FamilyStatus,
} from "@/lib/library/cluster-blocks-into-families"
import {
  proposeFamilyMigration,
  confirmFamilyMigration,
} from "@/app/(app)/library/family-migration-actions"

/* -------------------------------------------------------------------------- */
/* Tipos internos                                                              */
/* -------------------------------------------------------------------------- */

type DisciplineCode = "natacion" | "ciclismo" | "carrera"

type CardState = "idle" | "confirming" | "confirmed" | "skipped"

interface FamilyCardState {
  family: CandidateFamily
  cardState: CardState
  error?: string
}

/* -------------------------------------------------------------------------- */
/* Helpers de presentación                                                     */
/* -------------------------------------------------------------------------- */

const STATUS_LABELS: Record<FamilyStatus, string> = {
  ready: "Lista",
  ambiguous: "Ambigua",
  conflict: "Conflicto",
  singleton: "Singleton",
}

const STATUS_VARIANTS: Record<
  FamilyStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  ready: "default",
  ambiguous: "secondary",
  conflict: "destructive",
  singleton: "outline",
}

function StatusIcon({ status }: { status: FamilyStatus }) {
  if (status === "ready") return <CheckCircle className="h-4 w-4 text-green-600" />
  if (status === "conflict") return <AlertTriangle className="h-4 w-4 text-destructive" />
  if (status === "ambiguous") return <Clock className="h-4 w-4 text-yellow-600" />
  return <GitBranch className="h-4 w-4 text-muted-foreground" />
}

function statusHint(family: CandidateFamily): string {
  if (family.status === "conflict") {
    const levels = Object.keys(family.conflicting_levels ?? {}).join(", ")
    return `Niveles con más de un bloque: N${levels}. Revisa manualmente cuál conservar antes de confirmar.`
  }
  if (family.status === "ambiguous") {
    const ids = (family.low_similarity_block_ids ?? []).join(", ")
    return `Bloques con baja similitud estructural: id(s) ${ids}. Comprueba que pertenecen a la misma familia lógica.`
  }
  if (family.status === "singleton") {
    return `Solo hay 1 nivel (N${family.canonical_level_n}). Al confirmar, la familia queda con ese bloque como canónico y la propagación puede materializar los 9 restantes.`
  }
  return ""
}

/* -------------------------------------------------------------------------- */
/* FamilyCard — 1 tarjeta por familia candidata                               */
/* -------------------------------------------------------------------------- */

function FamilyCard({
  state,
  onConfirm,
  onSkip,
}: {
  state: FamilyCardState
  onConfirm: () => void
  onSkip: () => void
}) {
  const { family, cardState, error } = state
  const [expanded, setExpanded] = React.useState(false)

  const canConfirm =
    cardState === "idle" && (family.status === "ready" || family.status === "singleton")

  return (
    <Card
      className={cn(
        "transition-opacity",
        cardState === "confirmed" && "opacity-50",
        cardState === "skipped" && "opacity-40",
      )}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start gap-3">
          <StatusIcon status={family.status} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-sm font-semibold tabular-nums">
                disc={family.discipline_id} · zona={family.zone_id} · obj={family.objective_id}
              </CardTitle>
              <Badge variant={STATUS_VARIANTS[family.status]}>
                {STATUS_LABELS[family.status]}
              </Badge>
              {cardState === "confirmed" && (
                <Badge variant="default" className="bg-green-600 text-white">
                  Confirmada
                </Badge>
              )}
              {cardState === "skipped" && (
                <Badge variant="outline">Pospuesta</Badge>
              )}
            </div>
            <CardDescription className="mt-0.5 text-xs">
              Canónico: bloque id{" "}
              <span className="font-mono">{family.canonical_block_id}</span> (N
              {family.canonical_level_n}) ·{" "}
              <span className="tabular-nums">{family.members.length}</span>{" "}
              {family.members.length === 1 ? "nivel" : "niveles"}
            </CardDescription>
          </div>

          {/* Expand toggle */}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="touch-target rounded p-1 text-muted-foreground hover:text-foreground"
            aria-label={expanded ? "Contraer" : "Expandir"}
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-3 pt-0">
          {/* Hint para familias no-ready */}
          {family.status !== "ready" && (
            <p className="rounded bg-muted px-3 py-2 text-xs text-muted-foreground">
              {statusHint(family)}
            </p>
          )}

          {/* Listado de niveles miembro */}
          <ul className="divide-y divide-border text-xs">
            {family.members
              .slice()
              .sort((a, b) => b.level_n - a.level_n)
              .map((m) => (
                <li
                  key={m.block_id}
                  className="flex items-center gap-3 py-1.5"
                >
                  <span className="font-mono tabular-nums text-muted-foreground w-8">
                    N{m.level_n}
                  </span>
                  <span className="font-mono tabular-nums w-16 text-muted-foreground">
                    id={m.block_id}
                  </span>
                  {m.block_id === family.canonical_block_id && (
                    <Badge variant="outline" className="text-xs py-0 px-1">
                      canónico
                    </Badge>
                  )}
                  {m.name && (
                    <span className="text-foreground truncate">{m.name}</span>
                  )}
                </li>
              ))}
          </ul>

          {error && (
            <p className="text-xs text-destructive">{error}</p>
          )}
        </CardContent>
      )}

      {/* Actions */}
      {cardState === "idle" && (
        <CardContent className="flex gap-2 pt-0">
          <Button
            size="sm"
            onClick={onConfirm}
            disabled={!canConfirm}
            title={
              !canConfirm
                ? "Solo puedes confirmar familias 'Lista' o 'Singleton'. Las ambiguas y conflictivas requieren revisión manual primero."
                : undefined
            }
          >
            Confirmar
          </Button>
          <Button size="sm" variant="ghost" onClick={onSkip}>
            Posponer
          </Button>
        </CardContent>
      )}

      {cardState === "confirming" && (
        <CardContent className="pt-0">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </CardContent>
      )}
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* FamilyMigrationClient — componente principal                               */
/* -------------------------------------------------------------------------- */

export function FamilyMigrationClient() {
  const [discipline, setDiscipline] = React.useState<DisciplineCode>("natacion")
  const [loading, setLoading] = React.useState(false)
  const [result, setResult] = React.useState<ClusteringResult | null>(null)
  const [cards, setCards] = React.useState<FamilyCardState[]>([])

  /* ---- propose ---- */

  async function handlePropose() {
    setLoading(true)
    setResult(null)
    setCards([])

    const res = await proposeFamilyMigration({ discipline_code: discipline })

    if (!res.ok) {
      toast.error(res.error)
      setLoading(false)
      return
    }

    const data = res.data!
    setResult(data)
    setCards(
      data.families.map((f) => ({ family: f, cardState: "idle" as CardState })),
    )
    setLoading(false)
  }

  /* ---- confirm ---- */

  async function handleConfirm(index: number) {
    const card = cards[index]
    if (!card) return

    setCards((prev) =>
      prev.map((c, i) => (i === index ? { ...c, cardState: "confirming" } : c)),
    )

    const fam = card.family
    const res = await confirmFamilyMigration({
      discipline_id: fam.discipline_id,
      zone_id: fam.zone_id,
      objective_id: fam.objective_id,
      canonical_block_id: fam.canonical_block_id,
      member_block_ids: fam.members.map((m) => m.block_id),
    })

    if (!res.ok) {
      setCards((prev) =>
        prev.map((c, i) =>
          i === index ? { ...c, cardState: "idle", error: res.error } : c,
        ),
      )
      toast.error(`Error al confirmar familia: ${res.error}`)
      return
    }

    setCards((prev) =>
      prev.map((c, i) => (i === index ? { ...c, cardState: "confirmed", error: undefined } : c)),
    )
    toast.success(
      `Familia confirmada · ${res.data!.blocks_linked} bloques vinculados`,
    )
  }

  /* ---- skip ---- */

  function handleSkip(index: number) {
    setCards((prev) =>
      prev.map((c, i) => (i === index ? { ...c, cardState: "skipped" } : c)),
    )
  }

  /* ---- render ---- */

  const confirmedCount = cards.filter((c) => c.cardState === "confirmed").length
  const pendingCount = cards.filter((c) => c.cardState === "idle").length

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">
            Disciplina
          </label>
          <Select
            value={discipline}
            onValueChange={(v) => setDiscipline(v as DisciplineCode)}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="natacion">Natación</SelectItem>
              <SelectItem value="ciclismo">Ciclismo</SelectItem>
              <SelectItem value="carrera">Carrera</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button onClick={handlePropose} disabled={loading}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Proponer familias
        </Button>
      </div>

      {/* Summary */}
      {result && (
        <div className="rounded border bg-muted/50 px-4 py-3 text-sm">
          <div className="flex flex-wrap gap-4 tabular-nums">
            <span>
              <span className="font-semibold">{result.already_assigned_count}</span>{" "}
              ya asignados
            </span>
            <span>
              <span className="font-semibold text-green-700">{result.ready_count}</span>{" "}
              listas
            </span>
            <span>
              <span className="font-semibold text-yellow-700">{result.ambiguous_count}</span>{" "}
              ambiguas
            </span>
            <span>
              <span className="font-semibold text-destructive">{result.conflict_count}</span>{" "}
              conflictos
            </span>
            <span>
              <span className="font-semibold text-muted-foreground">{result.singleton_count}</span>{" "}
              singletons
            </span>
          </div>
          {confirmedCount > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {confirmedCount} confirmadas · {pendingCount} pendientes
            </p>
          )}
        </div>
      )}

      {/* Family cards — agrupadas por status */}
      {cards.length > 0 && (
        <div className="space-y-6">
          {(["ready", "singleton", "ambiguous", "conflict"] as FamilyStatus[]).map(
            (status) => {
              const group = cards
                .map((c, i) => ({ ...c, index: i }))
                .filter((c) => c.family.status === status)
              if (group.length === 0) return null

              return (
                <section key={status} className="space-y-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    {STATUS_LABELS[status]}{" "}
                    <span className="text-muted-foreground tabular-nums">
                      ({group.length})
                    </span>
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {group.map(({ index, ...cardState }) => (
                      <FamilyCard
                        key={cardState.family.key}
                        state={cardState}
                        onConfirm={() => handleConfirm(index)}
                        onSkip={() => handleSkip(index)}
                      />
                    ))}
                  </div>
                </section>
              )
            },
          )}
        </div>
      )}

      {result && cards.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No hay bloques sin familia para esta disciplina.
        </p>
      )}
    </div>
  )
}
