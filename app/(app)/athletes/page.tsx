import { CabeceraDeMarca, IslaDeAcciones } from "@/components/layout/cabecera-de-marca";
import * as React from "react";
import Link from "next/link";
import { ChevronRight, Flag, Upload } from "lucide-react";

import { leerBandeja } from "@/lib/altas/bandeja-queries";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { AltasPorVerificar } from "@/components/athletes/altas/altas-por-verificar";
import { InvitarAtleta } from "@/components/athletes/altas/invitar-atleta";
import { requireCoachPage } from "@/lib/auth";
import {
  computeAgeYears,
  fetchAthletesList,
} from "@/lib/athletes/queries";
import { AthletesFilters } from "@/components/athletes/athletes-filters";
import { AthletesTable } from "@/components/athletes/athletes-table";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import { VistaDeAtletasConmutador } from "@/components/athletes/vista-de-atletas";
import { TablaDelEquipo } from "@/components/periodization/equipo/tabla-del-equipo";
import { TemporadaDelEquipo } from "@/components/temporada/temporada-del-equipo";
import { filasDeLaTemporadaDelEquipo, ventanaDelAno } from "@/lib/temporada/equipo";
import { leerTemporadasDeLosGrupos } from "@/lib/temporada/equipo-queries";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import { NewAthleteDialog } from "@/components/athletes/new-athlete-dialog";
import { CuentaDeAtletas } from "@/components/athletes/cuenta-de-atletas";
import { Button } from "@/components/ui/button";
import { AthletesEmptyTrigger } from "@/components/athletes/athletes-empty-trigger";
import { leerIncluirAtletasDePrueba } from "@/lib/athletes/test-visibility-server";
import { gruposSoloDePrueba } from "@/lib/athletes/test-visibility";
import { parseVistaDeAtletas } from "@/lib/athletes/vista-de-atletas";
import { fetchTestAthleteIdsResult } from "@/lib/athletes/roster-queries";
import { leerEquipo } from "@/lib/periodization/equipo/equipo-queries";
import { createClient } from "@/lib/supabase/server";
import { fetchGruposDelEntrenador, pertenenciaDesdeResumen } from "@/lib/grupos/grupos-queries";
import { diasDelAtleta, horasDelAtleta } from "@/lib/periodization/horas-del-bloque";
import { FILTRO_SIN_GRUPO } from "@/lib/grupos/grupos";
import { GruposSeccion, type EstadoSeccionGrupos } from "@/components/grupos/grupos-seccion";

type RawSearchParams = Record<string, string | string[] | undefined>;

/** Los botones de la cabecera de /athletes: los dos de 44 px. */
const BOTON_DE_CABECERA = "min-h-11 px-3 text-sm";

interface AthletesPageProps {
  searchParams: Promise<RawSearchParams>;
}

function parseSearchParams(raw: RawSearchParams, includeTest: boolean): {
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
    // `?testAthletes=1` (o la cookie que recuerda el interruptor) revela los
    // atletas de la batería de evaluación. Por defecto, fuera del listado y de
    // los contadores de la cabecera.
    includeTest,
    // `?grupo=<id>` filtra a un grupo; `?grupo=ninguno`, a los que no tienen.
    grupo: grupo ? grupo.toString().slice(0, 64) : null,
  };
}

export default async function AthletesPage({
  searchParams,
}: AthletesPageProps) {
  const user = await requireCoachPage();
  const raw = await searchParams;
  const filters = parseSearchParams(raw, await leerIncluirAtletasDePrueba(raw));
  const vista = parseVistaDeAtletas(raw);
  // `?verificar=<alta>`: la abre en «Por verificar» (desde la ficha del atleta).
  const verificarRaw = Array.isArray(raw.verificar) ? raw.verificar[0] : raw.verificar;
  const verificar = verificarRaw && /^[0-9a-f-]{36}$/i.test(verificarRaw) ? verificarRaw : null;

  // Cuáles son de prueba (RLS: también los del club): para la temporada del
  // equipo y para ocultar los grupos que solo tienen atletas de prueba.
  const pruebaP = createClient().then((supabase) => fetchTestAthleteIdsResult(supabase));
  const [{ rows, totalActive, totalAll, totalTest }, gruposLeidos, equipo, altas, roster, prueba] = await Promise.all([
    fetchAthletesList(filters),
    createClient().then((supabase) => fetchGruposDelEntrenador(supabase)),
    // La temporada del equipo (una fila por atleta, una columna por semana) solo
    // se lee si se pide: la lista no paga el cálculo del mapa de cada atleta.
    vista === "temporada"
      ? createClient().then(async (supabase) => {
          const prueba = await pruebaP;
          return leerEquipo(supabase, {
            incluirDePrueba: filters.includeTest,
            // Sin saber cuáles son de prueba, no se oculta nada (y se avisa).
            idsDePrueba: prueba.readError ? null : prueba.ids,
          });
        })
      : Promise.resolve(null),
    // El alta por cuestionario: «Invitar» y «Por verificar» (sin la migración, ninguno de los dos).
    createClient().then((supabase) => leerBandeja(supabase)),
    // Para «Completar ficha»: a quién se le puede mandar el enlace.
    createClient().then((supabase) =>
      supabase.from("athletes").select("id, first_name, last_name").eq("is_active", true).order("first_name"),
    ),
    pruebaP,
  ]);

  // Con el interruptor apagado, «Grupo de prueba» (todos sus atletas de
  // prueba) se oculta como sus atletas, en la lista y en la temporada.
  const gruposRes =
    gruposLeidos.estado === "activo" && !filters.includeTest && !prueba.readError
      ? (() => {
          const grupoDeTodos: Record<string, string> = {};
          for (const [athleteId, p] of Object.entries(gruposLeidos.pertenencias)) grupoDeTodos[athleteId] = p.group_id;
          const ocultos = gruposSoloDePrueba(grupoDeTodos, prueba.ids);
          return ocultos.size === 0
            ? gruposLeidos
            : { ...gruposLeidos, grupos: gruposLeidos.grupos.filter((g) => !ocultos.has(g.id)) };
        })()
      : gruposLeidos;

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

  // Días y horas que MANDAN (excepción → grupo → ficha), los mismos que usa el
  // motor: con grupo y sin excepción, los del grupo, no los de su ficha.
  const pertenenciaDe = (athleteId: string) =>
    gruposRes.estado === "activo"
      ? pertenenciaDesdeResumen(gruposRes.grupos, gruposRes.pertenencias[athleteId])
      : null;
  const rowsVM = rowsFiltradas.map((r) => {
    const pertenencia = pertenenciaDe(r.id);
    return {
      id: r.id,
      first_name: r.first_name,
      last_name: r.last_name,
      email: r.email,
      age: computeAgeYears(r.birthdate),
      is_active: r.is_active,
      levels: r.levels,
      available_days: diasDelAtleta(r.available_days, pertenencia).dias ?? [],
      weekly_hours_target: horasDelAtleta(r.weekly_hours_target, pertenencia).horas,
      photo_url: r.photo_url,
    };
  });

  const gruposDelAlta = gruposRes.estado === "activo" ? gruposRes.grupos.map((g) => ({ id: g.id, nombre: g.nombre })) : [];

  const hasActiveFilters = filters.q.length > 0 || !filters.onlyActive || filtroGrupo != null;
  const hayAtletas = totalAll > 0 || totalTest > 0;
  // La temporada del equipo en lugar de la lista (`?vista=temporada`).
  const esTemporada = vista === "temporada" && equipo != null && hayAtletas;
  // La entrada a planificar (decisión 2, 20-dic-2026): el año con grupos y
  // atletas, sus bloques y sus carreras (lib/temporada/equipo.ts). La tabla de
  // semanas de antes queda plegada debajo hasta la limpieza.
  const temporadaDelEquipo =
    esTemporada && equipo
      ? await (async () => {
          const grupos = gruposRes.estado === "activo" ? gruposRes.grupos : [];
          const supabase = await createClient();
          const leidas = await leerTemporadasDeLosGrupos(supabase, {
            grupoIds: grupos.map((g) => g.id),
            atletaIds: equipo.filas.map((f) => f.atleta.id),
            hoy: equipo.hoy,
          });
          const ventana = ventanaDelAno(equipo.hoy);
          const filas = filasDeLaTemporadaDelEquipo({
            ventana,
            grupos: grupos.map((g) => ({ id: g.id, nombre: g.nombre, bloques: leidas.bloquesPorGrupo.get(g.id) ?? null })),
            atletas: equipo.filas.map((f) => ({
              id: f.atleta.id,
              nombre: f.atleta.nombre,
              grupoId: f.grupo?.id ?? null,
              bloques: f.bloques,
              conTemporada: f.planes.length > 0,
              sigueAlGrupo: leidas.siguenAlGrupo.has(f.atleta.id),
              carreras: f.carreras,
            })),
          });
          return { filas, ventana, lecturasCaidas: leidas.lecturasCaidas };
        })()
      : null;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-4 sm:px-6">
      {/* La cabecera de marca (barrido de estilo, 21-dic-2026): título en
          Barlow y las cuatro acciones de siempre en su isla blanca. */}
      <CabeceraDeMarca
        comoH1
        compacta
        titulo="Atletas"
        detalle={<CuentaDeAtletas activos={totalActive} total={totalAll} />}
        acciones={
          <IslaDeAcciones>
          {altas.ok ? (
            <InvitarAtleta
              grupos={gruposDelAlta}
              atletas={(roster.data ?? []).map((a) => ({ id: a.id, nombre: `${a.first_name} ${a.last_name}` }))}
              invitaciones={altas.invitaciones}
              baseDelEnlace={`${athleteAppUrl()}/alta/`}
              triggerClassName={BOTON_DE_CABECERA}
            />
          ) : null}
          <Button variant="outline" render={<Link href="/athletes/segmentos" />} className={BOTON_DE_CABECERA}>
            <Flag aria-hidden="true" />
            Segmentos
          </Button>
          <Button variant="outline" render={<Link href="/athletes/importar" />} className={BOTON_DE_CABECERA}>
            <Upload aria-hidden="true" />
            Importar de TrainingPeaks
          </Button>
          <NewAthleteDialog triggerClassName={BOTON_DE_CABECERA} />
          </IslaDeAcciones>
        }
      />

      {altas.ok ? (
        <AltasPorVerificar altas={altas.altas} grupos={gruposDelAlta} abrir={verificar} />
      ) : altas.pendiente ? null : (
        <ReadErrorBanner
          titulo="No se pudieron leer los atletas por verificar"
          queNoConcluir="Que no salga ninguno no significa que nadie haya mandado su alta."
          queFallo={[altas.error]}
        />
      )}


      {esTemporada ? (
        <>
          {equipo.lecturasCaidas.length + (temporadaDelEquipo?.lecturasCaidas.length ?? 0) > 0 ? (
            <ReadErrorBanner
              titulo="No se pudo leer la temporada entera"
              queNoConcluir={
                <>
                  Una fila en blanco{" "}
                  <strong>no significa que ese atleta no tenga plan</strong> — no se pudo
                  confirmar. No crees un plan nuevo hasta reintentar.
                </>
              }
              queFallo={[...equipo.lecturasCaidas, ...(temporadaDelEquipo?.lecturasCaidas ?? [])]}
            />
          ) : null}
          {equipo.filas.length > 0 && temporadaDelEquipo ? (
            <TemporadaDelEquipo
              filas={temporadaDelEquipo.filas}
              ventana={temporadaDelEquipo.ventana}
              hoy={equipo.hoy}
              inicio={
                <>
                  <VistaDeAtletasConmutador actual={vista} raw={raw} />
                  <TestAthletesToggle id="athletes-show-test" includeTest={filters.includeTest} testAthleteCount={totalTest} />
                </>
              }
              acciones={
                <Link
                  href="/temporada/nueva"
                  className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-3 text-sm font-medium text-background transition-opacity hover:opacity-90 foco"
                >
                  Nueva temporada
                </Link>
              }
              pie={
                <details className="group border-t border-border">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground foco [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
                    Semana a semana
                  </summary>
                  <div className="border-t border-border p-2">
                    <TablaDelEquipo filas={equipo.filas} hoy={equipo.hoy} />
                  </div>
                </details>
              }
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <VistaDeAtletasConmutador actual={vista} raw={raw} />
                <TestAthletesToggle id="athletes-show-test" includeTest={filters.includeTest} testAthleteCount={totalTest} />
              </div>
              {equipo.lecturasCaidas.length > 0 ? null : (
                <p className="text-sm text-muted-foreground">
                  {equipo.ocultosDePrueba > 0 ? "Solo atletas de prueba (ocultos)" : "Sin atletas activos"}
                </p>
              )}
            </>
          )}
        </>
      ) : null}

      {/* `totalAll === 0` con atletas de prueba ocultos NO es una lista vacía
          de verdad: seguimos mostrando los filtros (y con ellos el interruptor)
          para que el coach pueda revelarlos. */}
      {esTemporada ? null : totalAll === 0 && totalTest === 0 ? (
        <AthletesEmptyTrigger />
      ) : (
        <AthletesFilters
          inicio={hayAtletas ? <VistaDeAtletasConmutador actual={vista} raw={raw} /> : null}
          initialQ={filters.q}
          initialOnlyActive={filters.onlyActive}
          includeTest={filters.includeTest}
          testAthleteCount={totalTest}
        />
      )}

      {hayAtletas && !esTemporada ? (
        <GruposSeccion datos={datosGrupos} filtro={filtroGrupo} />
      ) : null}

      {esTemporada ? null : totalAll > 0 ? (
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
          Solo atletas de prueba (ocultos)
        </p>
      ) : null}
    </div>
  );
}
