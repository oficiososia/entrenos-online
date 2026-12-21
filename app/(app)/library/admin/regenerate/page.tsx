import * as React from "react"

import { CabeceraDeMarca } from "@/components/layout/cabecera-de-marca";
import { requireCoachPage } from "@/lib/auth"
import { fetchEmptyBlocks } from "@/lib/library/fetch-empty-blocks"
import { BulkRegenerateClient } from "@/components/library/bulk-regenerate-client"

export const metadata = {
  title: "Regenerar estructuras vacías · Biblioteca",
}

export default async function Page() {
  await requireCoachPage()
  const blocks = await fetchEmptyBlocks()

  return (
    <main className="mx-auto w-full max-w-screen-2xl space-y-4 px-6 py-6">
      <header className="space-y-2">
        <CabeceraDeMarca comoH1 compacta titulo={<>Regenerar estructuras vacías</>} />
        <p className="text-sm text-muted-foreground">
          <span className="font-mono tabular-nums text-foreground">
            {blocks.length}
          </span>{" "}
          {blocks.length === 1 ? "bloque canónico" : "bloques canónicos"} sin
          estructura. La IA propondrá una estructura{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
            {"{ steps: [...] }"}
          </code>{" "}
          v1 que podrás revisar antes de guardar.
        </p>
      </header>

      <BulkRegenerateClient blocks={blocks} />
    </main>
  )
}
