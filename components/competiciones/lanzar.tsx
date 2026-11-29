"use client";

/**
 * LANZAR un informe (MOTOR-UNICO.md §5.2): para un atleta suyo, para alguien
 * externo con una etiqueta (sin correo: se le entrega en PDF, D4) o una guía
 * genérica (solo la carrera). Las respuestas son las del formulario de Nexo,
 * en tramos y sin salud (`VALORES_DE_RESPUESTA`); la base y el servidor las
 * vuelven a validar. «Generar borrador» crea el expediente, genera la v1 y
 * abre la revisión. La monta `app/(app)/competiciones/nuevo/page.tsx`.
 */

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { lanzarAction } from "@/app/(app)/competiciones/actions";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OpcionDelCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";
import { VALORES_DE_RESPUESTA, type RespuestasDelFormulario } from "@/lib/preparacion-carrera/modelo";

export type ParaQuien = "atleta" | "externo" | "guia";

const SELECT = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-xs foco-campo";

export const ROTULOS_DE_RESPUESTA: Record<string, Record<string, string>> = {
  objetivo: { terminar: "Terminar", mejorar: "Mejorar", competir: "Competir" },
  experiencia: { primera_vez: "Primera vez", repite: "Repite" },
  volumen_semanal_h: { menos_de_3: "<3", "3_a_6": "3–6", "6_a_10": "6–10", mas_de_10: ">10" },
  sesion_larga_min: { menos_de_60: "<60", "60_a_120": "60–120", "120_a_180": "120–180", mas_de_180: ">180" },
  hidratos_entreno_g_h: { nunca: "Nunca", hasta_30: "≤30", "30_a_60": "30–60", mas_de_60: ">60" },
  marca_distancia: { "5k": "5 km", "10k": "10 km", media: "Media", maraton: "Maratón" },
};

type ClaveDeTramo = keyof typeof VALORES_DE_RESPUESTA;

function Tramos({ clave, valor, onChange, disabled }: { clave: ClaveDeTramo; valor: string | null | undefined; onChange: (v: string | null) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1.5">
      {(VALORES_DE_RESPUESTA[clave] as readonly string[]).map((v) => (
        <OptionButton key={v} selected={valor === v} disabled={disabled} onClick={() => onChange(valor === v ? null : v)}>
          {ROTULOS_DE_RESPUESTA[clave]?.[v] ?? v}
        </OptionButton>
      ))}
    </div>
  );
}

const entero = (s: string): number | null => (/^\d{1,4}$/.test(s.trim()) ? Number(s.trim()) : null);

/** Horas, minutos y segundos tecleados → un número; null si está vacío. */
export function aSegundos(h: string, m: string, s: string): number | null {
  const [hh, mm, ss] = [entero(h || "0"), entero(m || "0"), entero(s || "0")];
  if (hh === null || mm === null || ss === null) return null;
  const t = hh * 3600 + mm * 60 + ss;
  return t > 0 ? t : null;
}

function Fila({ etiqueta, children, id }: { etiqueta: string; children: React.ReactNode; id?: string }) {
  return (
    <tr className="border-t border-border align-middle">
      <th scope="row" className="w-48 px-3 py-2 text-left text-sm font-medium text-muted-foreground">
        {id ? <label htmlFor={id}>{etiqueta}</label> : etiqueta}
      </th>
      <td className="px-3 py-2">{children}</td>
    </tr>
  );
}

export function Lanzar({
  para,
  carreras,
  atletas,
  catalogoInicial,
}: {
  para: ParaQuien;
  carreras: OpcionDelCatalogo[];
  atletas: Array<{ id: string; nombre: string; adulto: boolean | null }>;
  catalogoInicial: string | null;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const [catalogo, setCatalogo] = React.useState(catalogoInicial ?? "");
  const [atleta, setAtleta] = React.useState("");
  const [etiqueta, setEtiqueta] = React.useState("");
  const [adulto, setAdulto] = React.useState<boolean | null>(null);
  const [r, setR] = React.useState<RespuestasDelFormulario>({});
  const [objetivoH, setObjetivoH] = React.useState("");
  const [objetivoM, setObjetivoM] = React.useState("");
  const [marcaH, setMarcaH] = React.useState("");
  const [marcaM, setMarcaM] = React.useState("");
  const [marcaS, setMarcaS] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const poner = <K extends ClaveDeTramo>(k: K, v: string | null) => setR((x) => ({ ...x, [k]: v }));
  const personal = para !== "guia";

  function generar() {
    setError(null);
    const tiempo = aSegundos(objetivoH, objetivoM, "");
    const marca = aSegundos(marcaH, marcaM, marcaS);
    const respuestas: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (v !== null && v !== undefined) respuestas[k] = v;
    if (tiempo) respuestas.tiempo_objetivo_min = Math.round(tiempo / 60);
    if (marca) respuestas.marca_s = marca;
    if (marca && !respuestas.marca_distancia) {
      setError("Falta la distancia de la marca.");
      return;
    }
    const destino = para === "guia" ? { tipo: "guia" as const } : para === "atleta" ? { tipo: "atleta" as const, athlete_id: atleta } : { tipo: "externo" as const, etiqueta };
    startTransition(async () => {
      const res = await lanzarAction({ destino, catalogoId: catalogo, respuestas: personal ? respuestas : {}, adulto: para === "externo" ? adulto : null });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`Borrador v${res.datos.n}`);
      // El tope de versiones con IA del día: esta salió por reglas.
      if (res.datos.aviso) toast.warning(res.datos.aviso);
      router.push(`/competiciones/${res.datos.informeId}?v=${res.datos.n}`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <tbody>
            <Fila etiqueta="Carrera" id="lanzar-carrera">
              <select id="lanzar-carrera" className={SELECT} value={catalogo} disabled={pendiente} onChange={(e) => setCatalogo(e.target.value)}>
                <option value="">—</option>
                {carreras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {c.fecha ? ` · ${c.fecha}` : ""}
                    {c.ciudad ? ` · ${c.ciudad}` : ""}
                  </option>
                ))}
              </select>
            </Fila>
            {para === "atleta" ? (
              <Fila etiqueta="Atleta" id="lanzar-atleta">
                <select id="lanzar-atleta" className={SELECT} value={atleta} disabled={pendiente} onChange={(e) => setAtleta(e.target.value)}>
                  <option value="">—</option>
                  {atletas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                      {a.adulto === false ? " · menor" : ""}
                    </option>
                  ))}
                </select>
              </Fila>
            ) : null}
            {para === "externo" ? (
              <>
                <Fila etiqueta="Etiqueta" id="lanzar-etiqueta">
                  <Input id="lanzar-etiqueta" value={etiqueta} maxLength={60} disabled={pendiente} onChange={(e) => setEtiqueta(e.target.value)} className="h-11" />
                </Fila>
                <Fila etiqueta="Mayor de edad">
                  <div role="radiogroup" className="flex gap-1.5">
                    <OptionButton selected={adulto === true} disabled={pendiente} onClick={() => setAdulto(adulto === true ? null : true)}>
                      Sí
                    </OptionButton>
                    <OptionButton selected={adulto === false} disabled={pendiente} onClick={() => setAdulto(adulto === false ? null : false)}>
                      No
                    </OptionButton>
                  </div>
                </Fila>
              </>
            ) : null}
            {personal ? (
              <>
                <Fila etiqueta="Objetivo">
                  <Tramos clave="objetivo" valor={r.objetivo} onChange={(v) => poner("objetivo", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta="Tiempo objetivo">
                  <div className="flex items-center gap-1.5">
                    <Input inputMode="numeric" aria-label="Horas" value={objetivoH} onChange={(e) => setObjetivoH(e.target.value)} disabled={pendiente} className="h-11 w-16 text-center tabular-nums" />
                    <span className="text-muted-foreground">h</span>
                    <Input inputMode="numeric" aria-label="Minutos" value={objetivoM} onChange={(e) => setObjetivoM(e.target.value)} disabled={pendiente} className="h-11 w-16 text-center tabular-nums" />
                    <span className="text-muted-foreground">min</span>
                  </div>
                </Fila>
                <Fila etiqueta="Marca reciente">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tramos clave="marca_distancia" valor={r.marca_distancia} onChange={(v) => poner("marca_distancia", v)} disabled={pendiente} />
                    <Input inputMode="numeric" aria-label="Horas de la marca" value={marcaH} onChange={(e) => setMarcaH(e.target.value)} disabled={pendiente} className="h-11 w-14 text-center tabular-nums" />
                    <span className="text-muted-foreground">h</span>
                    <Input inputMode="numeric" aria-label="Minutos de la marca" value={marcaM} onChange={(e) => setMarcaM(e.target.value)} disabled={pendiente} className="h-11 w-14 text-center tabular-nums" />
                    <span className="text-muted-foreground">min</span>
                    <Input inputMode="numeric" aria-label="Segundos de la marca" value={marcaS} onChange={(e) => setMarcaS(e.target.value)} disabled={pendiente} className="h-11 w-14 text-center tabular-nums" />
                    <span className="text-muted-foreground">s</span>
                  </div>
                </Fila>
                <Fila etiqueta="Experiencia">
                  <Tramos clave="experiencia" valor={r.experiencia} onChange={(v) => poner("experiencia", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta="Volumen semanal (h)">
                  <Tramos clave="volumen_semanal_h" valor={r.volumen_semanal_h} onChange={(v) => poner("volumen_semanal_h", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta="Sesión larga (min)">
                  <Tramos clave="sesion_larga_min" valor={r.sesion_larga_min} onChange={(v) => poner("sesion_larga_min", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta="Hidratos en entreno (g/h)">
                  <Tramos clave="hidratos_entreno_g_h" valor={r.hidratos_entreno_g_h} onChange={(v) => poner("hidratos_entreno_g_h", v)} disabled={pendiente} />
                </Fila>
              </>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button size="lg" className="min-h-11 px-5" disabled={pendiente || !catalogo || (para === "atleta" && !atleta) || (para === "externo" && !etiqueta.trim())} onClick={generar}>
          {pendiente ? "Generando…" : "Generar borrador"}
        </Button>
      </div>
    </div>
  );
}
