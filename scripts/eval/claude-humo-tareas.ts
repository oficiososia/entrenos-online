/**
 * claude-humo-tareas.ts — PRUEBA DE HUMO de la migración a Claude (14-dic-2026):
 * UNA llamada real por tarea de `lib/ai/model-config.ts`, por las funciones
 * del código (no se reescriben prompts salvo donde la llamada vive dentro de
 * una ruta de Next que no exporta nada: `week_generation`, copiado y dicho).
 *
 * Por tarea apunta (con `claude-contador.ts`, que mira el cable): ¿400?,
 * ¿valida el esquema zod?, latencia, tokens, coste, `stop_reason`, ¿refusal?,
 * ¿fallback de servidor?, `tool_choice` y si fue por salida nativa o por la
 * herramienta `json`.
 *
 * QUÉ ESCRIBE: NADA en la base. Lee (service role) piezas, corpus y catálogo
 * del entrenador; `recordAiUsage` no encuentra usuario y no inserta. En disco,
 * `scripts/eval/_claude-humo.json`.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/claude-humo-tareas.ts [--solo=t1,t2] [--tope=5]
 */

import "./shims/server-only-stub.cjs";

process.loadEnvFile("C:/Users/migue/Desktop/entrenos-online/.env.local");

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";

import {
  LLAMADAS,
  esperarApuntes,
  etiquetar,
  gastoTotal,
  guardarLlamadas,
  instalarContador,
  resumenDe,
} from "./claude-contador";

instalarContador();

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const args = process.argv.slice(2);
const solo = args.find((a) => a.startsWith("--solo="))?.slice(7).split(",");
const TOPE = Number(args.find((a) => a.startsWith("--tope="))?.slice(7) ?? "5");
const SALIDA = args.find((a) => a.startsWith("--salida="))?.slice(9) ?? "scripts/eval/_claude-humo.json";
const PROGRESION_DIR = "C:/Users/migue/Desktop/entrenos-online/scripts/eval/_bucle/progresion-v2/prueba";

interface Resultado {
  tarea: string;
  ok: boolean;
  validaEsquema: boolean | null;
  nota: string;
  salida?: unknown;
  error?: string;
}
const RESULTADOS: Resultado[] = [];

async function caso(tarea: string, fn: () => Promise<{ valida: boolean | null; nota: string; salida?: unknown }>) {
  if (solo && !solo.includes(tarea)) return;
  if (gastoTotal() > TOPE) {
    console.log(`  ⏸ ${tarea}: tope de ${TOPE} $ alcanzado`);
    return;
  }
  etiquetar(tarea);
  const t0 = Date.now();
  process.stdout.write(`→ ${tarea}… `);
  try {
    const r = await fn();
    await esperarApuntes();
    RESULTADOS.push({ tarea, ok: true, validaEsquema: r.valida, nota: r.nota, salida: r.salida });
    const s = resumenDe(tarea);
    console.log(
      `ok ${Date.now() - t0} ms · ${s.llamadas} llamada(s) · $${s.coste.toFixed(4)} · stops ${s.stops.join("/")} · ${r.nota.slice(0, 140)}`,
    );
  } catch (e) {
    await esperarApuntes();
    const msg = (e as Error)?.stack ?? String(e);
    RESULTADOS.push({ tarea, ok: false, validaEsquema: false, nota: "lanzó", error: msg.slice(0, 1500) });
    console.log(`FALLO ${Date.now() - t0} ms: ${(e as Error)?.message?.slice(0, 300)}`);
  }
}

async function main() {
  const { modelFor } = await import("@/lib/ai/model-config");
  const { generateObjectGuarded } = await import("@/lib/ai/generate-object-guarded");
  const { costeDeUso } = await import("@/lib/corpus/resumen-core");

  // ── swim_session + workout_explain ─────────────────────────────────────
  let sesionNado: unknown = null;
  await caso("swim_session", async () => {
    const { generateSwimSession } = await import("@/lib/ai/swim-generator");
    const { isValidStructure } = await import("@/lib/workouts/structure");
    const s = await generateSwimSession(db as never, {
      objective_code: "desarrollo_progresion",
      zone_code: "Z4",
      level_n: 6,
      pool_length_m: 25,
      notes: "Grupo de máster, piscina de 25.",
    });
    sesionNado = s;
    const valida = isValidStructure(s.structure);
    return {
      valida,
      nota: `${s.segments?.length ?? "?"} bloques · ${(s as { total_volume_m?: number }).total_volume_m ?? "?"} m · ${s.segments?.map((x) => x.text).join(" | ").slice(0, 300)}`,
      salida: s,
    };
  });

  await caso("workout_explain", async () => {
    if (!sesionNado) throw new Error("sin sesión de natación de la que partir");
    const { reviewSwimSession } = await import("@/lib/ai/swim/expert-review");
    const r = await reviewSwimSession(sesionNado as never, { objectiveCode: "desarrollo_progresion" } as never);
    return { valida: r.verdict !== "blocked" ? true : null, nota: `veredicto ${r.verdict} · nota ${r.overall} · ${r.issues.length} avisos`, salida: r };
  });

  // ── season_history_summary ─────────────────────────────────────────────
  await caso("season_history_summary", async () => {
    const { sesionesDeTemporada } = await import("@/lib/corpus/sesiones");
    const { leerPalabrasDelRoster } = await import("@/lib/corpus/nombres-del-roster");
    const { resumirTemporada } = await import("@/lib/corpus/resumen-core");
    const { data: temps, error } = await db.from("corpus_temporadas").select("id, desde, hasta, perfil_id").order("desde", { ascending: false }).limit(8);
    if (error || !temps?.length) throw new Error(`sin temporadas: ${error?.message}`);
    // La más reciente con un tamaño razonable (≤ 450 días planificados).
    for (const t of temps) {
      const l = await sesionesDeTemporada(db as never, t.id);
      if (!l.ok || l.sesiones.length < 60 || l.sesiones.length > 700) continue;
      const roster = await leerPalabrasDelRoster(db as never, "9388b85d-83e4-49c9-8627-af64c789cb37");
      if (!roster.ok) throw new Error("roster");
      const r = await resumirTemporada({ temporada: { desde: t.desde, hasta: t.hasta }, sesiones: l.sesiones, palabrasDelRoster: roster.palabras });
      if (!r.ok) throw r.error;
      const coste = costeDeUso(r.usage, r.modelo);
      return {
        valida: true,
        nota: `${l.sesiones.length} días · ${t.desde}→${t.hasta} · coste según la app $${coste} · bloques ${(r.resumen as { bloques?: unknown[] }).bloques?.length ?? "?"}`,
        salida: { temporada: t.id, resumen: r.resumen, usage: r.usage },
      };
    }
    throw new Error("ninguna temporada de tamaño razonable");
  });

  // ── week_progression_review ─────────────────────────────────────────────
  await caso("week_progression_review", async () => {
    const { pedirRevisionDeLaSemana } = await import("@/lib/ai/progresion-semana-modelo");
    const prompt = readFileSync(`${PROGRESION_DIR}/prompt-1-hibrido.md`, "utf8");
    const r = await pedirRevisionDeLaSemana(prompt);
    if (!r.ok) return { valida: false, nota: `ok:false ${r.causa}: ${r.error}`, salida: r };
    return { valida: true, nota: `${r.sesiones.length} sesiones · coste app $${r.coste?.costUsd?.toFixed(4)} · avisos ${r.avisos.length}`, salida: r };
  });

  // ── week_generation (copia del esquema y del sistema de la ruta) ───────
  await caso("week_generation", async () => {
    const { zonasParaPrompt } = await import("@/lib/zones");
    const { violacionesDeBloques } = await import("@/lib/workouts/ley-dura-de-la-propuesta");
    const Z = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;
    const D = ["natacion", "ciclismo", "carrera"] as const;
    const O = ["mantenimiento", "desarrollo_activar", "desarrollo_habilidad", "desarrollo_progresion", "desarrollo_generico"] as const;
    const NewWorkoutSchema = z.object({
      name: z.string(),
      description: z.string(),
      structure: z.object({
        blocks: z.array(z.object({ duration_s: z.number().int().positive(), zone_code: z.enum(Z), discipline_code: z.enum(D), notes: z.string().nullable() })).min(1),
      }),
      meta: z.object({
        discipline_code: z.enum(D),
        primary_zone: z.enum(Z),
        level_n: z.number().int().min(1).max(10),
        objective_code: z.enum(O),
        tags: z.array(z.string()),
        total_duration_s: z.number().int().positive(),
      }),
      rationale: z.string(),
    });
    const ruta = readFileSync("app/api/ai/generate-week-v2/route.ts", "utf8");
    // El sistema TAL CUAL de la ruta (de «Eres un entrenador…» a la regla 8), con las zonas de carrera.
    const m = ruta.match(/system: `(Eres un entrenador experto de triatlón[\s\S]*?)`,\r?\n\s*prompt: promptDelIntento/);
    if (!m) throw new Error("no encuentro el sistema de la ruta");
    const system = m[1]!.replace("${catalogDisc}", "carrera").replace("${zonasParaPrompt(catalogDisc)}", zonasParaPrompt("carrera"));
    const prompt = `Genera un workout para este slot:
- Disciplina: carrera
- Zona principal: Z4
- Duración objetivo: 50-60 minutos
- Tipo de sesión: quality
- Metodología: Cejuela
- Nivel atleta (1-10): 6

Tags válidos (usa 2-4): umbral, series, tempo, rodaje, cuestas

El campo rationale debe ser 1 frase en español explicando por qué este workout.
La suma de duration_s de todos los bloques debe estar entre 3000 y 3600 segundos.
Usa solo zonas válidas: ${Z.join(", ")}. Si la zona principal del slot es Z1 o Z2, genera un workout COMPLETO en esa zona — no lo escales a Z3.`;
    const r = await generateObjectGuarded({ model: modelFor("week_generation"), schema: NewWorkoutSchema, system, prompt });
    const v = violacionesDeBloques(r.object.structure.blocks as never, "carrera", "Z4");
    const total = r.object.structure.blocks.reduce((s, b) => s + b.duration_s, 0);
    return { valida: true, nota: `${r.object.name} · ${r.object.structure.blocks.length} bloques · ${total} s · ley dura: ${v.length ? v.join("; ") : "OK"} · coste app $${costeDeUso(r.usage, "anthropic/claude-sonnet-5-5")}`, salida: r.object };
  });

  // ── workout_variation (calentamientos de bici/carrera) ─────────────────
  await caso("workout_variation", async () => {
    const { proposeBikeRunWarmups } = await import("@/lib/ai/bike/warmup-proposals");
    const r = await proposeBikeRunWarmups(db as never, { discipline: "ciclismo", mainZone: "Z4", mainDurationS: 1800, count: 2 } as never);
    const props = (r as { proposals?: Array<{ texto?: string }> }).proposals ?? [];
    return { valida: true, nota: `${props.length} propuestas · ${props.map((p) => p.texto).join(" || ")}`, salida: r };
  });

  // ── workout_modify: (a) el `structureFromModel` del copiloto (Opus, esquema RECURSIVO → herramienta json sin forzar) ──
  await caso("workout_modify", async () => {
    const { structureFromModel } = await import("@/lib/ai/tools");
    const base = {
      version: 1,
      steps: [
        { kind: "interval", distance_m: 2000, zone: "Z1", label: "calentamiento" },
        { kind: "repeat", reps: 6, children: [{ kind: "interval", distance_m: 1000, zone: "Z4" }, { kind: "rest", duration_s: 90 }] },
        { kind: "interval", distance_m: 1000, zone: "Z1", label: "vuelta a la calma" },
      ],
    };
    const r = await structureFromModel({
      base: base as never,
      discipline: "carrera",
      zone: "Z4",
      description: "6x1000 Z4 r=1'30\"",
      instruction: "Hazlo más corto: 4 series en vez de 6, el resto igual.",
      kind: "modify",
    } as never);
    return { valida: r.ok, nota: r.ok ? JSON.stringify(r.structure).slice(0, 300) : `ok:false ${r.error}`, salida: r };
  });

  // ── period_objective_interpretation ─────────────────────────────────────
  await caso("period_objective_interpretation", async () => {
    const { interpretPeriodObjective } = await import("@/lib/ai/tools");
    const r = await interpretPeriodObjective({
      discipline: "run",
      freeText: "Estas cuatro semanas quiero subir el umbral, con algo de series largas y menos rodaje suave.",
      methodologyName: "Cejuela",
      phase: "Específico",
      limiter: null,
    });
    if (!r.ok) return { valida: false, nota: `ok:false ${r.error}` };
    const o = r.object as { zone_delta?: Record<string, number> };
    const suma = Object.values(o.zone_delta ?? {}).reduce((s, x) => s + (x ?? 0), 0);
    return { valida: true, nota: `${JSON.stringify(r.object).slice(0, 260)} · suma delta ${suma}`, salida: r.object };
  });

  // ── season_brief_interpretation ─────────────────────────────────────────
  await caso("season_brief_interpretation", async () => {
    const sb = await import("@/lib/ai/season-brief");
    const blk = (i: number, phaseName: string, startDate: string, endDate: string, weeks: number) => ({
      mesocycleId: `${i}${i}${i}${i}${i}${i}${i}${i}-${i}${i}${i}${i}-4${i}${i}${i}-8${i}${i}${i}-${String(i).repeat(12)}`,
      blockIndex: i, phaseName, startDate, endDate, weeks, currentMode: null, currentLimiter: null, currentObjective: null, currentDisciplines: [],
    });
    const ctx = {
      planName: "Ironman Vitoria 2027", planStartDate: "2026-08-10", planEndDate: "2026-12-20", methodologyName: "Cejuela",
      eventName: "Ironman Vitoria", eventDate: "2026-12-20", eventDistance: "ironman",
      blocks: [blk(1, "Base", "2026-08-10", "2026-09-06", 4), blk(2, "Específico", "2026-09-07", "2026-10-25", 7), blk(3, "Puesta a punto", "2026-10-26", "2026-12-20", 8)],
    };
    const brief = "Primero quiero base aeróbica y técnica de nado, mucha Z1-Z2 en bici. Luego específico de ironman: bici larga con bloques en Z3 y carrera tras bici. Al final afinar y bajar volumen, mantener algo de intensidad en carrera.";
    const r = await generateObjectGuarded({
      model: modelFor("season_brief_interpretation"),
      schema: sb.seasonBriefLlmSchema,
      schemaName: "SeasonBriefInterpretation",
      system: sb.buildSeasonBriefSystemPrompt(ctx as never),
      prompt: sb.buildSeasonBriefUserPrompt(ctx as never, brief),
    });
    const san = sb.sanitizeSeasonBriefOutput(r.object, ctx as never);
    return { valida: true, nota: `${r.object.blocks.length} bloques · ${r.object.summary?.slice(0, 160)} · coste app $${costeDeUso(r.usage, "anthropic/claude-sonnet-5-5")}`, salida: { object: r.object, saneado: san } };
  });

  // ── Las tres tareas SIN LLAMANTE (solo se prueba que el modelo y sus ajustes no dan 400) ──
  for (const tarea of ["methodology_suggestion", "mesocycle_refinement", "conversational_draft_extraction"] as const) {
    await caso(tarea, async () => {
      const r = await generateObjectGuarded({
        model: modelFor(tarea),
        schema: z.object({ propuesta: z.string(), motivo: z.string(), confianza: z.number().min(0).max(1) }),
        system: "Eres el asistente de un entrenador de triatlón. Contesta en español.",
        prompt:
          tarea === "methodology_suggestion"
            ? "Atleta de 38 años, 8 h/semana, objetivo medio ironman en 20 semanas. ¿Qué metodología (Cejuela, polarizado, piramidal) y por qué?"
            : tarea === "mesocycle_refinement"
              ? "Propuesta determinista: Base 6 sem, Construcción 6 sem, Específico 4, Taper 2. El atleta viaja la semana 9. ¿Qué retocarías?"
              : "Del alta: «Se llama Lucía, hace 6 horas a la semana, nada fatal, quiere bajar de 5 h en el medio ironman de junio». Extrae lo que falte como propuesta.",
      });
      return { valida: true, nota: r.object.propuesta.slice(0, 160), salida: r.object };
    });
  }

  // ── message_draft ────────────────────────────────────────────────────────
  await caso("message_draft", async () => {
    const { draftCoachReply } = await import("@/lib/ai/messages/draft");
    const { data: atl } = await db.from("athletes").select("id, first_name").eq("is_test", true).limit(1);
    const a = atl?.[0];
    if (!a) throw new Error("sin atleta de prueba");
    const ahora = new Date().toISOString();
    const texto = await draftCoachReply(db as never, {
      athleteId: a.id,
      athleteName: a.first_name ?? "Carla",
      citation: null,
      messages: [
        { id: "m1", sender: "athlete", body: "Hola! Ayer en las series de bici me noté sin fuerza desde la tercera, ¿bajo la intensidad el jueves?", created_at: ahora } as never,
      ],
    });
    return { valida: texto != null, nota: (texto ?? "(vacío)").slice(0, 220), salida: texto };
  });

  // ── workout_parse: el clasificador del router + entender un calentamiento suyo ──
  await caso("workout_parse", async () => {
    const { routeLibraryAgent } = await import("@/lib/ai/agent-router");
    const agente = await routeLibraryAgent({ userText: "Tengo un nado de 2000 que me gusta, ¿lo dejas como plantilla con otra cosa al final?", discipline: "natacion" });
    const { entenderCalentamiento } = await import("@/lib/ai/swim/warmup-understanding");
    const { cargarPiezaDeCalentamiento } = await import("@/lib/ai/swim/warmup-piece-source");
    const { pieza } = await cargarPiezaDeCalentamiento(db as never, "16cf0f50-d48d-40da-b4c4-3329a458b602");
    if (!pieza) throw new Error("sin pieza");
    const l = await entenderCalentamiento(db as never, { textoCrudo: pieza.textoCrudo, mainZone: "Z3", textoPosterior: "800 LOCOMOTOR Z1-Z3 200Z1", poolLengthM: 25, levelN: null });
    return { valida: true, nota: `router→${agente} · ${l.lectura.tramos.length} tramos · avisos ${l.avisos.length}`, salida: { agente, lectura: l.lectura, avisos: l.avisos } };
  });

  // ── workout_request ──────────────────────────────────────────────────────
  await caso("workout_request", async () => {
    const { proponerEntreno } = await import("@/lib/ai/pedido-de-entreno");
    const { leerPedido } = await import("@/lib/library/pedido/leer-pedido");
    const r = await proponerEntreno({
      pedido: leerPedido("1h30 carrera series Z4"),
      nivel: 10,
      peldanosDeLaCelda: [
        { workout_id: 1387, variation_index: 1, texto: "10x2’Z4 r=1’30\"Z1" },
        { workout_id: 1452, variation_index: 2, texto: "10x2’Z4 r=2’Z1" },
      ],
    } as never);
    return { valida: r.ok, nota: `${r.ok ? "ok" : `ok:false ${r.error}`} · intentos ${r.intentos} · coste app $${r.costeUsd} · ${JSON.stringify(r.propuesta).slice(0, 220)}`, salida: r };
  });

  // ── race_report_prose (SDK oficial) ─────────────────────────────────────
  await caso("race_report_prose", async () => {
    const { redactorDelCron, costeDeLaProsa } = await import("@/lib/preparacion-carrera/redactar-con-ia");
    const red = await import("@/lib/preparacion-carrera/motor/redaccion");
    const redactor = redactorDelCron();
    if (!redactor) throw new Error("sin cliente de Claude");
    const esquema = red.esquemaDeLaRedaccion("personal");
    const claves = Object.keys(esquema.shape);
    const prompt = [
      "Carrera: Triatlón Olímpico de Sevilla, domingo. Natación en el río (1,5 km), bici llana (40 km, 2 vueltas), carrera 10 km.",
      "Previsión: {{temperatura}} a la salida, viento flojo, humedad {{humedad}}.",
      "Plan de hidratos: {{hidratos_hora}} por hora en bici; geles en la carrera cada 20'.",
      "Ritmo objetivo en carrera: {{ritmo_carrera}}.",
      `Escribe una sección por clave (${claves.join(", ")}), 2-3 frases cada una, sin poner ninguna cifra que no sea un marcador {{…}}.`,
    ].join("\n");
    const r = await redactor({ sistema: red.sistemaDeLaRedaccion("personal"), prompt, esquema });
    return {
      valida: r.textos != null,
      nota: `${r.textos ? Object.keys(r.textos).length : 0}/${claves.length} secciones · modelo ${r.uso?.modelo} · coste app $${r.uso ? costeDeLaProsa(r.uso) : null}`,
      salida: r,
    };
  });

  // ── chat: bucle de herramientas con streamText (sistema + caché + pensamiento preservado) ──
  await caso("chat", async () => {
    const sistema = "Eres el copiloto de un entrenador de triatlón. Contesta en español, breve. Usa las herramientas para mirar datos antes de responder.";
    const result = streamText({
      model: modelFor("chat"),
      system: sistema,
      messages: [{ role: "user", content: "¿Cuántas horas hizo Carla la semana pasada y qué zona dominó? Luego propón el jueves." }],
      tools: {
        get_athlete_week: tool({
          description: "Horas y zonas de la semana pasada de un atleta.",
          inputSchema: z.object({ nombre: z.string() }),
          execute: async ({ nombre }) => ({ nombre, horas: 7.5, zonas: { Z1: 0.62, Z2: 0.2, Z4: 0.12, Z5: 0.06 } }),
        }),
        get_athlete_injuries: tool({
          description: "Lesiones activas de un atleta.",
          inputSchema: z.object({ nombre: z.string() }),
          execute: async () => ({ lesiones: [{ zona: "tendón de Aquiles", etapa: "vuelta en curso" }] }),
        }),
      },
      stopWhen: stepCountIs(4),
    });
    const texto = await result.text;
    const pasos = await result.steps;
    const usage = await result.totalUsage;
    return {
      valida: texto.length > 0,
      nota: `${pasos.length} pasos · tools ${pasos.flatMap((p) => p.toolCalls.map((c) => c.toolName)).join(",")} · cache leída ${usage.inputTokenDetails?.cacheReadTokens ?? 0} · ${texto.slice(0, 160)}`,
      salida: { texto, usage },
    };
  });

  guardarLlamadas(SALIDA, { resultados: RESULTADOS });
  console.log(`\nGASTO TOTAL: $${gastoTotal().toFixed(4)} en ${LLAMADAS.length} llamadas · ${SALIDA}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    guardarLlamadas(SALIDA, { resultados: RESULTADOS, error: String(e) });
    process.exit(1);
  });
