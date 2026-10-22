import * as React from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { type DisciplineCode } from "@/components/domain/discipline-badge";
import { AthletePhotoUploader } from "@/components/athletes/athlete-photo-uploader";
import { createClient } from "@/lib/supabase/server";
import { fetchCoachAthletes } from "@/lib/periodization/queries";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import {
  AthleteThresholdsCard,
  type PhysiologySnapshot,
  type ThresholdDisciplineInput,
} from "@/components/athletes/athlete-thresholds-card";
import { AthleteZonesTable } from "@/components/athletes/athlete-zones-table";
import {
  AthleteFicha,
  type FichaDisciplineRow,
} from "@/components/athletes/athlete-ficha";
import {
  ETIQUETA_MODALIDAD_FICHA,
  esModalidadFicha,
} from "@/lib/periodization/modalidad";
import { PeriodizationListCard } from "@/components/periodization/periodization-list-card";
import { AthleteGoalEventsCard } from "@/components/athletes/athlete-goal-events-card";
import { AthleteInjuriesCard } from "@/components/athletes/athlete-injuries-card";
import { AthleteEquipmentCard } from "@/components/athletes/athlete-equipment-card";
import { CoachNotesCard } from "@/components/athletes/coach-notes-card";
import { ConexionesIcuCard } from "@/components/intervals/conexiones-icu-card";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import { fetchIcuLinkStatus } from "@/lib/intervals/queries";
import { frasePorCadena } from "@/lib/intervals/platforms";
import { AthleteDetailTabs } from "./athlete-detail-tabs";
import { FcDelHistoricoDeLaFicha } from "./fc-del-historico";
import { TemporadasPasadasDeLaFicha } from "./temporadas-pasadas";
import {
  computeAgeYears,
  fetchAthleteById,
  fetchDisciplines,
  fetchLevelIdToN,
  fetchLevelThresholds,
} from "@/lib/athletes/queries";
import { fetchAthleteWithFieldOrigins } from "@/lib/athletes/field-actions";
import { fetchAthleteFicha } from "@/lib/athletes/injuries-queries";
import { leerContextoDeLesiones } from "@/lib/athletes/lesiones/lesiones-queries";
import { todayIso } from "@/lib/periodization/utils";
import { fetchPeriodizationsByAthlete } from "@/lib/periodization/queries";
import { fetchGoalEventsByAthlete } from "@/lib/periodization/goal-events-queries";
import { getAthleteZones } from "@/lib/athletes/zones-queries";
import { fetchPendingThresholdProposals } from "@/lib/athletes/threshold-proposals-queries";
import { buildProposalNotices } from "@/lib/athletes/threshold-proposals";
import { textosDeCambiosPrevios } from "@/lib/athletes/umbrales-con-fecha";
import { leerFotosDeUmbrales } from "@/lib/strava/metrics-sql";
import { leerUmbralesPorTemporada } from "@/lib/athletes/umbrales-por-temporada-queries";
import { UmbralesPorTemporada } from "@/components/athletes/umbrales-por-temporada";
import { leerTecnicaNatacion } from "@/lib/athletes/tecnica-natacion-queries";
import { leerPiscinaNatacion } from "@/lib/athletes/piscina-natacion-queries";
import { TecnicaNatacionCard } from "@/components/athletes/tecnica-natacion-card";
import { cargaDeLaDisciplina } from "@/lib/athletes/threshold-sync";
import { sugerenciaParaFicha, sugerirNivel } from "@/lib/athletes/sugerir-nivel";
import { formatCyclingPower, formatNumber, formatPace } from "@/lib/format";
import { CalendarRange } from "lucide-react";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { carrerasParaApuntar, infoDeCarreras } from "@/lib/carreras/carreras-queries";
import { carrerasDelGrupoParaElAtleta } from "@/lib/carreras/carreras-del-atleta";
import {
  ApuntarACarreraDelCalendario,
  CarrerasDelGrupoDelAtleta,
} from "@/components/carreras/carreras-del-grupo-del-atleta";
import { fraseDeCarreras } from "@/lib/carreras/frases";
import { fraseDeHerencia, type OrigenHerencia } from "@/lib/grupos/quien-manda";
import { textoCiclo, textoDias, textoHoras } from "@/lib/grupos/grupos";
import { diasDelAtleta, horasDelAtleta, textoDelRango } from "@/lib/periodization/horas-del-bloque";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { rutaDePlanNuevo } from "@/lib/periodization/ruta-del-plan";
import { GrupoChip } from "@/components/grupos/grupo-chip";
import { HerenciaNota } from "@/components/grupos/herencia-nota";

interface ProfilePageProps {
  params: Promise<{ id: string }>;
}

/** Qué es el umbral de cada disciplina, para la tabla «Por disciplina». */
const THRESHOLD_KIND: Record<string, string> = {
  natacion: "CSS",
  ciclismo: "FTP",
  carrera: "Ritmo umbral",
};

/** El campo de limitador de cada disciplina (los demás no lo llevan). */
const LIMITER_FIELD: Record<string, FichaDisciplineRow["limiterField"]> = {
  natacion: "performance_limiter_swim",
  ciclismo: "performance_limiter_bike",
  carrera: "performance_limiter_run",
};

export default async function AthleteProfilePage({
  params,
}: ProfilePageProps) {
  const user = await requireUser();
  const { id } = await params;
  // «Añadir también a…» no depende de nada de la ficha: sale ya, a la vez que
  // todo lo demás (antes se esperaba DENTRO del JSX, al final de la cadena).
  const otrosAtletasPromise = otrosAtletasDelEntrenador(id, user.id);
  otrosAtletasPromise.catch(() => {});

  const [
    athlete,
    disciplines,
    levelIdToN,
    thresholds,
    periodizacionesRes,
    athleteZones,
    physiology,
    goalEvents,
    fieldOriginsResult,
    pendingProposals,
    ficha,
    icuLink,
    pertenencia,
    fotosDeUmbrales,
    tecnicaNatacion,
    piscinaNatacion,
    umbralesPorTemporada,
    contextoDeLesiones,
  ] = await Promise.all([
    fetchAthleteById(id),
    fetchDisciplines(),
    fetchLevelIdToN(),
    fetchLevelThresholds(),
    fetchPeriodizationsByAthlete(id),
    getAthleteZones(id),
    /* UMBRALES DEL ATLETA. El `error` se tiraba al destructurar, así que un
       fallo de lectura dejaba los seis campos a `null` y la ficha decía «Sin
       estos valores no podemos calcular el TSS» — que es lo que se le dice a
       un atleta RECIÉN CREADO. Para uno que ya tiene sus umbrales medidos,
       eso no es un hueco: es la app diciéndole que su trabajo de calibración
       no existe, y encima proponiéndole rehacerlo.
       `maybeSingle()` ya devuelve `data: null` sin error cuando no hay fila
       —que ES la respuesta «todavía no tiene umbrales»—, así que un `error`
       aquí es siempre un fallo de verdad y se declara. */
    (async (): Promise<PhysiologySnapshot> => {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("athlete_physiology")
        .select(
          "ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m, updated_at",
        )
        .eq("athlete_id", id)
        .maybeSingle();
      if (error) console.error("[athlete_physiology]", error);
      return {
        ftp_watts: data?.ftp_watts ?? null,
        threshold_hr: data?.threshold_hr ?? null,
        max_hr: data?.max_hr ?? null,
        threshold_pace_s_per_km: data?.threshold_pace_s_per_km ?? null,
        css_swim_s_per_100m: data?.css_swim_s_per_100m ?? null,
        updated_at: data?.updated_at ?? null,
        readError: error != null,
      };
    })(),
    (async () => {
      const supabase = await createClient();
      return fetchGoalEventsByAthlete(supabase, id);
    })(),
    fetchAthleteWithFieldOrigins({ athleteId: id }),
    fetchPendingThresholdProposals(id),
    // Ficha deportiva (lesiones + material + experiencia). Consultas
    // SEPARADAS y fail-soft a propósito: si su migración todavía no está
    // aplicada, `available: false` y las cards pintan una pista — la ficha del
    // atleta nunca se cae por un dato accesorio.
    fetchAthleteFicha(id),
    // Estado del enlace con intervals.icu: se lee de NUESTRA base de datos (la
    // última foto guardada), nunca de su API. Pintar la ficha no puede depender
    // de que un servicio de terceros conteste, ni gastar su cuota diaria.
    fetchIcuLinkStatus(id),
    // Su GRUPO (fail-soft: sin la migración, null = sin grupo y nada cambia).
    createClient().then((supabase) => fetchPertenencia(supabase, id)),
    // El historial de umbrales, para «3:40 hasta 12 oct» en cada fila. Sin la
    // migración, ninguna foto; si falla, la línea no sale (es accesoria).
    createClient().then((supabase) => leerFotosDeUmbrales(supabase, id)),
    // Problemas de técnica de natación (fail-soft: sin la columna, `pendiente`).
    createClient().then((supabase) => leerTecnicaNatacion(supabase, "athletes", id)),
    // Su piscina, 25 o 50 (fail-soft: sin la columna, `pendiente`).
    createClient().then((supabase) => leerPiscinaNatacion(supabase, "athletes", id)),
    // Los umbrales de cada temporada del histórico (sin la migración, ninguno).
    createClient().then((supabase) => leerUmbralesPorTemporada(supabase, id)),
    // Sus carreras y lo decidido con cada una, y sus familias (la escalera de
    // vuelta): lo que la ficha de una lesión pregunta. Accesorio: si falla, null.
    createClient()
      .then((supabase) => leerContextoDeLesiones(supabase, id, todayIso()))
      .catch(() => null),
  ]);

  const periodizations = periodizacionesRes.rows;
  const fieldOrigins = fieldOriginsResult?.field_origins ?? {};

  if (!athlete) {
    notFound();
  }

  const fullName = `${athlete.first_name} ${athlete.last_name}`.trim();
  const age = computeAgeYears(athlete.birthdate);

  // ── HERENCIA DEL GRUPO (lib/grupos/quien-manda.ts) — se ve, no se esconde.
  const grupoRef = pertenencia
    ? { id: pertenencia.grupo.id, nombre: pertenencia.grupo.nombre, color: pertenencia.grupo.color }
    : null;
  const origenDe = (o: string): OrigenHerencia =>
    o === "grupo" ? "grupo" : o === "excepcion" ? "excepcion" : "ficha";
  const cicloEfectivo = resolverCicloDeRecuperacion(null, athlete, pertenencia);
  const cicloOrigen = origenDe(cicloEfectivo?.origen ?? (pertenencia?.excepciones.ciclo ? "excepcion" : "ficha"));
  const cicloFrase = grupoRef
    ? fraseDeHerencia({ origen: cicloOrigen, grupo: grupoRef }, textoCiclo(cicloEfectivo?.semanasDeCarga ?? null))
    : null;
  // Días y horas que MANDAN (grupo salvo excepción `dias_horas_propios` →
  // ficha): la misma regla con la que el motor siembra y coloca
  // (lib/periodization/horas-del-bloque.ts). Comparten excepción.
  const diasEfectivos = diasDelAtleta(athlete.available_days, pertenencia);
  const horasEfectivas = horasDelAtleta(athlete, pertenencia);
  const diasHorasOrigen: OrigenHerencia = pertenencia?.excepciones.diasHoras
    ? "excepcion"
    : diasEfectivos.origen === "grupo" || horasEfectivas.origen === "grupo"
      ? "grupo"
      : "ficha";
  const diasHorasFrase = grupoRef
    ? fraseDeHerencia(
        { origen: diasHorasOrigen, grupo: grupoRef },
        `${textoDias(diasEfectivos.dias)} · ${textoHoras(horasEfectivas.horas)}${
          horasEfectivas.minimo != null || horasEfectivas.maximo != null
            ? ` · ${textoDelRango(horasEfectivas.minimo, horasEfectivas.maximo)}`
            : ""
        }`,
      )
    : null;
  // Carreras que CUENTAN: las de su grupo ∪ las suyas (lib/carreras/), las
  // mismas que lee el motor. Cada carrera del grupo se cambia aquí UNA A UNA
  // (va / no va, su prioridad): nada oculto y sin interruptor de todo o nada.
  const objetivos = grupoRef
    ? await leerObjetivosEfectivos<{
        id: string;
        athlete_id: string | null;
        carrera_id: string;
        name: string;
        event_date: string;
        priority: string;
        sport: string | null;
        distance: string | null;
        notes: string | null;
        target_ctl: number | null;
        tsb_target_race_day: number | null;
        periodization_id: string | null;
      }>(
        await createClient(),
        id,
        "id, athlete_id, name, event_date, priority, sport, distance, notes, target_ctl, tsb_target_race_day, periodization_id",
        { pertenencia },
      )
    : null;
  const delGrupoParaFicha = objetivos
    ? carrerasDelGrupoParaElAtleta(objetivos.delGrupo, objetivos.propiasConBajas)
    : [];
  // Las suyas que son de una carrera del grupo (su prioridad para ella) se
  // cambian en la lista del grupo; aquí quedan las sueltas.
  const suyasEnElGrupo = new Set(delGrupoParaFicha.map((c) => c.suParticipacionId).filter(Boolean));
  const suyasSueltas = goalEvents.filter((e) => !suyasEnElGrupo.has(e.id));
  const objetivosFrase =
    grupoRef && objetivos
      ? fraseDeCarreras({
          grupo: grupoRef.nombre,
          heredadas: delGrupoParaFicha.filter((c) => c.estado !== "no_va").length,
          propias: suyasSueltas.length,
          noVa: delGrupoParaFicha.filter((c) => c.estado === "no_va").length,
        })
      : null;
  // Lugar, enlace y con cuántos la comparte; y las carreras de tu calendario a
  // las que apuntarle (sin duplicarla). Las dos A LA VEZ: no dependen la una
  // de la otra (en serie eran dos idas y vueltas seguidas).
  const idsDeCarrerasYaSuyas = [
    ...goalEvents.map((e) => e.carrera_id),
    ...delGrupoParaFicha.map((c) => c.carreraId),
  ];
  const [infoCarreras, paraApuntar] = await Promise.all([
    createClient().then((supabase) => infoDeCarreras(supabase, idsDeCarrerasYaSuyas)),
    createClient().then((supabase) =>
      carrerasParaApuntar(supabase, user.id, new Date().toISOString().slice(0, 10), idsDeCarrerasYaSuyas),
    ),
  ]);
  const infoDelGrupo = Object.fromEntries(
    delGrupoParaFicha.flatMap((c) => {
      const i = infoCarreras.get(c.carreraId);
      return i ? [[c.carreraId, { lugar: i.lugar, fecha_fin: i.fecha_fin, enlace: i.enlace }]] : [];
    }),
  );
  const conInfo = <T extends { carrera_id?: string | null }>(e: T) => ({
    ...e,
    carrera: e.carrera_id ? (infoCarreras.get(e.carrera_id) ?? null) : null,
  });

  // For each discipline → current level n (or null) and its threshold row.
  const physiologicalRows = disciplines.map((d) => {
    const currentN = athlete.levels[d.code];
    if (currentN == null) {
      return {
        discipline: d,
        levelN: null as number | null,
        thresholds: null,
      };
    }
    // Find the level_id matching this n
    let levelId: number | null = null;
    for (const [lid, n] of levelIdToN.entries()) {
      if (n === currentN) {
        levelId = lid;
        break;
      }
    }
    const row =
      levelId != null
        ? thresholds.find(
            (t) => t.discipline_id === d.id && t.level_id === levelId,
          ) ?? null
        : null;
    return {
      discipline: d,
      levelN: currentN,
      thresholds: row,
    };
  });

  // Disciplinas conocidas (las 3 con zonas), ordenadas por order_index.
  const knownDisciplines = disciplines.filter((d) => isDisciplineCode(d.code));

  // Umbral EFECTIVO por discipline_id, con su procedencia (viene junto a las
  // zonas calculadas: `thresholdSource` de la cascada, «propio» o «nivel N8»).
  const zonesByDisciplineId = new Map(
    athleteZones.map((z) => [z.disciplineId, z]),
  );
  const umbralEfectivo = (d: (typeof knownDisciplines)[number]) => {
    const z = zonesByDisciplineId.get(d.id);
    return {
      thresholdPaceSeconds: z?.thresholdPaceSeconds ?? null,
      // W/kg: el del FTP en vatios si hay peso (el FTP es el valor; el W/kg,
      // su derivado); si no, el guardado/del nivel.
      thresholdCyclingDecimal:
        z?.wattsPerKg ?? z?.thresholdCyclingDecimal ?? null,
      thresholdCyclingWatts: z?.thresholdCyclingWatts ?? null,
      source: z?.thresholdSource ?? ("none" as const),
      levelN: athlete.levels[d.code] ?? null,
    };
  };
  const zonesDisciplines = knownDisciplines.map((d) => ({
    id: d.id,
    code: d.code as DisciplineCode,
    name: d.name,
  }));

  // Propuestas de umbral del atleta (atleta→coach): se contrastan con SU
  // umbral (no con el del nivel) para descartar las redundantes y saber si el
  // cambio sube o baja. Ver `lib/athletes/threshold-proposals.ts`.
  const proposalNotices = buildProposalNotices(
    pendingProposals,
    new Map(knownDisciplines.map((d) => [d.id, umbralEfectivo(d)])),
  );
  const proposalByDisciplineId = new Map(
    proposalNotices.map((n) => [n.disciplineId, n]),
  );

  // Con qué se calcula HOY la carga de cada disciplina: el espejo
  // `athlete_physiology` puede llevar el valor del atleta sin adoptar.
  const thresholdInputs: ThresholdDisciplineInput[] = knownDisciplines.map(
    (d) => {
      const efectivo = umbralEfectivo(d);
      const notice = proposalByDisciplineId.get(d.id);
      const code = d.code as DisciplineCode;
      return {
        disciplineId: d.id,
        code,
        thresholdPaceSeconds: efectivo.thresholdPaceSeconds,
        thresholdCyclingDecimal: efectivo.thresholdCyclingDecimal,
        thresholdCyclingWatts: efectivo.thresholdCyclingWatts,
        updatedAt: zonesByDisciplineId.get(d.id)?.thresholdUpdatedAt ?? null,
        source: efectivo.source,
        levelN: efectivo.levelN,
        carga: cargaDeLaDisciplina({
          code,
          umbralPropio:
            efectivo.source === "athlete"
              ? {
                  paceSeconds: efectivo.thresholdPaceSeconds,
                  cyclingDecimal: efectivo.thresholdCyclingDecimal,
                }
              : null,
          propuesta: notice
            ? {
                paceSeconds: notice.proposedPaceSeconds,
                cyclingDecimal: notice.proposedCyclingDecimal,
              }
            : null,
          physiology: {
            cssSwimSPer100m: physiology.css_swim_s_per_100m,
            thresholdPaceSPerKm: physiology.threshold_pace_s_per_km,
            ftpWatts: physiology.ftp_watts,
          },
          bodyWeightKg: athlete.body_weight_kg,
        }),
      };
    },
  );

  // La tabla «Por disciplina» de la ficha: UNA fila por disciplina con lo que
  // antes eran cuatro bloques (nivel, umbral, experiencia, limitador) más los
  // ritmos de referencia del nivel. El umbral y su propuesta pendiente son de
  // solo lectura aquí: se editan y se deciden en Zonas, su único sitio.
  const thresholdByDisciplineId = new Map(
    thresholdInputs.map((t) => [t.disciplineId, t]),
  );
  const fichaRows: FichaDisciplineRow[] = physiologicalRows.map(
    ({ discipline: d, levelN, thresholds: th }) => {
      const known = isDisciplineCode(d.code);
      const isCycling = d.code === "ciclismo";
      const paceUnit = d.code === "natacion" ? "100m" : "km";
      // Solo SU umbral: sin él la celda dice «sin fijar», y el del nivel ya
      // está en la columna de al lado («Ref. del nivel», su Z4). En bici el
      // FTP va en vatios y el W/kg detrás solo si hay peso.
      const t = thresholdByDisciplineId.get(d.id);
      const propio = t?.source === "athlete" ? t : null;
      let thresholdLabel: string | null = null;
      if (propio && isCycling) {
        // El FTP es un valor en vatios; el W/kg va detrás solo si hay peso.
        if (propio.thresholdCyclingWatts != null) {
          thresholdLabel = `${formatNumber(propio.thresholdCyclingWatts)} W`;
          if (propio.thresholdCyclingDecimal != null) {
            thresholdLabel += ` · ${formatCyclingPower(propio.thresholdCyclingDecimal)}`;
          }
        } else if (propio.thresholdCyclingDecimal != null) {
          thresholdLabel = formatCyclingPower(propio.thresholdCyclingDecimal);
        }
      } else if (propio && propio.thresholdPaceSeconds != null) {
        thresholdLabel = formatPace(propio.thresholdPaceSeconds, paceUnit);
      }
      const proposal = proposalByDisciplineId.get(d.id);
      // Nivel que sugiere SU umbral contra las anclas (Z4) de la tabla de
      // niveles. Solo con umbral propio: el del nivel daría el mismo nivel.
      const sugerenciaNivel =
        known && propio
          ? sugerenciaParaFicha(
              sugerirNivel(
                d.code as DisciplineCode,
                {
                  paceSeconds: propio.thresholdPaceSeconds,
                  cyclingWkg: propio.thresholdCyclingDecimal,
                  cyclingWatts: propio.thresholdCyclingWatts,
                  bodyWeightKg: athlete.body_weight_kg,
                },
                thresholds
                  .filter((r) => r.discipline_id === d.id)
                  .flatMap((r) => {
                    const n = levelIdToN.get(r.level_id);
                    return n == null
                      ? []
                      : [
                          {
                            n,
                            z4PaceSeconds: r.z4_pace_seconds,
                            z4CyclingDecimal: r.z4_cycling_decimal,
                          },
                        ];
                  }),
              ),
              levelN,
            )
          : null;
      return {
        disciplineId: d.id,
        code: d.code,
        name: d.name,
        levelN,
        sugerenciaNivel,
        threshold: known
          ? {
              kind: THRESHOLD_KIND[d.code] ?? "Umbral",
              label: thresholdLabel === "—" ? null : thresholdLabel,
            }
          : null,
        levelRef: th
          ? {
              z4: isCycling
                ? formatCyclingPower(th.z4_cycling_decimal)
                : formatPace(th.z4_pace_seconds, paceUnit),
              z6: isCycling
                ? formatCyclingPower(th.z6_cycling_decimal)
                : formatPace(th.z6_pace_seconds, paceUnit),
            }
          : null,
        // Los años cuelgan de `athlete_discipline_levels`: solo son editables
        // donde el atleta YA tiene nivel declarado (esa es la fila).
        experience: known
          ? {
              years: ficha.yearsExperienceByDisciplineId.get(d.id) ?? null,
              hasLevel: levelN != null,
            }
          : null,
        limiterField: LIMITER_FIELD[d.code] ?? null,
        proposal: proposal
          ? {
              proposedLabel: proposal.proposedLabel,
              currentLabel: proposal.currentLabel,
            }
          : null,
      };
    },
  );

  // La constante sale de `lib/`: importada de un módulo "use client" llegaría
  // a este Server Component como referencia de cliente, no como el objeto.
  const modalityLabel = esModalidadFicha(athlete.modality)
    ? ETIQUETA_MODALIDAD_FICHA[athlete.modality]
    : null;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-4 py-3 sm:px-6">
      <AthleteDetailTabs
        athleteId={athlete.id}
        header={
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon-sm"
              render={<Link href="/athletes" />}
              aria-label="Volver a atletas"
              title="Volver a atletas"
              className={`-ml-1.5 shrink-0 ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
            >
              <ArrowLeft aria-hidden="true" />
              <TouchLabel>Atletas</TouchLabel>
            </Button>
            {/* El nombre sale UNA vez (aquí) y el avatar también: con
                «Subir/Cambiar foto» al lado, no repetido en «Datos». */}
            <AthletePhotoUploader
              athleteId={athlete.id}
              firstName={athlete.first_name}
              lastName={athlete.last_name}
              initialPhotoUrl={athlete.photo_url}
            >
              <div className="flex min-w-0 flex-col">
                <h1 className="truncate text-lg leading-tight font-semibold tracking-tight text-foreground">
                  {fullName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                  {age != null ? <span>{age} años</span> : null}
                  {athlete.email ? (
                    <span className="truncate">· {athlete.email}</span>
                  ) : null}
                  {athlete.is_active ? (
                    <Badge variant="secondary">Activo</Badge>
                  ) : (
                    <Badge variant="outline">Inactivo</Badge>
                  )}
                  {modalityLabel ? <span>{modalityLabel}</span> : null}
                  {grupoRef ? (
                    <Link href={`/athletes/grupos/${grupoRef.id}`} title="Ficha del grupo">
                      <GrupoChip nombre={grupoRef.nombre} color={grupoRef.color} />
                    </Link>
                  ) : null}
                </div>
              </div>
            </AthletePhotoUploader>
          </div>
        }
        overviewContent={
          <AthleteFicha
            athleteId={athlete.id}
            fieldOrigins={fieldOrigins}
            disciplines={fichaRows}
            experienceAvailable={ficha.yearsExperienceAvailable}
            zonesHref={`/athletes/${athlete.id}?tab=zones`}
            defaultValues={{
              first_name: athlete.first_name,
              last_name: athlete.last_name,
              email: athlete.email ?? "",
              birthdate: athlete.birthdate ?? "",
              available_days:
                athlete.available_days.length > 0
                  ? athlete.available_days
                  : [1, 2, 3, 4, 5, 6, 7],
              weekly_hours_target:
                athlete.weekly_hours_target != null
                  ? String(athlete.weekly_hours_target)
                  : "",
              recovery_cycle_weeks:
                athlete.recovery_cycle_weeks != null
                  ? String(athlete.recovery_cycle_weeks)
                  : "",
              min_weekly_hours:
                athlete.min_weekly_hours != null
                  ? String(athlete.min_weekly_hours)
                  : "",
              max_weekly_hours:
                athlete.max_weekly_hours != null
                  ? String(athlete.max_weekly_hours)
                  : "",
              modality: athlete.modality ?? "triathlon",
              includes_gym: athlete.includes_gym,
              body_weight_kg:
                athlete.body_weight_kg != null
                  ? String(athlete.body_weight_kg)
                  : "",
              performance_limiter_swim: athlete.performance_limiter_swim ?? "",
              performance_limiter_bike: athlete.performance_limiter_bike ?? "",
              performance_limiter_run: athlete.performance_limiter_run ?? "",
              gender: athlete.gender ?? "",
              menstrual_cycle_tracking: athlete.menstrual_cycle_tracking,
              // Sin esto, editar cualquier otro campo del atleta BORRARÍA su id
              // de intervals.icu: el input llegaría vacío y se guardaría null.
              intervals_icu_athlete_id: athlete.intervals_icu_athlete_id ?? "",
            }}
            lesiones={
              /* La ficha que el motor lee (F0: captura y avisa). */
              <AthleteInjuriesCard
                athleteId={athlete.id}
                injuries={ficha.injuries}
                available={ficha.available}
                readError={ficha.readError}
                contexto={contextoDeLesiones}
                hoy={todayIso()}
              />
            }
            material={
              <AthleteEquipmentCard
                athleteId={athlete.id}
                profile={ficha.equipment}
                equipmentAvailable={ficha.equipmentAvailable}
              />
            }
            tecnicaNatacion={
              <TecnicaNatacionCard
                destino={{ tipo: "atleta", id: athlete.id }}
                inicial={tecnicaNatacion.estado === "ok" ? tecnicaNatacion.tecnica : null}
                pendiente={tecnicaNatacion.estado === "pendiente"}
                errorDeLectura={tecnicaNatacion.estado === "error"}
                piscina={{
                  inicial: piscinaNatacion.estado === "ok" ? piscinaNatacion.piscina : null,
                  pendiente: piscinaNatacion.estado === "pendiente",
                  errorDeLectura: piscinaNatacion.estado === "error",
                }}
              />
            }
            notasPrivadas={
              <CoachNotesCard
                athleteId={athlete.id}
                initialNotes={athlete.coach_notes}
              />
            }
            grupo={
              grupoRef && pertenencia
                ? {
                    ciclo: cicloFrase
                      ? {
                          mandaElGrupo: cicloOrigen === "grupo",
                          nota: (
                            <HerenciaNota
                              athleteId={athlete.id}
                              grupo={grupoRef}
                              campo="ciclo"
                              origen={cicloOrigen}
                              frase={cicloFrase}
                            />
                          ),
                        }
                      : undefined,
                    disponibilidad:
                      diasHorasFrase &&
                      (pertenencia.grupo.available_days ||
                        pertenencia.grupo.weekly_hours_target != null ||
                        pertenencia.excepciones.diasHoras) ? (
                        <HerenciaNota
                          athleteId={athlete.id}
                          grupo={grupoRef}
                          campo="diasHoras"
                          origen={diasHorasOrigen}
                          frase={diasHorasFrase}
                        />
                      ) : undefined,
                  }
                : undefined
            }
            conexiones={
              /* La otra mitad de «Al reloj»: publicar en intervals.icu solo
                 sirve si el atleta tiene allí enlazado su Garmin, COROS o
                 Wahoo. Aquí se ve si esa cadena está entera. */
              <ConexionesIcuCard
                athleteId={athlete.id}
                icuAthleteId={icuLink.icuAthleteId}
                hasToken={icuLink.hasToken}
                conectadas={icuLink.estado?.conectadas ?? null}
                llegaAlDispositivo={icuLink.estado?.llegaAlDispositivo ?? false}
                frase={icuLink.estado ? frasePorCadena(icuLink.estado) : null}
                platformsCheckedAt={icuLink.platformsCheckedAt}
                readError={icuLink.readError}
              />
            }
          />
        }
        zonesContent={
          <div className="flex flex-col gap-3">
            {/* Una fila por disciplina; la propuesta del atleta cuelga de la
                suya. De aquí salen las zonas Z1-Z8 y el TSS/PMC. */}
            <Card size="sm">
              <CardHeader>
                <CardTitle>Umbrales</CardTitle>
              </CardHeader>
              <CardContent>
                <AthleteThresholdsCard
                  athleteId={athlete.id}
                  disciplines={thresholdInputs}
                  physiology={physiology}
                  bodyWeightKg={athlete.body_weight_kg}
                  notices={proposalNotices}
                  previos={
                    fotosDeUmbrales.ok
                      ? textosDeCambiosPrevios(fotosDeUmbrales.fotos)
                      : {}
                  }
                  propuestaFc={
                    /* La FC del histórico. Sin la FC guardada no se propone:
                       se propondría encima de algo que quizá ya existe. */
                    physiology.readError ? null : (
                      <React.Suspense fallback={null}>
                        <FcDelHistoricoDeLaFicha
                          athleteId={athlete.id}
                          sexo={athlete.gender}
                          actual={{
                            maxHr: physiology.max_hr,
                            thresholdHr: physiology.threshold_hr,
                          }}
                        />
                      </React.Suspense>
                    )
                  }
                />
                {/* Los de cada temporada del histórico: el TSS de lo importado
                    usa el de su temporada; los de arriba (hoy) no se tocan.
                    Sin la migración no sale; un fallo de lectura se dice. */}
                {umbralesPorTemporada.ok ? (
                  umbralesPorTemporada.sinMigracion ? null : (
                    <div className="mt-3 border-t border-border pt-3">
                      <UmbralesPorTemporada athleteId={athlete.id} temporadas={umbralesPorTemporada.temporadas} />
                    </div>
                  )
                ) : (
                  <p role="alert" className="mt-3 text-sm text-destructive">
                    No se pudieron leer los umbrales por temporada: {umbralesPorTemporada.error}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Zonas Z1-Z8 × disciplina */}
            <Card size="sm">
              <CardHeader>
                <CardTitle>Zonas</CardTitle>
              </CardHeader>
              <CardContent>
                <AthleteZonesTable
                  athleteId={athlete.id}
                  disciplines={zonesDisciplines}
                  zonesByDiscipline={athleteZones}
                />
              </CardContent>
            </Card>
          </div>
        }
        periodizationContent={
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Próximos eventos</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {grupoRef && objetivos && objetivosFrase ? (
                  <HerenciaNota athleteId={athlete.id} grupo={grupoRef} origen="grupo" frase={objetivosFrase} />
                ) : null}
                {grupoRef && objetivos ? (
                  <CarrerasDelGrupoDelAtleta
                    athleteId={athlete.id}
                    nombreAtleta={athlete.first_name || fullName}
                    grupoNombre={grupoRef.nombre}
                    carreras={delGrupoParaFicha}
                    info={infoDelGrupo}
                  />
                ) : null}
                {grupoRef && objetivos ? (
                  <p className="text-xs font-medium text-muted-foreground">Las suyas</p>
                ) : null}
                <ApuntarACarreraDelCalendario
                  athleteId={athlete.id}
                  nombreAtleta={athlete.first_name || fullName}
                  carreras={paraApuntar}
                />
                <AthleteGoalEventsCard
                  athleteId={athlete.id}
                  events={suyasSueltas.map(conInfo)}
                  otrosAtletas={await otrosAtletasPromise}
                />
              </CardContent>
            </Card>

            <TemporadasPasadasDeLaFicha athleteId={athlete.id} coachId={user.id} />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {periodizacionesRes.readError ? (
                  <span className="text-red-700 dark:text-red-300">
                    No se pudo contar sus periodizaciones
                  </span>
                ) : (
                  <>
                    <span className="font-mono tabular-nums text-foreground">
                      {periodizations.length}
                    </span>{" "}
                    periodizaciones para este atleta
                  </>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={`/athletes/${athlete.id}/temporada`} />}
                >
                  Temporada
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={rutaDePlanNuevo(athlete.id)} />}
                >
                  <CalendarRange aria-hidden="true" />
                  Plan nuevo
                </Button>
              </div>
            </div>
            {/* «Sin periodizaciones todavía» SOLO cuando el vacío está
                confirmado. Con la lectura caída ese cartel —y su «crea un
                plan para empezar»— se lo dice a un atleta que quizá tiene el
                plan en marcha; es la misma avería que tenía la lista de
                planes, un nivel más abajo. */}
            {periodizacionesRes.readError ? (
              <ReadErrorBanner
                titulo="No se pudieron leer sus periodizaciones"
                queNoConcluir={
                  <>
                    <strong>No significa que no tenga plan</strong> — no se
                    pudo confirmar. No le crees uno nuevo hasta reintentar.
                  </>
                }
              />
            ) : periodizations.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                  <CalendarRange
                    className="size-8 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-foreground">
                    Sin periodizaciones todavía.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {periodizations.map((p) => (
                  <PeriodizationListCard key={p.id} row={p} />
                ))}
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}

/**
 * Los demás atletas activos del entrenador, para «Añadir también a…» en el
 * alta de una carrera (una carrera para varios, sin concepto de grupo). Los de
 * prueba se marcan, no se esconden: es donde se prueba. Ante un fallo de
 * lectura, lista vacía (la carrera se sigue pudiendo dar de alta para este).
 */
async function otrosAtletasDelEntrenador(
  athleteId: string,
  coachId: string,
): Promise<Array<{ id: string; nombre: string; esPrueba: boolean }>> {
  // Los atletas y cuáles son de prueba, a la vez (no dependen el uno del otro).
  const [{ rows }, prueba] = await Promise.all([
    fetchCoachAthletes(),
    createClient().then((supabase) => fetchTestAthleteIds(supabase, coachId)),
  ]);
  return rows
    .filter((a) => a.id !== athleteId)
    .map((a) => ({
      id: a.id,
      nombre: `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || "Atleta",
      esPrueba: prueba.has(a.id),
    }));
}
