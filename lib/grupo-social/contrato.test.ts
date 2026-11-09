// @vitest-environment node
/**
 * El contrato TS y la migración dicen lo mismo: cada RPC nombrada existe, y
 * cada motivo de error que lanza la base está en la lista (y al revés).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { MOTIVOS_DE_ERROR, RPC_GRUPO, motivoDelError } from "@/lib/grupo-social/contrato";
import { CLAVES_INSIGNIA } from "@/lib/grupo-social/insignias";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261101160000_grupo_social.sql"),
  "utf8",
);

/** Todas las migraciones del grupo social (la primera y las que la amplían: metas, fase 2…). */
const TODAS = readdirSync(path.resolve(__dirname, "../../supabase/migrations"))
  .filter((f) => /^\d{14}_.*\.sql$/.test(f) && f >= "20261101160000")
  .map((f) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", f), "utf8"))
  .join("\n");

describe("contrato ↔ migración", () => {
  it.each(Object.values(RPC_GRUPO))("existe public.%s", (rpc) => {
    expect(TODAS).toContain(`create or replace function public.${rpc}(`);
  });

  it("los motivos de error son los que lanza la base", () => {
    const lanzados = new Set([...MIGRACION.matchAll(/'grupo_social: ([a-z_]+)'/g)].map((m) => m[1]!));
    expect([...lanzados].sort()).toEqual([...MOTIVOS_DE_ERROR].sort());
  });

  it("las claves de insignia del CHECK son las del catálogo", () => {
    // La restricción vigente es la de la ÚLTIMA migración que la redefine (20261108120000 añadió «desnivel», y las siguientes añaden más).
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    const textos = readdirSync(dir)
      .filter((f) => /^\d{14}_.*\.sql$/.test(f) && f >= "20261101160000")
      .sort()
      .map((f) => readFileSync(path.join(dir, f), "utf8"))
      .filter((t) => /grupo_insignias/.test(t));
    const checks = textos.flatMap((t) => [...t.matchAll(/check \(clave in \(([\s\S]*?)\)\)/g)].map((m) => m[1]!));
    const check = checks.at(-1) ?? "";
    const enLaBase = [...check.matchAll(/'([a-z_0-9]+)'/g)].map((m) => m[1]);
    expect(enLaBase).toEqual([...CLAVES_INSIGNIA]);
  });

  it("saca el motivo de un error de PostgREST", () => {
    expect(motivoDelError({ message: "grupo_social: sin_consentimiento" })).toBe("sin_consentimiento");
    expect(motivoDelError({ message: "otra cosa" })).toBeNull();
    expect(motivoDelError({ message: "grupo_social: inventado" })).toBeNull();
    expect(motivoDelError(null)).toBeNull();
  });
});
