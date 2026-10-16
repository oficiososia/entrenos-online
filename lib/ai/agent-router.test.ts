import { describe, it, expect } from "vitest"

import {
  routeLibraryAgent,
  isSwimAgentIntent,
  wantsSwimBlock,
  wantsSeededFromWorkout,
  looksLikePastedWorkout,
  agentToolNames,
  AGENT_IDS,
  AGENT_META,
} from "@/lib/ai/agent-router"
import { chatTools } from "@/lib/ai/tools"
import { TOOLS_EN_RESERVA } from "@/lib/ai/agent-tools"
import { FUNCIONES_EN_RESERVA, esClaveFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva"

const TODAS_ENCENDIDAS = FUNCIONES_EN_RESERVA.map((f) => f.clave)

/**
 * Solo probamos las ramas DETERMINISTAS (sin LLM). El único caso que llama a
 * gpt-5-nano es "menciona natación sin verbo de crear", que omitimos aquí.
 */
describe("routeLibraryAgent — heurísticas deterministas", () => {
  it("natación + intención de crear → natacion", async () => {
    expect(await routeLibraryAgent({ userText: "genérame una serie de natación Z4" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "crea un entreno de crol con palas" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "dame 8x100 c/1'45 en piscina" })).toBe("natacion")
  })

  it("disciplina activa natación + crear (sin otra disciplina) → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "hazme otra distinta", discipline: "natacion" }),
    ).toBe("natacion")
  })

  it("variar/trabajar un entreno por foco de natación → natacion", async () => {
    expect(await routeLibraryAgent({ userText: "trabaja la patada de este entreno" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "haz una variación con más técnica de brazada" })).toBe("natacion")
    expect(
      await routeLibraryAgent({ userText: "adapta el #123 para corregir la respiración" }),
    ).toBe("natacion")
  })

  it("crear pero de otra disciplina → biblioteca", async () => {
    expect(await routeLibraryAgent({ userText: "genera una familia de ciclismo Z3" })).toBe("biblioteca")
    expect(
      await routeLibraryAgent({ userText: "crea un entreno de carrera", discipline: "natacion" }),
    ).toBe("biblioteca")
  })

  it("sin natación y sin intención de crear → biblioteca", async () => {
    expect(await routeLibraryAgent({ userText: "¿qué es una escalera de peldaños?" })).toBe("biblioteca")
    expect(await routeLibraryAgent({ userText: "busca calentamientos de ciclismo" })).toBe("biblioteca")
    expect(await routeLibraryAgent({ userText: "" })).toBe("biblioteca")
  })

  it("pedir una PIEZA suelta de natación (calentamiento, técnica...) → natacion", async () => {
    expect(await routeLibraryAgent({ userText: "genérame un calentamiento" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "crea una serie de técnica de respiración" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "hazme un cooldown" })).toBe("natacion")
  })

  it("una pieza de OTRA disciplina no se enruta a natacion", async () => {
    expect(await routeLibraryAgent({ userText: "genera un calentamiento de ciclismo" })).toBe("biblioteca")
  })

  it("el registro tiene nombres legibles", () => {
    // El agente de natación se llama como lo llama el entrenador (y como lo
    // llaman sus specs, docs/specs/autoria-directa-entrenador/swim-pro-*.md).
    expect(AGENT_META.natacion.name).toBe("Swim Pro")
    expect(AGENT_META.biblioteca.name).toBe("Agente Biblioteca")
  })
})

describe("wantsSwimBlock — bloque (pieza) vs sesión completa", () => {
  it("detecta piezas sueltas como bloque", () => {
    expect(wantsSwimBlock("genérame un calentamiento")).toBe(true)
    expect(wantsSwimBlock("una serie de técnica con snorkel")).toBe(true)
    expect(wantsSwimBlock("un bloque de patada")).toBe(true)
    expect(wantsSwimBlock("un cooldown enfocado a respiración")).toBe(true)
  })

  it("una sesión/entreno completo NO es bloque", () => {
    expect(wantsSwimBlock("genérame una sesión completa de natación")).toBe(false)
    expect(wantsSwimBlock("crea un entreno de natación")).toBe(false)
    // Aunque mencione 'serie principal', si pide la sesión entera no es bloque.
    expect(wantsSwimBlock("una sesión con una serie principal de Z4")).toBe(false)
  })

  it("texto vacío o sin pieza → false", () => {
    expect(wantsSwimBlock("")).toBe(false)
    expect(wantsSwimBlock("8x100 Z4")).toBe(false)
  })
})

describe("wantsSeededFromWorkout — PARTIR DE (plantilla) vs MODIFICAR (vary)", () => {
  it("partir de / basado en / como este → true (generación sembrada)", () => {
    expect(wantsSeededFromWorkout("haz uno parecido a este pero en Z4")).toBe(true)
    expect(wantsSeededFromWorkout("genera uno basado en este entreno")).toBe(true)
    expect(wantsSeededFromWorkout("crea otro como este para nivel 8")).toBe(true)
    expect(wantsSeededFromWorkout("usa este de plantilla para una serie nueva")).toBe(true)
    expect(wantsSeededFromWorkout("hazme uno en la línea de este")).toBe(true)
    expect(wantsSeededFromWorkout("uno similar a este pero más corto")).toBe(true)
  })

  it("modifica/mejora/varía este → false (es vary, preserva el original)", () => {
    expect(wantsSeededFromWorkout("modifica este entreno con palas")).toBe(false)
    expect(wantsSeededFromWorkout("mejora este cooldown")).toBe(false)
    expect(wantsSeededFromWorkout("varía este enfocado a respiración")).toBe(false)
    expect(wantsSeededFromWorkout("ajústalo para nivel 3")).toBe(false)
    expect(wantsSeededFromWorkout("adapta este a 50m")).toBe(false)
  })

  it("pedir explícitamente uno NUEVO gana a 'modifica' → siembra", () => {
    expect(
      wantsSeededFromWorkout("modifica este pero quiero uno nuevo independiente"),
    ).toBe(true)
    expect(wantsSeededFromWorkout("a partir de este hazme otro distinto")).toBe(true)
  })

  it("texto vacío o neutro → false", () => {
    expect(wantsSeededFromWorkout("")).toBe(false)
    expect(wantsSeededFromWorkout("genérame una serie de Z4")).toBe(false)
  })
})

describe("routeLibraryAgent — PARTIR DE un entreno de natación enruta a natacion", () => {
  it("'haz uno parecido a este de crol' → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "haz uno parecido a este de crol", discipline: "natacion" }),
    ).toBe("natacion")
  })

  it("'basado en este, otra serie de natación en Z5' → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "basado en este, otra serie de natación en Z5" }),
    ).toBe("natacion")
  })
})

/**
 * ENTRENO PEGADO: el coach copia un entreno de natación en el mensaje. Es una
 * petición de natación aunque no diga "natación" ni use un verbo de crear
 * ("me vas a CAMBIAR este entreno para HACERLO con pull y palas" no tiene
 * ninguno). Antes caía al clasificador LLM, que lo mandaba a biblioteca por no
 * ser "un entreno nuevo".
 */
describe("looksLikePastedWorkout — detectar un entreno pegado", () => {
  it("reconoce un entreno pegado en varias líneas", () => {
    expect(
      looksLikePastedWorkout(`Calentamiento: 400 crol suave
4x50 técnica r=15"
8x100 Z4 c/1'40
200 suave`),
    ).toBe(true)
  })

  it("reconoce una sola línea con notación de nado", () => {
    expect(looksLikePastedWorkout("8x100 Z4 c/1'40")).toBe(true)
    expect(looksLikePastedWorkout("10x50 r=20\"")).toBe(true)
  })

  it("no confunde una pregunta con un entreno", () => {
    expect(looksLikePastedWorkout("¿qué es una escalera de peldaños?")).toBe(false)
    expect(looksLikePastedWorkout("hazme un calentamiento")).toBe(false)
    expect(looksLikePastedWorkout("")).toBe(false)
  })
})

describe("routeLibraryAgent — pegar/transformar un entreno enruta a natacion", () => {
  it("pegado + instrucción de cambio → natacion (sin decir 'natación')", async () => {
    expect(
      await routeLibraryAgent({
        userText: `me vas a cambiar este entreno para hacerlo con pull y palas manteniendo el objetivo:
400 suave
8x100 Z4 c/1'40
200 suave`,
      }),
    ).toBe("natacion")
  })

  it("solo el pegado, sin instrucción → natacion (para ofrecer transformarlo)", async () => {
    expect(
      await routeLibraryAgent({
        userText: `400 crol
8x100 Z4 c/1'40
200 espalda`,
      }),
    ).toBe("natacion")
  })

  it("transformar un entreno de natación referenciado → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "cámbiame este entreno de crol para hacerlo con palas" }),
    ).toBe("natacion")
  })

  it("un entreno de OTRA disciplina pegado no se enruta a natacion", async () => {
    expect(
      await routeLibraryAgent({
        userText: "cámbiame este entreno de bici: 3x10' Z4 r=5'",
      }),
    ).toBe("biblioteca")
  })
})

/**
 * LA DISCIPLINA QUE TIENE DELANTE MANDA (defecto del 2026-08-27).
 *
 * Abrió el copiloto dentro de la rejilla de carrera·Z7·desarrollo·N10 y le
 * contestó Swim Pro, que además le preguntó si la piscina era de 25 o de 50 m.
 * Su frase, palabra por palabra, es el primer caso de aquí abajo.
 */
describe("routeLibraryAgent — en carrera o ciclismo NO puede contestar Swim Pro", () => {
  it("SU frase en la rejilla de carrera («con aletas y palas») → biblioteca", async () => {
    expect(
      await routeLibraryAgent({
        userText:
          "quiero que este bloque de activar y recuperar generes uno nuevo con aletas y palas en base a este",
        discipline: "carrera",
      }),
    ).toBe("biblioteca")
  })

  it("«bloque», «pieza» y «calentamiento» son del catálogo entero, no de la piscina", async () => {
    for (const discipline of ["carrera", "ciclismo"] as const) {
      expect(await routeLibraryAgent({ userText: "genérame un calentamiento", discipline })).toBe(
        "biblioteca",
      )
      expect(
        await routeLibraryAgent({ userText: "hazme otra pieza de técnica", discipline }),
      ).toBe("biblioteca")
      expect(
        await routeLibraryAgent({ userText: "crea un bloque nuevo en base a este", discipline }),
      ).toBe("biblioteca")
    }
  })

  it("un entreno pegado en una vista de carrera es de carrera", async () => {
    expect(
      await routeLibraryAgent({
        userText: "8x400 r=90\"\n6x800 r=2'\n4x1000 r=2'30\"",
        discipline: "carrera",
      }),
    ).toBe("biblioteca")
  })

  it("NOMBRAR el deporte sí saca el turno de la disciplina activa", async () => {
    expect(
      await routeLibraryAgent({
        userText: "genérame una serie de natación Z4",
        discipline: "carrera",
      }),
    ).toBe("natacion")
    expect(
      await routeLibraryAgent({ userText: "hazme un entreno de crol", discipline: "ciclismo" }),
    ).toBe("natacion")
  })

  it("sin disciplina afirmada la puerta no se cierra: el léxico sigue mandando", async () => {
    expect(await routeLibraryAgent({ userText: "genérame un calentamiento" })).toBe("natacion")
    expect(
      await routeLibraryAgent({ userText: "genérame un calentamiento", discipline: null }),
    ).toBe("natacion")
  })
})

/**
 * DESVÍO A NATACIÓN DESDE /chat: `/chat` manda SIEMPRE planningContext, así que
 * no pasa por routeLibraryAgent. `isSwimAgentIntent` es el filtro que detecta
 * una petición de natación (técnica, edición de parte, crear/variar/pegar) para
 * que la ruta la mande al AGENTE NATACIÓN (único con generate_swim_technique_block
 * y edit_swim_part) en vez de al de planificación, que solo selecciona catálogo.
 */
describe("isSwimAgentIntent — desvío a natación desde /chat", () => {
  it("BLOQUE DE TÉCNICA por una carencia (hallazgo de QA) → true", () => {
    expect(isSwimAgentIntent("hazme técnica de nado, se le cae el codo al respirar")).toBe(true)
    expect(isSwimAgentIntent("hazme un bloque de técnica, se le cae el codo en el agarre")).toBe(true)
    expect(isSwimAgentIntent("necesita técnica de respiración bilateral")).toBe(true)
    expect(isSwimAgentIntent("un bloque de técnica de patada de 400")).toBe(true)
  })

  it("CAMBIAR SOLO UNA PARTE dejando el resto → true (edit_swim_part)", () => {
    expect(isSwimAgentIntent("cámbiame el main dejando el resto")).toBe(true)
    expect(isSwimAgentIntent("cámbiame solo el main")).toBe(true)
    expect(isSwimAgentIntent("regenera la técnica pero deja lo demás igual")).toBe(true)
    expect(isSwimAgentIntent("otro calentamiento para este entreno manteniendo el resto")).toBe(true)
  })

  it("crear/variar/transformar/pegar natación → true", () => {
    expect(isSwimAgentIntent("genérame una serie de natación Z4")).toBe(true)
    expect(isSwimAgentIntent("crea un entreno de crol con palas")).toBe(true)
    expect(isSwimAgentIntent("cámbiame este entreno de crol para hacerlo con palas")).toBe(true)
    expect(isSwimAgentIntent("8x100 Z4 c/1'40")).toBe(true)
  })

  it("intención de planificación pura o vacío → false (se queda en planificación)", () => {
    expect(isSwimAgentIntent("prepárame la semana de Juan")).toBe(false)
    expect(isSwimAgentIntent("¿cómo va el microciclo actual?")).toBe(false)
    expect(isSwimAgentIntent("resume la semana")).toBe(false)
    expect(isSwimAgentIntent("")).toBe(false)
  })

  it("otra disciplina no se desvía a natación → false", () => {
    expect(isSwimAgentIntent("hazme un bloque de técnica de carrera")).toBe(false)
    expect(isSwimAgentIntent("cámbiame el main de bici dejando el resto")).toBe(false)
    expect(isSwimAgentIntent("crea un entreno de ciclismo Z3")).toBe(false)
  })
})

/**
 * El REGISTRO de agentes (AGENT_META + agentToolNames) es la fuente de verdad
 * que consumen a la vez `app/api/chat/route.ts` (selecciona las tools reales) y
 * la pantalla `/agentes` (se lo enseña al coach). Estos tests son el candado:
 * si el router cambia y la pantalla se quedase obsoleta, aquí se ve.
 */
describe("registro de agentes — la pantalla /agentes no puede mentir", () => {
  it("AGENT_IDS cubre TODOS los agentes del registro, sin repetir", () => {
    const ids = Object.keys(AGENT_META)
    expect([...AGENT_IDS].sort()).toEqual([...ids].sort())
    expect(new Set(AGENT_IDS).size).toBe(AGENT_IDS.length)
  })

  it("cada agente se describe a sí mismo (nombre, qué hace y cuándo responde)", () => {
    for (const id of AGENT_IDS) {
      const meta = AGENT_META[id]
      expect(meta.id).toBe(id)
      expect(meta.name.trim().length).toBeGreaterThan(0)
      expect(meta.description.trim().length).toBeGreaterThan(0)
      expect(meta.whenRouted.trim().length).toBeGreaterThan(0)
      expect(["transversal", "scoped"]).toContain(meta.knowledgeScope)
    }
  })

  it("cada agente tiene tools, sin duplicados, y todas existen en chatTools", () => {
    const registered = new Set(Object.keys(chatTools))
    for (const id of AGENT_IDS) {
      const tools = agentToolNames(id)
      expect(tools.length).toBeGreaterThan(0)
      expect(new Set(tools).size).toBe(tools.length)
      // Nada de tools fantasma: la pantalla no puede anunciar lo que no existe.
      expect(tools.filter((t) => !registered.has(t))).toEqual([])
    }
  })

  it("no hay tools huérfanas: toda tool de chatTools la alcanza algún agente (con la reserva encendida)", () => {
    const reachable = new Set(AGENT_IDS.flatMap((id) => agentToolNames(id, TODAS_ENCENDIDAS)))
    const orphans = Object.keys(chatTools).filter((t) => !reachable.has(t))
    expect(orphans).toEqual([])
  })
})

/**
 * El copiloto NO escribe la estructura del plan por detrás del mapa de
 * temporada: las tools que la escriben (`TOOLS_EN_RESERVA`) solo existen con
 * su función en reserva encendida (16-oct-2026).
 */
describe("tools en reserva — la estructura del plan es del mapa", () => {
  it("cada tool en reserva existe en chatTools y apunta a una función del catálogo", () => {
    const registered = new Set(Object.keys(chatTools))
    for (const [tool, clave] of Object.entries(TOOLS_EN_RESERVA)) {
      expect(registered.has(tool), tool).toBe(true)
      expect(esClaveFuncionEnReserva(clave), `${tool} → ${clave}`).toBe(true)
    }
  })

  it("por defecto (nada encendido) ningún agente tiene una tool en reserva", () => {
    for (const id of AGENT_IDS) {
      const tools = agentToolNames(id)
      expect(tools.filter((t) => t in TOOLS_EN_RESERVA), id).toEqual([])
    }
  })

  it("el agente fijado «Planificación» sin reserva no tiene adjust_microcycle_load (tipo de semana)", () => {
    expect(agentToolNames("planificacion", [])).not.toContain("adjust_microcycle_load")
    expect(agentToolNames("planificacion", [])).toContain("propose_microcycle_plan")
  })

  it("encender una función devuelve SOLO sus tools", () => {
    const conMotor = agentToolNames("planificacion", ["motor_foto"])
    expect(conMotor).toEqual(
      expect.arrayContaining([
        "shape_foto_distribution",
        "adjust_plan_volume",
        "adjust_global_volume",
        "adjust_microcycle_load",
        "set_inverse",
      ]),
    )
    expect(conMotor).not.toContain("set_period_objective")
    expect(conMotor).not.toContain("compose_mesocycle")

    expect(agentToolNames("planificacion", ["objetivos_periodo"])).toContain("set_period_objective")
    expect(agentToolNames("planificacion", ["objetivos_bloques"])).toContain("compose_mesocycle")
  })
})
