import * as React from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { requireUser } from "@/lib/auth"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/server"
import { fetchSuggestedWorkouts } from "@/lib/periodization/queries"
import { fetchCoachAthletes } from "@/lib/periodization/queries"
import { getSystemTemplates } from "@/lib/sessions/template-queries"
import { SessionBuilder } from "@/components/sessions/session-builder"

/**
 * `/sessions/new` — editor de sesión completa con drag&drop.
 *
 * Precarga:
 *  - `workoutsByDiscipline`: catálogo de workouts para el panel izquierdo
 *    (filtrable por disciplina en el cliente).
 *  - `templatesByDiscipline`: plantillas de warm-up / cool-down del sistema.
 *  - `disciplines`: catálogo (id, code, name) para el selector + mapeo seguro.
 *  - `athletes`: para el modal "Guardar y asignar".
 */
export default async function NewSessionPage() {
  await requireUser()
  const supabase = await createClient()

  const [
    natWorkouts,
    cycWorkouts,
    runWorkouts,
    templates,
    athletes,
    { data: disciplineRows },
    { data: levelRows },
  ] = await Promise.all([
    fetchSuggestedWorkouts({ athleteLevels: {}, disciplineCode: "natacion", limit: 80 }),
    fetchSuggestedWorkouts({ athleteLevels: {}, disciplineCode: "ciclismo", limit: 80 }),
    fetchSuggestedWorkouts({ athleteLevels: {}, disciplineCode: "carrera", limit: 80 }),
    getSystemTemplates(),
    fetchCoachAthletes(),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("athlete_levels").select("id, n").order("n", { ascending: true }),
  ])

  const initialWorkouts = [...natWorkouts, ...cycWorkouts, ...runWorkouts]
  const workoutsByDiscipline = {
    natacion: natWorkouts,
    ciclismo: cycWorkouts,
    carrera: runWorkouts,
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
          Arrastra workouts del catálogo a los tres slots o usa texto libre.
        </p>
      </header>

      <SessionBuilder
        initialWorkouts={initialWorkouts}
        workoutsByDiscipline={workoutsByDiscipline}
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
