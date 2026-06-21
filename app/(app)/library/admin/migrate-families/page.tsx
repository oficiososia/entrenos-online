import * as React from "react"

import { requireUser } from "@/lib/auth"
import { FamilyMigrationClient } from "@/components/library/family-migration-client"

export const metadata = {
  title: "Migración de familias · Biblioteca",
}

export default async function FamilyMigrationPage() {
  await requireUser()

  return (
    <main className="mx-auto w-full max-w-screen-2xl space-y-4 px-6 py-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Migración retroactiva de familias
        </h1>
        <p className="text-sm text-muted-foreground">
          Agrupa los bloques existentes (sin familia asignada) en familias
          candidatas. Confirma o pospone cada propuesta. Los bloques confirmados
          quedan vinculados con{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
            level_locked = true
          </code>{" "}
          — preservan tu trabajo y no son sobreescritos por la propagación.
        </p>
      </header>

      <FamilyMigrationClient />
    </main>
  )
}
