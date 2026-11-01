// @vitest-environment node
/**
 * El contrato TS y la migración dicen lo mismo: cada RPC nombrada existe, y
 * cada motivo de error que lanza la base está en la lista (y al revés).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { MOTIVOS_DE_ERROR, RPC_GRUPO, motivoDelError } from "@/lib/grupo-social/contrato";
import { CLAVES_INSIGNIA } from "@/lib/grupo-social/insignias";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261101160000_grupo_social.sql"),
  "utf8",
);

describe("contrato ↔ migración", () => {
  it.each(Object.values(RPC_GRUPO))("existe public.%s", (rpc) => {
    expect(MIGRACION).toContain(`create or replace function public.${rpc}(`);
  });

  it("los motivos de error son los que lanza la base", () => {
    const lanzados = new Set([...MIGRACION.matchAll(/'grupo_social: ([a-z_]+)'/g)].map((m) => m[1]!));
    expect([...lanzados].sort()).toEqual([...MOTIVOS_DE_ERROR].sort());
  });

  it("las claves de insignia del CHECK son las del catálogo", () => {
    const check = /clave\s+text not null check \(clave in \(([\s\S]*?)\)\)/.exec(MIGRACION)?.[1] ?? "";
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
