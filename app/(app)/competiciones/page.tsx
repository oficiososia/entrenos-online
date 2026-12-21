import Link from "next/link";

import { Bandeja } from "@/components/competiciones/bandeja";
import { EntregaAlRecibirDelEntrenador } from "@/components/competiciones/entrega-al-recibir";
import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { GRUPO } from "@/components/competiciones/etiquetas";
import { Button } from "@/components/ui/button";
import { PrevisionesPendientes } from "@/components/competiciones/previsiones-pendientes";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { requireCoachPage } from "@/lib/auth";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { leerFormularioDelEntrenador } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import { todayIso } from "@/lib/periodization/utils";
import { leerProgramadas } from "@/lib/preparacion-carrera/motor/programadas";
import { leerBandeja } from "@/lib/preparacion-carrera/motor/queries";
import { conLasProgramadas, cuentasPorGrupo, type GrupoDeLaBandeja } from "@/lib/preparacion-carrera/motor/bandeja";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones` — LA BANDEJA de «Preparar carrera» (MOTOR-UNICO.md §5.1 y
 * §10): peticiones, borradores, D-7 por revisar, aprobados y entregados de
 * sus atletas, externos y guías, por pestañas (`?vista=`) y ordenados por
 * días a la carrera. Sin la migración del motor, una línea y nada más.
 */
const GRUPOS: GrupoDeLaBandeja[] = ["por_revisar", "solicitados", "aprobados", "entregados", "guias", "todo"];

/** Las acciones que generan una versión la rellenan con `after` (actions.ts): viven lo que esto (Vercel, 300 s). */
export const maxDuration = 300;

export default async function CompeticionesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCoachPage();
  const raw = await searchParams;
  const pedida = Array.isArray(raw.vista) ? raw.vista[0] : raw.vista;
  const hoy = todayIso();
  const supabase = await createClient();
  // (55) Primero, al día: lo que ya estaba en hora se entrega (la base) y lo que sigue programado trae su hora.
  const programadas = await leerProgramadas(supabase);
  // (52) Su enlace público y «Generar y entregar al recibir»: sin formulario (o sin la 52 en la base), no sale.
  const [r, formulario] = await Promise.all([leerBandeja(supabase, hoy), leerFormularioDelEntrenador(supabase, user.id)]);
  const filas = r.ok ? conLasProgramadas(r.datos, programadas) : [];
  const cuentas = cuentasPorGrupo(filas);
  const grupo: GrupoDeLaBandeja = GRUPOS.includes(pedida as GrupoDeLaBandeja)
    ? (pedida as GrupoDeLaBandeja)
    : cuentas.por_revisar > 0
      ? "por_revisar"
      : cuentas.solicitados > 0
        ? "solicitados"
        : "todo";

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-4 sm:px-6">
      <CabeceraDeCompeticiones
        actual="bandeja"
        acciones={
          <>
            <Button size="lg" className="pointer-coarse:min-h-11" render={<Link href="/competiciones/nuevo?para=atleta" />}>
              + Atleta
            </Button>
            <Button variant="outline" size="lg" className="pointer-coarse:min-h-11" render={<Link href="/competiciones/nuevo?para=externo" />}>
              + Externo
            </Button>
            <Button variant="outline" size="lg" className="pointer-coarse:min-h-11" render={<Link href="/competiciones/nuevo?para=guia" />}>
              + Guía
            </Button>
          </>
        }
      />
      {!r.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {r.sinActivar ? "Falta activar el motor en la base." : "No se pudo leer la bandeja."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {formulario?.alRecibir ? (
            <EntregaAlRecibirDelEntrenador
              enlace={`${athleteAppUrl().replace(/^https?:\/\//, "")}/preparar/${formulario.slug}/…`}
              encendido={formulario.encendido}
              inicial={formulario.alRecibir}
            />
          ) : null}
          <PrevisionesPendientes filas={filas} hoy={hoy} />
          <Bandeja
            key={grupo}
            filas={filas}
            grupo={grupo}
            hoy={hoy}
            pestanas={
              <ConmutadorDeEnlaces
                etiqueta="Bandeja"
                className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                opciones={GRUPOS.map((g) => ({
                  clave: g,
                  etiqueta: `${GRUPO[g]} ${cuentas[g]}`,
                  href: `/competiciones?vista=${g}`,
                  actual: g === grupo,
                }))}
              />
            }
          />
        </div>
      )}
    </div>
  );
}
