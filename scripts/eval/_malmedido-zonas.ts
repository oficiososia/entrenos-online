/**
 * ¿LA ZONA QUE ÉL ESCRIBE ES LA QUE LA ESTRUCTURA GUARDA?
 *
 * La zona manda: `inferTargetZone` coge la más alta presente y de ahí sale
 * todo lo demás. Si el texto dice `PZ5 a PZ6` y la estructura guardó `Z3->Z6`,
 * la rampa se reparte entre cuatro zonas en vez de dos y el volumen en zona
 * sale a la mitad de lo que debería.
 *
 * Se comparan MULTICONJUNTOS: todas las zonas escritas en el texto contra
 * todas las que lleva la estructura (`target.zone`, `ramp_from`, `ramp_to`).
 * `PZ4` y `Z4` son la misma zona con distinta métrica: se comparan por número.
 *
 * SOLO LECTURA.
 */
import { readFileSync, writeFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));
const co = (w: any) => {
  const b = B.get(w.block_id);
  return b ? `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}` : `bloque ${w.block_id}`;
};
const APOS = /[‘’ʼ´`]/g;

function zonasDelTexto(t0: string): number[] {
  const t = t0.replace(APOS, "'");
  const out: number[] = [];
  // %RZ6 / 95%RZ6 es una REFERENCIA de ritmo, no una zona de trabajo: fuera.
  const limpio = t.replace(/\d+\s*%\s*R?Z\d/gi, " ");
  for (const m of limpio.matchAll(/\bP?Z\s?(\d)\b/gi)) out.push(Number(m[1]));
  return out;
}

function zonasDeEstructura(st: any): number[] {
  const out: number[] = [];
  const anda = (steps: any[]) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        anda(s.children ?? []);
        continue;
      }
      const z = (x: any) => {
        const m = String(x?.zone ?? "").match(/(\d)/);
        if (m) out.push(Number(m[1]));
      };
      z(s.target);
      z(s.ramp_from);
      z(s.ramp_to);
      if (s.children) anda(s.children);
    }
  };
  anda(st?.steps ?? []);
  return out;
}

const filas: any[] = [];
for (const w of workouts) {
  if (!w.structure) continue;
  const txt = zonasDelTexto(String(w.description));
  const est = zonasDeEstructura(w.structure);
  const pool = [...est];
  const noEstan: number[] = [];
  for (const z of txt) {
    const i = pool.indexOf(z);
    if (i >= 0) pool.splice(i, 1);
    else noEstan.push(z);
  }
  // `pool` = zonas que la estructura tiene y el texto NO escribe. Muchas son
  // herencia legítima de la zona de la celda; solo interesan si el texto SÍ
  // escribió una zona distinta en ese hueco.
  const inventadas = pool.filter((z) => !txt.includes(z));
  if (noEstan.length || inventadas.length) {
    filas.push({
      id: w.id,
      coord: co(w),
      texto: String(w.description).replace(/\s+/g, " "),
      zonasTexto: txt.join(","),
      zonasEstruc: est.join(","),
      escritasYPerdidas: noEstan,
      guardadasYNoEscritas: inventadas,
    });
  }
}

console.log(`entrenos con estructura ...................................... ${workouts.filter((w: any) => w.structure).length}`);
console.log(`con desajuste de zonas texto ↔ estructura .................... ${filas.length}`);
const perdidas = filas.filter((f) => f.escritasYPerdidas.length);
const inventadas = filas.filter((f) => f.guardadasYNoEscritas.length);
console.log(`   · el texto escribe una zona que la estructura NO lleva .... ${perdidas.length}`);
console.log(`   · la estructura lleva una zona que el texto NO escribe .... ${inventadas.length}`);
console.log();

writeFileSync("scripts/eval/_malmedido-zonas.json", JSON.stringify(filas, null, 1), "utf8");

const agrupa = (fs: any[], etiqueta: string) => {
  console.log(`── ${etiqueta} ──`);
  const m = new Map<string, any[]>();
  for (const f of fs) {
    const k = f.texto.replace(/\d+/g, "#");
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(f);
  }
  for (const [k, xs] of [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 18)) {
    console.log(`  ${String(xs.length).padStart(3)}×  ${k.slice(0, 84)}`);
    console.log(
      `        ej #${xs[0].id} ${xs[0].coord}\n           texto: ${xs[0].texto.slice(0, 80)}\n           zonas texto [${xs[0].zonasTexto}]  vs  estructura [${xs[0].zonasEstruc}]   perdidas=${xs[0].escritasYPerdidas} extra=${xs[0].guardadasYNoEscritas}`,
    );
  }
  console.log();
};
agrupa(perdidas, "EL TEXTO LO ESCRIBE Y LA ESTRUCTURA NO LO LLEVA");
agrupa(inventadas.filter((f: any) => !f.escritasYPerdidas.length), "LA ESTRUCTURA LO LLEVA Y EL TEXTO NO LO ESCRIBE");
