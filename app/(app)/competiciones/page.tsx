import Link from "next/link";

import { Bandeja } from "@/components/competiciones/bandeja";
import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { GRUPO } from "@/components/competiciones/etiquetas";
import { Button } from "@/components/ui/button";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { requireCoachPage } from "@/lib/auth";
import { todayIso } from "@/lib/periodization/utils";
import { cuentasPorGrupo, filasDelGrupo, leerBandeja, type GrupoDeLaBandeja } from "@/lib/preparacion-carrera/motor/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones` — LA BANDEJA de «Preparar carrera» (MOTOR-UNICO.md §5.1 y
 * §10): peticiones, borradores, D-7 por revisar, aprobados y entregados de
 * sus atletas, externos y guías, por pestañas (`?vista=`) y ordenados por
 * días a la carrera. Sin la migración del motor, una línea y nada más.
 */
const GRUPOS: GrupoDeLaBandeja[] = ["por_revisar", "solicitados", "aprobados", "entregados", "guias", "todo"];

export default async function CompeticionesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCoachPage();
  const raw = await searchParams;
  const pedida = Array.isArray(raw.vista) ? raw.vista[0] : raw.vista;
  const hoy = todayIso();
  const r = await leerBandeja(await createClient(), hoy);
  const filas = r.ok ? r.datos : [];
  const cuentas = cuentasPorGrupo(filas);
  const grupo: GrupoDeLaBandeja = GRUPOS.includes(pedida as GrupoDeLaBandeja)
    ? (pedida as GrupoDeLaBandeja)
    : cuentas.por_revisar > 0
      ? "por_revisar"
      : cuentas.solicitados > 0
        ? "solicitados"
        : "todo";

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 sm:px-6">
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
          <ConmutadorDeEnlaces
            etiqueta="Bandeja"
            className="max-w-full overflow-x-auto"
            opciones={GRUPOS.map((g) => ({
              clave: g,
              etiqueta: g === "todo" ? GRUPO[g] : `${GRUPO[g]} ${cuentas[g]}`,
              href: `/competiciones?vista=${g}`,
              actual: g === grupo,
            }))}
          />
          <Bandeja key={grupo} filas={filasDelGrupo(filas, grupo)} grupo={grupo} hoy={hoy} />
        </div>
      )}
    </div>
  );
}
