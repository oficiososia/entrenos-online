import { describe, it, expect } from "vitest"
import { asSchema } from "ai"

import { chatTools } from "@/lib/ai/tools"

/**
 * LA LEY DE LOS ESQUEMAS DE TOOL, cobrada a las 40 a la vez.
 *
 * ── DE DÓNDE SALE ──────────────────────────────────────────────────────────
 * Del 27 de agosto. Dos turnos con la MISMA frase del entrenador —«añádeme una
 * columna más larga a esta rejilla, solo propónmela»— anunciaron
 * `grow_cell_matrix`, se quedaron en `input-streaming` 46 y 25 minutos y
 * devolvieron CERO caracteres. Costaron $2,58: el 44,3 % del gasto de la app en
 * toda su vida. El input congelado en `ai_messages.tool_calls` fue, literal:
 *
 *     {"modo":"columna","sentido":"arriba","block_id":511,"volumenes":[]}
 *
 * `volumenes` no lo usa `modo:"columna"`. El modelo abrió el array para decir
 * «aquí no hay nada» y el esquema no admitía esa frase, porque
 * `.min(1)` viajaba como `"minItems": 1`. No había salida: ni `[]`, ni `null`.
 * Los dos turnos que SÍ funcionaron ese día iban en `columna_a_mano`, el único
 * modo que usa el campo.
 *
 * ── LA LEY ─────────────────────────────────────────────────────────────────
 * Un campo OPCIONAL tiene que tener SIEMPRE un valor neutro representable. Un
 * mínimo de cardinalidad (`minItems`) sobre un campo opcional se lo quita justo
 * en los modos en los que el campo no aplica — que son aquellos en los que el
 * modelo necesita decir «vacío».
 *
 * El mínimo no se pierde: se mueve al `execute`, que SÍ sabe en qué modo está y
 * puede contestar con la frase entera («Con modo=columna_a_mano hay que pasar
 * `volumenes`…») en vez de con un "Datos no válidos". El tipo no sabe el modo.
 *
 * ── POR QUÉ UN TEST Y NO UNA UNIÓN DISCRIMINADA ────────────────────────────
 * Partir el input en una unión por `modo` arregla UNA tool y deja las otras 39
 * a merced del siguiente despiste. Peor: medido con ajv sobre el JSON Schema
 * real, la unión RECHAZA el input del 27-ago igual que el esquema de entonces
 * —pasa de «minItems» a «additionalProperties»—, así que el turno habría
 * seguido sin devolver nada. Este test cubre las 40 y las que vengan.
 *
 * Se mide el JSON Schema CONVERTIDO, no el zod: leer el zod a ojo fue
 * exactamente lo que dejó pasar el `.min(1)` durante cuatro meses.
 */

/** Ramas de un `anyOf`/`oneOf` (lo que zod genera para `.nullable()`). */
function ramas(node: unknown): Array<Record<string, unknown>> {
  if (node == null || typeof node !== "object") return []
  const n = node as Record<string, unknown>
  const alternativas = (n.anyOf ?? n.oneOf) as unknown[] | undefined
  if (Array.isArray(alternativas)) return alternativas.flatMap(ramas)
  return [n]
}

/** ¿Alguna rama admite `null`? Entonces el modelo tiene una salida neutra. */
function admiteNull(node: unknown): boolean {
  return ramas(node).some((r) => {
    const t = r.type
    return t === "null" || (Array.isArray(t) && t.includes("null"))
  })
}

interface Trampa {
  tool: string
  ruta: string
  patron: string
}

/**
 * Recorre el JSON Schema buscando el mínimo de cardinalidad sobre lo opcional.
 *
 * `hayNeutro` viaja aparte a propósito: la rama `{"type":"null"}` de un
 * `.nullable()` es HERMANA del array, no su hija, así que al bajar a la rama
 * del array se perdería de vista y un array legítimamente anulable saldría
 * marcado. Se calcula una vez arriba y se hereda.
 */
function buscarTrampas(
  tool: string,
  node: unknown,
  ruta: string,
  opcional: boolean,
  out: Trampa[],
  visto: Set<unknown>,
  hayNeutro = false,
): void {
  if (node == null || typeof node !== "object") return
  if (visto.has(node)) return
  visto.add(node)

  const neutro = hayNeutro || admiteNull(node)

  for (const rama of ramas(node)) {
    if (rama !== node) {
      buscarTrampas(tool, rama, ruta, opcional, out, visto, neutro)
      continue
    }

    // Array opcional con `minItems >= 1`: abierto el `[`, no hay `]` legal y no
    // hay valor neutro. Es la trampa del 27-ago, literal.
    if (
      rama.type === "array" &&
      typeof rama.minItems === "number" &&
      rama.minItems >= 1 &&
      opcional &&
      !neutro
    ) {
      out.push({ tool, ruta, patron: `array opcional · minItems:${rama.minItems}` })
    }

    // Objeto opcional que no puede cerrarse vacío: la misma forma, otro tipo.
    if (
      rama.type === "object" &&
      typeof rama.minProperties === "number" &&
      rama.minProperties >= 1 &&
      opcional &&
      !neutro
    ) {
      out.push({
        tool,
        ruta,
        patron: `objeto opcional · minProperties:${rama.minProperties}`,
      })
    }

    const req = new Set(Array.isArray(rama.required) ? (rama.required as string[]) : [])
    for (const [k, v] of Object.entries((rama.properties ?? {}) as Record<string, unknown>)) {
      buscarTrampas(tool, v, ruta ? `${ruta}.${k}` : k, !req.has(k), out, visto)
    }
    if (rama.items) buscarTrampas(tool, rama.items, `${ruta}[]`, false, out, visto)
  }
}

/** El JSON Schema REAL de cada tool: el mismo que el SDK manda al proveedor. */
function esquemasDeLasTools(): Array<[string, unknown]> {
  return Object.entries(chatTools).map(([name, t]) => {
    const inputSchema = (t as { inputSchema: unknown }).inputSchema
    return [name, asSchema(inputSchema as never).jsonSchema] as [string, unknown]
  })
}

describe("esquemas de tool — ningún campo opcional sin valor neutro", () => {
  it("las 40 tools tienen esquema convertible a JSON Schema", () => {
    const esquemas = esquemasDeLasTools()
    expect(esquemas.length).toBeGreaterThanOrEqual(40)
    for (const [name, js] of esquemas) {
      expect(js, `${name} no produjo JSON Schema`).toBeTruthy()
      expect((js as Record<string, unknown>).type, `${name} no es un objeto`).toBe("object")
    }
  })

  it("ninguna tool prohíbe el valor vacío en un campo OPCIONAL", () => {
    const trampas: Trampa[] = []
    for (const [name, js] of esquemasDeLasTools()) {
      buscarTrampas(name, js, "", false, trampas, new Set())
    }

    expect(
      trampas,
      trampas.length === 0
        ? ""
        : "Campo(s) opcional(es) con un mínimo de cardinalidad — el modelo no puede " +
          "decir «aquí no hay nada» y el turno se queda en input-streaming (27-ago, $2,58):\n" +
          trampas.map((t) => `  · ${t.tool}.${t.ruta} → ${t.patron}`).join("\n") +
          "\nQuita el mínimo del tipo y compruébalo en el `execute`, que sí sabe el modo.",
    ).toEqual([])
  })

  it("grow_cell_matrix.volumenes admite el input que congeló el 27-ago", () => {
    const js = Object.fromEntries(esquemasDeLasTools())["grow_cell_matrix"] as Record<
      string,
      unknown
    >
    const volumenes = (js.properties as Record<string, Record<string, unknown>>).volumenes
    // El `minItems` no puede volver por ninguna de las ramas de `.nullable()`.
    for (const r of ramas(volumenes)) {
      expect(r.minItems, "volvió el minItems que costó $2,58").toBeUndefined()
    }
    // Y el tope de 4 dosis sigue ahí: quitar el mínimo no es quitar el máximo.
    expect(ramas(volumenes).some((r) => r.maxItems === 4)).toBe(true)
  })

  it("edit_swim_part.segments admite el vacío cuando la sesión viene pegada", () => {
    const js = Object.fromEntries(esquemasDeLasTools())["edit_swim_part"] as Record<
      string,
      unknown
    >
    const segments = (js.properties as Record<string, Record<string, unknown>>).segments
    for (const r of ramas(segments)) {
      expect(r.minItems).toBeUndefined()
    }
    expect(ramas(segments).some((r) => r.maxItems === 12)).toBe(true)
  })
})
