"use server";

/**
 * Resuelve LA REJILLA que el entrenador está viendo en
 * `/library/blocks/[blockId]`: el nivel con SUS peldaños en su orden y, de
 * cada uno, sus derivadas −vol · −dens · +dens · +vol (la rejilla derivada,
 * `docs/specs/rejilla-derivada/propuesta.md` §3).
 *
 * ── Por qué existe (su fallo del 2026-08-27, medido en pantalla) ────────────
 * Abrió el copiloto DENTRO de la rejilla de carrera·Z7·desarrollo·N10 y pidió
 * *«quiero que este bloque de activar y recuperar generes uno nuevo con aletas
 * y palas en base a este»*. El copiloto le contestó **«¿Cuál es el bloque
 * base?»** — y de paso le preguntó si la piscina era de 25 o de 50 m, en un
 * catálogo de CARRERA. El panel solo sabía leer la coordenada del segmento de
 * `/library/celda/[disc]/[zone]/[obj]`, y **la rejilla no vive en esa ruta**:
 * sin coordenada, la disciplina caía al defecto (`natacion`).
 *
 * ── Y LA COORDENADA NO BASTA ────────────────────────────────────────────────
 * «La versión más fácil del 3» no señala a nada sin las filas. Por eso aquí
 * viaja la rejilla entera, y no solo los cuatro ejes del catálogo.
 *
 * ── DE DÓNDE SALEN LAS CASILLAS ─────────────────────────────────────────────
 * De `leerCeldaDerivable` + `rejillaDeNivel`, la MISMA lectura que pinta la
 * pantalla (`leerRejillaDerivada` → `components/library/rejilla-derivada.tsx`).
 * No se recalcula nada aquí: si el copiloto y la pantalla dijeran cosas
 * distintas del mismo nivel, el copiloto estaría hablando de otra rejilla.
 *
 * Devuelve `null` ante cualquier fallo o bloque no visible: el panel
 * simplemente no manda `grid` (mismo criterio defensivo que `getWorkoutAbout` y
 * `getCellContext`). **Solo lee**: ni una escritura.
 */

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { plazasLibres, TOPE_ESPINA } from "@/lib/library/tope-espina";
import { extractDisplayName } from "@/lib/library/display-name";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { rejillaDeNivel, type CasillaDerivada } from "@/lib/library/rejilla-derivada";
import { vetosDelNivel } from "@/lib/library/vetos-de-forma";
import type { LibraryGridCell, LibraryGridContext, LibraryGridRow } from "@/lib/ai/library-context";

/** PostgREST devuelve las relaciones embebidas como objeto o como array. */
type Embed<T> = T | T[] | null | undefined;

function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/** La casilla que se ve: la primera derivada de la columna, o ninguna. */
function casilla(ds: CasillaDerivada[]): LibraryGridCell | undefined {
  const d = ds[0];
  if (!d) return undefined;
  return d.ref ? { texto: d.texto, ref: d.ref } : { texto: d.texto };
}

/**
 * La rejilla del bloque `blockId`, tal como la ve el entrenador.
 *
 * `blockId` llega como string porque es lo que da el segmento de ruta; se
 * estrecha aquí. El bloque se lee con la sesión del entrenador y se comprueba
 * la visibilidad igual que en la hoja del catálogo (canónicos + los suyos).
 */
export async function getGridContext(
  blockId: string,
): Promise<LibraryGridContext | null> {
  const id = Number.parseInt(blockId, 10);
  if (!Number.isInteger(id) || id <= 0) return null;

  try {
    const user = await requireCoach();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("workout_blocks")
      .select(
        "id, owner_user_id, name, notes, disciplines(code), zones(code), objectives(code, name), athlete_levels(n)",
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("[getGridContext] fallo leyendo el bloque:", error);
      return null;
    }
    if (!data) return null;

    const bloque = data as unknown as {
      id: number;
      owner_user_id: string | null;
      name: string | null;
      notes: string | null;
      disciplines: Embed<{ code: string }>;
      zones: Embed<{ code: string }>;
      objectives: Embed<{ code: string; name: string }>;
      athlete_levels: Embed<{ n: number }>;
    };

    // Mismo criterio de visibilidad que la hoja del catálogo: canónicos
    // (owner null) + los del propio entrenador. La RLS ya lo filtra; esto lo
    // hace explícito para que un cambio de policy no abra la puerta en silencio.
    if (bloque.owner_user_id !== null && bloque.owner_user_id !== user.id) {
      return null;
    }

    const discCode = pick(bloque.disciplines)?.code;
    const discipline =
      discCode === "natacion" || discCode === "ciclismo" || discCode === "carrera"
        ? discCode
        : null;
    const zone = pick(bloque.zones)?.code ?? null;
    const objective = pick(bloque.objectives);
    const level = pick(bloque.athlete_levels)?.n ?? null;

    // Sin coordenada completa no hay rejilla que describir — y una coordenada a
    // medias es justo lo que hizo caer la disciplina al defecto. Antes que
    // servir media, ninguna.
    if (!discipline || !zone || !objective || level === null) return null;

    const base: Omit<LibraryGridContext, "filas"> = {
      blockId: id,
      discipline,
      zone,
      objectiveCode: objective.code,
      objectiveName: objective.name,
      level,
      // El MISMO nombre que el título de la ficha del bloque, por la misma
      // función (`extractDisplayName`): el copiloto no puede llamar la celda de
      // otra manera que la cabecera que él tiene delante.
      name: extractDisplayName(bloque.notes, `Bloque #${id}`, bloque.name),
      peldanos: 0,
      plazasLibres: TOPE_ESPINA,
      topeEspina: TOPE_ESPINA,
    };

    const celda = await leerCeldaDerivable(supabase, {
      discipline_code: discipline,
      zone_code: zone,
      objective_code: objective.code,
    });
    // La coordenada SÍ se sirve aunque la rejilla no se pueda leer (es lo que
    // arregla el enrutado), con el motivo. Un `null` aquí devolvería el
    // copiloto al defecto de natación por la puerta de atrás.
    if (!celda.ok) return { ...base, filas: [], motivoSinRejilla: celda.error };

    // Lo que él ha descartado en este nivel tampoco lo ve el copiloto: la misma
    // tabla que la pantalla. Un fallo de lectura se dice, no se traga.
    const vetos = await vetosDelNivel(supabase, id);
    if (!vetos.ok) return { ...base, filas: [], motivoSinRejilla: vetos.error };
    const vista = rejillaDeNivel(celda.data, level, { vetadas: vetos.firmas });
    if (vista.filas.length === 0) {
      return {
        ...base,
        filas: [],
        motivoSinRejilla: "este nivel no tiene ningún peldaño todavía, así que no hay de dónde derivar",
      };
    }

    const filas: LibraryGridRow[] = vista.filas.map((f) => {
      const fila: LibraryGridRow = { peldano: f.variation_index, texto: f.texto, maquina: f.maquina };
      const mv = casilla(f.derivadas.menos_vol);
      const md = casilla(f.derivadas.menos_dens);
      const pd = casilla(f.derivadas.mas_dens);
      const pv = casilla(f.derivadas.mas_vol);
      if (mv) fila.menos_vol = mv;
      if (md) fila.menos_dens = md;
      if (pd) fila.mas_dens = pd;
      if (pv) fila.mas_vol = pv;
      return fila;
    });

    return { ...base, peldanos: vista.peldanos, plazasLibres: plazasLibres(vista.peldanos), filas };
  } catch (err) {
    // Degradamos a «sin rejilla» pero dejamos rastro: un fallo real no debe
    // confundirse con «ese bloque no existe».
    console.error("[getGridContext] failed:", err);
    return null;
  }
}
