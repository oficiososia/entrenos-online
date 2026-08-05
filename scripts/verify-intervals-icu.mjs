/**
 * Comprobación previa de intervals.icu — SOLO LECTURA.
 *
 * Responde a las dos preguntas que deciden si el botón "Al reloj" va a
 * funcionar, sin escribir nada en el calendario de nadie:
 *
 *   1. ¿La clave del entrenador es válida?
 *   2. ¿Ese atleta te ha aceptado como entrenador allí?
 *
 * La segunda es la que falla en la vida real. Su API dice que para tocar el
 * calendario de alguien "the athlete needs to be yourself or someone you are
 * coaching" — y si el atleta no ha aceptado la invitación, la publicación
 * devuelve 403 sin más pistas. Mejor saberlo antes.
 *
 * Uso:
 *   node scripts/verify-intervals-icu.mjs                 # solo tu clave
 *   node scripts/verify-intervals-icu.mjs i664334 i123456 # + esos atletas
 *   node scripts/verify-intervals-icu.mjs i664334 --semana 2026-09-07
 *                                                         # qué hay esa semana
 *
 * La clave se lee de INTERVALS_ICU_API_KEY (del entorno o de .env.local).
 * No se imprime nunca.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = "https://intervals.icu/api/v1";

/** Lee la clave del entorno; si no está, la busca en .env.local. */
function resolveApiKey() {
  if (process.env.INTERVALS_ICU_API_KEY?.trim()) {
    return process.env.INTERVALS_ICU_API_KEY.trim();
  }
  try {
    const envFile = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    const match = envFile.match(/^INTERVALS_ICU_API_KEY\s*=\s*(.+)$/m);
    if (match) return match[1].trim().replace(/^["']|["']$/g, "");
  } catch {
    // No hay .env.local — se avisa abajo.
  }
  return null;
}

/** Basic con usuario literal `API_KEY`: es su esquema, no una convención nuestra. */
function authHeader(apiKey) {
  return `Basic ${Buffer.from(`API_KEY:${apiKey}`).toString("base64")}`;
}

async function get(path, apiKey) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Authorization: authHeader(apiKey), Accept: "application/json" },
  });
  const body = await response.text();
  let json = null;
  try {
    json = JSON.parse(body);
  } catch {
    // Algunas rutas devuelven texto plano en los errores.
  }
  return { status: response.status, ok: response.ok, json, body };
}

/** Devuelve el código de salida. Todo el flujo va aquí para poder cortar con `return`. */
async function main() {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    console.error("✗ No encuentro INTERVALS_ICU_API_KEY.");
    console.error("  Se genera en intervals.icu → Settings → Developer Settings,");
    console.error("  y va en .env.local (que no se sube nunca al repositorio).");
    return 1;
  }

  console.log("Comprobando la clave…\n");

  const me = await get("/athlete/0/profile", apiKey);

  if (me.status === 401 || me.status === 403) {
    console.error(`✗ La clave no vale (${me.status}).`);
    console.error("  Vuelve a copiarla de Settings → Developer Settings, entera y sin espacios.");
    return 1;
  }

  if (!me.ok) {
    console.error(`✗ intervals.icu respondió ${me.status}.`);
    console.error(`  ${me.body.slice(0, 300)}`);
    return 1;
  }

  const athlete = me.json?.athlete ?? me.json ?? {};
  console.log(`✓ Clave válida — eres ${athlete.name ?? "(sin nombre)"}, id ${athlete.id ?? "?"}`);

  const args = process.argv.slice(2);
  const weekFlag = args.indexOf("--semana");
  const weekStart = weekFlag >= 0 ? args[weekFlag + 1] : null;
  const athleteIds = args.filter((a, i) => a !== "--semana" && i !== weekFlag + 1);

  // Modo "qué ha llegado": lee la semana publicada y dice, sesión a sesión, si
  // lleva estructura o solo texto. Es la prueba de que el plan cruzó de verdad.
  if (weekStart) {
    const target = athleteIds[0] ?? "0";
    const end = new Date(`${weekStart}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    const newest = end.toISOString().slice(0, 10);

    console.log(`\nSemana del ${weekStart} al ${newest} en el calendario de ${target}:\n`);

    const events = await get(
      `/athlete/${target}/events?oldest=${weekStart}&newest=${newest}&category=WORKOUT`,
      apiKey,
    );

    if (!events.ok) {
      console.error(`✗ No he podido leer el calendario (${events.status}).`);
      console.error(`  ${events.body.slice(0, 200)}`);
      return 1;
    }

    const list = Array.isArray(events.json) ? events.json : [];
    if (list.length === 0) {
      console.log("  (vacío — ahí no ha llegado nada)");
      return 1;
    }

    for (const ev of list) {
      // Contamos PASOS, no la presencia de `workout_doc`. Su API crea el doc
      // igualmente para lo que no sabe parsear (el gimnasio, por ejemplo) y lo
      // deja con `steps: []` — mirar solo si existe daba un falso positivo y
      // decía "con estructura" de sesiones que llegaban en blanco.
      const stepCount = ev.workout_doc?.steps?.length ?? 0;
      const structured = stepCount > 0 ? `${stepCount} bloque(s)` : "solo texto";
      const mine = ev.external_id?.startsWith("eo-") ? "" : "  ← NO es nuestra";
      console.log(`  ${ev.start_date_local?.slice(0, 10)}  ${ev.type?.padEnd(5) ?? "?"}  ${structured.padEnd(15)}  ${ev.name}${mine}`);
    }

    const withSteps = list.filter((e) => (e.workout_doc?.steps?.length ?? 0) > 0).length;
    console.log(`\n${list.length} sesiones, ${withSteps} ejecutables en el reloj.`);
    return 0;
  }

  if (athleteIds.length === 0) {
    console.log("\nPara comprobar un atleta, pásame su id:");
    console.log("  node scripts/verify-intervals-icu.mjs i664334");
    return 0;
  }

  console.log("\nComprobando a quién puedes escribirle:\n");

  let blocked = 0;
  for (const id of athleteIds) {
    const result = await get(`/athlete/${id}/profile`, apiKey);

    if (result.ok) {
      const name = result.json?.athlete?.name ?? result.json?.name ?? "(sin nombre)";
      console.log(`  ✓ ${id} — ${name}: puedes publicarle`);
      continue;
    }

    blocked++;
    if (result.status === 403) {
      console.log(`  ✗ ${id}: NO te ha aceptado como entrenador en intervals.icu`);
      console.log(`      Tiene que aceptarte allí. Hasta entonces su publicación dará 403.`);
    } else if (result.status === 404) {
      console.log(`  ✗ ${id}: ese id no existe. Que te lo copie de su perfil de ajustes.`);
    } else {
      console.log(`  ✗ ${id}: respondió ${result.status}. ${result.body.slice(0, 160)}`);
    }
  }

  return blocked > 0 ? 1 : 0;
}

// `process.exitCode` en vez de `process.exit()`: cortar de golpe con un socket
// de fetch todavía abierto revienta libuv en Windows con un assert feísimo.
process.exitCode = await main();
