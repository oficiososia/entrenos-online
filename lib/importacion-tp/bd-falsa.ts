/**
 * UNA BASE DE DATOS FALSA, EN MEMORIA — SOLO PARA LOS TESTS de
 * `lib/importacion-tp/` y `lib/athletes/alta.ts`.
 *
 * Imita lo mínimo de PostgREST que usan el alta del atleta, las escrituras de
 * grupos y el aplicar/deshacer de la importación: `select` (con `eq`, `in`,
 * `is`, `gte`, `order`, `range`, `limit`, `single`, `maybeSingle`), `insert`,
 * `update`, `delete` y `upsert` (con `.select()` para devolver filas), un id
 * automático donde la tabla lo genera, borrado en cascada, restricciones
 * únicas y fallos inyectables por tabla y operación. No es un simulador de
 * SQL: cada test dice qué tablas existen y qué contienen.
 *
 * Ningún código de la app lo importa (lo vigila `git grep`): solo
 * `*.test.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

export type Fila = Record<string, unknown>;
type Operacion = "select" | "insert" | "update" | "delete" | "upsert";

export interface Consulta {
  tabla: string;
  op: Operacion;
  valor?: unknown;
  filtros: Array<[string, string, unknown]>;
}

interface Fallo {
  tabla: string;
  op: Operacion;
  error: { code?: string; message: string };
  veces: number;
  /** Cuántas operaciones deja pasar antes de empezar a fallar. */
  despues: number;
}

const AHORA = "2026-10-14T10:00:00.000Z";

export class BdFalsa {
  tablas: Record<string, Fila[]> = {};
  consultas: Consulta[] = [];
  /** Tablas que «no existen» (migración sin aplicar): toda operación da PGRST205. */
  ausentes = new Set<string>();
  /** Simula `athletes_email_unico` (migración 20261014100000 aplicada). */
  emailUnico = true;
  private fallos: Fallo[] = [];
  private contador = 0;

  private readonly idAutomatico = new Set(["athletes", "athlete_groups", "tp_importaciones"]);
  private readonly porDefecto: Record<string, () => Fila> = {
    athletes: () => ({ user_id: null, photo_path: null, coach_notes: null }),
    athlete_groups: () => ({ created_at: AHORA, updated_at: AHORA }),
    tp_importaciones: () => ({
      deshecha_at: null,
      atletas_creados: [],
      grupos_creados: [],
      pertenencias_antes: [],
      resumen: {},
    }),
  };
  /** Padre → [tabla hija, columna]: lo que la FK `on delete cascade` borra. */
  private readonly cascadas: Record<string, Array<[string, string]>> = {
    athletes: [
      ["athlete_discipline_levels", "athlete_id"],
      ["athlete_group_members", "athlete_id"],
    ],
    athlete_groups: [["athlete_group_members", "group_id"]],
  };

  constructor(tablas: Record<string, Fila[]> = {}) {
    for (const [t, filas] of Object.entries(tablas)) this.tablas[t] = filas.map((f) => ({ ...f }));
  }

  filas(tabla: string): Fila[] {
    return this.tablas[tabla] ?? [];
  }

  /**
   * Hace fallar `op` sobre `tabla`: siempre, o `veces` veces, empezando tras
   * dejar pasar `despues` operaciones (para fallar «en la tercera»).
   */
  fallar(
    tabla: string,
    op: Operacion,
    error: { code?: string; message: string },
    opciones: { veces?: number; despues?: number } = {},
  ): void {
    this.fallos.push({ tabla, op, error, veces: opciones.veces ?? Infinity, despues: opciones.despues ?? 0 });
  }

  /** Las consultas hechas de un tipo sobre una tabla. */
  hechas(op: Operacion, tabla: string): Consulta[] {
    return this.consultas.filter((c) => c.op === op && c.tabla === tabla);
  }

  /** El cliente, con la forma que piden las funciones de la app. */
  cliente(): SupabaseClient<Database> {
    return { from: (tabla: string) => this.consulta(tabla) } as unknown as SupabaseClient<Database>;
  }

  /* ------------------------------------------------------------------ */

  private consulta(tabla: string) {
    const q: Consulta = { tabla, op: "select", filtros: [] };
    let conRetorno = false;
    let modo: "single" | "maybe" | null = null;
    let desdeHasta: [number, number] | null = null;
    let limite: number | null = null;
    let orden: { col: string; asc: boolean } | null = null;
    let onConflict: string[] = [];

    const filtro = (op: string) => (col: string, v: unknown) => {
      q.filtros.push([op, col, v]);
      return b;
    };

    const coincide = (f: Fila): boolean =>
      q.filtros.every(([op, col, v]) => {
        const x = f[col];
        switch (op) {
          case "eq":
            return x === v;
          case "neq":
            return x !== v;
          case "in":
            return (v as unknown[]).includes(x);
          case "is":
            return v === null ? x == null : x === v;
          case "gte":
            return String(x) >= String(v);
          case "lte":
            return String(x) <= String(v);
          default:
            return true;
        }
      });

    const ejecutar = (): { data: unknown; error: { code?: string; message: string } | null } => {
      this.consultas.push(q);

      if (this.ausentes.has(tabla)) {
        return {
          data: null,
          error: { code: "PGRST205", message: `Could not find the table 'public.${tabla}' in the schema cache` },
        };
      }
      const fallo = this.fallos.find((x) => x.tabla === tabla && x.op === q.op && x.veces > 0);
      if (fallo && fallo.despues > 0) fallo.despues--;
      else if (fallo) {
        fallo.veces--;
        return { data: null, error: fallo.error };
      }

      const filas = (this.tablas[tabla] ??= []);
      let resultado: Fila[] = [];

      if (q.op === "select") {
        resultado = filas.filter(coincide).map((f) => ({ ...f }));
        if (orden) {
          const { col, asc } = orden;
          resultado.sort((a, c) => (String(a[col]) < String(c[col]) ? -1 : 1) * (asc ? 1 : -1));
        }
        if (desdeHasta) resultado = resultado.slice(desdeHasta[0], desdeHasta[1] + 1);
        if (limite != null) resultado = resultado.slice(0, limite);
      } else if (q.op === "insert" || q.op === "upsert") {
        const nuevas = (Array.isArray(q.valor) ? q.valor : [q.valor]) as Fila[];
        for (const n of nuevas) {
          const base: Fila = { ...(this.porDefecto[tabla]?.() ?? {}), ...n };
          if (this.idAutomatico.has(tabla) && base.id == null) base.id = `${tabla}-${++this.contador}`;
          if (q.op === "upsert") {
            const i = filas.findIndex((f) => onConflict.every((c) => f[c] === base[c]));
            if (i >= 0) {
              filas[i] = { ...filas[i], ...base };
              resultado.push({ ...filas[i] });
              continue;
            }
          }
          const choque = this.choqueUnico(tabla, base, filas);
          if (choque) return { data: null, error: choque };
          filas.push(base);
          resultado.push({ ...base });
        }
      } else if (q.op === "update") {
        for (const f of filas.filter(coincide)) {
          Object.assign(f, q.valor as Fila);
          resultado.push({ ...f });
        }
      } else if (q.op === "delete") {
        const borradas = filas.filter(coincide);
        this.tablas[tabla] = filas.filter((f) => !borradas.includes(f));
        for (const f of borradas) this.cascada(tabla, f);
        resultado = borradas.map((f) => ({ ...f }));
      }

      const devuelve = q.op === "select" || conRetorno;
      if (!devuelve) return { data: null, error: null };
      if (modo === "single") {
        return resultado.length === 1
          ? { data: resultado[0], error: null }
          : { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
      }
      if (modo === "maybe") return { data: resultado[0] ?? null, error: null };
      return { data: resultado, error: null };
    };

    const b: Record<string, unknown> = {
      select: () => {
        if (q.op !== "select") conRetorno = true;
        return b;
      },
      insert: (v: unknown) => ((q.op = "insert"), (q.valor = v), b),
      update: (v: unknown) => ((q.op = "update"), (q.valor = v), b),
      delete: () => ((q.op = "delete"), b),
      upsert: (v: unknown, o?: { onConflict?: string }) => (
        (q.op = "upsert"), (q.valor = v), (onConflict = (o?.onConflict ?? "id").split(",").map((s) => s.trim())), b
      ),
      eq: filtro("eq"),
      neq: filtro("neq"),
      in: filtro("in"),
      is: filtro("is"),
      gte: filtro("gte"),
      lte: filtro("lte"),
      order: (col: string, o?: { ascending?: boolean }) => ((orden = { col, asc: o?.ascending !== false }), b),
      limit: (n: number) => ((limite = n), b),
      range: (d: number, h: number) => ((desdeHasta = [d, h]), b),
      single: () => ((modo = "single"), b),
      maybeSingle: () => ((modo = "maybe"), b),
      then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        return Promise.resolve(ejecutar()).then(ok, ko);
      },
    };
    return b;
  }

  private cascada(tabla: string, borrada: Fila): void {
    for (const [hija, col] of this.cascadas[tabla] ?? []) {
      this.tablas[hija] = (this.tablas[hija] ?? []).filter((f) => f[col] !== borrada.id);
    }
  }

  private choqueUnico(tabla: string, nueva: Fila, existentes: Fila[]): { code: string; message: string } | null {
    if (tabla === "athletes" && this.emailUnico) {
      const e = typeof nueva.email === "string" ? nueva.email.trim().toLowerCase() : "";
      if (e && existentes.some((f) => typeof f.email === "string" && f.email.trim().toLowerCase() === e)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "athletes_email_unico"' };
      }
    }
    if (tabla === "athlete_groups") {
      const n = String(nueva.name ?? "").trim().toLowerCase();
      if (existentes.some((f) => f.coach_id === nueva.coach_id && String(f.name).trim().toLowerCase() === n)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "athlete_groups_nombre_unico"' };
      }
    }
    return null;
  }
}
