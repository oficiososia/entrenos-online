import Link from "next/link";
import { notFound } from "next/navigation";

import { AccionesDelPdf } from "@/components/competiciones/acciones-del-pdf";
import { ImprimirLaGuia } from "@/components/competiciones/imprimir-la-guia";
import { ID_DE_LA_HOJA, InformeA4 } from "@/components/competiciones/informe-a4";
import { requireCoachPage } from "@/lib/auth";
import { esUuid } from "@/lib/grupo-chat/validar";
import { versionVigente } from "@/lib/preparacion-carrera/motor/ciclo";
import { leerExpediente, leerVersion, type VersionEntera } from "@/lib/preparacion-carrera/motor/queries";
import { estructuraDe } from "@/lib/preparacion-carrera/motor/servidor";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/[id]/imprimir` — LA VERSIÓN APROBADA EN A4, para guardarla
 * en PDF y entregarla (MOTOR-UNICO.md §5.4, canal `pdf`; el de la fase 3 para
 * el externo, D4). Pinta `versiones.final` (lo que verá la persona) con
 * `components/competiciones/informe-a4.tsx`; «Entregado por PDF» apunta la
 * entrega. Al imprimir solo sale la hoja (el resto de la app se oculta). La
 * RLS deja solo los suyos: uno ajeno, 404.
 *
 * UNA GUÍA no es un informe en A4: se imprime y se entrega con su pintor
 * (`GuiaCarrera`, el mismo HTML que la vista previa de la revisión y que el
 * PDF del script), en móvil o A4 (`imprimir-la-guia.tsx`).
 */

/** Al imprimir, solo la hoja: fuera el menú, la cabecera y las acciones; A4 con su margen. */
const ESTILO_DE_IMPRESION = `
@page { size: A4; margin: 14mm; }
@media print {
  body *:not(:has(#${ID_DE_LA_HOJA})):not(#${ID_DE_LA_HOJA}):not(#${ID_DE_LA_HOJA} *) { display: none !important; }
  body :has(#${ID_DE_LA_HOJA}) { display: block !important; margin: 0 !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; background: none !important; max-width: none !important; width: auto !important; height: auto !important; min-height: 0 !important; overflow: visible !important; position: static !important; }
  body { background: #fff !important; }
  .no-imprimir { display: none !important; }
}`;

export default async function ImprimirPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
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

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-4 px-4 py-4 sm:px-6">
      <style>{ESTILO_DE_IMPRESION}</style>
      <AccionesDelPdf informeId={id} n={vigente.n} entregado={entregado} />
      <p className="no-imprimir text-sm text-muted-foreground">
        {x.destinatario.nombre} · v{vigente.n}
      </p>
      <InformeA4
        datos={{
          carrera,
          cifras: final.cifras,
          secciones: final.secciones,
          respuestas: final.entradas.respuestas ?? {},
          version: vigente.n,
          fecha: version.aprobada_at?.slice(0, 10) ?? null,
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
