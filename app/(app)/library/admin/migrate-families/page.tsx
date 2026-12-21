import * as React from "react"

import { CabeceraDeMarca } from "@/components/layout/cabecera-de-marca";
import { requireCoachPage } from "@/lib/auth"
import { FamilyMigrationClient } from "@/components/library/family-migration-client"
import { fetchBlocksWithoutFamilyCount } from "@/lib/library/count-blocks-without-family"
import { disciplineLabel } from "@/lib/format"

export const metadata = {
  title: "Migración de familias · Biblioteca",
}

/**
 * Herramienta de UNA SOLA VEZ, fuera del flujo diario: desde el 11-oct no la
 * enlaza nada (salió la llave de la barra de la biblioteca) y solo se llega por
 * la dirección. Decisión del dueño: «terminarla juntos y retirarla». Las
 * propuestas pendientes (carrera 98 bloques, natación 16) se revisan con él
 * fuera de esta pantalla; CUANDO SE APLIQUEN, esta ruta se borra entera junto a
 * `family-migration-client.tsx` y `proposeFamilyMigration`/`confirmFamilyMigration`.
 */
export default async function FamilyMigrationPage() {
  await requireCoachPage()
  const { total, byDiscipline } = await fetchBlocksWithoutFamilyCount()
  const breakdown = Object.entries(byDiscipline)
    .map(([code, n]) => `${disciplineLabel(code)} ${n}`)
    .join(" · ")

  return (
    <main className="mx-auto w-full max-w-screen-2xl space-y-4 px-6 py-6">
      <header className="space-y-2">
        <CabeceraDeMarca comoH1 compacta titulo={<>Migración retroactiva de familias</>} />
        <p className="text-sm text-muted-foreground">
          {/* Mismo patrón que /library/admin/regenerate: el total pendiente
              arriba del todo, para decidir si merece la pena correrla sin
              tener que pulsar "Proponer familias" disciplina a disciplina. */}
          <span className="font-mono tabular-nums text-foreground">
            {total}
          </span>{" "}
          {total === 1 ? "bloque tuyo" : "bloques tuyos"} sin familia asignada
          {total > 0 ? (
            <>
              {" "}
              (<span className="tabular-nums">{breakdown}</span>)
            </>
          ) : null}
          . Agrupa los bloques existentes (sin familia asignada) en familias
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
