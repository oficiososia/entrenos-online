/**
 * DIAGNÓSTICO READ-ONLY (no escribe en DB). Corre el parser ACTUAL
 * (`parseWorkoutDescription`) sobre todos los workouts que hoy NO están `parsed`
 * y cuantifica cuánto se recuperaría:
 *   - parsed  → re-parsear basta (status obsoleto, mejoras del parser ya cubren).
 *   - partial → estructura usable con algún token en `note`.
 *   - unparsed→ sigue sin poder; de estos, cuántos llevan `PZ` (potencia ciclismo)
 *               o ` o ` (alternativa) → lo que desbloquearía mejorar el parser.
 *
 * USO: npx dotenvx run -f .env.local -- npx tsx scripts/diagnose-parse.ts
 * (dotenvx carga las credenciales en runtime; este script NO lee .env directamente.)
 */
import { createClient } from "@supabase/supabase-js"

import {
  parseWorkoutDescription,
  type DisciplineCode,
} from "@/lib/workouts/parser"

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error(
      "Missing env vars: NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY",
    )
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } })
}

function normDisc(code: string): DisciplineCode {
  return code === "natacion" || code === "ciclismo" || code === "carrera"
    ? code
    : "carrera"
}

interface Row {
  id: number
  description: string | null
  structure_status: string | null
  workout_blocks: { disciplines: { code: string } | null } | null
}

async function main() {
  const sb = client()

  // Paginación (supabase corta a 1000).
  const rows: Row[] = []
  const PAGE = 1000
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("workouts")
      .select(
        "id, description, structure_status, workout_blocks!inner(disciplines!inner(code))",
      )
      .neq("structure_status", "parsed")
      .range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    const batch = (data ?? []) as unknown as Row[]
    rows.push(...batch)
    if (batch.length < PAGE) break
  }

  const discs = ["natacion", "ciclismo", "carrera"] as const
  type Tally = { parsed: number; partial: number; unparsed: number }
  const blank = (): Tally => ({ parsed: 0, partial: 0, unparsed: 0 })
  const byDisc: Record<string, Tally> = {
    natacion: blank(),
    ciclismo: blank(),
    carrera: blank(),
  }
  const total = blank()

  let stillPZ = 0
  let stillO = 0
  const stillSamples: string[] = []

  for (const r of rows) {
    const disc = normDisc(r.workout_blocks?.disciplines?.code ?? "carrera")
    const res = parseWorkoutDescription(r.description ?? "", disc)
    const st = res.status
    byDisc[disc][st]++
    total[st]++
    if (st === "unparsed") {
      const d = r.description ?? ""
      if (/PZ\d/i.test(d)) stillPZ++
      if (/\s+o\s+/i.test(d)) stillO++
      if (stillSamples.length < 20) stillSamples.push(`[${disc}] ${d}`)
    }
  }

  console.log(`\nFilas hoy NO 'parsed' analizadas: ${rows.length}\n`)
  console.log("Si re-parseamos con el parser ACTUAL (sin cambios):")
  console.log(
    `  TOTAL → ahora parsed=${total.parsed}  partial=${total.partial}  siguen unparsed=${total.unparsed}`,
  )
  for (const d of discs) {
    const t = byDisc[d]
    console.log(
      `  ${d.padEnd(9)} → parsed=${t.parsed}  partial=${t.partial}  unparsed=${t.unparsed}`,
    )
  }
  console.log(
    `\nDe los que SEGUIRÍAN unparsed (${total.unparsed}): con 'PZ'=${stillPZ}, con ' o '=${stillO}`,
  )
  console.log("\nMuestras de los que seguirían sin parsear:")
  for (const s of stillSamples) console.log("  ·", s)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
