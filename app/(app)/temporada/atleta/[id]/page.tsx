import { notFound } from "next/navigation";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta-queries";
import { datosDelMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { leerSemanasDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta-queries";
import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { mapaDelBorrador } from "@/lib/periodization/mapa-temporada/fuente";
import { mesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { leerMiniSemanasDelPlan } from "@/lib/periodization/mini-semana-queries";
import {
  anoDeLaTemporada,
  columnasDelMapa,
  parseCapas,
  rutaDeTemporada,
  semanaDelGuardado,
  semanaQueSeAbre,
} from "@/lib/temporada/mapa";
import { ErrorDeTemporada, PantallaDeTemporada, SinTemporada } from "@/components/temporada/pantalla-de-temporada";
import { SemanaDelAtleta } from "@/components/temporada/semana-del-atleta";
import { leerAvisosDelGrupo } from "@/lib/temporada/aviso-del-grupo-queries";
import { AvisosDelGrupo } from "@/components/temporada/aviso-del-grupo";
import { leerAnclaDeLaTemporada } from "@/lib/temporada/ancla-queries";
import { AnclaDeLaTemporada } from "@/components/temporada/ancla-de-la-temporada";
import { EstadoDelReloj } from "@/components/temporada/estado-del-reloj";
import { UltimosCambiosDeLaTemporada } from "@/components/temporada/ultimos-cambios";
import { CabeceraDeLaFicha } from "@/components/athletes/cabecera-de-la-ficha";
import { PeriodizationProposalsPanel } from "@/components/periodization/periodization-proposals-panel";
import { fetchPendingProposalsByPeriodization } from "@/lib/periodization/queries";
import { origenDeLaSemanaTipo } from "@/lib/temporada/rellenar";
import { leerNivelesDeArriba } from "@/lib/temporada/semana-tipo-herencia-queries";

const UUID = /^[0-9a-f-]{36}$/i;
const LUNES = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `/temporada/atleta/[id]` — LA TEMPORADA DE UN ATLETA en su pantalla propia
 * (decisión 3: «pantalla propia, con la ficha a un clic»), fuera de las
 * pestañas de la ficha. Arriba el mapa (`MapaDeLaTemporada`, sus números del
 * motor de siempre: `mapaDelBorrador` sobre su plan guardado, «viendo como»
 * él); debajo UNA semana abierta (`?semana=<lunes>`, por defecto la de hoy)
 * con «＋», «Duplicar semana» y «Rellenar la semana».
 *
 * Lee lo mismo que la pestaña vieja (`/athletes/[id]/temporada`, que sigue
 * viva hasta la limpieza y es «Editar bloques»): `leerMapaDelAtleta` y
 * `leerSemanasDelAtleta` (solo el mes de la semana abierta).
 * Plan por fases: docs/periodizacion-plan.md (fase 1).
 */
export default async function TemporadaDelAtletaPropiaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ plan?: string; semana?: string; capas?: string }>;
}) {
  await requireCoachPage();
  const { id } = await params;
  const { plan: planPedido, semana: semanaPedida, capas: capasPedidas } = await searchParams;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const leido = await leerMapaDelAtleta(supabase, id, { planId: planPedido && UUID.test(planPedido) ? planPedido : null });
  if (leido.estado === "no_existe") notFound();

  const ruta = rutaDeTemporada({ tipo: "atleta", id });
  const fichaHref = `/athletes/${id}`;
  const viejaHref = `/athletes/${id}/temporada`;
  // Esta pantalla vive fuera del layout de la ficha: lleva su MISMA cabecera
  // (foto, nombre, datos y pestañas con Temporada marcada), para que no cambie
  // de forma al entrar en Temporada (21-dic-2026).
  const cabecera = <CabeceraDeLaFicha athleteId={id} activa="temporada" />;

  if (leido.estado === "error") {
    return (
      <PantallaDeTemporada
        titulo="Temporada"
        fichaHref={fichaHref}
        cabecera={cabecera}
        editarBloquesHref={null}
        periodizationId={null}
        mapa={null}
        semana={<ErrorDeTemporada mensaje={leido.mensaje} />}
      />
    );
  }

  const nombre = leido.atleta.nombre;
  const plan = leido.plan;
  if (!plan) {
    return (
      <PantallaDeTemporada
        titulo={nombre}
        fichaHref={fichaHref}
        cabecera={cabecera}
        editarBloquesHref={null}
        periodizationId={null}
        avisos={leido.avisosDeLectura}
        mapa={null}
        semana={<SinTemporada crearHref={`/temporada/nueva?atleta=${id}`} />}
      />
    );
  }

  const capas = parseCapas(capasPedidas);
  const [miniSemanas, arriba] = await Promise.all([leerMiniSemanasDelPlan(supabase, plan.id), leerNivelesDeArriba(supabase, plan.id)]);
  const datos = datosDelMapaDelAtleta(leido);
  const mapa = mapaDelBorrador({
    borrador: borradorDesdeGuardado(plan.guardado, leido.atleta.ciclo),
    atleta: leido.atleta,
    grupo: datos.dueno,
    carrerasDelGrupo: datos.carrerasParaMotor,
    mezclasPorBanda: leido.mezclasPorBanda,
    miniSemanas: miniSemanas?.estado === "ok" ? miniSemanas.bloques : null,
  });
  const columnas = columnasDelMapa({ mapa, carreras: leido.carreras, hoy: leido.hoy });
  const abierta = semanaQueSeAbre(columnas, semanaPedida && LUNES.test(semanaPedida) ? semanaPedida : null, leido.hoy);
  const enGuardado = abierta ? semanaDelGuardado(plan.guardado, abierta) : null;

  const [semanas, anterior, propuestas, avisosDelGrupo, ancla] = await Promise.all([
    abierta ? leerSemanasDelAtleta(plan, { id, niveles: leido.atleta.niveles }, mesDe(abierta)) : null,
    enGuardado?.anterior
      ? supabase
          .from("workout_assignments")
          .select("id", { count: "exact", head: true })
          .eq("microcycle_id", enGuardado.anterior.id)
          .then(({ count, error }) => (error ? null : { id: enGuardado.anterior!.id, week_start: enGuardado.anterior!.lunes, sesiones: count ?? 0 }))
      : null,
    // Lo que «Rellenar › IA» propuso y aún no se aceptó: no toca el calendario hasta aceptarlo.
    fetchPendingProposalsByPeriodization(plan.id),
    leerAvisosDelGrupo(supabase, id),
    leerAnclaDeLaTemporada(supabase, { planId: plan.id, athleteId: id, hoy: leido.hoy }),
  ]);
  const semanaTipo = origenDeLaSemanaTipo({
    bloqueId: enGuardado?.bloque?.id ?? null,
    bloqueNombre: enGuardado?.bloque?.nombre ?? null,
    miniSemanas: miniSemanas?.estado === "ok" ? miniSemanas.bloques : null,
    arriba,
    dueno: "atleta",
  });

  return (
    <PantallaDeTemporada
      titulo={`${nombre} · Temporada ${anoDeLaTemporada(plan.fin)}`}
      fichaHref={fichaHref}
      cabecera={cabecera}
      editarBloquesHref={`${viejaHref}?plan=${plan.id}`}
      periodizationId={plan.id}
      avisos={leido.avisosDeLectura}
      acciones={
        <>
          <EstadoDelReloj periodizationId={plan.id} />
          {ancla.estado === "ok" ? <AnclaDeLaTemporada ancla={ancla.ancla} ruta={ruta} /> : null}
        </>
      }
      arriba={<AvisosDelGrupo athleteId={id} avisos={avisosDelGrupo} />}
      mapa={{ ruta, columnas, abierta, capas }}
      semana={
        !abierta ? null : semanas?.estado === "error" ? (
          <ErrorDeTemporada mensaje={semanas.mensaje} />
        ) : semanas ? (
          <>
          <SemanaDelAtleta
            planId={plan.id}
            bloques={semanas.bloques}
            athleteLevels={semanas.athleteLevels}
            contexto={semanas.contexto}
            lunes={abierta}
            numero={enGuardado?.numero ?? null}
            bloque={enGuardado?.bloque ?? null}
            anterior={anterior}
            hoy={semanas.hoy}
            semanaTipo={semanaTipo}
            semanasQueSePuedenCompletar={semanas.semanasQueSePuedenCompletar}
          />
          {propuestas.length > 0 ? <PeriodizationProposalsPanel proposals={propuestas} /> : null}
          <UltimosCambiosDeLaTemporada planId={plan.id} />
          </>
        ) : null
      }
    />
  );
}
