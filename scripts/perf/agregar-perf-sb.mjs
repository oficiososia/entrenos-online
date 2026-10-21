// Agrega las líneas `[perf-sb]` del servidor (lib/supabase/tiempos.ts, con
// PERF_SUPABASE=1) por página, usando las ventanas de tiempo que deja el
// medidor de Playwright (marcas-*.json: { pagina, fase, inicio, fin }).
//
// Por página (mediana de las pasadas): cuántas consultas, suma de sus tiempos,
// tiempo de pared ocupado por consultas (unión de intervalos: si es parecido a
// la suma, van en SERIE; si es mucho menor, en paralelo), «tandas» en serie
// (grupos de consultas que arrancan después de que acabe la anterior) y las
// consultas que más pesan.
//
// Uso: node scripts/perf/agregar-perf-sb.mjs <server.log> <marcas.json>
import fs from "node:fs";

const [logPath, marcasPath] = process.argv.slice(2);
const lineas = fs
  .readFileSync(logPath, "utf8")
  .split(/\r?\n/)
  .map((l) => /\[perf-sb\] inicio=(\d+) ms=(\d+) (\S+) (\S+) filas=(\S+) (.*)$/.exec(l))
  .filter(Boolean)
  .map((m) => ({ inicio: +m[1], ms: +m[2], fin: +m[1] + +m[2], metodo: m[3], estado: m[4], filas: m[5], recurso: m[6] }));
const marcas = JSON.parse(fs.readFileSync(marcasPath, "utf8")).filter((m) => m.fase === "caliente");

function analizar(qs) {
  const orden = [...qs].sort((a, b) => a.inicio - b.inicio);
  let pared = 0;
  let tandas = 0;
  let finTanda = -Infinity;
  for (const q of orden) {
    if (q.inicio >= finTanda) {
      tandas++;
      pared += q.fin - q.inicio;
      finTanda = q.fin;
    } else if (q.fin > finTanda) {
      pared += q.fin - finTanda;
      finTanda = q.fin;
    }
  }
  return { n: qs.length, suma: qs.reduce((s, q) => s + q.ms, 0), pared, tandas, primera: orden[0]?.inicio, ultima: Math.max(...qs.map((q) => q.fin)) };
}
const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];

const porPagina = {};
for (const m of marcas) {
  const qs = lineas.filter((q) => q.inicio >= m.inicio && q.inicio <= m.fin);
  (porPagina[m.pagina] ??= []).push({ ...analizar(qs), qs });
}
for (const [pagina, pasadas] of Object.entries(porPagina)) {
  console.log(`\n### ${pagina}`);
  console.log(
    `consultas ${med(pasadas.map((p) => p.n))} · suma ${med(pasadas.map((p) => p.suma))} ms · pared ocupada ${med(
      pasadas.map((p) => p.pared),
    )} ms · tandas en serie ${med(pasadas.map((p) => p.tandas))}`,
  );
  // Las consultas de la pasada mediana (por suma), agrupadas por recurso.
  const p = [...pasadas].sort((a, b) => a.suma - b.suma)[Math.floor((pasadas.length - 1) / 2)];
  const grupos = {};
  for (const q of p.qs) {
    const g = (grupos[q.recurso] ??= { n: 0, ms: 0, max: 0, filas: [] });
    g.n++;
    g.ms += q.ms;
    g.max = Math.max(g.max, q.ms);
    g.filas.push(q.filas);
  }
  for (const [r, g] of Object.entries(grupos).sort((a, b) => b[1].ms - a[1].ms).slice(0, 14)) {
    console.log(`  ${String(g.n).padStart(3)}× ${String(g.ms).padStart(5)} ms (máx ${g.max}) filas=${g.filas.slice(0, 6).join(",")}${g.filas.length > 6 ? "…" : ""}  ${r.slice(0, 150)}`);
  }
  // Línea de tiempo de la pasada mediana: cada consulta como [ms desde la primera].
  const t0 = p.primera;
  console.log(
    "  línea de tiempo: " +
      [...p.qs]
        .sort((a, b) => a.inicio - b.inicio)
        .map((q) => `${q.inicio - t0}+${q.ms}:${q.recurso.split("?")[0].replace("rest/v1/", "").slice(0, 28)}`)
        .join(" | "),
  );
}
