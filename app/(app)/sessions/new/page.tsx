import * as React from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { requireUser } from "@/lib/auth"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/server"
import { fetchCoachAthletes } from "@/lib/periodization/queries"
import { SessionBuilder } from "@/components/sessions/session-builder"

/**
 * `/sessions/new` — editor de sesión completa con drag&drop.
 *
 * Workouts are no longer pre-fetched server-side. The WorkoutsSidePanel
 * lazy-loads them from /api/library/workouts after the page renders.
 *
 * Pre-loads:
 *  - `catalog`: disciplines, zones per discipline, objectives, levels — para
 *    el dialog "Guardar como bloque" de cada segmento.
 *  - `athletes`: for the "Save and assign" modal.
 */
export default async function NewSessionPage() {
  await requireUser()
  const supabase = await createClient()

  const [
    athletes,
    { data: disciplineRows },
    { data: levelRows },
    { data: zoneRows },
    { data: objectiveRows },
  ] = await Promise.all([
    fetchCoachAthletes(),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("athlete_levels").select("id, n").order("n", { ascending: true }),
    supabase
      .from("zones")
      .select("id, code, discipline_id, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("objectives")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
  ])

  // Construir zonesByDiscipline a partir de los datos cargados.
  const allDisciplines = (disciplineRows ?? []).filter(
    (d): d is { id: number; code: string; name: string; order_index: number } =>
      d.code === "natacion" || d.code === "ciclismo" || d.code === "carrera",
  )

  const discIdToCode = new Map<number, string>()
  for (const d of allDisciplines) discIdToCode.set(d.id, d.code)

  const zonesByDiscipline: Record<string, Array<{ id: number; code: string }>> = {}
  for (const z of zoneRows ?? []) {
    const discCode = discIdToCode.get(z.discipline_id)
    if (!discCode) continue
    if (!zonesByDiscipline[discCode]) zonesByDiscipline[discCode] = []
    zonesByDiscipline[discCode].push({ id: z.id, code: z.code })
  }

  const catalog = {
    disciplines: allDisciplines,
    zonesByDiscipline,
    objectives: (objectiveRows ?? []).map((o) => ({
      id: o.id,
      code: o.code,
      name: o.name,
    })),
    levelRows: (levelRows ?? []).map((l) => ({ id: l.id, n: l.n })),
  }

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-6 py-6">
      <div>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/library" />}
          className="-ml-2"
        >
          <ArrowLeft aria-hidden="true" />
          Volver a la biblioteca
        </Button>
      </div>
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Nueva sesión
        </h1>
        <p className="text-xs text-muted-foreground">
          Arrastra workouts del catálogo a los bloques o usa texto libre.
        </p>
      </header>

      <SessionBuilder
        disciplines={allDisciplines}
        levels={(levelRows ?? []).map((l) => ({ id: l.id, n: l.n }))}
        catalog={catalog}
        athletes={athletes}
      />
    </div>
  )
}
