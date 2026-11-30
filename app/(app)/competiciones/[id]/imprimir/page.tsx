import Link from "next/link";
import { notFound } from "next/navigation";

import { ImprimirLaGuia } from "@/components/competiciones/imprimir-la-guia";
import { ImprimirElInforme } from "@/components/competiciones/informe-a4";
import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { esUuid } from "@/lib/grupo-chat/validar";
import { politicaPrivacidadUrl } from "@/lib/intervals/oauth";
import { todayIso } from "@/lib/periodization/utils";
import { nombreVisibleDelEntrenador } from "@/lib/preparacion-carrera/guia-carrera";
import { leerMapasDelInforme } from "@/lib/preparacion-carrera/mapa/mapa-base-queries";
import { versionVigente } from "@/lib/preparacion-carrera/motor/ciclo";
import { leerExpediente, leerVersion, type VersionEntera } from "@/lib/preparacion-carrera/motor/queries";
import { estructuraDe } from "@/lib/preparacion-carrera/motor/servidor";
import { distanciaDelMotor, ES_TRIATLON } from "@/lib/preparacion-carrera/reglas";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/[id]/imprimir` — LA VERSIÓN APROBADA EN A4, para guardarla
 * en PDF y entregarla (MOTOR-UNICO.md §5.4, canal `pdf`; el de la fase 3 para
 * el externo, D4). Pinta `versiones.final` (lo que verá la persona) con el
 * pintor en papel (`components/competiciones/informe-a4.tsx`, el mismo sistema
 * que la guía); «Guardar en PDF» lo abre solo con el diálogo de imprimir y
 * «Entregado por PDF» apunta la entrega. La RLS deja solo los suyos: uno
 * ajeno, 404.
 *
 * UNA GUÍA no es un informe en A4: se imprime y se entrega con su pintor
 * (`GuiaCarrera`, el mismo HTML que la vista previa de la revisión y que el
 * PDF del script), en móvil o A4 (`imprimir-la-guia.tsx`).
 */

export default async function ImprimirPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCoachPage();
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const supabase = await createClient();
  const r = await leerExpediente(supabase, id);
  if (r.ok && !r.datos) notFound();
  if (!r.ok || !r.datos) return <Aviso texto={!r.ok && r.sinActivar ? "Falta activar el motor en la base." : "No se pudo leer el informe."} id={id} />;
  const x = r.datos;
  const vigente = versionVigente(x.versiones);
  if (!vigente) return <Aviso texto="No hay ninguna versión aprobada." id={id} />;
  const lv = await leerVersion(supabase, id, vigente.n);
  const version = lv.ok ? lv.datos : null;
  const final = version?.final ? estructuraDe(version.final as Pick<VersionEntera, "entradas" | "entradas_ia" | "cifras" | "secciones">) : null;
  const carrera = final?.entradas.carrera;
  if (!version || !final || !carrera) return <Aviso texto="La versión aprobada no se pudo leer." id={id} />;
  const entregado = x.entregas.some((e) => e.version_n === vigente.n && e.canal === "pdf" && e.resultado === "ok");
  if (x.expediente.tipo === "guia") {
    return (
      <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 py-4 sm:px-6">
        <ImprimirLaGuia informeId={id} n={vigente.n} entregado={entregado} />
      </div>
    );
  }

  const d = x.destinatario;
  // Los mapas del recorrido (MAPA-RECORRIDO.md): la línea y la base del catálogo de esa carrera y edición.
  const dist = distanciaDelMotor(carrera.distancia);
  const mapas = await leerMapasDelInforme(supabase, {
    clave: carrera.clave,
    edicion: carrera.edicion,
    triatlon: dist ? ES_TRIATLON[dist] : carrera.deporte === "triathlon",
    logistica: carrera.logistica,
    recorrido: carrera.recorrido,
    avituallamientos: final.cifras.avituallamientos ?? null,
    lugares: final.entradas.entorno?.lugares ?? null,
    ritmo: final.cifras.plan?.ritmo ?? null,
    parametros: final.entradas.parametros ?? null,
  });
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 py-4 sm:px-6">
      <ImprimirElInforme
        informeId={id}
        n={vigente.n}
        entregado={entregado}
        datos={{
          carrera,
          cifras: final.cifras,
          secciones: final.secciones,
          respuestas: final.entradas.respuestas ?? {},
          version: vigente.n,
          fecha: version.aprobada_at?.slice(0, 10) ?? null,
          hoy: version.aprobada_at?.slice(0, 10) ?? todayIso(),
          para: d.tipo === "atleta" || d.tipo === "externo" ? d.nombre : null,
          entrenador: nombreVisibleDelEntrenador((await getCurrentProfile())?.display_name, user.email),
          entorno: final.entradas.entorno ?? null,
          atribucionDelTiempo: ATRIBUCION_OPEN_METEO,
          mapas,
          // El externo (sin cuenta) lleva en la portada su aviso de privacidad, con el código corto del informe.
          informeId: id,
          esExterno: d.tipo === "externo",
          politicaPrivacidadUrl: politicaPrivacidadUrl(),
        }}
      />
    </div>
  );
}

function Aviso({ texto, id }: { texto: string; id: string }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-6 sm:px-6">
      <Link href={`/competiciones/${id}`} className="foco inline-flex min-h-11 items-center self-start text-sm text-muted-foreground hover:text-foreground">
        ‹ Revisión
      </Link>
      <p role="alert" className="text-sm text-muted-foreground">
        {texto}
      </p>
    </div>
  );
}
