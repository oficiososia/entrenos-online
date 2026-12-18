"use client";

/**
 * alternativas-del-hueco.tsx — «Alternativas» de un nado en el modal del hueco
 * del plan del grupo: otras sesiones de la MISMA función (zona y volumen de la
 * principal), primero de su biblioteca y luego de las formas de swim-pro, con
 * lo nadado ese día en las semanas de antes detrás; la elegida, con lo que le
 * toca a cada atleta a su nivel. «Otra con swim-pro» llama a la IA (de pago:
 * enseña lo que costó). «Poner esta» la pone en el hueco, con «Deshacer».
 * La lógica: `lib/grupos/alternativas-del-hueco*.ts`. Lo monta `modal-del-hueco.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Shuffle, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { representativeLevelN } from "@/lib/periodization/clone-level-adaptation";
import type { Alternativa } from "@/lib/grupos/alternativas-del-hueco";
import type { AlternativasDelHueco as Datos } from "@/lib/grupos/alternativas-del-hueco-queries";
import {
  alternativasDelHuecoAction,
  deshacerAlternativaAction,
  elegirAlternativaAction,
  proponerConSwimProAction,
} from "@/app/(app)/athletes/grupos/alternativas-actions";

const ROTULO = "text-xs font-medium text-muted-foreground";

/** Su texto, con las palabras que no son de su glosario marcadas (no se saben medir). */
function ConSusPalabrasFuera({ texto, fuera }: { texto: string; fuera?: string[] }) {
  if (!fuera || fuera.length === 0) return <>{texto}</>;
  const marcadas = new Set(fuera);
  return (
    <>
      {texto.split(/([A-Za-zÁÉÍÓÚÑáéíóúñ]+)/).map((t, i) =>
        marcadas.has(t) ? (
          <span key={i} data-fuera-de-glosario className="text-amber-700 underline decoration-dotted dark:text-amber-300">
            {t}
          </span>
        ) : (
          t
        ),
      )}
    </>
  );
}

const ORIGEN: Record<Alternativa["origen"], string> = { biblioteca: "Biblioteca", forma: "Forma", "swim-pro": "swim-pro", repertorio: "TP" };

function dolares(x: number | null | undefined): string {
  return x == null ? "—" : `${x.toFixed(3)} $`;
}

export function AlternativasDelHueco({
  grupoId,
  huecoId,
  disciplina = "natacion",
  onPuesta,
}: {
  grupoId: string;
  huecoId: string;
  /** En carrera y bici, las formas de su repertorio de TP (sin swim-pro). */
  disciplina?: string;
  onPuesta: () => void;
}) {
  const esNado = disciplina === "natacion";
  const router = useRouter();
  const [datos, setDatos] = React.useState<Datos | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cargando, startCargar] = React.useTransition();
  const [pidiendo, startPedir] = React.useTransition();
  const [poniendo, startPoner] = React.useTransition();
  const [elegida, setElegida] = React.useState<string | null>(null);
  const [coste, setCoste] = React.useState(0);

  function abrir() {
    startCargar(async () => {
      const r = await alternativasDelHuecoAction(grupoId, huecoId);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setError(null);
      setDatos(r.data);
      setElegida(r.data.alternativas[0]?.clave ?? null);
    });
  }

  function otraConSwimPro() {
    if (!datos) return;
    startPedir(async () => {
      const r = await proponerConSwimProAction(
        grupoId,
        huecoId,
        datos.alternativas.map((a) => a.texto),
      );
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setCoste((c) => c + (r.data.costeUsd ?? 0));
      setDatos((d) => (d ? { ...d, alternativas: [...d.alternativas, r.data] } : d));
      setElegida(r.data.clave);
    });
  }

  function poner(a: Alternativa) {
    startPoner(async () => {
      const r = await elegirAlternativaAction(grupoId, huecoId, {
        origen: a.origen,
        workoutId: a.workoutId,
        texto: a.texto,
        niveles: a.niveles,
        decisionId: a.decisionId ?? null,
        ...(a.origen === "repertorio" ? { duracionS: a.duracionS ?? null, distanciaM: a.distanciaM ?? null } : {}),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const deshacer = { ...r.data, decisionId: a.decisionId ?? null };
      toast.success("Alternativa puesta", {
        description: "Pendiente de aplicar",
        action: {
          label: "Deshacer",
          onClick: () => {
            void deshacerAlternativaAction(grupoId, deshacer).then((d) => {
              if (!d.ok) toast.error(d.error);
              router.refresh();
            });
          },
        },
      });
      router.refresh();
      onPuesta();
    });
  }

  if (!datos) {
    return (
      <div className="flex flex-col gap-1">
        <Button type="button" variant="outline" className="min-h-11 w-fit" disabled={cargando} onClick={abrir} data-ayuda="hueco-alternativas">
          {cargando ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Shuffle aria-hidden="true" />}
          Alternativas
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  const alt = datos.alternativas.find((a) => a.clave === elegida) ?? null;
  const textoDeNivel = (n: number) => alt?.niveles.find((x) => x.nivel === n)?.texto ?? null;

  return (
    <section aria-label="Alternativas" data-testid="alternativas-del-hueco" data-ayuda="hueco-alternativas" className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={ROTULO}>Alternativas</span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {datos.funcion.zona}
          {datos.funcion.metros ? ` · ${Math.round(datos.funcion.metros)} m` : ""} · N{datos.nivel}
        </span>
        {esNado ? (
          <Button type="button" variant="outline" className="ml-auto min-h-11" disabled={pidiendo} onClick={otraConSwimPro}>
            {pidiendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
            Otra con swim-pro
          </Button>
        ) : null}
        {coste > 0 ? <span className="font-mono text-xs tabular-nums text-muted-foreground">{dolares(coste)}</span> : null}
      </div>

      {datos.alternativas.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {esNado ? "Nada de la misma función en tu biblioteca ni en las formas." : "Nada de la misma función en lo que has planificado en TP."}
        </p>
      ) : (
        <Table className="table-fixed text-xs" data-testid="lista-de-alternativas">
          <TableHeader>
            <TableRow>
              <TableHead className="h-8 w-[5.5rem] px-2">Origen</TableHead>
              <TableHead className="h-8 px-2">Principal</TableHead>
              <TableHead className="h-8 w-16 px-2 text-right">{esNado ? "m" : "Dur."}</TableHead>
              <TableHead className="h-8 w-20 px-2 text-right">Usada</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {datos.alternativas.map((a) => (
              <TableRow
                key={a.clave}
                role="radio"
                aria-checked={a.clave === elegida}
                tabIndex={0}
                data-alternativa={a.clave}
                className={cn("h-11 cursor-pointer", a.clave === elegida && "bg-primary/10")}
                onClick={() => setElegida(a.clave)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setElegida(a.clave)}
              >
                <TableCell className="px-2 py-1.5 align-top">{ORIGEN[a.origen]}</TableCell>
                <TableCell className="whitespace-pre-line break-words px-2 py-1.5 align-top font-mono">
                  <ConSusPalabrasFuera texto={a.texto} fuera={a.fueraDeGlosario} />
                </TableCell>
                <TableCell className="px-2 py-1.5 text-right align-top font-mono tabular-nums">
                  {esNado ? (a.metros ? Math.round(a.metros) : "—") : a.duracionS ? `${Math.round(a.duracionS / 60)}′` : "—"}
                </TableCell>
                <TableCell className={cn("px-2 py-1.5 text-right align-top font-mono tabular-nums", a.usadaHace != null && "text-amber-700 dark:text-amber-300")}>
                  {a.usadaHace != null ? `hace ${a.usadaHace} sem` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {alt ? (
        <>
          <Table className="table-fixed text-xs" data-testid="niveles-de-la-alternativa">
            <TableHeader>
              <TableRow>
                <TableHead className="h-8 w-[30%] px-2">Atleta</TableHead>
                <TableHead className="h-8 w-12 px-2 text-right">N</TableHead>
                <TableHead className="h-8 px-2">Sesión</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {datos.miembros.map((m) => {
                const declarado = m.niveles.natacion;
                const n = declarado ?? representativeLevelN(m.niveles);
                const t = textoDeNivel(n);
                return (
                  <TableRow key={m.athleteId}>
                    <TableCell className="whitespace-normal break-words px-2 py-1.5 align-top font-medium">{m.nombre}</TableCell>
                    <TableCell className="px-2 py-1.5 text-right align-top font-mono tabular-nums">{declarado != null ? `N${n}` : `≈N${n}`}</TableCell>
                    <TableCell className={cn("whitespace-pre-line break-words px-2 py-1.5 align-top font-mono", !t && "text-muted-foreground")}>
                      {t ?? (alt.origen === "repertorio" ? alt.texto : `${alt.texto} (N${datos.nivel})`)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Button type="button" className="min-h-11 w-fit" disabled={poniendo} onClick={() => poner(alt)}>
            {poniendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Poner esta
          </Button>
        </>
      ) : null}
    </section>
  );
}
