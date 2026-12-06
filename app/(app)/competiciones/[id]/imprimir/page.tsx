import Link from "next/link";
import { notFound } from "next/navigation";

import { ImprimirLaGuia } from "@/components/competiciones/imprimir-la-guia";
import { ImprimirElInforme } from "@/components/competiciones/informe-a4";
import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import { esUuid } from "@/lib/grupo-chat/validar";
import { politicaPrivacidadUrl } from "@/lib/intervals/oauth";
import { todayIso } from "@/lib/periodization/utils";
import { datosDelInformePersonal } from "@/lib/preparacion-carrera/datos-del-informe-personal";
import { leerFormularioDelEntrenador } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import { nombreVisibleDelEntrenador } from "@/lib/preparacion-carrera/guia-carrera";
import { enlaceDeLaGuiaSiEstaPublicada } from "@/lib/preparacion-carrera/guia-publica";
import { leerMapasDeLaFila } from "@/lib/preparacion-carrera/mapa/mapa-base-queries";
import { entregadaSinRevisar, versionVigente } from "@/lib/preparacion-carrera/motor/ciclo";
import { leerExpediente, leerVersion, type VersionEntera } from "@/lib/preparacion-carrera/motor/queries";
import { estructuraDe } from "@/lib/preparacion-carrera/motor/servidor";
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
 * PDF del script), en móvil o A4 (`imprimir-la-guia.tsx`). Si está publicada
 * (la 56, `generar.ts --publicar`), con «Copiar enlace público».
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
    // (56) El enlace público, solo si la guía está de verdad en el bucket: el botón no copia un 404.
    const formulario = await leerFormularioDelEntrenador(supabase, x.expediente.coach_id);
    const enlacePublico = await enlaceDeLaGuiaSiEstaPublicada({
      nexo: process.env.NEXT_PUBLIC_ATHLETE_APP_URL,
      supabase: process.env.NEXT_PUBLIC_SUPABASE_URL,
      entrenador: formulario?.slug,
      clave: carrera.clave,
    });
    return (
      <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 py-4 sm:px-6">
        <ImprimirLaGuia informeId={id} n={vigente.n} entregado={entregado} enlacePublico={enlacePublico} />
      </div>
    );
  }

  const d = x.destinatario;
  // Los mapas del recorrido (MAPA-RECORRIDO.md), los mismos que Nexo; el viento a SU paso va en su plan de ritmo (`cifras.plan.ritmo_por_tramos`).
  const mapas = await leerMapasDeLaFila(supabase, { entradas: final.entradas, cifras: final.cifras });
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 py-4 sm:px-6">
      <ImprimirElInforme
        informeId={id}
        n={vigente.n}
        entregado={entregado}
        datos={datosDelInformePersonal(
          { entradas: { ...final.entradas, carrera }, cifras: final.cifras, secciones: final.secciones, n: vigente.n },
          {
            fecha: version.aprobada_at?.slice(0, 10) ?? null,
            // (52) La entregó el sistema al recibir: sin su firma; en su sitio, la línea de `lineaDeLaAutoria` (4-dic).
            sinRevisar: entregadaSinRevisar(vigente),
            hoy: version.aprobada_at?.slice(0, 10) ?? todayIso(),
            para: d.tipo === "atleta" || d.tipo === "externo" ? d.nombre : null,
            entrenador: nombreVisibleDelEntrenador((await getCurrentProfile())?.display_name, user.email),
            atribucionDelTiempo: ATRIBUCION_OPEN_METEO,
            mapas,
            // El externo (sin cuenta) lleva en la portada su aviso de privacidad, con el código corto del informe.
            informeId: id,
            esExterno: d.tipo === "externo",
            politicaPrivacidadUrl: politicaPrivacidadUrl(),
          },
        )}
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
