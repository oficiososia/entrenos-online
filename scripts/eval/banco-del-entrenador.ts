/**
 * banco-del-entrenador.ts — EL BANCO DE PRUEBAS con las decisiones reales del
 * entrenador (retroalimentación fase 1, docs/ia/retroalimentacion-fase1.md §5;
 * D4 del dueño: atletas reales con seudónimo, sin salud y fuera de git).
 *
 *   exportar --punto P [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD]
 *       Lee de `decisiones_del_entrenador` lo decidido (aceptada, editada,
 *       descartada; nunca lo excluido) y escribe un caso por fichero en
 *       `scripts/eval/_banco-entrenador/<punto>/` (ignorado por git), con
 *       `lib/ai/retroalimentacion/caso-del-banco.ts`. Para `revision_semana`
 *       escribe además `prompt-K-hibrido.md` (el MISMO constructor que la app) y
 *       `referencia-K.json`, para `claude-banco-progresion.ts responder --dir`.
 *       GRATIS: solo lee (el cliente niega cualquier escritura).
 *   responder --punto P [--gastar]
 *       Sin `--gastar`: cuántas llamadas y el coste ESTIMADO (lib/ai/pricing.ts),
 *       y se para. Con `--gastar` (norma del dueño: nada de pago sin preguntar),
 *       solo `revision_semana`: vuelve a pedir la revisión con el modelo de
 *       producción y deja `respuestas.json`. Los demás puntos aún no tienen
 *       generador en el banco (fase 2).
 *   medir --punto P --respuestas R.json
 *       R = { "<id del caso>": <respuesta con la forma de `propuesto`> }. Compara
 *       con la MISMA `diferencia.ts` y deja `medidas.md`. GRATIS.
 *
 * La sal del seudónimo: `BANCO_ENTRENADOR_SAL` o, si no, el fichero
 * `_banco-entrenador/.sal` (se crea al azar la primera vez; no se versiona).
 * Sin la migración aplicada no hay tabla: lo dice y sale sin error.
 *
 *   npm run eval:banco-entrenador -- exportar --punto pedido_entreno
 */
import "./shims/server-only-stub.cjs";

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import {
  casoDelBanco,
  DESENLACES_DEL_BANCO,
  medirCaso,
  resumirMedidas,
  tablaDeMedidas,
  type CasoDelBanco,
  type FilaParaElBanco,
} from "@/lib/ai/retroalimentacion/caso-del-banco";
import { promptDeLaProgresion } from "@/lib/ai/progresion-semana-prompt";
import { TABLA_DECISIONES } from "@/lib/ai/retroalimentacion/registro-queries";
import { PUNTOS, type Punto } from "@/lib/ai/retroalimentacion/tipos";

const RAIZ = path.join(process.cwd(), "scripts", "eval", "_banco-entrenador");
const args = process.argv.slice(2);
const orden = args[0];
const opt = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function punto(): Punto {
  const p = opt("punto");
  if (!p || !(PUNTOS as readonly string[]).includes(p)) throw new Error(`--punto debe ser uno de: ${PUNTOS.join(", ")}`);
  return p as Punto;
}

function sal(): string {
  const env = process.env.BANCO_ENTRENADOR_SAL?.trim();
  if (env) return env;
  mkdirSync(RAIZ, { recursive: true });
  const f = path.join(RAIZ, ".sal");
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString("hex"));
  return readFileSync(f, "utf8").trim();
}

function dirDe(p: Punto) {
  const d = path.join(RAIZ, p);
  mkdirSync(d, { recursive: true });
  return d;
}

function leerCasos(p: Punto): CasoDelBanco[] {
  const d = dirDe(p);
  return readdirSync(d)
    .filter((f) => /^caso-.*\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(path.join(d, f), "utf8")) as CasoDelBanco);
}

/** El cliente de lectura: cualquier insert/update/upsert/delete lanza. */
function clienteDeLectura() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (¿dotenvx -f .env.local?)");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    leer: (tabla: string) => {
      const q = sb.from(tabla);
      return { select: (c: string) => q.select(c) };
    },
  };
}

const COLUMNAS =
  "id, punto, tarea, modelo, version_prompt, athlete_id, grupo_id, disciplina, entrada, propuesto, guardado, desenlace, diferencia, motivo_codigo, motivo, al_banco, creado_en";

async function exportar() {
  const p = punto();
  const s = sal();
  const db = clienteDeLectura();
  const filas: FilaParaElBanco[] = [];
  for (let desde = 0; ; desde += 1000) {
    let q = db
      .leer(TABLA_DECISIONES)
      .select(COLUMNAS)
      .eq("punto", p)
      .in("desenlace", [...DESENLACES_DEL_BANCO])
      .neq("al_banco", "excluido");
    if (opt("desde")) q = q.gte("creado_en", opt("desde")!);
    if (opt("hasta")) q = q.lt("creado_en", opt("hasta")!);
    const { data, error } = await q.order("creado_en", { ascending: true }).range(desde, desde + 999);
    if (error) {
      if (["42P01", "PGRST205"].includes(error.code ?? "")) {
        console.log("La tabla decisiones_del_entrenador no existe todavía (migración sin aplicar): no hay nada que exportar.");
        return;
      }
      throw new Error(`${error.code} ${error.message}`);
    }
    filas.push(...((data ?? []) as unknown as FilaParaElBanco[]));
    if ((data ?? []).length < 1000) break;
  }
  const d = dirDe(p);
  const casos = filas.flatMap((f) => casoDelBanco(f, s) ?? []);
  casos.forEach((c, k) => {
    writeFileSync(path.join(d, `caso-${c.id}.json`), JSON.stringify(c, null, 2));
    if (p === "revision_semana") escribirParaElArnes(d, k + 1, c);
  });
  console.log(`${casos.length} caso(s) de ${p} en ${d}`);
}

/** `revision_semana`: el prompt con el MISMO constructor y la semana que guardó él. */
function escribirParaElArnes(d: string, k: number, c: CasoDelBanco) {
  const e = c.entrada as { prompt?: Parameters<typeof promptDeLaProgresion>[0]; copias?: never[]; fijas?: never[] } | null;
  if (!e?.prompt) return;
  writeFileSync(path.join(d, `prompt-${k}-hibrido.md`), promptDeLaProgresion(e.prompt, e.copias ?? [], e.fijas ?? []));
  writeFileSync(path.join(d, `referencia-${k}.json`), JSON.stringify({ caso: c.id, desenlace: c.desenlace, referencia: c.referencia }, null, 2));
}

async function responder() {
  const p = punto();
  const casos = leerCasos(p);
  if (!casos.length) return console.log(`No hay casos de ${p}: exporta primero.`);
  const { computeCost, MODEL_KEY_FOR_TASK } = await import("@/lib/ai/pricing");
  const tarea = casos.find((c) => c.tarea)?.tarea;
  const clave = tarea ? (MODEL_KEY_FOR_TASK as Record<string, string>)[tarea] : undefined;
  const d = dirDe(p);
  const prompts = readdirSync(d).filter((f) => /^prompt-\d+-hibrido\.md$/.test(f));
  const tokensEntrada = (prompts.length
    ? prompts.reduce((s, f) => s + readFileSync(path.join(d, f), "utf8").length, 0)
    : casos.reduce((s, c) => s + JSON.stringify(c.entrada ?? {}).length, 0)) / 4;
  const salida = 4_000 * casos.length;
  const coste = clave ? computeCost(clave as never, Math.round(tokensEntrada), salida) : null;
  console.log(
    `${casos.length} llamada(s) a ${clave ?? "¿modelo?"} · ~${Math.round(tokensEntrada)} tokens de entrada · hasta ${salida} de salida · ` +
      `coste estimado ${coste == null ? "desconocido" : `${coste.toFixed(2)} $`}`,
  );
  if (!args.includes("--gastar")) return console.log("Sin --gastar no se llama a nada.");
  if (p !== "revision_semana") return console.log(`${p} aún no tiene generador en el banco (fase 2): no se llama a nada.`);
  const { pedirRevisionDeLaSemana } = await import("@/lib/ai/progresion-semana-modelo");
  const respuestas: Record<string, unknown> = {};
  for (const f of prompts.sort()) {
    const k = /^prompt-(\d+)-/.exec(f)![1];
    const r = await pedirRevisionDeLaSemana(readFileSync(path.join(d, f), "utf8"), { registrar: async () => null });
    respuestas[k] = r;
    console.log(`caso ${k}: ${r.ok ? "ok" : `fallo (${r.error})`}`);
  }
  writeFileSync(path.join(d, "respuestas.json"), JSON.stringify(respuestas, null, 2));
}

function medir() {
  const p = punto();
  const f = opt("respuestas");
  if (!f) throw new Error("Falta --respuestas R.json");
  const respuestas = JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>;
  const casos = leerCasos(p).filter((c) => c.id in respuestas);
  const medidas = casos.map((c) => medirCaso(c, respuestas[c.id]));
  const tabla = tablaDeMedidas(p, resumirMedidas(medidas));
  writeFileSync(path.join(dirDe(p), "medidas.md"), `${tabla}\n`);
  console.log(tabla);
}

const ordenes: Record<string, () => unknown> = { exportar, responder, medir };
if (!orden || !ordenes[orden]) {
  console.error("Uso: banco-del-entrenador.ts exportar|responder|medir --punto P [...]");
  process.exit(1);
}
Promise.resolve(ordenes[orden]()).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
