// @vitest-environment node
/**
 * LA GUARDIA DE PRIVACIDAD sobre la migración de verdad
 * (`20261101160000_grupo_social.sql`): ninguna RPC que ve otro atleta devuelve
 * un dato prohibido, el SQL ni nombra las columnas de origen de esos datos, y
 * las reglas de higiene de las SECURITY DEFINER (search_path, sin EXECUTE para
 * public, RLS en cada tabla nueva, ningún borrado de lo existente).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  columnasDevueltas,
  columnasProhibidas,
  fuentesProhibidas,
  sinCamposProhibidos,
  sqlSinComentarios,
} from "@/lib/grupo-social/privacidad";

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261101160000_grupo_social.sql"),
  "utf8",
);

/** Lo que puede llegar a OTRO atleta o al entrenador del grupo. */
const QUE_VE_OTRO = [
  "grupo_feed",
  "grupo_rankings_semana",
  "grupo_meta_semana",
  "grupo_comentarios_de",
  "grupo_tablon_leer",
  "grupo_consentimientos",
  "grupo_insignias_de",
  "grupo_push_destinos_item",
  "grupo_push_destinos_grupo",
  "private.grupo_hecho",
  "private.grupo_participantes",
  "private.grupo_rankings_calculo",
  "private.grupo_meta_calculo",
  "private.grupo_item_info",
  "private.grupo_item_visible",
];

describe("la guardia (pura)", () => {
  it("caza por trozos del nombre", () => {
    expect(columnasProhibidas(["average_heartrate", "hora_inicio", "duracion_s", "franja", "start_latlng", "nombre"])).toEqual([
      "average_heartrate",
      "hora_inicio",
      "start_latlng",
    ]);
  });

  it("caza fuentes sin confundir prefijos", () => {
    expect(fuentesProhibidas("select ia.average_watts from x")).toEqual(["average_watts"]);
    expect(fuentesProhibidas("select wa.custom_description, ia.start_date_local")).toEqual([]);
    expect(fuentesProhibidas("-- average_watts en un comentario\nselect 1")).toEqual([]);
    expect(fuentesProhibidas("select 'notes' as x")).toEqual([]);
  });

  it("lee las columnas de returns table", () => {
    const sql = `create or replace function public.f(p int)\nreturns table (a uuid, b numeric(4,1), c text)\nlanguage sql as $$ select 1 $$;`;
    expect(columnasDevueltas(sql, "f")).toEqual(["a", "b", "c"]);
    expect(columnasDevueltas(sql, "g")).toBeNull();
  });

  it("filtra un objeto antes de pintarlo", () => {
    expect(sinCamposProhibidos({ nombre: "Ana", average_heartrate: 150, duracion_s: 10 })).toEqual({ nombre: "Ana", duracion_s: 10 });
  });
});

describe("la migración del grupo", () => {
  it.each(QUE_VE_OTRO)("%s no devuelve columnas prohibidas", (f) => {
    const cols = columnasDevueltas(MIGRACION, f);
    expect(cols, `no encuentro ${f}`).not.toBeNull();
    expect(cols!.length).toBeGreaterThan(0);
    expect(columnasProhibidas(cols!)).toEqual([]);
  });

  it("el feed devuelve exactamente lo acordado", () => {
    expect(columnasDevueltas(MIGRACION, "grupo_feed")).toEqual([
      "item_tipo", "item_id", "athlete_id", "nombre", "es_mio", "deporte", "titulo", "duracion_s",
      "distancia_m", "dia", "franja", "insignia_clave", "insignia_periodo", "n_aplausos", "yo_aplaudi",
      "n_comentarios", "cursor_feed",
    ]);
  });

  it("ni nombra las columnas de origen de pulso, potencia, ritmo, GPS, RPE, notas, peso…", () => {
    expect(fuentesProhibidas(MIGRACION)).toEqual([]);
  });

  it("excluye Strava en cada lectura de actividades", () => {
    const limpio = sqlSinComentarios(MIGRACION);
    const lecturas = limpio.match(/from public\.intervals_activities ia/g) ?? [];
    const exclusiones = MIGRACION.match(/upper\(coalesce\(ia\.source, ''\)\) <> 'STRAVA'/g) ?? [];
    expect(lecturas.length).toBeGreaterThan(0);
    expect(exclusiones.length).toBe(lecturas.length);
  });

  it("no borra nada existente: los ÚNICOS drop son firmas viejas de grupo_* y la check vieja de grupo_comentarios", () => {
    // Para que la versión nueva se pueda pegar encima de la primera (e75d8465):
    // sin ellos quedaría viva la sobrecarga vieja que entregaba endpoints al atleta.
    const lineas = sqlSinComentarios(MIGRACION)
      .split("\n")
      .filter((l) => /\bdrop\b/i.test(l))
      .map((l) => l.trim());
    expect(lineas.length).toBeGreaterThan(0);
    for (const l of lineas) {
      expect(l).toMatch(
        /^(drop function if exists (public|private)\.grupo_[a-z_]+\([a-z0-9_[\], ]*\);|alter table public\.grupo_comentarios drop constraint if exists grupo_comentarios_cuerpo_check;)$/,
      );
    }
  });

  it("grupo_push_destinos_item devuelve exactamente el contrato (titulo_item lo lee la base)", () => {
    expect(columnasDevueltas(MIGRACION, "grupo_push_destinos_item")).toEqual([
      "athlete_id", "endpoint", "p256dh", "auth", "autores", "total_autores", "titulo_item",
    ]);
  });

  it("cada SECURITY DEFINER fija su search_path", () => {
    const funciones = MIGRACION.split(/create or replace function /i).slice(1);
    const definers = funciones.filter((f) => /security definer/i.test(f.split("$$")[0]!));
    expect(definers.length).toBeGreaterThan(20);
    for (const f of definers) {
      const cabecera = f.split("$$")[0]!;
      expect(cabecera, f.slice(0, 60)).toMatch(/set search_path = pg_catalog, public/);
    }
  });

  it("cada RPC pública quita EXECUTE a public y se concede explícitamente", () => {
    const publicas = [...MIGRACION.matchAll(/create or replace function public\.(grupo_[a-z_]+)\(/g)].map((m) => m[1]!);
    expect(publicas.length).toBeGreaterThan(20);
    for (const f of publicas) {
      expect(MIGRACION, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public`));
      expect(MIGRACION, f).toMatch(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to`));
    }
  });

  it("anon solo puede ejecutar las del cron (las protege el secreto)", () => {
    const conAnon = [...MIGRACION.matchAll(/grant execute on function public\.(grupo_[a-z_]+)\([^)]*\) to anon/g)].map((m) => m[1]);
    expect(conAnon.sort()).toEqual([
      "grupo_atletas_para_insignias",
      "grupo_estadisticas_para_insignias",
      "grupo_otorgar_insignias",
      "grupo_push_destinos_cron",
      "grupo_push_soltar_cron",
    ]);
    for (const f of conAnon) {
      const cuerpo = MIGRACION.split(`function public.${f}(`)[1]!.split("comment on function")[0]!;
      expect(cuerpo, f).toMatch(/private\.assert_webhook_secret\('grupo_cron', p_secreto\)/);
    }
  });

  it("RLS activada en cada tabla nueva", () => {
    const tablas = [...MIGRACION.matchAll(/create table if not exists (public|private)\.([a-z_]+)/g)].map((m) => `${m[1]}.${m[2]}`);
    expect(tablas.length).toBe(8);
    for (const t of tablas) {
      expect(MIGRACION, t).toMatch(new RegExp(`alter table ${t.replace(".", "\\.")} enable row level security`));
    }
  });
});
