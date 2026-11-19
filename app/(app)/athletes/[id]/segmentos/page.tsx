import Link from "next/link";
import { Bike, Footprints } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { leerSegmentosDelAtleta } from "@/lib/segmentos/del-entrenador-queries";
import { diaEnMadrid, entero, fechaDeTabla, kmSolos, marcaDelPaso, masQueElMejor, pendienteSola, reloj, type PasoBreve } from "@/lib/segmentos/resumen";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TH = "px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-2.5 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const R = "text-right";
const ICONO = { bici: Bike, carrera: Footprints } as const;
const DEPORTE = { bici: "Bici", carrera: "Carrera" } as const;

function Tiempo({ paso }: { paso: PasoBreve | null }) {
  if (!paso) return <>—</>;
  const marca = marcaDelPaso(paso);
  return (
    <>
      {reloj(paso.duracionS)}
      {marca && (
        <span className="ml-1 text-muted-foreground" title={marca.texto}>
          <span aria-hidden>{marca.signo}</span>
          <span className="sr-only"> ({marca.texto})</span>
        </span>
      )}
    </>
  );
}

/**
 * `/athletes/[id]/segmentos` — la pestaña Segmentos de la ficha (la cabecera
 * y las pestañas son de `../layout.tsx`): los segmentos por los que ha pasado
 * ESTE atleta — los SUYOS (los creó él en su app: los ves, no los cambias) y
 * los TUYOS en los que tiene algún tiempo —, cada uno con sus veces, su mejor
 * tiempo, el último y lo que los separa. La fila abre la ficha del segmento,
 * filtrada por él.
 *
 * SOLO LEE: nada se mide al abrir esta pestaña.
 */
export default async function SegmentosDelAtletaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  const lectura = await leerSegmentosDelAtleta(id);
  const anoActual = Number(diaEnMadrid(new Date().toISOString()).slice(0, 4));
  const segmentos = lectura.estado === "ok" ? lectura.datos : [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Segmentos{segmentos.length > 0 ? ` · ${segmentos.length}` : ""}</CardTitle>
        <Link href="/athletes/segmentos" className="foco inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium underline-offset-4 hover:underline">
          Tus segmentos
        </Link>
      </CardHeader>
      <CardContent>
        {lectura.estado !== "ok" ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {lectura.estado === "sin-tabla" ? "Aún no se pueden guardar segmentos." : "No se han podido leer sus segmentos. Recarga la página para reintentar."}
          </p>
        ) : segmentos.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Aún no ha pasado por ningún segmento.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse" aria-label="Segmentos de este atleta">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(TH, "text-left")}>Segmento</th>
                  <th scope="col" className={cn(TH, "text-left")}>De</th>
                  <th scope="col" className={cn(TH, "text-left")}>Deporte</th>
                  <th scope="col" className={cn(TH, R)}>km</th>
                  <th scope="col" className={cn(TH, R)}>%</th>
                  <th scope="col" className={cn(TH, R)}>m+</th>
                  <th scope="col" className={cn(TH, R)}>Veces</th>
                  <th scope="col" className={cn(TH, R)}>Mejor</th>
                  <th scope="col" className={cn(TH, R)}>Último</th>
                  <th scope="col" className={cn(TH, R)}>Fecha</th>
                  <th scope="col" className={cn(TH, R)}>Δ</th>
                </tr>
              </thead>
              <tbody>
                {segmentos.map((s) => {
                  const Icono = ICONO[s.deporte];
                  const { mejor, ultimo, deltaS, veces } = s.resumen;
                  const esElMejor = !!mejor && !!ultimo && mejor.inicioAt === ultimo.inicioAt && mejor.actividadId === ultimo.actividadId;
                  return (
                    <tr key={s.id} className={cn("border-b border-border/60 last:border-0", s.archivadoAt && "text-muted-foreground")}>
                      <td className="p-0 text-sm font-medium">
                        <Link href={`/athletes/segmentos/${s.id}?atleta=${id}`} className="foco flex min-h-9 items-center gap-2 px-2.5 underline-offset-4 hover:underline pointer-coarse:min-h-11">
                          {s.nombre}
                          {s.archivadoAt && <span className="text-xs font-normal">· Archivado</span>}
                        </Link>
                      </td>
                      <td className="px-2.5 py-1.5 text-xs whitespace-nowrap text-muted-foreground">{s.delEntrenador ? "Tuyo" : "Suyo"}</td>
                      <td className="px-2.5 py-1.5 text-xs whitespace-nowrap text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Icono className="size-3.5" aria-hidden />
                          {DEPORTE[s.deporte]}
                        </span>
                      </td>
                      <td className={cn(TD, R)}>{kmSolos(s.largoM)}</td>
                      <td className={cn(TD, R)}>{pendienteSola(s.pendientePct)}</td>
                      <td className={cn(TD, R)}>{s.subidaM > 0 ? entero(s.subidaM) : "—"}</td>
                      <td className={cn(TD, R)}>{veces}</td>
                      <td className={cn(TD, R, "font-semibold")}>
                        <Tiempo paso={mejor} />
                      </td>
                      <td className={cn(TD, R)}>
                        <Tiempo paso={ultimo} />
                      </td>
                      <td className={cn(TD, R)}>{ultimo ? fechaDeTabla(ultimo.inicioAt, anoActual) : "—"}</td>
                      <td className={cn(TD, R, (esElMejor || !deltaS) && "text-muted-foreground")}>{masQueElMejor(esElMejor ? 0 : deltaS)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
