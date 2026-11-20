/**
 * LOS SEGMENTOS EN EL DETALLE DE UNA ACTIVIDAD de un atleta
 * (`/athletes/[id]/actividades/[actividadId]`): dos tablas densas, cada una
 * solo si tiene filas.
 *
 *   · «Segmentos»: por cuáles pasó esa salida — los SUYOS (del atleta: los
 *     ves, no los cambias) y los TUYOS —, con el tiempo, lo que le saca su
 *     mejor («Mejor» si lo es) y su puesto entre todas SUS veces. La fila abre
 *     la ficha del segmento, filtrada por él. Un paso con el GPS dudoso o con
 *     una parada lleva su marca y no tiene puesto.
 *   · «Subidas»: las cuestas de su perfil que aún no son un segmento, con su
 *     tiempo de ese día. «Crear segmento» abre la pantalla de crear con los
 *     dos tiradores ya puestos en esa subida. Con muchas, se ven las cinco
 *     que más suben y las demás van plegadas tras «Ver las N»
 *     (`subidasALaVista`, `FilasPlegadas`).
 *
 * Su gemelo en Nexo es
 * `entrenos-atleta/components/segmentos/segmentos-de-la-actividad.tsx` (las
 * mismas cuentas: `lib/segmentos/en-la-actividad.ts`, ESPEJO).
 *
 * SOLO PINTA: todo llega leído y calculado de `leerSegmentosDeLaActividad`
 * (los pasos ya estaban medidos; las subidas no se guardan).
 */
import Link from "next/link";

import type { SegmentosDeLaActividad as Datos } from "@/lib/segmentos/del-entrenador-queries";
import { subidasALaVista } from "@/lib/segmentos/en-la-actividad";
import { entero, kmSolos, largoCorto, marcaDelPaso, masQueElMejor, pendienteSola, reloj, ritmoDe } from "@/lib/segmentos/resumen";
import { cn } from "@/lib/utils";

import { FilasPlegadas } from "./filas-plegadas";

const TH = "px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-2.5 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const R = "text-right";
const ENLACE = "foco flex min-h-9 items-center px-2.5 underline-offset-4 hover:underline pointer-coarse:min-h-11";

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold text-foreground">{titulo}</h3>
      {children}
    </section>
  );
}

export function SegmentosDeLaActividad({ athleteId, actividadId, datos }: { athleteId: string; actividadId: string; datos: Datos }) {
  const { pasos, subidas, deporte } = datos;
  if (pasos !== null && pasos.length === 0 && subidas.length === 0) return null;
  const corriendo = deporte === "carrera";
  const pasosConVatios = !!pasos?.some((f) => f.paso.potenciaW != null);
  const subidasConVatios = subidas.some((s) => s.potenciaW != null);
  const aLaVista = subidasALaVista(subidas);
  // El n.º de cada subida entre TODAS las de la salida no se sabe aquí (las ya guardadas no llegan): viaja su posición en la lista entera.
  const crear = (n: number) => `/athletes/segmentos/nuevo?atleta=${athleteId}&actividad=${encodeURIComponent(actividadId)}&subida=${n}`;

  return (
    <div className="grid gap-6 xl:grid-cols-2" data-testid="segmentos-de-la-actividad">
      {pasos === null ? (
        <Seccion titulo="Segmentos">
          <p className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground">No se han podido leer sus segmentos.</p>
        </Seccion>
      ) : (
        pasos.length > 0 && (
          <Seccion titulo={`Segmentos · ${pasos.length}`}>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full border-collapse" aria-label="Segmentos de esta actividad">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={cn(TH, "text-left")}>Segmento</th>
                    <th scope="col" className={cn(TH, "text-left")}>De</th>
                    <th scope="col" className={cn(TH, R)}>Tiempo</th>
                    <th scope="col" className={cn(TH, R)}>Δ</th>
                    {corriendo && <th scope="col" className={cn(TH, R)}>/km</th>}
                    {pasosConVatios && <th scope="col" className={cn(TH, R)}>W</th>}
                    <th scope="col" className={cn(TH, R)}>N.º</th>
                  </tr>
                </thead>
                <tbody>
                  {pasos.map(({ paso, segmento, enEstaSalida, esElMejor, deltaS, puesto, de }) => {
                    const marca = marcaDelPaso(paso);
                    return (
                      <tr key={paso.id} className="border-b border-border/60 last:border-0">
                        <td className="p-0 text-sm font-medium">
                          <Link href={`/athletes/segmentos/${segmento.id}?atleta=${athleteId}`} className={ENLACE}>
                            <span>
                              {segmento.nombre}
                              {enEstaSalida > 1 && <span className="text-muted-foreground"> · {paso.indice}</span>}
                            </span>
                          </Link>
                        </td>
                        <td className="px-2.5 py-1.5 text-xs whitespace-nowrap text-muted-foreground">{segmento.delEntrenador ? "Tuyo" : "Suyo"}</td>
                        <td className={cn(TD, R, esElMejor && "font-semibold")}>
                          {reloj(paso.duracionS)}
                          {marca && (
                            <span className="ml-1 text-muted-foreground" title={marca.texto}>
                              <span aria-hidden>{marca.signo}</span>
                              <span className="sr-only"> ({marca.texto})</span>
                            </span>
                          )}
                        </td>
                        <td className={cn(TD, R, !esElMejor && "text-muted-foreground")}>{esElMejor ? "Mejor" : masQueElMejor(deltaS)}</td>
                        {corriendo && <td className={cn(TD, R)}>{ritmoDe(paso.velocidadMs)}</td>}
                        {pasosConVatios && <td className={cn(TD, R)}>{entero(paso.potenciaW)}</td>}
                        <td className={cn(TD, R, puesto == null && "text-muted-foreground")}>{puesto != null ? `${puesto} de ${de}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Seccion>
        )
      )}

      {subidas.length > 0 && (
        <Seccion titulo={`Subidas · ${subidas.length}`}>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse" aria-label="Subidas de esta actividad">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(TH, R)}>km</th>
                  <th scope="col" className={cn(TH, R)}>Largo</th>
                  <th scope="col" className={cn(TH, R)}>%</th>
                  <th scope="col" className={cn(TH, R)}>m+</th>
                  <th scope="col" className={cn(TH, R)}>Tiempo</th>
                  {corriendo && <th scope="col" className={cn(TH, R)}>/km</th>}
                  {subidasConVatios && <th scope="col" className={cn(TH, R)}>W</th>}
                  <th scope="col" className={TH}>
                    <span className="sr-only">Crear segmento</span>
                  </th>
                </tr>
              </thead>
              <FilasPlegadas
                columnas={6 + (corriendo ? 1 : 0) + (subidasConVatios ? 1 : 0)}
                filas={subidas.map((s, i) => ({
                  clave: s.desdeM,
                  aLaVista: aLaVista[i],
                  fila: (
                    <tr className="border-b border-border/60 last:border-0">
                      <td className={cn(TD, R)}>{kmSolos(s.desdeM)}</td>
                      <td className={cn(TD, R)}>{largoCorto(s.largoM)}</td>
                      <td className={cn(TD, R)}>{pendienteSola(s.pendientePct)}</td>
                      <td className={cn(TD, R)}>{entero(s.subidaM)}</td>
                      <td className={cn(TD, R)}>{s.duracionS != null ? reloj(s.duracionS) : "—"}</td>
                      {corriendo && <td className={cn(TD, R)}>{ritmoDe(s.velocidadMs)}</td>}
                      {subidasConVatios && <td className={cn(TD, R)}>{entero(s.potenciaW)}</td>}
                      <td className="p-0 text-right text-sm font-medium">
                        <Link href={crear(s.numero)} className={cn(ENLACE, "justify-end")} aria-label={`Crear un segmento con la subida del km ${kmSolos(s.desdeM)}`}>
                          Crear segmento
                        </Link>
                      </td>
                    </tr>
                  ),
                }))}
              />
            </table>
          </div>
        </Seccion>
      )}
    </div>
  );
}
