/**
 * UN POSTGRES DE VERDAD, EN MEMORIA (PGlite), con lo mínimo de la interfaz de
 * PostgREST delante — SOLO PARA LOS TESTS del mapa de temporada.
 *
 * A diferencia de una BD falsa (`lib/importacion-tp/bd-falsa.ts`), aquí las
 * restricciones, las claves ajenas y los `on delete cascade` son los de
 * Postgres: si una escritura se llevara un entreno por cascada, el test lo ve.
 * Cada test crea su esquema mínimo con los nombres de columna reales.
 *
 * Lo que entiende el cliente: `select` (columnas sueltas, SIN embebidos; con
 * `{ count: "exact", head: true }`), `insert`, `update`, `delete` y `upsert`
 * (con `onConflict` e `ignoreDuplicates`), `.select()` tras escribir, `eq`, `in`, `is`, `gte`,
 * `lte`, `not(col, "in" | "is", …)`, `order`, `limit`, `single` y
 * `maybeSingle`. Los errores salen como PostgREST: `{ data: null, error }`.
 *
 * Ningún código de la app lo importa (lo vigila `git grep`): solo `*.test.ts`.
 */

import { PGlite } from "@electric-sql/pglite";

type Fila = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete" | "upsert";

const IDENT = /^[a-z_][a-z0-9_]*$/;
function id(n: string): string {
  const s = n.trim();
  if (!IDENT.test(s)) throw new Error(`bd-pglite: identificador no admitido «${n}» (¿un embebido?)`);
  return `"${s}"`;
}

/** Un Postgres en memoria: fechas como texto 'YYYY-MM-DD' y numeric como número, igual que PostgREST. */
export async function bdEnMemoria(esquema: string): Promise<PGlite> {
  const db = new PGlite({ parsers: { 1082: (x: string) => x, 1700: (x: string) => Number(x) } });
  await db.exec(esquema);
  return db;
}

export interface ClienteDePrueba {
  from: (tabla: string) => Consulta;
  /** Escrituras hechas (insert/update/delete/upsert), para «la vista previa no escribe». */
  escrituras: () => number;
}

export function clienteDe(db: PGlite): ClienteDePrueba {
  let escrituras = 0;
  return {
    from: (tabla: string) => new Consulta(db, tabla, () => (escrituras += 1)),
    escrituras: () => escrituras,
  };
}

class Consulta implements PromiseLike<{ data: unknown; error: { code?: string; message: string } | null; count: number | null }> {
  private op: Op = "select";
  private cols = "*";
  private devuelve = false;
  private cuenta = false;
  private soloCuenta = false;
  private valor: unknown;
  private conflicto: string[] = [];
  private ignorarDuplicados = false;
  private filtros: Array<(p: unknown[]) => string> = [];
  private orden: string[] = [];
  private limite: number | null = null;
  private modo: "single" | "maybe" | null = null;

  constructor(
    private db: PGlite,
    private tabla: string,
    private alEscribir: () => void,
  ) {}

  select(cols?: string, o?: { count?: string; head?: boolean }) {
    if (this.op === "select") this.cols = cols ?? "*";
    else {
      this.devuelve = true;
      this.cols = cols ?? "*";
    }
    if (o?.count) this.cuenta = true;
    if (o?.head) this.soloCuenta = true;
    return this;
  }
  insert(v: unknown) {
    this.op = "insert";
    this.valor = v;
    return this;
  }
  update(v: unknown) {
    this.op = "update";
    this.valor = v;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  upsert(v: unknown, o?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.valor = v;
    this.conflicto = (o?.onConflict ?? "id").split(",").map((c) => c.trim());
    this.ignorarDuplicados = o?.ignoreDuplicates === true;
    return this;
  }
  eq(c: string, v: unknown) {
    this.filtros.push((p) => (p.push(v), `${id(c)} = $${p.length}`));
    return this;
  }
  in(c: string, v: unknown[]) {
    this.filtros.push((p) => {
      if (v.length === 0) return "false";
      const marcas = v.map((x) => (p.push(x), `$${p.length}`));
      return `${id(c)} in (${marcas.join(", ")})`;
    });
    return this;
  }
  is(c: string, v: null | boolean) {
    this.filtros.push(() => `${id(c)} is ${v === null ? "null" : v ? "true" : "false"}`);
    return this;
  }
  gte(c: string, v: unknown) {
    this.filtros.push((p) => (p.push(v), `${id(c)} >= $${p.length}`));
    return this;
  }
  lte(c: string, v: unknown) {
    this.filtros.push((p) => (p.push(v), `${id(c)} <= $${p.length}`));
    return this;
  }
  not(c: string, op: string, v: unknown) {
    if (op === "is") {
      this.filtros.push(() => `${id(c)} is not ${v === null || v === "null" ? "null" : String(v)}`);
    } else if (op === "in") {
      const lista = String(v).replace(/[()]/g, "").split(",").map((x) => x.trim()).filter(Boolean);
      this.filtros.push((p) => {
        if (lista.length === 0) return "true";
        const marcas = lista.map((x) => (p.push(x), `$${p.length}`));
        return `${id(c)} not in (${marcas.join(", ")})`;
      });
    } else throw new Error(`bd-pglite: not(${op}) no admitido`);
    return this;
  }
  order(c: string, o?: { ascending?: boolean }) {
    this.orden.push(`${id(c)} ${o?.ascending === false ? "desc" : "asc"}`);
    return this;
  }
  limit(n: number) {
    this.limite = n;
    return this;
  }
  single() {
    this.modo = "single";
    return this;
  }
  maybeSingle() {
    this.modo = "maybe";
    return this;
  }

  private columnas(): string {
    return this.cols.trim() === "*" ? "*" : this.cols.split(",").map(id).join(", ");
  }

  private donde(p: unknown[]): string {
    return this.filtros.length > 0 ? ` where ${this.filtros.map((f) => f(p)).join(" and ")}` : "";
  }

  private sql(): { sql: string; p: unknown[] } {
    const p: unknown[] = [];
    const t = id(this.tabla);
    const ret = this.devuelve ? ` returning ${this.columnas()}` : "";
    if (this.op === "select") {
      if (this.soloCuenta) return { sql: `select count(*)::int as n from ${t}${this.donde(p)}`, p };
      let s = `select ${this.columnas()} from ${t}${this.donde(p)}`;
      if (this.orden.length > 0) s += ` order by ${this.orden.join(", ")}`;
      if (this.limite != null) s += ` limit ${this.limite}`;
      return { sql: s, p };
    }
    if (this.op === "update") {
      const v = this.valor as Fila;
      const sets = Object.entries(v).map(([k, x]) => (p.push(x), `${id(k)} = $${p.length}`));
      return { sql: `update ${t} set ${sets.join(", ")}${this.donde(p)}${ret}`, p };
    }
    if (this.op === "delete") return { sql: `delete from ${t}${this.donde(p)}${ret}`, p };
    const filas = (Array.isArray(this.valor) ? this.valor : [this.valor]) as Fila[];
    const cols = [...new Set(filas.flatMap((f) => Object.keys(f)))];
    const valores = filas.map(
      (f) => `(${cols.map((k) => (k in f ? (p.push(f[k]), `$${p.length}`) : "default")).join(", ")})`,
    );
    let s = `insert into ${t} (${cols.map(id).join(", ")}) values ${valores.join(", ")}`;
    if (this.op === "upsert") {
      const resto = cols.filter((c) => !this.conflicto.includes(c));
      s += ` on conflict (${this.conflicto.map(id).join(", ")}) do ${
        resto.length > 0 && !this.ignorarDuplicados ? `update set ${resto.map((c) => `${id(c)} = excluded.${id(c)}`).join(", ")}` : "nothing"
      }`;
    }
    return { sql: s + ret, p };
  }

  private async ejecutar() {
    try {
      const { sql, p } = this.sql();
      if (this.op !== "select") this.alEscribir();
      const r = await this.db.query<Fila>(sql, p);
      if (this.soloCuenta) return { data: null, error: null, count: Number(r.rows[0]?.n ?? 0) };
      const filas = r.rows;
      const count = this.cuenta ? filas.length : null;
      if (this.op !== "select" && !this.devuelve) return { data: null, error: null, count };
      if (this.modo === "single") {
        if (filas.length !== 1) return { data: null, error: { code: "PGRST116", message: `se esperaba 1 fila y hay ${filas.length}` }, count };
        return { data: filas[0], error: null, count };
      }
      if (this.modo === "maybe") {
        if (filas.length > 1) return { data: null, error: { code: "PGRST116", message: `se esperaba 0 o 1 fila y hay ${filas.length}` }, count };
        return { data: filas[0] ?? null, error: null, count };
      }
      return { data: filas, error: null, count };
    } catch (e) {
      const err = e as { code?: string; message?: string };
      return { data: null, error: { code: err.code, message: err.message ?? String(e) }, count: null };
    }
  }

  then<A = { data: unknown; error: { code?: string; message: string } | null; count: number | null }, B = never>(
    ok?: ((v: { data: unknown; error: { code?: string; message: string } | null; count: number | null }) => A | PromiseLike<A>) | null,
    ko?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.ejecutar().then(ok, ko);
  }
}
