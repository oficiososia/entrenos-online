import * as React from "react";
import Link from "next/link";
import { Upload } from "lucide-react";

import { requireUser } from "@/lib/auth";
import {
  computeAgeYears,
  fetchAthletesList,
} from "@/lib/athletes/queries";
import { AthletesFilters } from "@/components/athletes/athletes-filters";
import { AthletesTable } from "@/components/athletes/athletes-table";
import { NewAthleteDialog } from "@/components/athletes/new-athlete-dialog";
import { Button } from "@/components/ui/button";
import { AthletesEmptyTrigger } from "@/components/athletes/athletes-empty-trigger";
import { parseIncludeTestAthletes } from "@/lib/athletes/test-visibility";
import { createClient } from "@/lib/supabase/server";
import { fetchGruposDelEntrenador } from "@/lib/grupos/grupos-queries";
import { FILTRO_SIN_GRUPO } from "@/lib/grupos/grupos";
import { GruposSeccion, type EstadoSeccionGrupos } from "@/components/grupos/grupos-seccion";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface AthletesPageProps {
  searchParams: Promise<RawSearchParams>;
}

function parseSearchParams(raw: RawSearchParams): {
  q: string;
  onlyActive: boolean;
  includeTest: boolean;
  grupo: string | null;
} {
  const q = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const active = Array.isArray(raw.active) ? raw.active[0] : raw.active;
  const grupo = Array.isArray(raw.grupo) ? raw.grupo[0] : raw.grupo;
  return {
    q: (q ?? "").toString().slice(0, 200),
    onlyActive: active !== "0",
    // `?testAthletes=1` revela los atletas de la batería de evaluación. Por
    // defecto, fuera del listado y fuera de los contadores de la cabecera.
    includeTest: parseIncludeTestAthletes(raw),
    // `?grupo=<id>` filtra a un grupo; `?grupo=ninguno`, a los que no tienen.
    grupo: grupo ? grupo.toString().slice(0, 64) : null,
  };
}

export default async function AthletesPage({
  searchParams,
}: AthletesPageProps) {
  await requireUser();
  const raw = await searchParams;
  const filters = parseSearchParams(raw);

  const [{ rows, totalActive, totalAll, totalTest }, gruposRes] = await Promise.all([
    fetchAthletesList(filters),
    createClient().then((supabase) => fetchGruposDelEntrenador(supabase)),
  ]);

  // Grupos: la sección siempre a la vista; la tabla los usa solo si están
  // activos (sin la migración, la lista es la de siempre).
  const grupoDe: Record<string, string> = {};
  if (gruposRes.estado === "activo") {
    for (const [athleteId, p] of Object.entries(gruposRes.pertenencias)) grupoDe[athleteId] = p.group_id;
  }
  const filtroGrupo =
    gruposRes.estado === "activo" &&
    filters.grupo &&
    (filters.grupo === FILTRO_SIN_GRUPO || gruposRes.grupos.some((g) => g.id === filters.grupo))
      ? filters.grupo
      : null;
  const rowsFiltradas = filtroGrupo
    ? rows.filter((r) =>
        filtroGrupo === FILTRO_SIN_GRUPO ? grupoDe[r.id] == null : grupoDe[r.id] === filtroGrupo,
      )
    : rows;
  const datosGrupos: EstadoSeccionGrupos =
    gruposRes.estado === "activo"
      ? {
          estado: "activo",
          grupos: gruposRes.grupos,
          sinGrupo: rows.filter((r) => grupoDe[r.id] == null).length,
        }
      : gruposRes;

  const rowsVM = rowsFiltradas.map((r) => ({
    id: r.id,
    first_name: r.first_name,
    last_name: r.last_name,
    email: r.email,
    age: computeAgeYears(r.birthdate),
    is_active: r.is_active,
    levels: r.levels,
    available_days: r.available_days,
    weekly_hours_target: r.weekly_hours_target,
    photo_url: r.photo_url,
  }));

  const hasActiveFilters = filters.q.length > 0 || !filters.onlyActive || filtroGrupo != null;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Atletas
          </h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono tabular-nums text-foreground">
              {totalActive.toLocaleString("es-ES")}
            </span>{" "}
            atletas activos ·{" "}
            <span className="font-mono tabular-nums">
              {totalAll.toLocaleString("es-ES")}
            </span>{" "}
            total
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" render={<Link href="/athletes/importar" />} className="min-h-11 px-3 text-sm">
            <Upload aria-hidden="true" />
            Importar de TrainingPeaks
          </Button>
          <NewAthleteDialog />
        </div>
      </div>

      {totalAll > 0 || totalTest > 0 ? (
        <GruposSeccion datos={datosGrupos} filtro={filtroGrupo} />
      ) : null}

      {/* `totalAll === 0` con atletas de prueba ocultos NO es una lista vacía
          de verdad: seguimos mostrando los filtros (y con ellos el interruptor)
          para que el coach pueda revelarlos. */}
      {totalAll === 0 && totalTest === 0 ? (
        <AthletesEmptyTrigger />
      ) : (
        <AthletesFilters
          initialQ={filters.q}
          initialOnlyActive={filters.onlyActive}
          includeTest={filters.includeTest}
          testAthleteCount={totalTest}
        />
      )}

      {totalAll > 0 ? (
        <AthletesTable
          rows={rowsVM}
          hasActiveFilters={hasActiveFilters}
          grupos={
            gruposRes.estado === "activo"
              ? {
                  lista: gruposRes.grupos.map((g) => ({ id: g.id, nombre: g.nombre, color: g.color })),
                  grupoDe,
                }
              : null
          }
        />
      ) : totalTest > 0 ? (
        // Todo lo que hay está oculto: decirlo, en vez de dejar la página muda
        // o mandar al coach al empty state de "crea tu primer atleta".
        <p className="text-sm text-muted-foreground">
          Todos tus atletas están marcados como de prueba. Activa «Mostrar
          atletas de prueba» para verlos.
        </p>
      ) : null}
    </div>
  );
}
