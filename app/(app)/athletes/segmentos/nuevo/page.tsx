import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bike, Footprints } from "lucide-react";

import { esIdConTraza } from "@/lib/actividades/fusion";
import { requireCoachPage } from "@/lib/auth";
import { leerOrigenParaCrear, leerSalidasParaCrear } from "@/lib/segmentos/del-entrenador-queries";
import { diaEnMadrid, fechaDeTabla, kmSolos } from "@/lib/segmentos/resumen";
import { CrearSegmento } from "@/components/segmentos/crear-segmento";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { cn } from "@/lib/utils";

export const metadata = { title: "Crear segmento" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TH = "px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-2.5 py-1.5 font-mono text-[13px] tabular-nums whitespace-nowrap";
const FICHA = "foco inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm";
const ICONO = { bici: Bike, carrera: Footprints } as const;
const DEPORTE = { bici: "Bici", carrera: "Carrera" } as const;

type Crudo = Record<string, string | string[] | undefined>;
const uno = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/**
 * `/athletes/segmentos/nuevo` — CREAR UN SEGMENTO TUYO, en dos pasos:
 *
 *   1. sin actividad: las últimas salidas con recorrido de tus atletas (de
 *      todos, o de uno con `?atleta=`; las de intervals.icu y las de
 *      TrainingPeaks, cada salida una vez), para elegir de cuál se corta;
 *   2. con `?atleta=…&actividad=…`: los dos tiradores sobre su perfil
 *      (`CrearSegmento`). `&subida=n` la abre con la subida n.ª de esa salida
 *      ya marcada (desde «Subidas» del detalle de la actividad).
 *
 * En la URL solo van ids y ese número: ni coordenadas ni distancias.
 */
export default async function NuevoSegmentoPage({ searchParams }: { searchParams: Promise<Crudo> }) {
  await requireCoachPage();
  const raw = await searchParams;
  const atleta = uno(raw.atleta);
  const actividad = uno(raw.actividad);
  if (atleta !== undefined && !UUID.test(atleta)) notFound();
  if (actividad !== undefined && (!atleta || !esIdConTraza(actividad))) notFound();
  const subida = Number(uno(raw.subida));

  if (atleta && actividad) {
    const lectura = await leerOrigenParaCrear(atleta, actividad);
    if (lectura.estado === "ok" && !lectura.datos) notFound();
    const origen = lectura.estado === "ok" ? lectura.datos : null;
    return (
      <Marco
        volver={{ href: `/athletes/segmentos/nuevo?atleta=${atleta}`, texto: "Salidas" }}
        titulo="Crear segmento"
        detalle={origen ? `${origen.atleta} · ${origen.nombre} · ${fechaDeTabla(`${origen.dia}T12:00:00Z`)}` : undefined}
      >
        {origen ? (
          <CrearSegmento origen={origen} subidaInicial={Number.isInteger(subida) && subida >= 1 ? subida : undefined} />
        ) : (
          <Aviso>{lectura.estado === "sin-tabla" ? "Aún no se pueden guardar segmentos." : "No se ha podido leer esa actividad. Recarga la página para reintentar."}</Aviso>
        )}
      </Marco>
    );
  }

  // Todas las salidas (para las fichas de atleta) y, de ellas, las del elegido.
  // De UN atleta se leen las suyas aparte: entre las últimas de todos puede no haber ninguna.
  const [lectura, delAtleta] = await Promise.all([leerSalidasParaCrear(), atleta ? leerSalidasParaCrear(atleta) : null]);
  const anoActual = Number(diaEnMadrid(new Date().toISOString()).slice(0, 4));
  const todas = lectura.estado === "ok" ? lectura.datos : [];
  const atletas = [...new Map(todas.map((s) => [s.athleteId, s.atleta])).entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  const salidas = delAtleta ? (delAtleta.estado === "ok" ? delAtleta.datos : []) : todas;
  const fallo = lectura.estado !== "ok" ? lectura.estado : delAtleta && delAtleta.estado !== "ok" ? delAtleta.estado : null;

  return (
    <Marco volver={{ href: "/athletes/segmentos", texto: "Segmentos" }} titulo="Crear segmento">
      {fallo ? (
        <Aviso>{fallo === "sin-tabla" ? "Aún no se pueden guardar segmentos." : "No se han podido leer las salidas de tus atletas. Recarga la página para reintentar."}</Aviso>
      ) : (
        <>
          {atletas.length > 1 && (
            <nav className="flex flex-wrap gap-1.5" aria-label="Filtrar por atleta">
              <Link href="/athletes/segmentos/nuevo" aria-current={!atleta ? "page" : undefined} className={cn(FICHA, !atleta ? "border-foreground bg-foreground text-background" : "border-border bg-background")}>
                Todos
              </Link>
              {atletas.map(([id, nombre]) => (
                <Link
                  key={id}
                  href={`/athletes/segmentos/nuevo?atleta=${id}`}
                  aria-current={atleta === id ? "page" : undefined}
                  className={cn(FICHA, atleta === id ? "border-foreground bg-foreground text-background" : "border-border bg-background")}
                >
                  {nombre}
                </Link>
              ))}
            </nav>
          )}
          {salidas.length === 0 ? (
            <Aviso>{atleta ? "Este atleta no tiene salidas de bici o carrera con recorrido guardado." : "Ninguno de tus atletas tiene salidas de bici o carrera con recorrido guardado."}</Aviso>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border bg-card">
              <table className="w-full border-collapse" aria-label="Salidas con recorrido">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={cn(TH, "text-left")}>Salida</th>
                    <th scope="col" className={cn(TH, "text-left")}>Atleta</th>
                    <th scope="col" className={cn(TH, "text-left")}>Deporte</th>
                    <th scope="col" className={cn(TH, "text-right")}>Fecha</th>
                    <th scope="col" className={cn(TH, "text-right")}>km</th>
                  </tr>
                </thead>
                <tbody>
                  {salidas.map((s) => {
                    const Icono = ICONO[s.deporte];
                    return (
                      <tr key={s.id} className="border-b border-border/60 last:border-0">
                        <td className="p-0 text-sm font-medium">
                          <Link
                            href={`/athletes/segmentos/nuevo?atleta=${s.athleteId}&actividad=${encodeURIComponent(s.id)}`}
                            className="foco flex min-h-9 items-center px-2.5 underline-offset-4 hover:underline pointer-coarse:min-h-11"
                          >
                            {s.nombre}
                          </Link>
                        </td>
                        <td className="px-2.5 py-1.5 text-sm whitespace-nowrap">{s.atleta}</td>
                        <td className="px-2.5 py-1.5 text-xs whitespace-nowrap text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Icono className="size-3.5" aria-hidden />
                            {DEPORTE[s.deporte]}
                          </span>
                        </td>
                        <td className={cn(TD, "text-right")}>{fechaDeTabla(`${s.dia}T12:00:00Z`, anoActual)}</td>
                        <td className={cn(TD, "text-right")}>{s.distanciaM ? kmSolos(s.distanciaM) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Marco>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-border px-3 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

function Marco({ volver, titulo, detalle, children }: { volver: { href: string; texto: string }; titulo: string; detalle?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          render={<Link href={volver.href} />}
          aria-label={`Volver a ${volver.texto.toLowerCase()}`}
          title={`Volver a ${volver.texto.toLowerCase()}`}
          className={`-ml-1.5 shrink-0 ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
        >
          <ArrowLeft aria-hidden="true" />
          <TouchLabel>{volver.texto}</TouchLabel>
        </Button>
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-2xl leading-tight font-bold tracking-[-0.02em] text-foreground">{titulo}</h1>
          {detalle && <p className="truncate text-sm text-muted-foreground">{detalle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
