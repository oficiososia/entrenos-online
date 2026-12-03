import Link from "next/link";

import { Lanzar, type DesdeLoEntregado, type ParaQuien } from "@/components/competiciones/lanzar";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { leerEstadoDelEncargo } from "@/lib/consentimientos/encargo-queries";
import { politicaPrivacidadUrl } from "@/lib/intervals/oauth";
import { CONTACTO_DATOS, RESPONSABLE_NOMBRE } from "@/lib/legal/titular";
import { todayIso } from "@/lib/periodization/utils";
import { opcionesDelCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";
import { nombreVisibleDelEntrenador } from "@/lib/preparacion-carrera/guia-carrera";
import { leerCatalogoDeProductos, leerExpediente, leerMisAtletas, leerSolicitudesDeMisAtletas } from "@/lib/preparacion-carrera/motor/queries";
import { bibliotecasParaElegir, type ClienteDelServidor } from "@/lib/preparacion-carrera/motor/servidor";
import { avisoParaCopiar } from "@/lib/preparacion-carrera/pintar-aviso-del-externo";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/nuevo` — LANZAR (MOTOR-UNICO.md §5.2): `?para=atleta`
 * (por defecto), `externo` o `guia`; `?catalogo=<id>` trae la carrera ya
 * elegida (desde la ficha del catálogo) y `?atleta=<id>`, el atleta. Si el
 * atleta lo pidió desde Nexo para esa carrera, sus respuestas llegan rellenas.
 * Para el atleta y el externo lee también el catálogo de productos (el selector
 * de «lo que va a tomar en carrera») y sus bibliotecas de ideas de hidratos
 * aprobadas (el selector «Ideas de hidratos», `bibliotecasParaElegir`). Sin el encargo del tratamiento aceptado
 * (art. 28; Ajustes › Cuenta) no se lanza: la base tampoco deja.
 *
 * `?desde=<informe>` — «NUEVA VERSIÓN» de lo entregado (30-nov): el mismo
 * formulario con las respuestas ENTREGADAS (las de la fila) y el destinatario
 * y la carrera fijos; si hay algo abierto encima, no (se revisa eso antes).
 */
const PARA: ParaQuien[] = ["atleta", "externo", "guia"];
const ROTULO: Record<ParaQuien, string> = { atleta: "Atleta", externo: "Externo", guia: "Guía" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Las acciones que generan una versión la rellenan con `after` (actions.ts): viven lo que esto (Vercel, 300 s). */
export const maxDuration = 300;

export default async function NuevoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCoachPage();
  const raw = await searchParams;
  const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const desde = uno(raw.desde);
  if (desde && UUID.test(desde)) return <NuevaVersion informeId={desde} />;
  const para: ParaQuien = PARA.includes(uno(raw.para) as ParaQuien) ? (uno(raw.para) as ParaQuien) : "atleta";
  const catalogo = uno(raw.catalogo);
  const atleta = uno(raw.atleta);
  const supabase = await createClient();
  const [carreras, atletas, solicitudes, productos, encargo, perfil, bibliotecas] = await Promise.all([
    opcionesDelCatalogo(supabase, todayIso()),
    leerMisAtletas(supabase, user.id),
    para === "atleta" ? leerSolicitudesDeMisAtletas(supabase) : Promise.resolve(null),
    para === "guia" ? Promise.resolve(null) : leerCatalogoDeProductos(supabase),
    leerEstadoDelEncargo(supabase, user.id),
    para === "externo" ? getCurrentProfile() : Promise.resolve(null),
    para === "guia" ? Promise.resolve(null) : bibliotecasParaElegir(supabase as unknown as ClienteDelServidor),
  ]);
  // La primera capa del aviso al externo (art. 13): la copia el entrenador en su mensaje.
  const aviso =
    para === "externo"
      ? avisoParaCopiar({ responsable: nombreVisibleDelEntrenador(perfil?.display_name, user.email) || RESPONSABLE_NOMBRE, contacto: CONTACTO_DATOS, politicaUrl: `${politicaPrivacidadUrl()}#preparar-carrera` })
      : null;
  const misAtletas = atletas.ok ? atletas.datos : [];
  const enlace = (p: ParaQuien) =>
    `/competiciones/nuevo?para=${p}${catalogo && UUID.test(catalogo) ? `&catalogo=${catalogo}` : ""}${p === "atleta" && atleta && UUID.test(atleta) ? `&atleta=${atleta}` : ""}`;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-6 sm:px-6">
      <Link href="/competiciones" className="inline-flex min-h-11 items-center self-start text-sm text-muted-foreground hover:text-foreground foco">
        ‹ Bandeja
      </Link>
      <h1 className="text-[26px] font-bold tracking-[-0.02em] text-foreground">Nuevo informe</h1>
      <ConmutadorDeEnlaces etiqueta="Para quién" opciones={PARA.map((p) => ({ clave: p, etiqueta: ROTULO[p], href: enlace(p), actual: p === para }))} />
      {encargo !== null && !encargo.vigente && !encargo.sinActivar ? (
        <p role="alert" className="text-sm text-destructive">
          Antes de preparar informes, acepta el encargo del tratamiento en{" "}
          <Link href="/settings?tab=account#encargo" className="underline underline-offset-2 foco">
            Ajustes › Cuenta
          </Link>
          .
        </p>
      ) : null}
      {!carreras.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {carreras.sinActivar ? "Falta activar el catálogo en la base." : "No se pudo leer el catálogo."}
        </p>
      ) : (
        <Lanzar
          key={para}
          para={para}
          carreras={carreras.datos}
          atletas={misAtletas}
          catalogoInicial={catalogo && UUID.test(catalogo) && carreras.datos.some((c) => c.id === catalogo) ? catalogo : null}
          atletaInicial={atleta && misAtletas.some((a) => a.id === atleta) ? atleta : null}
          solicitudes={solicitudes?.ok ? solicitudes.datos : []}
          productos={productos?.ok ? productos.datos : []}
          avisoDelExterno={aviso}
          bibliotecas={bibliotecas}
        />
      )}
    </div>
  );
}

/** «Nueva versión» de un expediente entregado (`?desde=`). */
async function NuevaVersion({ informeId }: { informeId: string }) {
  const supabase = await createClient();
  const r = await leerExpediente(supabase, informeId);
  const x = r.ok ? r.datos : null;
  const volver = (
    <Link href={`/competiciones/${informeId}`} className="inline-flex min-h-11 items-center self-start text-sm text-muted-foreground hover:text-foreground foco">
      ‹ Informe
    </Link>
  );
  const sinLoEntregado = !x || x.expediente.estado !== "listo" || !(x.fase === "entregado" || x.fase === "salio_sola" || x.fase === "sin_revisar");
  const guia = x?.expediente.tipo === "guia";
  const productos = x && !guia && !sinLoEntregado ? await leerCatalogoDeProductos(supabase) : null;
  const desde: DesdeLoEntregado | null = x && !sinLoEntregado
    ? { informeId, para: x.destinatario.nombre, carrera: x.carrera.nombre, respuestas: guia ? {} : (x.expediente.entradas.respuestas ?? {}) }
    : null;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-6 sm:px-6">
      {volver}
      <h1 className="text-[26px] font-bold tracking-[-0.02em] text-foreground">Nueva versión</h1>
      {!desde ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {!r.ok ? (r.sinActivar ? "Falta activar el motor en la base." : "No se pudo leer el informe.") : !x ? "Ese informe no es tuyo o ya no existe." : "Solo de un informe entregado y sin nada abierto encima."}
        </p>
      ) : (
        <Lanzar key={informeId} para={guia ? "guia" : "atleta"} carreras={[]} atletas={[]} catalogoInicial={null} productos={productos?.ok ? productos.datos : []} desde={desde} />
      )}
    </div>
  );
}
