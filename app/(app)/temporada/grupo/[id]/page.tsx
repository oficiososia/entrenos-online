import { notFound } from "next/navigation";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchGrupoConDetalle } from "@/lib/grupos/grupos-queries";
import { leerMapaDelGrupo } from "@/lib/grupos/mapa-del-grupo-queries";
import { leerPlanDelGrupo } from "@/lib/grupos/plan-del-grupo-queries";
import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { mapaDelBorrador } from "@/lib/periodization/mapa-temporada/fuente";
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
import { SemanaDelGrupo } from "@/components/temporada/semana-del-grupo";
import { RellenarLaSemana } from "@/components/temporada/rellenar-la-semana";
import { origenDeLaSemanaTipo } from "@/lib/temporada/rellenar";
import { leerNivelesDeArriba } from "@/lib/temporada/semana-tipo-herencia-queries";

const UUID = /^[0-9a-f-]{36}$/i;
const LUNES = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `/temporada/grupo/[id]` — LA TEMPORADA DE UN GRUPO en su pantalla propia:
 * la MISMA pantalla que la del atleta (`PantallaDeTemporada`), con el mapa
 * «viendo como» el grupo (`mapaDelBorrador` con `atleta: null`, como la
 * pestaña vieja) y debajo su semana abierta (`SemanaDelGrupo`).
 * La pestaña TEMPORADA de la ficha del grupo sigue viva hasta la limpieza
 * («Editar bloques»). Plan por fases: docs/periodizacion-plan.md (fase 1).
 */
export default async function TemporadaDelGrupoPropiaPage({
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
  const planId = planPedido && UUID.test(planPedido) ? planPedido : null;
  const [grupo, m, plan] = await Promise.all([
    fetchGrupoConDetalle(supabase, id),
    leerMapaDelGrupo(supabase, id, { planId }),
    leerPlanDelGrupo(supabase, id, { planId }),
  ]);
  if (grupo.estado === "no_existe" || m.estado === "no_existe") notFound();

  const ruta = rutaDeTemporada({ tipo: "grupo", id });
  const fichaHref = `/athletes/grupos/${id}`;
  const viejaHref = `/athletes/grupos/${id}?tab=temporada`;

  if (m.estado !== "ok" || grupo.estado !== "activo") {
    const mensaje = m.estado === "error" ? m.mensaje : m.estado === "pendiente" ? "Falta la migración de grupos" : "No se pudo leer el grupo";
    return (
      <PantallaDeTemporada
        titulo="Temporada"
        fichaHref={fichaHref}
        editarBloquesHref={null}
        periodizationId={null}
        mapa={null}
        semana={<ErrorDeTemporada mensaje={mensaje} />}
      />
    );
  }

  const nombre = m.grupo.nombre;
  if (!m.plan) {
    return (
      <PantallaDeTemporada
        titulo={nombre}
        fichaHref={fichaHref}
        editarBloquesHref={null}
        periodizationId={null}
        avisos={m.avisosDeLectura}
        mapa={null}
        semana={<SinTemporada crearHref={`/temporada/nueva?grupo=${id}`} />}
      />
    );
  }

  const capas = parseCapas(capasPedidas);
  const [miniSemanas, arriba] = await Promise.all([leerMiniSemanasDelPlan(supabase, m.plan.id), leerNivelesDeArriba(supabase, m.plan.id)]);
  const mapa = mapaDelBorrador({
    borrador: borradorDesdeGuardado(m.plan.guardado, m.grupo.ciclo),
    atleta: null,
    grupo: m.grupo,
    carrerasDelGrupo: m.carrerasDelGrupoParaMotor,
    mezclasPorBanda: m.mezclasPorBanda,
    miniSemanas: miniSemanas?.estado === "ok" ? miniSemanas.bloques : null,
  });
  const columnas = columnasDelMapa({ mapa, carreras: m.carreras, hoy: m.hoy });
  const abierta = semanaQueSeAbre(columnas, semanaPedida && LUNES.test(semanaPedida) ? semanaPedida : null, m.hoy);
  const enGuardado = abierta ? semanaDelGuardado(m.plan.guardado, abierta) : null;
  const columna = columnas.find((c) => c.lunes === abierta) ?? null;
  const semanaTipo = origenDeLaSemanaTipo({
    bloqueId: enGuardado?.bloque?.id ?? null,
    bloqueNombre: enGuardado?.bloque?.nombre ?? null,
    miniSemanas: miniSemanas?.estado === "ok" ? miniSemanas.bloques : null,
    arriba,
    dueno: "grupo",
  });

  return (
    <PantallaDeTemporada
      titulo={`${nombre} · Temporada ${anoDeLaTemporada(m.plan.fin)}`}
      fichaHref={fichaHref}
      editarBloquesHref={`${viejaHref}&plan=${m.plan.id}`}
      periodizationId={m.plan.id}
      avisos={m.avisosDeLectura}
      mapa={{ ruta, columnas, abierta, capas }}
      semana={
        !abierta ? null : plan.estado === "error" ? (
          <ErrorDeTemporada mensaje={plan.mensaje} />
        ) : plan.estado === "activo" ? (
          <SemanaDelGrupo
            grupoId={id}
            plan={plan}
            lunes={abierta}
            numero={enGuardado?.numero ?? null}
            bloque={enGuardado?.bloque ?? null}
            horasPrevistas={columna ? columna.horasTotal : null}
            hoy={m.hoy}
            rellenar={
              enGuardado ? (
                <RellenarLaSemana
                  dueno="grupo"
                  planId={plan.plan.id}
                  microcicloId={enGuardado.microcycleId}
                  bloque={enGuardado.bloque}
                  semanaTipo={semanaTipo}
                />
              ) : null
            }
          />
        ) : null
      }
    />
  );
}
