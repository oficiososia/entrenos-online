/**
 * FASE 1 — Medición honesta de la cobertura del parser sobre el corpus REAL.
 *
 * Unidad = LA SESIÓN COMPLETA en su texto crudo (una fila del CSV de TP).
 * NO se fragmenta, NO se normaliza, NO se toca nada. Solo lectura.
 *
 * Cuatro categorías:
 *   OK        — status 'parsed' y sin señal de aplanado
 *   PARTIAL   — status 'partial' (el parser AVISA de que se dejó algo)
 *   UNPARSED  — status 'unparsed'
 *   SILENCIO  — status 'parsed' PERO hay evidencia estructural de que mintió
 */
import { readFileSync, writeFileSync } from "node:fs"
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser"
import { summarizeWorkload } from "@/lib/workouts/progression"
import type { Step, WorkoutStructure } from "@/lib/workouts/structure"

/* ---------------------------------------------------------------- CSV ---- */
function parseCsvTable(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = "", inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false }
      else field += c
      continue
    }
    if (c === '"') inQuotes = true
    else if (c === ",") { row.push(field); field = "" }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = "" }
    else field += c
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row) }
  return rows
}

interface Row {
  title: string; workoutType: string; description: string
  plannedDurationHours: number | null; plannedDistanceM: number | null; day: string
}

const CSV_PATHS = [
  "C:/Users/migue/Desktop/historico-tp/y2425/workouts.csv",
  "C:/Users/migue/Desktop/historico-tp/y2526/workouts.csv",
]
const ALLOWED = ["Title", "WorkoutType", "WorkoutDescription", "PlannedDuration", "PlannedDistanceInMeters", "WorkoutDay"] as const

function loadAll(): Row[] {
  const seen = new Set<string>()
  const out: Row[] = []
  for (const p of CSV_PATHS) {
    const text = readFileSync(p, "utf-8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")
    const table = parseCsvTable(text)
    const header = table[0]!
    const idx: Record<string, number> = {}
    for (const n of ALLOWED) { idx[n] = header.indexOf(n); if (idx[n] === -1) throw new Error("falta col " + n) }
    for (let r = 1; r < table.length; r++) {
      const line = table[r]!
      if (line.length <= 1 && (line[0] ?? "") === "") continue
      const num = (s: string | undefined) => { const t = (s ?? "").trim(); if (t === "") return null; const v = Number(t); return Number.isFinite(v) ? v : null }
      const row: Row = {
        title: (line[idx.Title!] ?? "").trim(),
        workoutType: (line[idx.WorkoutType!] ?? "").trim(),
        description: (line[idx.WorkoutDescription!] ?? "").trim(),
        plannedDurationHours: num(line[idx.PlannedDuration!]),
        plannedDistanceM: num(line[idx.PlannedDistanceInMeters!]),
        day: (line[idx.WorkoutDay!] ?? "").trim(),
      }
      const key = `${row.day}::${row.workoutType}::${row.title}::${row.description}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(row)
    }
  }
  return out
}

const TYPE_TO_DISC: Record<string, DisciplineCode> = { Swim: "natacion", Bike: "ciclismo", Run: "carrera" }

/* --------------------------------------------- detectores de SILENCIO ---- */
function walk(steps: Step[], fn: (s: Step) => void) {
  for (const s of steps) { fn(s); if (s.children) walk(s.children, fn) }
}
function leafCount(st: WorkoutStructure): number {
  let n = 0
  walk(st.steps, (s) => { if (s.type === "interval" || s.type === "ramp") n++ })
  return n
}

interface Silence { rampSinMedida: boolean; progAplanada: boolean; degenerado: boolean; perdidaMasiva: boolean }

function detectSilence(st: WorkoutStructure, raw: string): Silence {
  let rampSinMedida = false, progAplanada = false, degenerado = false
  walk(st.steps, (s) => {
    if (s.type === "ramp" && s.duration_s === undefined && s.distance_m === undefined) rampSinMedida = true
    if (s.type === "interval" && s.target?.modifier && /prog/i.test(s.target.modifier)) progAplanada = true
    if (s.type === "interval" && s.distance_m !== undefined && s.distance_m <= 10 && s.note) degenerado = true
  })
  // Pérdida masiva de contenido: el texto declara muchas más medidas que pasos hoja.
  const medidas = (raw.match(/\d+\s*[x×]\s*\d|\d+\s*['"]|\d+\s*p?\s*z\s*[1-8]/gi) ?? []).length
  const hojas = leafCount(st)
  const perdidaMasiva = medidas >= 3 && hojas < medidas * 0.5
  return { rampSinMedida, progAplanada, degenerado, perdidaMasiva }
}

/* ------------------------------------------------------------- ranking --- */
/** Patrones de vocabulario del entrenador. Cada uno cuenta SESIONES afectadas. */
const PATRONES: Array<{ id: string; desc: string; re: RegExp }> = [
  { id: "swim-material", desc: "Material de nado (AL/PA/PN/BR/TUBO/palas/aletas)", re: /\b(AL|PA|PN|BR|TUBO)\b|\bpalas?\b|\baletas?\b|\bpull\b|\btubo\b/i },
  { id: "swim-estilo", desc: "Estilo de nado (ESP/M/EST/CR/crol/espalda/braza)", re: /\b(ESP|EST|CR)\b|\bcrol\b|\bespalda\b|\bbraza\b|\bmariposa\b|\bestilos\b/i },
  { id: "prog-1-n", desc: "PROG 1-N (progresivo de la rep 1 a la N)", re: /\bprog\w*\s*\d\s*[-a]\s*\d\b/i },
  { id: "prog-sin-origen", desc: "prog a Zx (destino sin origen) → se aplana", re: /prog(?:resiv\w*)?\s*a\s*p?\s*z\s*[1-8]/i },
  { id: "cl-ciclos", desc: "N CL / N ciclos (alternancia por ciclos dentro de una pieza)", re: /(?<![\d.,])\d{1,2}\s*(?:CICLOS?|CL)(?=\s|$|[-–—.,;/)]|PROG|Z\s*[1-8])/i },
  { id: "puerto", desc: "puerto / subiendo puerto (vocabulario de bici)", re: /\bpuerto\b/i },
  { id: "resp", desc: "RESP Cn (respiración cada n)", re: /\bRESP\b/i },
  { id: "rt", desc: "RT<dist> (ritmo de X metros)", re: /\bRT\s*\d+/i },
  { id: "submarca", desc: "Submarca N/ (4/ 25Z1 ... = 'las 4 primeras así')", re: /(?:^|\s)\d\s*\/\s*\d*\s*[A-Za-zÁÉÍÓÚÑ]/ },
  { id: "desc-token", desc: "DESC (token de nado sin traducir)", re: /\bDESC\b/ },
  { id: "tecnica", desc: "técnica / tca. / drills", re: /\bt[ée]cnic|\btca\b|\bdrill/i },
  { id: "zona-rango", desc: "Rango de zonas Zx/Zy o Zx-Zy", re: /z\s*[1-8]\s*[\/]\s*p?z\s*[1-8]/i },
  { id: "alternancia", desc: "Alternancia '1 Z1 - 1 PROG Z2' (una de cada)", re: /\d\s*z\s*[1-8]\s*-\s*\d\s/i },
  { id: "sep-guiones", desc: "Separador de bloque -------", re: /-{3,}/ },
  { id: "apostrofo", desc: "Apóstrofo/comilla tipográfica (’ ‘ ” “ ′ ″)", re: /[’‘”“′″]/ },
  { id: "calentamiento", desc: "Palabra 'calentamiento' (corta el parseo entero)", re: /\bcalentamiento\b/i },
  { id: "vuelta-calma", desc: "'vuelta a la calma' (corta el parseo entero)", re: /\bvuelta a la calma\b/i },
  { id: "regresiv", desc: "'regresiv*' (corta el parseo entero)", re: /\bregresiv/i },
  { id: "variando", desc: "'variando material/estilo'", re: /\bvariando\b/i },
  { id: "tope", desc: "TOPE / al tope", re: /\btope\b/i },
  { id: "nado-modo", desc: "nado / remadas / patada / brazada (modo)", re: /\bnado\b|\bremad|\bpatada\b|\bbrazada\b|\bpies\b/i },
  { id: "sv-vr", desc: "sv (suave) / vr (variado)", re: /\bsv\b|\bvr\b/i },
]

/* ------------------------------------------------------------------ main - */
const rows = loadAll()
const sesiones = rows.filter((r) => r.description && TYPE_TO_DISC[r.workoutType])

interface Res {
  row: Row; disc: DisciplineCode; status: string; cat: string
  silence: Silence; residuo: string[]; hojas: number
  medidoM: number; medidoS: number
}

const results: Res[] = []
for (const r of sesiones) {
  const disc = TYPE_TO_DISC[r.workoutType]!
  const pr = parseWorkoutDescription(r.description, disc)
  const st = pr.structure
  const silence = st ? detectSilence(st, r.description) : { rampSinMedida: false, progAplanada: false, degenerado: false, perdidaMasiva: false }
  const anySilence = silence.rampSinMedida || silence.progAplanada || silence.degenerado || silence.perdidaMasiva
  let cat: string
  if (pr.status === "unparsed") cat = "UNPARSED"
  else if (pr.status === "partial") cat = "PARTIAL"
  else cat = anySilence ? "SILENCIO" : "OK"

  const residuo: string[] = []
  if (pr.executionNotes) residuo.push(pr.executionNotes)
  for (const w of pr.warnings) {
    const m = w.match(/: "(.+)"$/)
    if (m) residuo.push(m[1]!)
  }
  if (pr.status === "unparsed") residuo.push(r.description)

  const wl = st ? summarizeWorkload(st) : { total_distance_m: 0, total_duration_s: 0, total_reps: 0 }
  results.push({ row: r, disc, status: pr.status, cat, silence, residuo, hojas: st ? leafCount(st) : 0, medidoM: wl.total_distance_m, medidoS: wl.total_duration_s })
}

/* ---- tabla global + por disciplina ---- */
const CATS = ["OK", "SILENCIO", "PARTIAL", "UNPARSED"]
function tabla(label: string, rs: Res[]) {
  const n = rs.length
  const parts = CATS.map((c) => {
    const k = rs.filter((x) => x.cat === c).length
    return `${c}=${k} (${((k / n) * 100).toFixed(1)}%)`
  })
  console.log(`${label.padEnd(12)} n=${String(n).padStart(4)}  ${parts.join("  ")}`)
}

console.log("=".repeat(100))
console.log("COBERTURA DEL PARSER SOBRE EL CORPUS REAL — unidad = sesión completa, texto crudo")
console.log("=".repeat(100))
console.log(`Filas totales en los 2 exports: ${rows.length}`)
console.log(`Sesiones con descripción y disciplina nado/bici/carrera: ${sesiones.length}`)
const distintas = new Set(sesiones.map((r) => `${r.workoutType}::${r.description}`)).size
console.log(`Descripciones DISTINTAS (dedup por texto+disciplina): ${distintas}`)
console.log("")
tabla("TODAS", results)
for (const d of ["natacion", "ciclismo", "carrera"] as DisciplineCode[]) tabla(d, results.filter((r) => r.disc === d))

console.log("")
console.log("--- Desglose del SILENCIO (una sesión puede tener varias señales) ---")
const sil = results.filter((r) => r.cat === "SILENCIO")
console.log(`  ramp sin medida (dosis 0):        ${sil.filter((r) => r.silence.rampSinMedida).length}`)
console.log(`  progresión aplanada a interval:   ${sil.filter((r) => r.silence.progAplanada).length}`)
console.log(`  intervalo degenerado (<=10m):     ${sil.filter((r) => r.silence.degenerado).length}`)
console.log(`  pérdida masiva de contenido:      ${sil.filter((r) => r.silence.perdidaMasiva).length}`)

/* ---- ranking de huecos ---- */
console.log("")
console.log("--- RANKING DE HUECOS DE VOCABULARIO (sesiones NO-OK afectadas) ---")
const noOk = results.filter((r) => r.cat !== "OK")
const rank = PATRONES.map((p) => {
  const hits = noOk.filter((r) => p.re.test(r.row.description))
  const porDisc: Record<string, number> = {}
  for (const h of hits) porDisc[h.disc] = (porDisc[h.disc] ?? 0) + 1
  return { ...p, n: hits.length, porDisc }
}).sort((a, b) => b.n - a.n)
console.log(`(base: ${noOk.length} sesiones no-OK de ${results.length})`)
for (const p of rank) {
  if (p.n === 0) continue
  const dd = Object.entries(p.porDisc).map(([k, v]) => `${k.slice(0, 3)}:${v}`).join(" ")
  console.log(`  ${String(p.n).padStart(4)} (${((p.n / results.length) * 100).toFixed(1)}% del corpus)  ${p.id.padEnd(18)} ${p.desc}   [${dd}]`)
}

/* ---- volumen perdido en natación (oráculo: PlannedDistanceInMeters) ---- */
console.log("")
console.log("--- ORÁCULO DE VOLUMEN (natación: PlannedDistanceInMeters del propio entrenador) ---")
const nat = results.filter((r) => r.disc === "natacion" && r.row.plannedDistanceM && r.row.plannedDistanceM > 0)
let declar = 0, medido = 0
const porCat: Record<string, { d: number; m: number; n: number }> = {}
for (const r of nat) {
  declar += r.row.plannedDistanceM!
  medido += r.medidoM
  const k = r.cat
  porCat[k] ??= { d: 0, m: 0, n: 0 }
  porCat[k]!.d += r.row.plannedDistanceM!
  porCat[k]!.m += r.medidoM
  porCat[k]!.n++
}
console.log(`  n=${nat.length} sesiones de nado con distancia declarada`)
console.log(`  Declarado por él: ${declar.toLocaleString()} m   Medido por el parser: ${Math.round(medido).toLocaleString()} m   → recuperado ${((medido / declar) * 100).toFixed(1)}%`)
for (const c of CATS) {
  const v = porCat[c]
  if (!v) continue
  console.log(`    ${c.padEnd(9)} n=${String(v.n).padStart(3)}  declarado=${v.d.toLocaleString().padStart(9)}  medido=${Math.round(v.m).toLocaleString().padStart(9)}  → ${((v.m / v.d) * 100).toFixed(1)}%`)
}

/* ---- ¿el PARTIAL perdió MEDIDA o solo prosa? ---- */
console.log("")
console.log("--- ¿QUÉ PIERDE UN 'PARTIAL'? (residuo con medida = contenido perdido de verdad) ---")
/** Un residuo "mide" si trae un número con unidad, zona pegada o cadena de reps. */
function residuoMide(s: string): boolean {
  return /\d+\s*[x×]\s*\d|\d+\s*['"]|\d+\s*p?\s*z\s*[1-8]|\bz\s*[1-8]\b|\d{2,}/i.test(s)
}
for (const d of ["natacion", "ciclismo", "carrera"] as DisciplineCode[]) {
  const ps = results.filter((r) => r.disc === d && r.cat === "PARTIAL")
  const conMedida = ps.filter((r) => r.residuo.some(residuoMide))
  console.log(`  ${d.padEnd(9)} partial=${String(ps.length).padStart(3)}  con MEDIDA perdida=${String(conMedida.length).padStart(3)} (${((conMedida.length / (ps.length || 1)) * 100).toFixed(0)}%)  solo prosa=${ps.length - conMedida.length}`)
}
const allP = results.filter((r) => r.cat === "PARTIAL")
const allPM = allP.filter((r) => r.residuo.some(residuoMide))
console.log(`  ${"TOTAL".padEnd(9)} partial=${allP.length}  con MEDIDA perdida=${allPM.length}  solo prosa=${allP.length - allPM.length}`)
console.log("")
console.log("  → ESQUELETO COMPLETO (OK + partial que solo aparta prosa):")
const esqueleto = results.filter((r) => r.cat === "OK" || (r.cat === "PARTIAL" && !r.residuo.some(residuoMide)))
console.log(`    ${esqueleto.length}/${results.length} = ${((esqueleto.length / results.length) * 100).toFixed(1)}% del corpus`)
for (const d of ["natacion", "ciclismo", "carrera"] as DisciplineCode[]) {
  const tot = results.filter((r) => r.disc === d).length
  const e = esqueleto.filter((r) => r.disc === d).length
  console.log(`    ${d.padEnd(9)} ${e}/${tot} = ${((e / tot) * 100).toFixed(1)}%`)
}

/* ---- residuos más frecuentes ---- */
console.log("")
console.log("--- RESIDUOS MÁS FRECUENTES (texto que el parser aparta o no digiere) ---")
const resCount = new Map<string, number>()
for (const r of results) for (const x of r.residuo) {
  const k = x.trim()
  if (!k) continue
  resCount.set(k, (resCount.get(k) ?? 0) + 1)
}
const top = [...resCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)
for (const [k, v] of top) console.log(`  ${String(v).padStart(3)}x  ${k.slice(0, 110)}`)

/* ---- volcado para análisis posterior ---- */
const OUT = "C:/Users/migue/AppData/Local/Temp/claude/C--Users-migue-Desktop-entrenos-online/f5ca59a1-d71c-445f-bbb4-94ad6c5112ed/scratchpad"
writeFileSync(`${OUT}/cobertura-detalle.json`, JSON.stringify(results.map((r) => ({
  disc: r.disc, cat: r.cat, status: r.status, desc: r.row.description,
  plannedM: r.row.plannedDistanceM, plannedH: r.row.plannedDurationHours,
  medidoM: r.medidoM, medidoS: r.medidoS, hojas: r.hojas, silence: r.silence, residuo: r.residuo,
})), null, 1), "utf-8")
console.log("")
console.log(`Detalle volcado en ${OUT}/cobertura-detalle.json`)
