import { notFound } from "next/navigation";

import { ChatDelAtleta } from "@/components/competiciones/chat-del-atleta";
import { ExportarLoEntregado } from "@/components/competiciones/exportar-lo-entregado";
import { aplicaLaD7 } from "@/components/competiciones/etiquetas";
import { filasDelHistorial } from "@/components/competiciones/historial";
import { Revision, type CanalDisponible, type DatosDeLaRevision } from "@/components/competiciones/revision";
import { PrevisionDelInforme } from "@/components/competiciones/prevision-del-informe";
import { InformeImpreso } from "@/components/preparacion-carrera/informe-impreso";
import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { esUuid } from "@/lib/grupo-chat/validar";
import { politicaPrivacidadUrl } from "@/lib/intervals/oauth";
import { todayIso } from "@/lib/periodization/utils";
import { leerChatDelAtleta } from "@/lib/preparacion-carrera/chat-del-atleta";
import { correoDeLaGuiaParaVer } from "@/lib/preparacion-carrera/correo-html";
import { leerFormularioDelEntrenador } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import { enElOrdenDeLaGuia, nombreVisibleDelEntrenador, seccionesSinDatos } from "@/lib/preparacion-carrera/guia-carrera";
import type { CifrasDelInforme, EntradasDelInforme, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import { llegoALaPersona } from "@/lib/preparacion-carrera/motor/bandeja";
import { comparacionConLaEntregada, esEditable, estaColgada, MODO_D7_POR_DEFECTO, versionAbierta, versionVigente } from "@/lib/preparacion-carrera/motor/ciclo";
import { esVigente, RUTA_DE_LA_NOTA, TOPES_DE_ENMIENDA } from "@/lib/preparacion-carrera/motor/enmiendas";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { leerProgramadas } from "@/lib/preparacion-carrera/motor/programadas";
import { leerCatalogoDeProductos, leerExpediente, leerVersion } from "@/lib/preparacion-carrera/motor/queries";
import { marcadoresDe } from "@/lib/preparacion-carrera/motor/redaccion";
import { esClaveDeSeccion, esOcultable, llevaTexto } from "@/lib/preparacion-carrera/motor/secciones";
import {
  bibliotecasParaElegir,
  parametrosEditables,
  resumenDeCambios,
  revisionDe,
  type ClienteDelServidor,
  type ParametroEditable,
} from "@/lib/preparacion-carrera/motor/servidor";
import { diasEntre, IDS_DE_REGLA } from "@/lib/preparacion-carrera/reglas";
import { readVapidConfig } from "@/lib/push/config";
import { leerMapasDeLaFila } from "@/lib/preparacion-carrera/mapa/mapa-base-queries";
import { createClient } from "@/lib/supabase/server";

/** Las acciones que generan una versión la rellenan con `after` (actions.ts): viven lo que esto (Vercel, 300 s). */
export const maxDuration = 300;

/**
 * `/competiciones/[id]` — UN EXPEDIENTE de «Preparar carrera» (MOTOR-UNICO.md
 * §5.3–5.5; sustituye a `/carreras/informes/[id]`): la versión `?v=n` (por
 * defecto la abierta; si no, la vigente) con sus enmiendas aplicadas, lo que
 * se puede editar, los canales de entrega y el historial. La RLS deja solo
 * los suyos: uno ajeno, 404. Lo pinta `components/competiciones/revision.tsx`.
 * En un personal lee además el catálogo de productos (`leerCatalogoDeProductos`)
 * y, si se puede editar y consta adulto, las bibliotecas de ideas de hidratos
 * aprobadas y la de este informe (`bibliotecasParaElegir`).
 */
export default async function ExpedientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireCoachPage();
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const raw = await searchParams;
  const pedida = Number(Array.isArray(raw.v) ? raw.v[0] : raw.v);
  const supabase = await createClient();
  // (55) Al día antes de leer: si ya era la hora, sale entregada; si no, la hora a la que sale.
  const programada = (await leerProgramadas(supabase)).get(id) ?? null;
  const r = await leerExpediente(supabase, id);
  if (r.ok && !r.datos) notFound();
  if (!r.ok || !r.datos) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
        <p role="alert" className="text-sm text-muted-foreground">
          {!r.ok && r.sinActivar ? "Falta activar el motor en la base." : "No se pudo leer el informe."}
        </p>
      </div>
    );
  }
  const x = r.datos;
  const e = x.expediente;
  const hoy = todayIso();
  const n =
    x.versiones.find((v) => v.n === pedida)?.n ?? versionAbierta(e, x.versiones)?.n ?? versionVigente(x.versiones)?.n ?? x.versiones[0]?.n ?? null;
  const lv = n !== null ? await leerVersion(supabase, id, n) : null;
  const version = lv && lv.ok ? lv.datos : null;
  const vigentes = x.enmiendas.filter(esVigente);
  const editable = !!version && esEditable(version.estado) && e.version_borrador === version.n;
  const alcance = e.tipo === "guia" ? "generico" : "personal";
  // El catálogo de productos: el selector de «✎ resp» de Tomas y la discrepancia de cada ficha (solo lo ve el entrenador).
  const catalogo = alcance === "personal" ? await leerCatalogoDeProductos(supabase) : null;

  // Lo abierto se ve con las enmiendas encima y su validación final; lo cerrado, como se aprobó.
  const rev = version && editable ? revisionDe(version, vigentes) : null;
  const final = version?.final?.secciones;
  const enLaVersion: SeccionDelInforme[] = rev ? rev.secciones : Array.isArray(final) ? (final as SeccionDelInforme[]) : (version?.secciones ?? []);
  // Una guía, en el orden de sus hojas (`ORDEN_DE_LA_GUIA`, el mismo que su pintor): la tabla de secciones y sus textos.
  const secciones = e.tipo === "guia" ? enElOrdenDeLaGuia(enLaVersion) : enLaVersion;
  // Las visibles que la guía no pinta por falta de datos (QA 29-nov: Mallorca sin entorno): la tabla dice «sin datos».
  const entradasFinales = (version?.final?.entradas as EntradasDelInforme | undefined) ?? version?.entradas ?? null;
  const sinDatos: string[] = e.tipo === "guia" && entradasFinales ? seccionesSinDatos({ entradas: entradasFinales, secciones }) : [];
  const validacion = rev?.validacion ?? null;
  const conflictos = (rev?.conflictos ?? []).map((c) => c.id);
  const rechazos = validacion?.rechazos ?? {};

  const editables = secciones.filter((s) => esClaveDeSeccion(s.clave) && s.clave !== "nota" && llevaTexto(s.clave, alcance)).map((s) => s.clave as string);
  const ocultables = secciones.filter((s) => esClaveDeSeccion(s.clave) && esOcultable(s.clave)).map((s) => s.clave as string);
  const nota = vigentes.find((en) => en.ruta === RUTA_DE_LA_NOTA)?.despues;
  const parametros: Record<string, ParametroEditable[]> =
    editable && alcance === "personal" ? Object.fromEntries(IDS_DE_REGLA.map((r) => [r, parametrosEditables(r, version?.entradas?.parametros)]).filter(([, l]) => l.length > 0)) : {};
  const modoD7 = e.d7_modo ?? MODO_D7_POR_DEFECTO[alcance];
  const resumen = version ? resumenDeCambios(version, validacion, modoD7) : null;

  // Frente a lo entregado: los TEXTOS de cada sección y las cifras pintadas, no solo `cambios` (QA 29-nov:
  // «Cambios frente a v1: ninguno» con otra prosa). Lo entregado, como se aprobó (`final`); lo de ahora, como se ve.
  const nEntregada = e.estado === "listo" ? e.version : null;
  const le = version && nEntregada !== null && nEntregada !== version.n ? await leerVersion(supabase, id, nEntregada) : null;
  const entregada = le && le.ok ? le.datos : null;
  const comparacion =
    version && entregada
      ? comparacionConLaEntregada(
          {
            entradas: (entregada.final?.entradas as EntradasDelInforme | undefined) ?? entregada.entradas ?? ({} as EntradasDelInforme),
            cifras: (entregada.final?.cifras as CifrasDelInforme | undefined) ?? entregada.cifras,
            secciones: Array.isArray(entregada.final?.secciones) ? (entregada.final.secciones as SeccionDelInforme[]) : (entregada.secciones ?? []),
          },
          {
            entradas: entradasFinales ?? ({} as EntradasDelInforme),
            cifras: rev?.estructura?.cifras ?? (version.final?.cifras as CifrasDelInforme | undefined) ?? version.cifras,
            secciones,
          },
        )
      : null;
  const vigente = versionVigente(x.versiones);

  // El correo de entrega de la guía, a quien la pida: se ve, no se envía. Una petición pública ya no va por correo
  // (migración 41, formulario sin correo): se entrega «En su enlace» (`nexo`) o en PDF.
  const d7Aplica = aplicaLaD7(e.tipo, e.d7_modo, e.estado === "listo");
  const foto = version?.entradas?.carrera ?? null;
  // Su NOMBRE, nunca su correo (juicio 29-nov: el `display_name` por defecto es la parte local del correo).
  const entrenador = nombreVisibleDelEntrenador((await getCurrentProfile())?.display_name, user.email);
  // (56) La dirección de SU formulario: el primer tramo del enlace público de la guía (`/preparar/guia/<dirección>/<carrera>`).
  const formulario = e.tipo === "guia" ? await leerFormularioDelEntrenador(supabase, e.coach_id) : null;
  const paraVer = foto
    ? { base: process.env.NEXT_PUBLIC_ATHLETE_APP_URL ?? "https://{app-del-atleta}", entrenador: formulario?.slug ?? null, carrera: foto, responsable: entrenador, hoy, secciones }
    : null;
  const correo = paraVer && e.tipo === "guia" ? correoDeLaGuiaParaVer(paraVer) : null;

  // Los mapas del recorrido de un informe personal (MAPA-RECORRIDO.md), los mismos para el A4 de la revisión
  // (como en /imprimir) y para la pestaña «Nexo» (como los pinta la página del atleta).
  // El viento a SU paso no va en el mapa: va en su plan de ritmo (`cifras.plan.ritmo_por_tramos`, la gráfica).
  const mapas = e.tipo !== "guia" && version?.entradas && version.cifras?.plan ? await leerMapasDeLaFila(supabase, { entradas: version.entradas, cifras: version.cifras }) : [];

  const vapid = !!readVapidConfig();
  const canales: CanalDisponible[] =
    x.destinatario.tipo === "atleta"
      ? [
          { canal: "nexo", disponible: true, motivo: vapid ? null : "sin avisos" },
          { canal: "pdf", disponible: true, motivo: null },
        ]
      : x.destinatario.tipo === "peticion"
        ? // Una petición pública: en su enlace personal (`nexo` sin push, `sin_proveedor`; migración 41) o en PDF.
          [
            { canal: "nexo", disponible: true, motivo: null, rotulo: "En su enlace" },
            { canal: "pdf", disponible: true, motivo: null },
          ]
        : // El correo no se entrega desde aquí (decisión del dueño, 29-nov: lo manda él; «Para enviar tú» tras aprobar).
          [{ canal: "pdf", disponible: true, motivo: null }];
  // Con «ok» (con prueba) o el que mandó él desde su buzón («Marcar como enviado por correo», migración 44).
  const correoEnviado = !!vigente && x.entregas.some((en) => en.version_n === vigente.n && en.canal === "correo" && llegoALaPersona(en.canal, en.resultado));

  const datos: DatosDeLaRevision = {
    informeId: id,
    tipo: e.tipo,
    d7Aplica,
    correo,
    hoy,
    fase: programada && x.fase === "borrador" ? "programada" : x.fase,
    programada,
    destinatario: x.destinatario.nombre,
    para: x.destinatario.tipo === "atleta" || x.destinatario.tipo === "externo" ? x.destinatario.nombre : null,
    entrenador,
    carrera: x.carrera,
    dias: x.carrera.fecha ? diasEntre(hoy, x.carrera.fecha) : null,
    versiones: x.versiones,
    version: version
      ? {
          n: version.n,
          estado: version.estado,
          motivo: version.motivo,
          editable,
          foto: version.entradas?.carrera ?? null,
          cifras: version.cifras,
          respuestas: version.entradas?.respuestas ?? {},
          entorno: version.entradas?.entorno ?? null,
          cambios: version.cambios,
          comparacion,
          error: version.error_mensaje,
          // La que lleva demasiado generándose cuenta como fallida: «Reintentar» (`estaColgada`).
          colgada: estaColgada(version, new Date()),
        }
      : null,
    secciones,
    sinDatos,
    conflictos,
    rechazos,
    enmiendasVigentes: vigentes,
    entregada: e.estado === "listo" ? e.version : null,
    editables,
    ocultables,
    marcadores: version?.entradas && version.cifras ? Object.keys(marcadoresDe({ entradas: version.entradas, cifras: version.cifras })) : [],
    solicitud: e.solicitud,
    rechazo: e.rechazado_at ? (e.rechazo_motivo ?? "") : null,
    canales,
    // La hoja de aprobar propone SIEMPRE «Revisar» (P-1 del dueño, privacidad por defecto): «sola si no cambia» se marca a mano cada vez.
    d7Defecto: MODO_D7_POR_DEFECTO[alcance],
    porCorreo: correo !== null,
    correoEnviado,
    parametros,
    validador: validacion ? { validas: validacion.validas, conTexto: validacion.conTexto } : null,
    material: resumen ? { material: resumen.material, motivos: resumen.motivos, d7: resumen.d7 } : null,
    imprimir: vigente ? vigente.n : null,
    pdfEntregado: !!vigente && x.entregas.some((en) => en.version_n === vigente.n && en.canal === "pdf" && en.resultado === "ok"),
    historial: filasDelHistorial(
      { expediente: e, versiones: x.versiones, enmiendas: x.enmiendas, entregas: x.entregas, nombres: x.nombres, titulos: Object.fromEntries(secciones.map((s) => [s.clave, s.titulo])) },
      user.id,
    ),
    nota: typeof nota === "string" ? nota : "",
    topes: TOPES_DE_ENMIENDA,
    productos: catalogo?.ok ? catalogo.datos : [],
    atribucionDelTiempo: ATRIBUCION_OPEN_METEO,
    esExterno: x.destinatario.tipo === "externo",
    politicaPrivacidadUrl: politicaPrivacidadUrl(),
    mapas,
    // El selector «Ideas de hidratos» (A6): solo en un personal editable de quien consta adulto (X9).
    bibliotecas:
      editable && alcance === "personal" && version?.entradas?.atleta?.adulto === true
        ? await bibliotecasParaElegir(supabase as unknown as ClienteDelServidor, id)
        : null,
  };

  // Lo que verá el atleta en Nexo: su pintor DE VERDAD (espejo de Nexo), con la fila tal como la deja
  // `informe_copiar_a_la_fila` al entregar esta versión (versión, foto, cifras, secciones con las enmiendas
  // y `generado_at` = cuándo se creó la versión). Se pinta aquí, en el servidor; la revisión lo enseña a 375 px.
  // Con los mapas del recorrido (`mapas`, arriba), como los pinta la página del atleta.
  const enNexo =
    x.destinatario.tipo === "atleta" && version?.entradas && version.cifras?.plan ? (
      <InformeImpreso informe={{ ...e, estado: "listo", version: version.n, entradas: version.entradas, cifras: version.cifras, secciones, generado_at: version.creada_at }} entrenador={entrenador} conDondeEntrenar mapas={mapas} />
    ) : null;

  // El chat de su atleta en Nexo (decisión P-2): solo de un informe personal ya entregado; la RLS solo da lo posterior a la política nueva.
  const chat =
    x.destinatario.tipo === "atleta" && e.tipo !== "guia" && (e.entregado_at || e.estado === "listo") ? (
      <ChatDelAtleta lectura={await leerChatDelAtleta(supabase, id)} />
    ) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col px-4 py-4 sm:px-6">
      {e.tipo !== "guia" ? <ExportarLoEntregado expediente={e} /> : null}
      <PrevisionDelInforme informeId={id} versionBorrador={e.version_borrador} porNexo={x.destinatario.tipo === "atleta"} />
      <Revision key={`${id}-${n ?? 0}`} datos={datos} enNexo={enNexo} chat={chat} />
    </div>
  );
}
