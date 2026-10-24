// @vitest-environment node
/**
 * Las migraciones del alta —20261020120000_alta_de_atletas.sql y, encima,
 * 20261020200000_alta_de_atletas_auditoria.sql y
 * 20261020220000_alta_completar_y_grupo.sql—, ejecutadas DE VERDAD sobre
 * un Postgres en memoria (PGlite) con lo mínimo de lo que toca (athletes,
 * athlete_groups) y el `auth` de Supabase (`auth.uid()` lee
 * `request.jwt.claim.sub`). Las pruebas de permisos cambian de ROL (`anon`,
 * `authenticated`) para que manden la RLS y los GRANT, como en producción.
 *
 * Comprueba: que el atleta sin sesión solo entra por las dos funciones (no lee
 * ni escribe las tablas), que un código vigente admite el alta y la deja
 * corregir mientras esté pendiente, que caducado / usado / inexistente / sin
 * consentimiento / demasiado grande / sin versión se rechazan sin escribir,
 * que lo enviado no se pisa salvo que el entrenador lo reabra, que cada
 * entrenador ve solo lo suyo y no reescribe lo que mandó el atleta, que
 * resolver un alta usa la invitación y no tiene vuelta atrás, que la prueba
 * del consentimiento (fecha, versión, tutor) sobrevive a vaciar los datos y no
 * se puede borrar, que la reserva de «Crear atleta» es de uno solo, que un
 * enlace de grupo sirve a muchos (una alta por envío, con su límite, su
 * caducidad y su revocación) sin dejar de ser de un uso el individual, que el
 * enlace para completar enseña solo nombre, apellidos y email de SU ficha, y
 * que es idempotente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TIEMPOS_PGLITE, pgliteCon } from "@/lib/periodization/mapa-temporada/bd-pglite";

vi.setConfig(TIEMPOS_PGLITE);

const MIGRACION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261020120000_alta_de_atletas.sql"),
  "utf8",
);

const AUDITORIA = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261020200000_alta_de_atletas_auditoria.sql"),
  "utf8",
);
const GRUPO_Y_COMPLETAR = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261020220000_alta_completar_y_grupo.sql"),
  "utf8",
);
const VERSION = "salud-2026-10-20";

const COACH = "00000000-0000-0000-0000-00000000c0ac";
const OTRO_COACH = "00000000-0000-0000-0000-0000000000c2";
const GRUPO = "20000000-0000-0000-0000-000000000001";
const GRUPO_AJENO = "20000000-0000-0000-0000-000000000002";
const ATLETA = "10000000-0000-0000-0000-000000000001";
const ATLETA_AJENO = "10000000-0000-0000-0000-000000000002";
const VIGENTE = "a1b2c3d4e5f6";
const CADUCADO = "0000aaaa1111";
const AJENO = "bbbb22223333";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public to anon, authenticated;
create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  first_name text not null,
  last_name text not null,
  email text
);
create table public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id),
  name text not null
);
-- Lo que Supabase concede por defecto en public: la RLS es la que tiene que parar.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter table public.athletes enable row level security;
alter table public.athlete_groups enable row level security;
create policy a_sel on public.athletes for select using (coach_id = auth.uid());
create policy g_sel on public.athlete_groups for select using (coach_id = auth.uid());

insert into auth.users values ('${COACH}'), ('${OTRO_COACH}');
insert into public.athlete_groups values ('${GRUPO}', '${COACH}', 'Adarraga'), ('${GRUPO_AJENO}', '${OTRO_COACH}', 'Otro');
insert into public.athletes values
  ('${ATLETA}', '${COACH}', 'Ana', 'Ruiz', 'ana@example.com'),
  ('${ATLETA_AJENO}', '${OTRO_COACH}', 'Eva', 'Sanz', 'eva@example.com');
`;

const INVITACIONES = `
insert into public.alta_invitaciones (codigo, coach_id, grupo_id, caduca_en) values
  ('${VIGENTE}', '${COACH}', '${GRUPO}', now() + interval '10 days'),
  ('${CADUCADO}', '${COACH}', null, now() - interval '1 day'),
  ('${AJENO}', '${OTRO_COACH}', null, now() + interval '10 days');
`;

const DATOS = { version: 1, first_name: "Luis", last_name: "Gómez", email: "luis@example.com" };

function nuevaBase(): Promise<PGlite> {
  return pgliteCon([ESQUEMA, MIGRACION, AUDITORIA, GRUPO_Y_COMPLETAR, INVITACIONES]);
}

async function como(db: PGlite, rol: "anon" | "authenticated", sub: string | null = null): Promise<void> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${rol};`);
}

async function enviar(
  db: PGlite,
  codigo: string,
  datos: unknown,
  consentimiento = true,
  version: string | null = VERSION,
): Promise<string> {
  const r = await db.query<{ r: string }>("select public.enviar_alta($1, $2::jsonb, $3, $4) as r", [
    codigo,
    datos == null ? null : JSON.stringify(datos),
    consentimiento,
    version,
  ]);
  return r.rows[0]!.r;
}

async function cuantas(db: PGlite): Promise<number> {
  await db.exec("reset role");
  const r = await db.query<{ n: number }>("select count(*)::int as n from public.altas_pendientes");
  return r.rows[0]!.n;
}

describe("migración 20261020120000_alta_de_atletas", () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await nuevaBase();
  });

  it("genera un código aleatorio de 12 caracteres y caducidad a 30 días", async () => {
    await como(db, "authenticated", COACH);
    const r = await db.query<{ codigo: string; dias: number }>(
      "insert into public.alta_invitaciones default values returning codigo, round(extract(epoch from caduca_en - now()) / 86400)::int as dias",
    );
    expect(r.rows[0]!.codigo).toMatch(/^[0-9a-f]{12}$/);
    expect(r.rows[0]!.dias).toBe(30);
  });

  it("valida el código sin decir de quién es", async () => {
    await como(db, "anon");
    const estado = async (c: string | null) =>
      (await db.query<{ r: string }>("select public.validar_codigo_alta($1) as r", [c])).rows[0]!.r;
    expect(await estado(VIGENTE)).toBe("vigente");
    expect(await estado(` ${VIGENTE.toUpperCase()} `)).toBe("vigente");
    expect(await estado(CADUCADO)).toBe("caducada");
    expect(await estado("ffffffffffff")).toBe("no_existe");
    expect(await estado("x'; select 1; --")).toBe("no_existe");
    expect(await estado(null)).toBe("no_existe");
  });

  it("el atleta sin sesión no lee ni escribe las tablas, ni llama a la función interna", async () => {
    await como(db, "anon");
    await expect(db.query("select * from public.alta_invitaciones")).rejects.toThrow(/permission denied/);
    await expect(db.query("select * from public.altas_pendientes")).rejects.toThrow(/permission denied/);
    await expect(
      db.query(
        `insert into public.altas_pendientes (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en)
         select id, coach_id, '{}', true, now() from public.alta_invitaciones limit 1`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.fn_estado_codigo_alta($1)", [VIGENTE])).rejects.toThrow(/permission denied/);
  });

  it("un código vigente admite el alta para SU entrenador, con la versión del texto y el tutor", async () => {
    await como(db, "anon");
    expect(await enviar(db, VIGENTE, { ...DATOS, tutor: { nombre: " Marta Gómez " } })).toBe("enviada");
    expect(await cuantas(db)).toBe(1);
    const [a] = (
      await db.query<Record<string, unknown>>(
        `select coach_id, datos->>'first_name' as nombre, consentimiento_salud, estado,
                consentimiento_version, tutor_nombre from public.altas_pendientes`,
      )
    ).rows;
    expect(a).toEqual({
      coach_id: COACH,
      nombre: "Luis",
      consentimiento_salud: true,
      estado: "pendiente",
      consentimiento_version: VERSION,
      tutor_nombre: "Marta Gómez",
    });
  });

  it("lo enviado no se pisa: el enlace dice «enviada» hasta que el entrenador lo reabre", async () => {
    const estado = async () =>
      (await db.query<{ r: string }>("select public.validar_codigo_alta($1) as r", [VIGENTE])).rows[0]!.r;
    await como(db, "anon");
    expect(await enviar(db, VIGENTE, DATOS)).toBe("enviada");
    expect(await estado()).toBe("enviada");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "Pisado" })).toBe("ya_enviada");

    await como(db, "authenticated", COACH);
    await db.query("update public.altas_pendientes set reabierta = true");
    await como(db, "anon");
    expect(await estado()).toBe("vigente");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "Luís" })).toBe("enviada");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "Otra" })).toBe("ya_enviada");
    await db.exec("reset role");
    const [a] = (
      await db.query<{ n: string; reabierta: boolean }>("select datos->>'first_name' as n, reabierta from public.altas_pendientes")
    ).rows;
    expect(a).toEqual({ n: "Luís", reabierta: false });
  });

  it("la app del atleta anterior (3 argumentos, sin versión) ya no da altas", async () => {
    await como(db, "anon");
    const r = await db.query<{ r: string }>("select public.enviar_alta($1, $2::jsonb, true) as r", [
      VIGENTE,
      JSON.stringify(DATOS),
    ]);
    expect(r.rows[0]!.r).toBe("version_no_valida");
    expect(await enviar(db, VIGENTE, DATOS, true, null)).toBe("version_no_valida");
    expect(await enviar(db, VIGENTE, DATOS, true, "Salud v1!")).toBe("version_no_valida");
    expect(await cuantas(db)).toBe(0);
  });

  it("rechaza sin escribir: caducado, inexistente, sin consentimiento, sin nombre, demasiado grande", async () => {
    await como(db, "anon");
    expect(await enviar(db, CADUCADO, DATOS)).toBe("caducada");
    expect(await enviar(db, "ffffffffffff", DATOS)).toBe("no_existe");
    expect(await enviar(db, VIGENTE, DATOS, false)).toBe("sin_consentimiento");
    expect(await enviar(db, VIGENTE, null)).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, [DATOS])).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "  " })).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, { ...DATOS, last_name: 3 })).toBe("datos_no_validos");
    expect(await enviar(db, VIGENTE, { ...DATOS, notas: "x".repeat(17_000) })).toBe("demasiado_grande");
    expect(await cuantas(db)).toBe(0);
  });

  it("cada entrenador ve solo lo suyo", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await enviar(db, AJENO, { ...DATOS, first_name: "Marta" });

    await como(db, "authenticated", COACH);
    const altas = (await db.query<{ n: string }>("select datos->>'first_name' as n from public.altas_pendientes")).rows;
    expect(altas.map((x) => x.n)).toEqual(["Luis"]);
    const inv = (await db.query<{ codigo: string }>("select codigo from public.alta_invitaciones order by codigo")).rows;
    expect(inv.map((x) => x.codigo)).toEqual([CADUCADO, VIGENTE]);
    // Lo ajeno no se cambia (0 filas tocadas).
    const tocadas = await db.query(`update public.alta_invitaciones set para = 'x' where codigo = '${AJENO}'`);
    expect(tocadas.affectedRows).toBe(0);
  });

  it("el entrenador no inventa altas ni reescribe lo que mandó el atleta", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    await expect(db.query("update public.altas_pendientes set datos = '{}'")).rejects.toThrow(/permission denied/);
    await expect(
      db.query(
        `insert into public.altas_pendientes (invitacion_id, coach_id, datos, consentimiento_salud, consentimiento_salud_en)
         select id, coach_id, '{"first_name":"X","last_name":"Y"}', true, now() from public.alta_invitaciones where codigo = '${CADUCADO}'`,
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("no deja invitaciones en un grupo ajeno ni a nombre de otro", async () => {
    await como(db, "authenticated", COACH);
    await expect(
      db.query(`insert into public.alta_invitaciones (grupo_id) values ('${GRUPO_AJENO}')`),
    ).rejects.toThrow(/row-level security/);
    await expect(
      db.query(`insert into public.alta_invitaciones (coach_id) values ('${OTRO_COACH}')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("crear el atleta usa la invitación: el código muere y el alta no vuelve atrás", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    await db.query(`update public.altas_pendientes set estado = 'creado', athlete_id = '${ATLETA}'`);
    const [r] = (
      await db.query<{ usada: boolean; resuelta: boolean }>(
        `select i.usada_en is not null as usada, a.resuelta_en is not null as resuelta
           from public.altas_pendientes a join public.alta_invitaciones i on i.id = a.invitacion_id`,
      )
    ).rows;
    expect(r).toEqual({ usada: true, resuelta: true });
    await expect(db.query("update public.altas_pendientes set estado = 'pendiente'")).rejects.toThrow(/ya resuelta/);

    await como(db, "anon");
    expect((await db.query<{ r: string }>("select public.validar_codigo_alta($1) as r", [VIGENTE])).rows[0]!.r).toBe("usada");
    expect(await enviar(db, VIGENTE, { ...DATOS, first_name: "Otra vez" })).toBe("usada");
  });

  it("no apunta un alta a un atleta de otro entrenador", async () => {
    await como(db, "anon");
    await enviar(db, AJENO, DATOS);
    await como(db, "authenticated", OTRO_COACH);
    await expect(
      db.query(`update public.altas_pendientes set estado = 'creado', athlete_id = '${ATLETA}'`),
    ).rejects.toThrow(/row-level security/);
  });

  it("descartar también usa la invitación", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    await db.query("update public.altas_pendientes set estado = 'descartado'");
    await como(db, "anon");
    expect(await enviar(db, VIGENTE, DATOS)).toBe("usada");
  });

  it("la prueba del consentimiento no se borra; los datos de un alta resuelta, sí", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, { ...DATOS, tutor: { nombre: "Marta" } });
    await como(db, "authenticated", COACH);
    await expect(db.query("delete from public.altas_pendientes")).rejects.toThrow(/permission denied/);
    await expect(db.query("delete from public.alta_invitaciones")).rejects.toThrow(/permission denied/);
    const borrar = async () =>
      (await db.query<{ r: string }>("select public.borrar_datos_alta(id) as r from public.altas_pendientes")).rows[0]!.r;
    expect(await borrar()).toBe("pendiente");
    await db.query("update public.altas_pendientes set estado = 'descartado'");
    expect(await borrar()).toBe("borrados");
    await db.exec("reset role");
    const [a] = (
      await db.query<Record<string, unknown>>(
        `select datos, consentimiento_salud_en is not null as fecha, consentimiento_version, tutor_nombre,
                datos_borrados_en is not null as borrados from public.altas_pendientes`,
      )
    ).rows;
    expect(a).toEqual({ datos: {}, fecha: true, consentimiento_version: VERSION, tutor_nombre: "Marta", borrados: true });
  });

  it("otro entrenador no vacía lo ajeno", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await db.exec("reset role");
    await db.query("update public.altas_pendientes set estado = 'descartado'");
    const id = (await db.query<{ id: string }>("select id from public.altas_pendientes")).rows[0]!.id;
    await como(db, "authenticated", OTRO_COACH);
    expect((await db.query<{ r: string }>("select public.borrar_datos_alta($1) as r", [id])).rows[0]!.r).toBe("no_existe");
  });

  it("la reserva de «Crear atleta» es de UNO: la segunda petición no la consigue", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await como(db, "authenticated", COACH);
    const reservar = () =>
      db.query(
        `update public.altas_pendientes set reservada_en = now()
          where estado = 'pendiente' and (reservada_en is null or reservada_en < now() - interval '5 minutes')
          returning id`,
      );
    expect((await reservar()).rows).toHaveLength(1);
    expect((await reservar()).rows).toHaveLength(0);
    await db.query(`update public.altas_pendientes set estado = 'creado', athlete_id = '${ATLETA}'`);
    await db.exec("reset role");
    const [a] = (
      await db.query<{ reservada: boolean }>("select reservada_en is not null as reservada from public.altas_pendientes")
    ).rows;
    expect(a!.reservada).toBe(false);
  });

  describe("el enlace de grupo", () => {
    const GRUPAL = "9999aaaa0000";
    async function enlaceDeGrupo(extra = ""): Promise<void> {
      await db.exec("reset role");
      await db.exec(
        `insert into public.alta_invitaciones (codigo, coach_id, grupo_id, tipo, caduca_en${extra ? ", " + extra.split("=")[0] : ""})
         values ('${GRUPAL}', '${COACH}', '${GRUPO}', 'grupo', now() + interval '7 days'${extra ? ", " + extra.split("=")[1] : ""})`,
      );
    }

    it("dos atletas con el mismo enlace: dos altas, cada una con su invitación hija y el grupo", async () => {
      await enlaceDeGrupo();
      await como(db, "anon");
      expect(await enviar(db, GRUPAL, { ...DATOS, first_name: "Luis" })).toBe("enviada");
      expect(await enviar(db, GRUPAL, { ...DATOS, first_name: "Marta" })).toBe("enviada");
      expect((await db.query<{ r: string }>("select public.validar_codigo_alta($1) as r", [GRUPAL])).rows[0]!.r).toBe("vigente");
      await db.exec("reset role");
      const r = (
        await db.query<{ n: string; grupo: string; padre: string; usada: boolean }>(
          `select a.datos->>'first_name' as n, i.grupo_id as grupo, p.codigo as padre, i.usada_en is not null as usada
             from public.altas_pendientes a join public.alta_invitaciones i on i.id = a.invitacion_id
             join public.alta_invitaciones p on p.id = i.padre_id order by n`,
        )
      ).rows;
      expect(r).toEqual([
        { n: "Luis", grupo: GRUPO, padre: GRUPAL, usada: false },
        { n: "Marta", grupo: GRUPO, padre: GRUPAL, usada: false },
      ]);
      const [g] = (await db.query<{ usos: number; usada: boolean }>(
        `select usos, usada_en is not null as usada from public.alta_invitaciones where codigo = '${GRUPAL}'`,
      )).rows;
      expect(g).toEqual({ usos: 2, usada: false });

      // Crear a uno usa SU invitación hija, no el enlace del grupo.
      await como(db, "authenticated", COACH);
      await db.query(
        `update public.altas_pendientes set estado = 'creado', athlete_id = '${ATLETA}' where datos->>'first_name' = 'Luis'`,
      );
      await como(db, "anon");
      expect(await enviar(db, GRUPAL, { ...DATOS, first_name: "Iker" })).toBe("enviada");
    });

    it("con límite de usos, el siguiente no entra", async () => {
      await enlaceDeGrupo("usos_maximos=1");
      await como(db, "anon");
      expect(await enviar(db, GRUPAL, DATOS)).toBe("enviada");
      expect(await enviar(db, GRUPAL, DATOS)).toBe("usada");
      expect(await cuantas(db)).toBe(1);
    });

    it("revocado o caducado, no entra nadie; el entrenador lo revoca o lo amplía en un toque", async () => {
      await enlaceDeGrupo();
      await como(db, "authenticated", COACH);
      await db.query(`update public.alta_invitaciones set revocada_en = now() where codigo = '${GRUPAL}'`);
      await como(db, "anon");
      expect(await enviar(db, GRUPAL, DATOS)).toBe("revocada");
      await como(db, "authenticated", COACH);
      await db.query(
        `update public.alta_invitaciones set revocada_en = null, caduca_en = now() - interval '1 minute' where codigo = '${GRUPAL}'`,
      );
      await como(db, "anon");
      expect(await enviar(db, GRUPAL, DATOS)).toBe("caducada");
      await como(db, "authenticated", COACH);
      await db.query(`update public.alta_invitaciones set caduca_en = now() + interval '30 days' where codigo = '${GRUPAL}'`);
      await como(db, "anon");
      expect(await enviar(db, GRUPAL, DATOS)).toBe("enviada");
      // Lo que el entrenador no toca de una invitación: su tipo, sus usos.
      await como(db, "authenticated", COACH);
      await expect(db.query(`update public.alta_invitaciones set usos = 0`)).rejects.toThrow(/permission denied/);
    });

    it("el individual sigue siendo de un uso", async () => {
      await como(db, "anon");
      expect(await enviar(db, VIGENTE, DATOS)).toBe("enviada");
      expect(await enviar(db, VIGENTE, DATOS)).toBe("ya_enviada");
      expect(await cuantas(db)).toBe(1);
    });
  });

  describe("el enlace para completar", () => {
    const COMPLETAR = "cccc11112222";

    it("enseña nombre, apellidos y email de SU ficha, y solo con un enlace para completar vigente", async () => {
      await como(db, "authenticated", COACH);
      await db.query(
        `insert into public.alta_invitaciones (codigo, tipo, athlete_id) values ('${COMPLETAR}', 'completar', '${ATLETA}')`,
      );
      await como(db, "anon");
      const datos = async (c: string) =>
        (await db.query<{ r: unknown }>("select public.datos_para_completar($1) as r", [c])).rows[0]!.r;
      expect(await datos(COMPLETAR)).toEqual({ first_name: "Ana", last_name: "Ruiz", email: "ana@example.com" });
      expect(await datos(VIGENTE)).toBeNull();
      expect(await datos("ffffffffffff")).toBeNull();
      expect(await enviar(db, COMPLETAR, DATOS)).toBe("enviada");
      expect(await datos(COMPLETAR)).toBeNull();
    });

    it("no se puede apuntar a la ficha de otro entrenador", async () => {
      await como(db, "authenticated", COACH);
      await expect(
        db.query(`insert into public.alta_invitaciones (tipo, athlete_id) values ('completar', '${ATLETA_AJENO}')`),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("es idempotente: aplicarla otra vez no cambia nada", async () => {
    await como(db, "anon");
    await enviar(db, VIGENTE, DATOS);
    await db.exec("reset role");
    const antes = (await db.query("select id, codigo, usada_en from public.alta_invitaciones order by codigo")).rows;
    await db.exec(MIGRACION);
    await db.exec(AUDITORIA);
    await db.exec(GRUPO_Y_COMPLETAR);
    const despues = (await db.query("select id, codigo, usada_en from public.alta_invitaciones order by codigo")).rows;
    expect(despues).toEqual(antes);
    expect(await cuantas(db)).toBe(1);
    const pol = await db.query<{ n: number }>(
      "select count(*)::int as n from pg_policies where tablename in ('alta_invitaciones', 'altas_pendientes')",
    );
    expect(pol.rows[0]!.n).toBe(9);
  });
});

const MANDA_EL_GRUPO = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/20261024200000_alta_en_grupo_manda_el_grupo.sql"),
  "utf8",
);

/** Lo mínimo de `athlete_group_members` (la ficha ATLETA es del grupo). */
const MIEMBROS = `
create table public.athlete_group_members (
  athlete_id uuid not null references public.athletes(id),
  group_id uuid not null references public.athlete_groups(id),
  primary key (athlete_id, group_id)
);
alter table public.athlete_group_members enable row level security;
insert into public.athlete_group_members values ('${ATLETA}', '${GRUPO}');
`;

describe("migración 20261024200000_alta_en_grupo_manda_el_grupo", () => {
  let db: PGlite;
  const COMPLETAR_EN_GRUPO = "dddd11112222";
  const COMPLETAR_SUELTO = "eeee11112222";
  const DE_GRUPO = "ffff11112222";
  const DEL_GRUPO = { available_days: [1, 3], includes_gym: true, pool_length_m: 50, pool_days: [2], material_gym: ["barra"] };
  const VACIO = { available_days: [], includes_gym: false, pool_length_m: null, pool_days: [], material_gym: [] };

  beforeEach(async () => {
    db = await pgliteCon([ESQUEMA, MIEMBROS, MIGRACION, AUDITORIA, GRUPO_Y_COMPLETAR, MANDA_EL_GRUPO, INVITACIONES]);
    await db.exec(`
      insert into public.alta_invitaciones (codigo, coach_id, tipo, athlete_id, caduca_en) values
        ('${COMPLETAR_EN_GRUPO}', '${COACH}', 'completar', '${ATLETA}', now() + interval '10 days'),
        ('${COMPLETAR_SUELTO}', '${OTRO_COACH}', 'completar', '${ATLETA_AJENO}', now() + interval '10 days');
      insert into public.alta_invitaciones (codigo, coach_id, tipo, grupo_id, caduca_en) values
        ('${DE_GRUPO}', '${COACH}', 'grupo', '${GRUPO}', now() + interval '10 days');
    `);
  });

  const esDeGrupo = async (c: string) =>
    (await db.query<{ r: boolean }>("select public.alta_es_de_grupo($1) as r", [c])).rows[0]!.r;
  const guardado = async () => {
    await db.exec("reset role");
    return (await db.query<{ datos: Record<string, unknown> }>("select datos from public.altas_pendientes order by creada_en desc limit 1")).rows[0]!.datos;
  };

  it("dice de grupo al enlace de grupo, al que lleva grupo y al «para completar» de una ficha de un grupo; a nadie más", async () => {
    await como(db, "anon");
    expect(await esDeGrupo(DE_GRUPO)).toBe(true);
    expect(await esDeGrupo(VIGENTE)).toBe(true);
    expect(await esDeGrupo(COMPLETAR_EN_GRUPO)).toBe(true);
    expect(await esDeGrupo(COMPLETAR_SUELTO)).toBe(false);
    expect(await esDeGrupo(AJENO)).toBe(false);
    expect(await esDeGrupo(CADUCADO)).toBe(false);
    expect(await esDeGrupo("ffffffffffff")).toBe(false);
  });

  it("la regla interna no la llama el atleta", async () => {
    await como(db, "anon");
    await expect(db.query("select public.fn_alta_es_de_grupo($1)", [DE_GRUPO])).rejects.toThrow(/permission denied/);
  });

  it("de grupo, lo que manda el grupo se guarda vacío aunque llegue; lo demás, tal cual", async () => {
    for (const c of [DE_GRUPO, VIGENTE, COMPLETAR_EN_GRUPO]) {
      await como(db, "anon");
      expect(await enviar(db, c, { ...DATOS, ...DEL_GRUPO, material: ["rodillo"] })).toBe("enviada");
      expect(await guardado()).toEqual({ ...DATOS, ...VACIO, material: ["rodillo"] });
    }
  });

  it("suelto, se guarda lo que dijo", async () => {
    for (const c of [AJENO, COMPLETAR_SUELTO]) {
      await como(db, "anon");
      expect(await enviar(db, c, { ...DATOS, ...DEL_GRUPO })).toBe("enviada");
      expect(await guardado()).toEqual({ ...DATOS, ...DEL_GRUPO });
    }
  });

  it("es idempotente", async () => {
    await db.exec(MANDA_EL_GRUPO);
    await como(db, "anon");
    expect(await esDeGrupo(DE_GRUPO)).toBe(true);
    expect(await enviar(db, DE_GRUPO, DATOS)).toBe("enviada");
  });
});
