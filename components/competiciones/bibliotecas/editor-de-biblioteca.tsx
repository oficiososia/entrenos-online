"use client";

/**
 * EL EDITOR de una biblioteca de ideas de hidratos (`/competiciones/hidratos/[id]`;
 * PLAN-INTEGRACION-PABLO §4 A5). Denso, iPad primero, sin leyendas:
 *   · la cabecera: nombre, versión, estado y los pasos (Guardar, Aprobar, Por defecto,
 *     Retirar, Recuperar). Guardar otro contenido en una `aprobada` la devuelve a `borrador`
 *     (decisión del dueño, 3-dic): el botón lo dice;
 *   · IDEAS: una fila por momento (el enum cerrado `MOMENTOS`); cada idea combina raciones
 *     (`editor-de-idea.tsx`) y enseña sus gramos, calculados por el código;
 *   · RACIONES: la tabla de la biblioteca (texto con su marcador, fuente USDA o etiqueta,
 *     hidratos por 100, unidad, cantidades y los gramos de la ración fija);
 *   · la VISTA PREVIA con el motor (`vista-previa.tsx`);
 *   · la FIRMA, solo si `nutricion_firma_dn_activa` está a 1 (`firmaActiva`);
 *   · la atribución de USDA (VALIDACION-BIBLIOTECAS CB14).
 * El validador (`validarBiblioteca`) corre en cada cambio y marca dónde; la action lo repite
 * con el catálogo como lista negra antes de escribir. La monta `[id]/page.tsx`.
 */
import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  anotarFirmaAction,
  aprobarBibliotecaAction,
  guardarBibliotecaAction,
  marcarPorDefectoAction,
  recuperarBibliotecaAction,
  retirarBibliotecaAction,
} from "@/app/(app)/competiciones/hidratos/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AlimentoDeLaBiblioteca, Biblioteca, Momento } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import type { BibliotecaGuardada, FalloDeBiblioteca, FirmaDeBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/queries";
import { validarBiblioteca, type MotivoDeRechazo } from "@/lib/preparacion-carrera/bibliotecas/validar";
import { ATRIBUCION_USDA } from "@/lib/preparacion-carrera/carga-de-hidratos";
import { cn } from "@/lib/utils";

import { EditorDeIdea, type IdeaEditada } from "./editor-de-idea";
import { ESTADO_DE_LA_BIBLIOTECA, fechaCorta, TEXTO_DEL_FALLO } from "./textos";
import { cambiarUnidad, gramosDeLaIdea, gramosDeLaRacion, lugarDelMotivo, NOMBRE_DEL_MOMENTO, nombreCorto, ORDEN_DE_LOS_MOMENTOS, ponerIdea, quitarRacion } from "./modelo-del-editor";
import { VistaPrevia } from "./vista-previa";

const th = "px-2 py-1.5 text-left font-medium whitespace-nowrap";
const td = "px-2 py-1 align-middle";
const SELECT = "foco min-h-8 pointer-coarse:min-h-11 rounded-lg border border-input bg-transparent px-1.5 text-sm aria-invalid:border-destructive";
const MAX_MOTIVOS = 8;

type Editando = { momento: Momento; j: number } | null;

const mismo = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** «12,5» o «12.5» → 12.5; vacío → NaN (el validador lo marca). */
const leerNumero = (s: string) => (s.trim() === "" ? Number.NaN : Number(s.replace(",", ".")));
const verNumero = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? "" : String(n));

export function EditorDeBiblioteca({ inicial, firmaActiva }: { inicial: BibliotecaGuardada; firmaActiva: boolean }) {
  const [guardada, setGuardada] = React.useState(inicial);
  const [nombre, setNombre] = React.useState(inicial.nombre);
  const [b, setB] = React.useState<Biblioteca>(inicial.contenido);
  const [motivosDelServidor, setMotivosDelServidor] = React.useState<MotivoDeRechazo[]>([]);
  const [editando, setEditando] = React.useState<Editando>(null);
  const [pendiente, empezar] = React.useTransition();

  const validacion = React.useMemo(() => validarBiblioteca(b), [b]);
  const motivos = validacion.ok ? motivosDelServidor : validacion.motivos;
  const invalido = React.useMemo(() => new Set(motivos.map((m) => m.donde)), [motivos]);
  const mal = (donde: string) => invalido.has(donde) || undefined;

  const contenidoCambiado = !mismo(b, guardada.contenido);
  const sucio = contenidoCambiado || nombre.trim() !== guardada.nombre;
  const nombreValido = nombre.trim().length >= 1 && nombre.trim().length <= 80;
  const soloLectura = guardada.estado === "retirada";

  const despues = (r: { ok: true; datos: BibliotecaGuardada } | { ok: false; motivo: FalloDeBiblioteca; motivos?: MotivoDeRechazo[] }, hecho: string) => {
    if (!r.ok) {
      setMotivosDelServidor(r.motivos ?? []);
      toast.error(TEXTO_DEL_FALLO[r.motivo]);
      return false;
    }
    setMotivosDelServidor([]);
    setGuardada(r.datos);
    setNombre(r.datos.nombre);
    setB(r.datos.contenido);
    toast.success(hecho);
    return true;
  };

  const guardar = () =>
    empezar(async () => {
      if (!validacion.ok) return;
      const antes = guardada.estado;
      const r = await guardarBibliotecaAction(guardada.id, { nombre: nombre.trim(), contenido: validacion.biblioteca });
      despues(r, r.ok && antes === "aprobada" && r.datos.estado === "borrador" ? "Guardada. Vuelve a borrador." : "Guardada.");
    });
  const aprobar = () => empezar(async () => void despues(await aprobarBibliotecaAction(guardada.id), "Aprobada."));
  const retirar = () => empezar(async () => void despues(await retirarBibliotecaAction(guardada.id), "Retirada."));
  const recuperar = () => empezar(async () => void despues(await recuperarBibliotecaAction(guardada.id), "En borrador."));
  const porDefecto = (si: boolean) =>
    empezar(async () => {
      const r = await marcarPorDefectoAction(si ? guardada.id : null);
      if (!r.ok) return void toast.error(TEXTO_DEL_FALLO[r.motivo]);
      setGuardada((g) => ({ ...g, por_defecto: si }));
      toast.success(si ? "Por defecto." : "Ya no va por defecto.");
    });

  /* ── Cambios en el borrador ── */
  const cambiarRacion = (i: number, cambio: Partial<AlimentoDeLaBiblioteca> | ((a: AlimentoDeLaBiblioteca) => AlimentoDeLaBiblioteca)) =>
    setB((x) => ({ ...x, alimentos: x.alimentos.map((a, k) => (k !== i ? a : typeof cambio === "function" ? cambio(a) : ({ ...a, ...cambio } as AlimentoDeLaBiblioteca))) }));
  const guardarIdea = (r: IdeaEditada) => {
    if (!editando) return;
    setB((x) => ponerIdea({ ...x, alimentos: [...x.alimentos, ...r.nuevas] }, editando.momento, editando.j, r.idea));
    setEditando(null);
  };

  const listaDeMotivos = motivos.slice(0, MAX_MOTIVOS);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Cabecera ── */}
      <div className="flex flex-col gap-3">
        <Link href="/competiciones/hidratos" className="foco inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Volver a Hidratos
        </Link>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-xs text-muted-foreground">
            Nombre
            <Input value={nombre} maxLength={80} disabled={soloLectura} aria-invalid={!nombreValido || undefined} onChange={(e) => setNombre(e.target.value)} className="text-base font-semibold text-foreground" />
          </label>
          <dl className="flex items-end gap-4 text-sm">
            <div className="flex flex-col gap-1">
              <dt className="text-xs text-muted-foreground">Versión</dt>
              <dd className="tabular-nums">{guardada.version}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-xs text-muted-foreground">Estado</dt>
              <dd>
                <EstadoDeLaBiblioteca estado={guardada.estado} porDefecto={guardada.por_defecto} />
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            {!soloLectura ? (
              <Button type="button" size="lg" variant={sucio ? "default" : "outline"} disabled={pendiente || !sucio || !validacion.ok || !nombreValido} onClick={guardar}>
                {guardada.estado === "aprobada" && contenidoCambiado ? "Guardar y volver a borrador" : "Guardar"}
              </Button>
            ) : null}
            {guardada.estado === "borrador" ? (
              <Button type="button" size="lg" variant="outline" disabled={pendiente || sucio || !validacion.ok} onClick={aprobar}>
                Aprobar
              </Button>
            ) : null}
            {guardada.estado === "aprobada" ? (
              <Button type="button" size="lg" variant="outline" disabled={pendiente || sucio} aria-pressed={guardada.por_defecto} onClick={() => porDefecto(!guardada.por_defecto)}>
                {guardada.por_defecto ? "Quitar por defecto" : "Por defecto"}
              </Button>
            ) : null}
            {guardada.estado !== "retirada" ? (
              <Button type="button" size="lg" variant="ghost" disabled={pendiente} onClick={retirar}>
                Retirar
              </Button>
            ) : (
              <Button type="button" size="lg" variant="outline" disabled={pendiente} onClick={recuperar}>
                Recuperar
              </Button>
            )}
          </div>
        </div>
        {listaDeMotivos.length > 0 ? (
          <ul role="alert" aria-label="Lo que no vale" className="flex flex-col gap-0.5 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {listaDeMotivos.map((m, k) => (
              <li key={`${m.donde}-${m.clave}-${k}`}>
                <span className="font-medium">{lugarDelMotivo(m.donde, b)}</span>: {m.detalle}
              </li>
            ))}
            {motivos.length > MAX_MOTIVOS ? <li>y {motivos.length - MAX_MOTIVOS} más</li> : null}
          </ul>
        ) : null}
      </div>

      <fieldset disabled={soloLectura || pendiente} className="flex min-w-0 flex-col gap-6">
        {/* ── Ideas por momento ── */}
        <section aria-labelledby="ideas-titulo" className="flex flex-col gap-2">
          <h2 id="ideas-titulo" className="text-base font-semibold">
            Ideas
          </h2>
          <div className="relative overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm sm:min-w-[560px]" aria-labelledby="ideas-titulo">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className={cn(th, "w-28 sm:w-44")}>Momento</th>
                  <th scope="col" className={th}>Ideas</th>
                </tr>
              </thead>
              <tbody>
                {ORDEN_DE_LOS_MOMENTOS.map((m) => {
                  const ideas = b.plantillas[m] ?? [];
                  return (
                    <tr key={m} className="border-t border-border align-top" aria-invalid={mal(`plantillas.${m}`)}>
                      <th scope="row" className={cn(td, "py-2 text-left font-medium", mal(`plantillas.${m}`) && "text-destructive")}>
                        {NOMBRE_DEL_MOMENTO[m]}
                      </th>
                      <td className="px-2 py-1.5">
                        <ul className="flex flex-wrap items-center gap-1.5">
                          {ideas.map((idea, j) => {
                            const g = gramosDeLaIdea(idea, b.alimentos);
                            const texto = idea.map((c) => {
                              const a = b.alimentos.find((x) => x.clave === c);
                              return a ? nombreCorto(a) : c;
                            });
                            const nombreDeLaIdea = `${NOMBRE_DEL_MOMENTO[m]}, idea ${j + 1}`;
                            return (
                              <li
                                key={`${j}-${idea.join("|")}`}
                                className={cn("flex min-h-11 items-stretch overflow-hidden rounded-lg border border-border bg-background", mal(`plantillas.${m}[${j}]`) && "border-destructive")}
                              >
                                <button
                                  type="button"
                                  className="foco flex items-center gap-2 px-2.5 py-1 text-left text-sm hover:bg-muted"
                                  aria-label={`Editar ${nombreDeLaIdea}: ${texto.join(", ")}`}
                                  onClick={() => setEditando({ momento: m, j })}
                                >
                                  <span>{texto.join(" + ")}</span>
                                  <span className="tabular-nums whitespace-nowrap text-muted-foreground">{g === null ? "—" : `≈ ${g} g`}</span>
                                </button>
                                <button
                                  type="button"
                                  className="foco flex w-10 items-center justify-center border-l border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-label={`Quitar ${nombreDeLaIdea}`}
                                  onClick={() => setB((x) => ponerIdea(x, m, j, null))}
                                >
                                  <Trash2 className="size-4" />
                                </button>
                              </li>
                            );
                          })}
                          <li>
                            <Button type="button" size="lg" variant="ghost" className="min-h-11" aria-label={`Añadir idea a ${NOMBRE_DEL_MOMENTO[m]}`} onClick={() => setEditando({ momento: m, j: -1 })}>
                              <Plus /> Idea
                            </Button>
                          </li>
                        </ul>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── Raciones ── */}
        <section aria-labelledby="raciones-titulo" className="flex flex-col gap-2">
          <h2 id="raciones-titulo" className="text-base font-semibold">
            Raciones
          </h2>
          <div className="relative overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[880px] text-sm" aria-labelledby="raciones-titulo">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className={th}>Texto</th>
                  <th scope="col" className={th}>Fuente</th>
                  <th scope="col" className={cn(th, "text-right")}>Hidratos / 100</th>
                  <th scope="col" className={th}>Unidad</th>
                  <th scope="col" className={cn(th, "text-right")}>g / pieza</th>
                  <th scope="col" className={cn(th, "text-right")}>Fija</th>
                  <th scope="col" className={cn(th, "text-right")}>Paso</th>
                  <th scope="col" className={cn(th, "text-right")}>Tope</th>
                  <th scope="col" className={cn(th, "text-right")}>Hidratos</th>
                  <th scope="col" className="w-11 px-1 py-1.5">
                    <span className="sr-only">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {b.alimentos.map((a, i) => {
                  const d = `alimentos[${i}]`;
                  const nombreDeLaRacion = nombreCorto(a) || `Ración ${i + 1}`;
                  const pieza = a.unidad === "pieza";
                  const g = gramosDeLaRacion(a);
                  return (
                    <tr key={`${i}-${a.clave}`} className={cn("border-t border-border align-top", mal(d) && "bg-destructive/5")}>
                      <td className={cn(td, "min-w-64")}>
                        <Input aria-label={`Texto de ${nombreDeLaRacion}`} value={a.texto} maxLength={160} aria-invalid={mal(`${d}.texto`)} onChange={(e) => cambiarRacion(i, { texto: e.target.value })} />
                        <Input
                          aria-label={pieza ? `Texto de una pieza de ${nombreDeLaRacion}` : `Texto de la ración fija de ${nombreDeLaRacion}`}
                          className="mt-1 h-8 text-xs text-muted-foreground pointer-coarse:h-10"
                          value={(pieza ? a.texto_una : a.texto_fija) ?? ""}
                          maxLength={160}
                          aria-invalid={mal(pieza ? `${d}.texto_una` : `${d}.texto_fija`)}
                          onChange={(e) =>
                            cambiarRacion(i, (x) => {
                              const v = e.target.value;
                              const campo = pieza ? "texto_una" : "texto_fija";
                              const { [campo]: _quitado, ...resto } = x;
                              void _quitado;
                              return (v.trim() === "" ? resto : { ...x, [campo]: v }) as AlimentoDeLaBiblioteca;
                            })
                          }
                        />
                      </td>
                      <td className={cn(td, "whitespace-nowrap")}>
                        {a.usda ? (
                          <a
                            href={`https://fdc.nal.usda.gov/food-details/${a.usda.fdc_id}/nutrients`}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="foco inline-flex min-h-11 flex-col justify-center underline-offset-2 hover:underline"
                          >
                            USDA
                            <span className="text-xs tabular-nums text-muted-foreground">{a.usda.fdc_id}</span>
                          </a>
                        ) : (
                          <span className="inline-flex min-h-11 items-center">Etiqueta</span>
                        )}
                      </td>
                      <td className={cn(td, "text-right")}>
                        {a.usda ? (
                          <span className="inline-flex min-h-11 items-center tabular-nums">{a.hidratos_100}</span>
                        ) : (
                          <Input aria-label={`Hidratos por 100 de ${nombreDeLaRacion}`} inputMode="decimal" className="w-20 text-right tabular-nums" value={verNumero(a.hidratos_100)} aria-invalid={mal(`${d}.hidratos_100`)} onChange={(e) => cambiarRacion(i, { hidratos_100: leerNumero(e.target.value) })} />
                        )}
                      </td>
                      <td className={td}>
                        <select aria-label={`Unidad de ${nombreDeLaRacion}`} className={SELECT} value={a.unidad} aria-invalid={mal(`${d}.unidad`)} onChange={(e) => cambiarRacion(i, (x) => cambiarUnidad(x, e.target.value as AlimentoDeLaBiblioteca["unidad"]))}>
                          <option value="g">g</option>
                          <option value="ml">ml</option>
                          <option value="pieza">pieza</option>
                        </select>
                      </td>
                      <td className={cn(td, "text-right")}>
                        {pieza ? (
                          <Input aria-label={`Gramos por pieza de ${nombreDeLaRacion}`} inputMode="decimal" className="w-16 text-right tabular-nums" value={verNumero(a.g_por_pieza)} aria-invalid={mal(`${d}.g_por_pieza`)} onChange={(e) => cambiarRacion(i, { g_por_pieza: leerNumero(e.target.value) })} />
                        ) : (
                          <span className="inline-flex min-h-11 items-center text-muted-foreground">—</span>
                        )}
                      </td>
                      {(["fija", "paso", "tope"] as const).map((k) => (
                        <td key={k} className={cn(td, "text-right")}>
                          <Input
                            aria-label={`${k === "fija" ? "Ración fija" : k === "paso" ? "Paso" : "Tope"} de ${nombreDeLaRacion}`}
                            inputMode="decimal"
                            className="w-16 text-right tabular-nums"
                            value={verNumero(a[k])}
                            aria-invalid={mal(`${d}.${k}`)}
                            onChange={(e) => cambiarRacion(i, { [k]: leerNumero(e.target.value) })}
                          />
                        </td>
                      ))}
                      <td className={cn(td, "text-right tabular-nums whitespace-nowrap")}>
                        <span className="inline-flex min-h-11 items-center">{g === null ? "—" : `≈ ${g} g`}</span>
                      </td>
                      <td className="px-1 py-1 text-right">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${nombreDeLaRacion}`} onClick={() => setB((x) => quitarRacion(x, a.clave))}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </fieldset>

      <VistaPrevia biblioteca={validacion.ok ? validacion.biblioteca : null} />

      {firmaActiva ? <Firma guardada={guardada} bloqueada={pendiente || sucio || soloLectura} onCambio={(r) => despues(r, r.ok && r.datos.firma ? "Firma anotada." : "Firma quitada.")} /> : null}

      <p className="text-xs text-muted-foreground">Raciones: {ATRIBUCION_USDA}. Gramos aproximados; manda la etiqueta.</p>

      {editando ? (
        <EditorDeIdea
          key={`${editando.momento}-${editando.j}`}
          abierta
          titulo={`${NOMBRE_DEL_MOMENTO[editando.momento]} · ${editando.j < 0 ? "idea nueva" : `idea ${editando.j + 1}`}`}
          inicial={editando.j < 0 ? [] : (b.plantillas[editando.momento]?.[editando.j] ?? [])}
          alimentos={b.alimentos}
          onCerrar={() => setEditando(null)}
          onGuardar={guardarIdea}
        />
      ) : null}
    </div>
  );
}

export function EstadoDeLaBiblioteca({ estado, porDefecto }: { estado: BibliotecaGuardada["estado"]; porDefecto: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={cn(
          "rounded px-1.5 py-0.5 text-xs font-medium",
          estado === "aprobada" ? "bg-primary/10 text-primary" : estado === "retirada" ? "bg-muted text-muted-foreground line-through" : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
        )}
      >
        {ESTADO_DE_LA_BIBLIOTECA[estado]}
      </span>
      {porDefecto ? <span className="rounded border border-primary/40 px-1.5 py-0.5 text-xs font-medium text-primary">Por defecto</span> : null}
    </span>
  );
}

/** La firma de un dietista-nutricionista colegiado (solo con el interruptor a 1; PLAN §3.3). */
function Firma({
  guardada,
  bloqueada,
  onCambio,
}: {
  guardada: BibliotecaGuardada;
  bloqueada: boolean;
  onCambio: (r: Awaited<ReturnType<typeof anotarFirmaAction>>) => void;
}) {
  const [f, setF] = React.useState<FirmaDeBiblioteca>({ nombre: "", colegio: "", numero: "", fecha: "" });
  const [pendiente, empezar] = React.useTransition();
  const completa = f.nombre.trim() && f.colegio.trim() && f.numero.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha);
  return (
    <section aria-labelledby="firma-titulo" className="flex flex-col gap-2">
      <h2 id="firma-titulo" className="text-base font-semibold">
        Firma
      </h2>
      {guardada.firma ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>
            {guardada.firma.nombre} · {guardada.firma.colegio} · n.º {guardada.firma.numero} · {fechaCorta(guardada.firma.fecha)}
          </span>
          <Button type="button" size="lg" variant="ghost" disabled={bloqueada || pendiente} onClick={() => empezar(async () => onCambio(await anotarFirmaAction(guardada.id, null)))}>
            Quitar
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_8rem_10rem_auto] sm:items-end">
          {(
            [
              ["nombre", "Dietista-nutricionista"],
              ["colegio", "Colegio"],
              ["numero", "N.º de colegiado"],
            ] as const
          ).map(([k, etiqueta]) => (
            <label key={k} className="flex flex-col gap-1 text-xs text-muted-foreground">
              {etiqueta}
              <Input value={f[k]} maxLength={k === "numero" ? 40 : 120} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Fecha
            <Input type="date" value={f.fecha} onChange={(e) => setF((x) => ({ ...x, fecha: e.target.value }))} />
          </label>
          <Button type="button" size="lg" variant="outline" disabled={bloqueada || pendiente || !completa} onClick={() => empezar(async () => onCambio(await anotarFirmaAction(guardada.id, f)))}>
            Anotar
          </Button>
        </div>
      )}
    </section>
  );
}

