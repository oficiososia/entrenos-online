import Link from "next/link";
import { Bike, Footprints, Plus } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { leerSegmentosDelEntrenador } from "@/lib/segmentos/del-entrenador-queries";
import { diaEnMadrid, entero, fechaDeTabla, kmSolos, pendienteSola } from "@/lib/segmentos/resumen";
import { LIMITES_DE_SEGMENTO } from "@/lib/segmentos/segmento";
import { cn } from "@/lib/utils";
import { CabeceraDeMarca, VolverDeCabecera, claseBotonClaro } from "@/components/layout/cabecera-de-marca";

export const metadata = { title: "Segmentos" };

const TH = "px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-2.5 py-1.5 font-titulo text-[15px] font-semibold tabular-nums whitespace-nowrap";
const R = "text-right";
const ICONO = { bici: Bike, carrera: Footprints } as const;
const DEPORTE = { bici: "Bici", carrera: "Carrera" } as const;
/** El chip de cada deporte en su tinte con su tinta (AA). */
const CHIP = {
  bici: "bg-discipline-ciclismo/12 text-discipline-ciclismo-ink",
  carrera: "bg-discipline-carrera/12 text-discipline-carrera-ink",
} as const;

/**
 * `/athletes/segmentos` — TUS SEGMENTOS (paso 3 de
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md`, §9.8): trozos fijos de terreno que
 * cortas de la salida de uno de tus atletas y que desde entonces miden a
 * TODOS ellos cada vez que pasan. Cuelga de Atletas (como los grupos): es
 * trabajo con las mismas personas, no una sección aparte del lateral.
 *
 * Una tabla: cada segmento con sus medidas, cuántos atletas lo han recorrido,
 * cuántas veces y cuándo la última. La fila abre su ficha, con los tiempos de
 * todos. Los archivados (ya no se miden), al final y apagados.
 *
 * SOLO SE LEE: los tiempos se miden al llegar cada actividad y al crear un
 * segmento, nunca al abrir esta pantalla.
 */
export default async function SegmentosDelEntrenadorPage() {
  const coach = await requireCoachPage();
  const lectura = await leerSegmentosDelEntrenador(coach.id);
  const anoActual = Number(diaEnMadrid(new Date().toISOString()).slice(0, 4));
  const segmentos = lectura.estado === "ok" ? lectura.datos : [];
  const puedeCrear = lectura.estado === "ok" && segmentos.length < LIMITES_DE_SEGMENTO.porEntrenador;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-6 sm:px-6">
      <CabeceraDeMarca
        comoH1
        compacta
        titulo="Segmentos"
        antes={<VolverDeCabecera href="/athletes">Atletas</VolverDeCabecera>}
        cifras={
          lectura.estado === "ok" ? (
            <span className="text-sm text-white">
              <b className="font-titulo text-[22px] font-bold">{segmentos.length}</b> de {LIMITES_DE_SEGMENTO.porEntrenador}
            </span>
          ) : undefined
        }
        acciones={
          puedeCrear ? (
            <Link href="/athletes/segmentos/nuevo" className={claseBotonClaro}>
              <Plus className="size-[18px]" aria-hidden="true" />
              Crear segmento
            </Link>
          ) : undefined
        }
      />

      {lectura.estado !== "ok" ? (
        <p role="alert" className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground">
          {lectura.estado === "sin-tabla" ? "Aún no se pueden guardar segmentos." : "No se han podido leer tus segmentos. Recarga la página para reintentar."}
        </p>
      ) : segmentos.length === 0 ? (
        <p className="rounded-xl bg-card px-3 py-6 text-center text-sm text-muted-foreground shadow-tarjeta">Aún no tienes segmentos.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-card shadow-tarjeta">
          <table className="w-full border-collapse" aria-label="Tus segmentos">
            <thead className="bg-secondary/60">
              <tr className="border-b border-border">
                <th scope="col" className={cn(TH, "text-left")}>Segmento</th>
                <th scope="col" className={cn(TH, "text-left")}>Deporte</th>
                <th scope="col" className={cn(TH, R)}>km</th>
                <th scope="col" className={cn(TH, R)}>%</th>
                <th scope="col" className={cn(TH, R)}>m+</th>
                <th scope="col" className={cn(TH, R)}>Atletas</th>
                <th scope="col" className={cn(TH, R)}>Veces</th>
                <th scope="col" className={cn(TH, R)}>Último</th>
              </tr>
            </thead>
            <tbody>
              {segmentos.map((s) => {
                const Icono = ICONO[s.deporte];
                return (
                  <tr key={s.id} className={cn("border-b border-border/60 last:border-0", s.archivadoAt && "text-muted-foreground")}>
                    <td className="p-0 text-sm font-medium">
                      <Link href={`/athletes/segmentos/${s.id}`} className="foco flex min-h-9 items-center gap-2 px-2.5 underline-offset-4 hover:underline pointer-coarse:min-h-11">
                        {s.nombre}
                        {s.archivadoAt && <span className="inline-flex h-5 items-center rounded-full bg-secondary px-2 text-xs font-medium text-muted-foreground">Archivado</span>}
                      </Link>
                    </td>
                    <td className="px-2.5 py-1.5 text-xs whitespace-nowrap">
                      <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2 font-semibold", CHIP[s.deporte])}>
                        <Icono className="size-3.5" aria-hidden />
                        {DEPORTE[s.deporte]}
                      </span>
                    </td>
                    <td className={cn(TD, R)}>{kmSolos(s.largoM)}</td>
                    <td className={cn(TD, R)}>{pendienteSola(s.pendientePct)}</td>
                    <td className={cn(TD, R)}>{s.subidaM > 0 ? entero(s.subidaM) : "—"}</td>
                    <td className={cn(TD, R)}>{s.resumen.atletas}</td>
                    <td className={cn(TD, R)}>{s.resumen.veces}</td>
                    <td className={cn(TD, R)}>{s.resumen.ultimoAt ? fechaDeTabla(s.resumen.ultimoAt, anoActual) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
