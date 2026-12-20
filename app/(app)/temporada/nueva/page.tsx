import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchTestAthleteIdsResult } from "@/lib/athletes/roster-queries";
import { fetchGruposDelEntrenador } from "@/lib/grupos/grupos-queries";
import { leerEquipo } from "@/lib/periodization/equipo/equipo-queries";
import { RUTA_TEMPORADA_DEL_EQUIPO } from "@/lib/periodization/ruta-del-plan";
import { leerTemporadasDeLosGrupos } from "@/lib/temporada/equipo-queries";
import { claveDeCarreraSinId, leerCarrerasDelAtleta } from "@/lib/temporada/ancla-queries";
import { listMyPlanTemplates } from "@/app/(app)/periodization/template-actions";
import { NuevaTemporada } from "@/components/temporada/nueva-temporada";

const UUID = /^[0-9a-f-]{36}$/i;

type Bloque = { inicio: string; fin: string; phase_code: string | null; objetivo: string | null };
const dentro = (bloques: readonly Bloque[], inicio: string, fin: string) => bloques.filter((b) => b.inicio >= inicio && b.fin <= fin);

/**
 * `/temporada/nueva?atleta=<id>` · `?grupo=<id>` — NUEVA TEMPORADA (fase 7,
 * docs/periodizacion-plan.md): *¿Para qué carrera?* → *¿Empezar desde?*
 * (vacía, su grupo, otro atleta, plantilla) → vista previa → Crear. Sin
 * dueño, la lista para elegirlo. Lee la tabla del equipo (`leerEquipo`: sus
 * carreras, sus grupos, las temporadas de todos), las temporadas de los grupos
 * y las plantillas (fail-soft: sin la tabla, «Plantilla» se apaga). Las
 * carreras llevan su id del catálogo (`leerCarrerasDelAtleta`) para anclar la
 * temporada a la A (fase 8); sin él, no se ancla.
 */
export default async function NuevaTemporadaPage({
  searchParams,
}: {
  searchParams: Promise<{ atleta?: string; grupo?: string }>;
}) {
  const user = await requireCoachPage();
  const { atleta, grupo } = await searchParams;
  const supabase = await createClient();
  const prueba = await fetchTestAthleteIdsResult(supabase, user.id);
  const [equipo, gruposRes] = await Promise.all([
    leerEquipo(supabase, { incluirDePrueba: true, idsDePrueba: prueba.readError ? null : prueba.ids }),
    fetchGruposDelEntrenador(supabase),
  ]);
  const grupos = gruposRes.estado === "activo" ? gruposRes.grupos : [];
  const cabecera = (titulo: string) => (
    <div className="flex flex-col gap-1">
      <Link href={RUTA_TEMPORADA_DEL_EQUIPO} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground foco">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Temporada del equipo
      </Link>
      <h1 className="text-xl font-semibold">{titulo}</h1>
    </div>
  );

  if (!atleta && !grupo) {
    return (
      <div className="mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3.5 px-4 py-4 sm:px-6">
        {cabecera("Nueva temporada")}
        <section aria-label="¿Para quién?" className="flex max-w-3xl flex-col gap-2 rounded-2xl border border-border bg-card p-3.5">
          <h2 className="text-base font-semibold">¿Para quién?</h2>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {[...grupos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((g) => (
              <li key={g.id}>
                <Link href={`/temporada/nueva?grupo=${g.id}`} className="flex min-h-11 items-center rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted foco">
                  {g.nombre}
                </Link>
              </li>
            ))}
            {[...equipo.filas].sort((a, b) => a.atleta.nombre.localeCompare(b.atleta.nombre, "es")).map((f) => (
              <li key={f.atleta.id}>
                <Link href={`/temporada/nueva?atleta=${f.atleta.id}`} className="flex min-h-11 items-center justify-between rounded-xl border border-border px-3 text-sm hover:bg-muted foco">
                  {f.atleta.nombre}
                  <span className="text-xs text-muted-foreground">{f.planes.length > 0 ? "Con temporada" : "Sin temporada"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  if (grupo) {
    if (!UUID.test(grupo)) notFound();
    const g = grupos.find((x) => x.id === grupo);
    if (!g) notFound();
    return (
      <div className="mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3.5 px-4 py-4 sm:px-6">
        {cabecera(`Nueva temporada · ${g.nombre}`)}
        <NuevaTemporada
          dueno={{ tipo: "grupo", id: g.id, nombre: g.nombre }}
          carreras={[]}
          grupo={null}
          otros={[]}
          plantillas={null}
          vaciaHref={`/athletes/grupos/${g.id}?tab=temporada&nuevo=1`}
          hoy={equipo.hoy}
        />
      </div>
    );
  }

  if (!atleta || !UUID.test(atleta)) notFound();
  const fila = equipo.filas.find((f) => f.atleta.id === atleta);
  if (!fila) notFound();
  const [temporadasDeGrupos, plantillas, conId] = await Promise.all([
    leerTemporadasDeLosGrupos(supabase, { grupoIds: fila.grupo ? [fila.grupo.id] : [], atletaIds: [], hoy: equipo.hoy }),
    listMyPlanTemplates(),
    leerCarrerasDelAtleta(supabase, fila.atleta.id),
  ]);
  const idDe = new Map(conId.carreras.map((c) => [claveDeCarreraSinId(c), c.carreraId] as const));
  const planDelGrupo = fila.grupo ? temporadasDeGrupos.planPorGrupo.get(fila.grupo.id) : undefined;
  const otros = equipo.filas
    .filter((f) => f.atleta.id !== atleta)
    .flatMap((f) =>
      f.planes.map((p) => ({
        athleteId: f.atleta.id,
        nombre: f.atleta.nombre,
        planId: p.id,
        planNombre: p.nombre,
        inicio: p.inicio,
        fin: p.fin,
        bloques: dentro(f.bloques, p.inicio, p.fin),
      })),
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3.5 px-4 py-4 sm:px-6">
      {cabecera(`Nueva temporada · ${fila.atleta.nombre}`)}
      <NuevaTemporada
        dueno={{ tipo: "atleta", id: fila.atleta.id, nombre: fila.atleta.nombre }}
        carreras={fila.carreras
          .filter((c) => c.fecha >= equipo.hoy)
          .sort((a, b) => a.fecha.localeCompare(b.fecha))
          .map((c) => ({ ...c, carreraId: idDe.get(claveDeCarreraSinId(c)) ?? null }))}
        grupo={
          fila.grupo && planDelGrupo
            ? {
                id: fila.grupo.id,
                nombre: fila.grupo.nombre,
                planId: planDelGrupo.id,
                inicio: planDelGrupo.inicio,
                fin: planDelGrupo.fin,
                bloques: dentro(temporadasDeGrupos.bloquesPorGrupo.get(fila.grupo.id) ?? [], planDelGrupo.inicio, planDelGrupo.fin),
              }
            : null
        }
        otros={otros}
        plantillas={
          plantillas
            ? plantillas.map((t) => ({ id: t.id, nombre: t.name, semanas: t.total_weeks, bloques: t.blocks }))
            : null
        }
        vaciaHref={`/athletes/${fila.atleta.id}/temporada?nuevo=1`}
        hoy={equipo.hoy}
      />
    </div>
  );
}
