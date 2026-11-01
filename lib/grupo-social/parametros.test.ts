// @vitest-environment node
/**
 * Los parámetros que usa la base (`private.grupo_social_parametros`, sembrados
 * en la migración) son los MISMOS que los de `parametros.ts`. Si alguien cambia
 * uno solo en un lado, este test lo dice.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { PARAMETROS_GRUPO_SOCIAL, parametrosParaLaBase } from "@/lib/grupo-social/parametros";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261101160000_grupo_social.sql"),
  "utf8",
);

function sembrados(): Record<string, number> {
  const bloque = /insert into private\.grupo_social_parametros[\s\S]*?on conflict/i.exec(MIGRACION)?.[0] ?? "";
  const fuera: Record<string, number> = {};
  for (const m of bloque.matchAll(/\('([a-z_]+)',\s*([0-9.]+)/g)) fuera[m[1]!] = Number(m[2]);
  return fuera;
}

describe("parámetros: TS y base iguales", () => {
  it("la siembra de la migración es la de parametros.ts", () => {
    expect(sembrados()).toEqual(parametrosParaLaBase());
  });

  it("los umbrales tienen sentido", () => {
    const p = PARAMETROS_GRUPO_SOCIAL;
    expect(p.semanaCumplida).toBeGreaterThan(p.vueltaBaja);
    expect(p.franjas.mananaDesde).toBeLessThan(p.franjas.tardeDesde);
    expect(p.franjas.tardeDesde).toBeLessThan(p.franjas.nocheDesde);
    expect([...p.rachas].sort((a, b) => a - b)).toEqual(p.rachas);
    expect(p.edadMinima).toBe(16);
  });

  it("la tabla de comentarios no deja pasar más de lo que dice el parámetro", () => {
    expect(MIGRACION).toMatch(new RegExp(`char_length\\(cuerpo\\) between 1 and ${PARAMETROS_GRUPO_SOCIAL.maxComentario}`));
  });
});
