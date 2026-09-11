import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { SelfPmcOutput } from "@/app/(app)/perfil/fetch-self-pmc"
import { formatNumber } from "@/lib/format"

interface ProfilePmcCardProps {
  pmc: SelfPmcOutput
}

const DISCIPLINE_ROWS: Array<{
  key: "nat" | "cic" | "car"
  label: string
  shortLabel: string
}> = [
  { key: "nat", label: "Natación", shortLabel: "NAT" },
  { key: "cic", label: "Ciclismo", shortLabel: "CIC" },
  { key: "car", label: "Carrera", shortLabel: "CAR" },
]

export function ProfilePmcCard({ pmc }: ProfilePmcCardProps) {
  if (pmc.rows === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Tu PMC</CardTitle>
          <CardDescription>
            Performance Management Chart — forma, fatiga y frescura.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border border-dashed border-border bg-card/30 p-6 text-center">
            <p className="text-sm text-muted-foreground">
              Necesitamos al menos 14 días de entrenamientos completados para
              mostrar tu PMC.
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Sigue entrenando y registrando tus sesiones — aparecerá aquí
              automáticamente.
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const g = pmc.current.global
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tu PMC</CardTitle>
        <CardDescription>
          Forma física = CTL · Fatiga = ATL · Frescura = TSB (positivo =
          descansado).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {/* Global big numbers */}
        <div className="grid grid-cols-3 gap-3">
          <MetricBlock
            label="Forma (CTL)"
            value={g.ctl}
            hint="Carga crónica"
          />
          <MetricBlock
            label="Fatiga (ATL)"
            value={g.atl}
            hint="Carga aguda"
          />
          <MetricBlock
            label="Frescura (TSB)"
            value={g.tsb}
            hint={g.tsb >= 0 ? "Descansado" : "Cargado"}
            tone={g.tsb >= 5 ? "positive" : g.tsb <= -10 ? "negative" : "neutral"}
          />
        </div>

        {/* Per-discipline mini bars */}
        <div className="flex flex-col gap-2">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Por disciplina
          </p>
          <div className="flex flex-col gap-2">
            {DISCIPLINE_ROWS.map((row) => (
              <DisciplineBar
                key={row.key}
                label={row.label}
                shortLabel={row.shortLabel}
                ctl={pmc.current[row.key].ctl}
                atl={pmc.current[row.key].atl}
              />
            ))}
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          El PMC se actualiza con cada entrenamiento que registres. Tu
          entrenador lo verá también en tu ficha.
        </p>
      </CardContent>
    </Card>
  )
}

function MetricBlock({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string
  value: number
  hint: string
  tone?: "positive" | "negative" | "neutral"
}) {
  const colorClass =
    tone === "positive"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "negative"
        ? "text-rose-600 dark:text-rose-400"
        : "text-foreground"

  return (
    <div className="flex flex-col gap-0.5 rounded-md border border-border bg-card/50 p-3">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className={`text-2xl font-semibold tabular-nums ${colorClass}`}>
        {formatPmcNumber(value)}
      </span>
      <span className="text-[11px] text-muted-foreground">{hint}</span>
    </div>
  )
}

function DisciplineBar({
  label,
  shortLabel,
  ctl,
  atl,
}: {
  label: string
  shortLabel: string
  ctl: number
  atl: number
}) {
  // Escala simple para visualización (saturamos a 100 — útil para amateur).
  const maxScale = 100
  const ctlPct = Math.min(100, Math.max(0, (ctl / maxScale) * 100))
  const atlPct = Math.min(100, Math.max(0, (atl / maxScale) * 100))

  return (
    <div className="flex items-center gap-3">
      <span
        className="w-12 shrink-0 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
        aria-label={label}
        title={label}
      >
        {shortLabel}
      </span>
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-foreground/70"
              style={{ width: `${ctlPct}%` }}
            />
          </div>
          <span className="w-16 text-right text-[11px] tabular-nums text-muted-foreground">
            CTL {formatPmcNumber(ctl)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-orange-500/70"
              style={{ width: `${atlPct}%` }}
            />
          </div>
          <span className="w-16 text-right text-[11px] tabular-nums text-muted-foreground">
            ATL {formatPmcNumber(atl)}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * Un decimal salvo enteros, y con COMA. Escribía `.toFixed(1)` — punto inglés
 * en la ficha que el propio atleta abre. `formatNumber` es la fuente única de
 * la coma decimal (`lib/format.ts`).
 */
function formatPmcNumber(n: number): string {
  if (Number.isNaN(n)) return "—"
  return formatNumber(n, Number.isInteger(n) ? 0 : 1)
}
