/**
 * scripts/revocar-strava.ts — revoca en Strava la autorización de cada
 * conexión guardada en `strava_connections`, ANTES de pegar la migración
 * `supabase/migrations/20261024180000_retira_strava.sql` (que borra la tabla).
 *
 * Por qué hace falta: borrar nuestra fila no revoca nada en Strava. La
 * autorización seguiría viva en la cuenta del atleta (Ajustes → Mis apps)
 * hasta que se llame a `POST https://www.strava.com/oauth/deauthorize`.
 *
 * Cómo: por cada conexión, si su token ha caducado lo refresca primero
 * (`POST /oauth/token`, con `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET`, las
 * de la app del ATLETA, que es la que tenía el OAuth) y después lo revoca. NO
 * imprime ningún token: solo el atleta (id), el estado y el código HTTP.
 *
 * EN SECO POR DEFECTO: dice qué haría y no llama a Strava. Para revocar:
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/revocar-strava.ts             # en seco
 *   npx dotenvx run -f .env.local -- npx tsx scripts/revocar-strava.ts --de-verdad # revoca
 *
 * Necesita `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (la tabla
 * no tiene policies: solo la lee el rol de servicio) y, para refrescar,
 * `STRAVA_CLIENT_ID` y `STRAVA_CLIENT_SECRET`. Es idempotente: un token ya
 * revocado responde 401 y se cuenta como «ya revocada».
 */

import { createClient } from "@supabase/supabase-js";

const DE_VERDAD = process.argv.includes("--de-verdad");

interface Conexion {
  athlete_id: string;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: string | null;
}

function entorno(nombre: string, obligatoria = true): string | null {
  const v = process.env[nombre]?.trim();
  if (!v && obligatoria) {
    console.error(`Falta ${nombre} en el entorno.`);
    process.exit(1);
  }
  return v || null;
}

async function refrescar(refreshToken: string): Promise<string | null> {
  const clientId = entorno("STRAVA_CLIENT_ID", false);
  const clientSecret = entorno("STRAVA_CLIENT_SECRET", false);
  if (!clientId || !clientSecret) return null;
  const r = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  if (!r.ok) return null;
  const j = (await r.json()) as { access_token?: unknown };
  return typeof j.access_token === "string" ? j.access_token : null;
}

async function revocar(accessToken: string): Promise<number> {
  const r = await fetch("https://www.strava.com/oauth/deauthorize", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ access_token: accessToken }),
  });
  return r.status;
}

async function main(): Promise<void> {
  const url = entorno("NEXT_PUBLIC_SUPABASE_URL")!;
  const clave = entorno("SUPABASE_SERVICE_ROLE_KEY")!;
  // Sin tipos: la tabla desaparece de `database.types.ts` con la migración.
  const supabase = createClient(url, clave, { auth: { persistSession: false } });

  const { data, error } = await supabase
    .from("strava_connections")
    .select("athlete_id, access_token, refresh_token, expires_at");
  if (error) {
    console.error("No se pudo leer strava_connections:", error.message);
    process.exit(1);
  }
  const conexiones = (data ?? []) as Conexion[];
  console.log(`${conexiones.length} conexión(es) de Strava. Modo: ${DE_VERDAD ? "REVOCAR" : "en seco"}.`);

  let revocadas = 0;
  let yaRevocadas = 0;
  let fallidas = 0;
  for (const c of conexiones) {
    const caducado = !c.expires_at || Date.parse(c.expires_at) <= Date.now() + 60_000;
    if (!DE_VERDAD) {
      console.log(`  · atleta ${c.athlete_id}: se ${caducado ? "refrescaría y " : ""}revocaría.`);
      continue;
    }
    let token = c.access_token;
    if (caducado && c.refresh_token) token = (await refrescar(c.refresh_token)) ?? token;
    if (!token) {
      fallidas++;
      console.log(`  · atleta ${c.athlete_id}: sin token utilizable (revócalo desde su cuenta de Strava).`);
      continue;
    }
    const status = await revocar(token);
    if (status >= 200 && status < 300) {
      revocadas++;
      console.log(`  · atleta ${c.athlete_id}: revocada (${status}).`);
    } else if (status === 401) {
      yaRevocadas++;
      console.log(`  · atleta ${c.athlete_id}: ya estaba revocada o el token no vale (401).`);
    } else {
      fallidas++;
      console.log(`  · atleta ${c.athlete_id}: Strava respondió ${status}.`);
    }
  }

  if (DE_VERDAD) {
    console.log(`Hecho: ${revocadas} revocadas, ${yaRevocadas} ya revocadas, ${fallidas} fallidas.`);
    if (fallidas > 0) process.exit(2);
  } else {
    console.log("Nada se ha llamado. Repite con --de-verdad para revocar.");
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
