/**
 * ¿QUÉ NÚMEROS ESCRIBE ÉL EN EL TEXTO QUE LA ESTRUCTURA NO LLEVA?
 *
 * La lente que cazó la rampa, sistematizada: se lee el texto LLANAMENTE (sin
 * el parser — si el parser se equivoca, preguntarle al parser no lo descubre)
 * y se comprueba que cada cantidad escrita esté representada en `structure`.
 *
 * DOS TRAMPAS, las dos ya pisadas:
 *  · el apóstrofo que él escribe es U+2019, no U+0027;
 *  · una regex de segundos suelta parte un 1'45" por la mitad y cuenta 105 s
 *    Y 45 s. Aquí se recorre el texto UNA vez con una regex combinada que
 *    consume el trozo, así que cada cifra se lee una sola vez.
 *
 * SOLO LECTURA.
 */
import { readFileSync, writeFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));

const APOSTROFOS = /[‘’ʼ´`]/g;
const COMILLAS = /[“”″′]/g;

export function norm(s: string): string {
  return s.replace(APOSTROFOS, "'").replace(COMILLAS, '"').replace(/\s+/g, " ").trim();
}

export type Tok = { kind: "reps" | "s" | "m"; n: number; raw: string; alt?: boolean };

/**
 * Recorrido ÚNICO de izquierda a derecha. El orden de las alternativas importa:
 * lo más largo primero, para que 1'45" no se lea como 1' y luego 45".
 */
const RE = new RegExp(
  [
    String.raw`(?<pct>\d+\s*(?:-\s*\d+\s*)?%)`, // 5-7%, 100%   → se descarta
    String.raw`(?<zone>P?Z\s?\d\b)`, //           Z6, PZ4       → se descarta
    String.raw`(?<reps>\d+)\s*[x×]\s*(?=[\d(])`, // 13x600, 2x(
    String.raw`(?<mm>\d+)\s*'\s*(?<ss>\d{1,2})\s*"?`, // 1'45"  1'45  3'30
    String.raw`(?<cm>\d+)\s*:\s*(?<cs>\d{2})`, //       1:45
    String.raw`(?<min>\d+)\s*'`, //                     5'
    String.raw`(?<sec>\d+)\s*"`, //                     30"
    String.raw`(?<met>\d+)\s*m?\b`, //                  600, 600m
  ].join("|"),
  "gi",
);

export function tokensDeTexto(txt: string, unidad: "s" | "m" | null): Tok[] {
  const t = norm(txt);
  const out: Tok[] = [];
  for (const m of t.matchAll(RE)) {
    const g = m.groups!;
    if (g.pct || g.zone) continue;
    // ¿va precedido de " o " (alternativa: R':3' o 200Z1)?
    const antes = t.slice(Math.max(0, m.index! - 3), m.index!);
    const alt = /\bo\s$/i.test(antes);
    if (g.reps) out.push({ kind: "reps", n: Number(g.reps), raw: m[0] });
    else if (g.mm) out.push({ kind: "s", n: Number(g.mm) * 60 + Number(g.ss), raw: m[0], alt });
    else if (g.cm) out.push({ kind: "s", n: Number(g.cm) * 60 + Number(g.cs), raw: m[0], alt });
    else if (g.min) out.push({ kind: "s", n: Number(g.min) * 60, raw: m[0], alt });
    else if (g.sec) out.push({ kind: "s", n: Number(g.sec), raw: m[0], alt });
    else if (g.met && unidad === "m" && Number(g.met) >= 25)
      out.push({ kind: "m", n: Number(g.met), raw: m[0], alt });
  }
  return out;
}

export function tokensDeEstructura(st: any): { reps: number[]; secs: number[]; mets: number[] } {
  const reps: number[] = [];
  const secs: number[] = [];
  const mets: number[] = [];
  const anda = (steps: any[]) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        if (s.reps != null) reps.push(s.reps);
        anda(s.children ?? []);
        continue;
      }
      if (s.duration_s != null) secs.push(s.duration_s);
      if (s.distance_m != null) mets.push(s.distance_m);
      if (s.send_off_s != null) secs.push(s.send_off_s);
      if (s.children) anda(s.children);
    }
  };
  anda(st?.steps ?? []);
  return { reps, secs, mets };
}

export interface FilaNumeros {
  id: number;
  coord: string;
  disc: string;
  st: string;
  unidad: string | null;
  texto: string;
  faltan: string[];
  sobran: string;
}

export function barrer(): FilaNumeros[] {
  const filas: FilaNumeros[] = [];
  for (const w of workouts) {
    const b = B.get(w.block_id);
    if (!b || !w.structure) continue;
    const unidad = (w.measure_unit as "s" | "m" | null) ?? null;
    const toks = tokensDeTexto(w.description, unidad).filter((t) => !t.alt);
    const est = tokensDeEstructura(w.structure);
    const faltan: Tok[] = [];
    const pool = { reps: [...est.reps], s: [...est.secs], m: [...est.mets] };
    for (const tk of toks) {
      const arr = tk.kind === "reps" ? pool.reps : tk.kind === "s" ? pool.s : pool.m;
      const i = arr.findIndex((v) => Math.abs(v - tk.n) < 0.5);
      if (i >= 0) arr.splice(i, 1);
      else faltan.push(tk);
    }
    if (faltan.length) {
      filas.push({
        id: w.id,
        coord: `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}`,
        disc: b.disciplines.code,
        st: w.structure_status,
        unidad,
        texto: norm(w.description),
        faltan: faltan.map((f) => `${f.kind}:${f.n}(${f.raw.trim()})`),
        sobran: `reps[${pool.reps.join(",")}] s[${pool.s.join(",")}] m[${pool.m.join(",")}]`,
      });
    }
  }
  return filas;
}

if (process.argv[1]?.includes("_malmedido-numeros")) {
  const filas = barrer();
  console.log(`entrenos con estructura : ${workouts.filter((w: any) => w.structure).length}`);
  console.log(`con AL MENOS un numero del texto ausente de la estructura: ${filas.length}\n`);
  const porDisc = new Map<string, number>();
  for (const f of filas) porDisc.set(f.disc, (porDisc.get(f.disc) ?? 0) + 1);
  console.log("por disciplina:", [...porDisc].map(([k, v]) => `${k}=${v}`).join("  "));
  const porTipo = new Map<string, number>();
  for (const f of filas)
    for (const x of f.faltan) porTipo.set(x.split(":")[0], (porTipo.get(x.split(":")[0]) ?? 0) + 1);
  console.log("clase de numero ausente:", [...porTipo].map(([k, v]) => `${k}=${v}`).join("  "));
  console.log();
  writeFileSync("scripts/eval/_malmedido-numeros.json", JSON.stringify(filas, null, 1), "utf8");
  const porForma = new Map<string, FilaNumeros[]>();
  for (const f of filas) {
    const k = f.texto.replace(/\d+/g, "#");
    if (!porForma.has(k)) porForma.set(k, []);
    porForma.get(k)!.push(f);
  }
  console.log(`formas distintas: ${porForma.size}`);
  console.log("-- por forma de texto (top 30) --");
  for (const [k, fs] of [...porForma].sort((a, b) => b[1].length - a[1].length).slice(0, 30)) {
    console.log(`  ${String(fs.length).padStart(4)}x  ${k.slice(0, 88)}`);
    console.log(`         ej #${fs[0].id} ${fs[0].coord}`);
    console.log(`            texto : ${fs[0].texto.slice(0, 86)}`);
    console.log(`            faltan: ${fs[0].faltan.join(" ")}   ·   sobran: ${fs[0].sobran.slice(0, 70)}`);
  }
}
