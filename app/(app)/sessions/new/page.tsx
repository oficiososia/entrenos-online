import * as React from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { requireUser } from "@/lib/auth"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/server"
import { fetchCoachAthletes } from "@/lib/periodization/queries"
import { getSystemTemplates } from "@/lib/sessions/template-queries"
import { SessionBuilder } from "@/components/sessions/session-builder"

/**
 * `/sessions/new` — editor de sesión completa con drag&drop.
 *
 * Workouts are no longer pre-fetched server-side. The WorkoutsSidePanel
 * lazy-loads them from /api/library/workouts after the page renders.
 *
 * Pre-loads:
 *  - `templates`: warm-up / cool-down system templates.
 *  - `disciplines`: catalog (id, code, name) for the selector.
 *  - `athletes`: for the "Save and assign" modal.
 */
export default async function NewSessionPage() {
  await requireUser()
  const supabase = await createClient()

  const [
    templates,
    athletes,
    { data: disciplineRows },
    { data: levelRows },
  ] = await Promise.all([
    getSystemTemplates(),
    fetchCoachAthletes(),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("athlete_levels").select("id, n").order("n", { ascending: true }),
  ])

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
          Arrastra workouts del catálogo a los tres slots o usa texto libre.
        </p>
      </header>

      <SessionBuilder
        disciplines={(disciplineRows ?? []).filter(
          (d): d is { id: number; code: string; name: string; order_index: number } =>
            d.code === "natacion" || d.code === "ciclismo" || d.code === "carrera",
        )}
        levels={(levelRows ?? []).map((l) => ({ id: l.id, n: l.n }))}
        templates={templates}
        athletes={athletes}
      />
    </div>
  )
}
