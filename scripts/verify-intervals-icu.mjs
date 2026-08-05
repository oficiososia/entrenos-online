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

  const athleteIds = process.argv.slice(2);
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
