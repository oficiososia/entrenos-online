/**
 * Mide la tarjeta de picos fuera de Next: la lectura de TODOS los periodos
 * (`fetchPicosDeTodosLosPeriodos`, la de la página) frente a cada periodo por
 * separado (`fetchAthletePicos`), y comprueba que dan EXACTAMENTE las mismas
 * curvas. Usa la sesión del arnés
 * de devtest con RLS, como la página: la de la cuenta de PRUEBA
 * (tests/.auth/coach-prueba.json; tests/helpers/cuenta.ts), así que el atleta
 * tiene que ser uno de esa cuenta.
 *
 * Uso: npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.v2.json scripts/perf/medir-picos.ts <athleteId>
 */
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { fetchAthletePicos, fetchPicosDeTodosLosPeriodos } from "@/lib/strava/coach-queries";
import { leerActividades } from "@/lib/actividades/leer";
import { PRESETS_PICOS, rangoDePicos } from "@/lib/strava/periodo-picos";
import { rangoDelPreset } from "@/lib/strava/periodo-curva";
import { fetchConTiempos } from "@/lib/supabase/tiempos";
import { STORAGE_STATE } from "../../tests/helpers/cuenta";

const athleteId = process.argv[2] ?? "7a2f1fe3-f807-4a24-bf86-e43b1f26ba79";
const estado = JSON.parse(fs.readFileSync(STORAGE_STATE, "utf8")) as { cookies: Array<{ name: string; value: string }> };
const trozos = estado.cookies.filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
let valor = trozos.map((c) => c.value).join("");
if (valor.startsWith("base64-")) valor = Buffer.from(valor.slice(7), "base64").toString("utf8");
const { access_token } = JSON.parse(valor) as { access_token: string };
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  global: { headers: { Authorization: `Bearer ${access_token}` }, fetch: fetchConTiempos() },
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const hoy = new Date().toISOString().slice(0, 10);
  const modelo = rangoDelPreset("90d", hoy);

  // Una vez la lectura de TODOS los periodos (lo que hace la página)…
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    const todos = await fetchPicosDeTodosLosPeriodos(sb as never, athleteId, hoy, modelo);
    console.log(`todos los periodos: ${Math.round(performance.now() - t)} ms`);
    if (i > 0) continue;
    if (!todos.ok) throw new Error(todos.error);
    // …y cada periodo por separado (lo de antes): deben dar EXACTAMENTE lo mismo.
    let iguales = 0;
    for (const p of PRESETS_PICOS) {
      const a = performance.now();
      const uno = await fetchAthletePicos(sb as never, athleteId, { principal: rangoDePicos(p, hoy), comparado: null, modelo });
      if (!uno.ok) throw new Error(uno.error);
      const igual =
        JSON.stringify(uno.potencia.principal) === JSON.stringify(todos.porPeriodo[p].potencia) &&
        JSON.stringify(uno.ritmo.principal) === JSON.stringify(todos.porPeriodo[p].ritmo) &&
        JSON.stringify(uno.modelo) === JSON.stringify(todos.modelo);
      if (igual) iguales++;
      console.log(`  ${p.padEnd(18)} un periodo: ${Math.round(performance.now() - a)} ms · ${igual ? "idéntico" : "DISTINTO"}`);
    }
    console.log(`idénticos ${iguales}/${PRESETS_PICOS.length}`);
    const t2 = performance.now();
    const l = await leerActividades(sb as never, { athleteIds: [athleteId], detalle: ["streams", "best_efforts"] });
    console.log(`(solo la lectura de actividades: ${Math.round(performance.now() - t2)} ms, ${l.ok ? l.actividades.length : l.error})`);
  }
}

void main();
