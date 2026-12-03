"use client";

/**
 * LANZAR un informe (MOTOR-UNICO.md §5.2): para un atleta suyo, para alguien
 * externo con una etiqueta (sin correo: se le entrega en PDF, D4) o una guía
 * genérica (solo la carrera). Las respuestas son las del formulario de Nexo,
 * en tramos y sin salud (`VALORES_DE_RESPUESTA`); la base y el servidor las
 * vuelven a validar. Si el atleta ya lo pidió desde Nexo para esa carrera, sus
 * respuestas llegan rellenas y cada una marcada «del atleta» mientras no se
 * cambie. La carrera se elige con un buscador (nombre, edición, fecha, sede):
 * el catálogo tiene ~80. Para el atleta y el externo, además, lo que va a
 * tomar en carrera (la respuesta `productos`, del catálogo de productos o
 * escrito de su envase) y la cafeína (sí/no + ya la ha probado), con el
 * selector de `productos-elegidos.tsx` (NUTRICION-TOMAS §5); la guía no lleva
 * respuestas. El EXTERNO lleva su tramo de edad (con menos de 14, no) y la
 * casilla obligatoria «Esta persona me lo ha pedido y la he informado», con el
 * aviso corto para copiarle (`pintar-aviso-del-externo.ts`; VALIDACION-DATOS
 * §2 y §6). «Generar borrador» crea el expediente, genera la v1 y
 * abre la revisión. La monta `app/(app)/competiciones/nuevo/page.tsx`.
 *
 * «NUEVA VERSIÓN» de lo entregado (`desde`, 30-nov): el mismo formulario con
 * las respuestas entregadas, el destinatario y la carrera fijos (son los del
 * expediente) y «Generar versión nueva», que confirma el gasto de la IA
 * (`ConfirmarGasto`) y abre la versión siguiente (`nuevaVersionAction`). Lo
 * entregado sigue a la vista de la persona hasta que se entregue la nueva.
 *
 * «IDEAS DE HIDRATOS» (PLAN-INTEGRACION-PABLO §4 A6): con bibliotecas
 * aprobadas, el selector «[por defecto ▾]» elige la de ESTE informe
 * (`SelectorDeIdeas`, también en la revisión). Solo a quien consta adulto: un
 * atleta con su fecha de nacimiento adulta o un externo de 18 o más (X9).
 */

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { lanzarAction, nuevaVersionAction } from "@/app/(app)/competiciones/actions";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OpcionDelCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";
import { fechaCorta } from "@/lib/preparacion-carrera/ficha-del-catalogo";
import { LIMITES_NUMERICOS_DE_RESPUESTA, VALORES_DE_RESPUESTA, type RespuestasDelFormulario } from "@/lib/preparacion-carrera/modelo";
import type { SolicitudDelAtleta } from "@/lib/preparacion-carrera/motor/queries";
import type { BibliotecasParaElegir, DestinoPedido, OpcionDeBiblioteca } from "@/lib/preparacion-carrera/motor/servidor";
import { CASILLA_DEL_EXTERNO, EDADES_DEL_EXTERNO, ROTULO_DE_EDAD, SIN_EXTERNO_MENOR_DE_14, type EdadDelExterno } from "@/lib/preparacion-carrera/pintar-aviso-del-externo";
import type { ProductoDeNutricion } from "@/lib/preparacion-carrera/productos";

import { ConfirmarGasto } from "./confirmar-gasto";
import { PREGUNTA, ROTULOS_DE_RESPUESTA } from "./etiquetas";
import { EditorDeProductos, ElegirCafeina, mismosProductos } from "./productos-elegidos";

export type ParaQuien = "atleta" | "externo" | "guia";

/** «Nueva versión» de un expediente entregado: a quién y qué carrera (fijos) y las respuestas entregadas. */
export interface DesdeLoEntregado {
  informeId: string;
  para: string;
  carrera: string;
  respuestas: RespuestasDelFormulario;
}

const SELECT = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-xs foco-campo";


type ClaveDeTramo = keyof typeof VALORES_DE_RESPUESTA;

function Tramos({ clave, etiqueta, valor, onChange, disabled }: { clave: ClaveDeTramo; etiqueta: string; valor: string | null | undefined; onChange: (v: string | null) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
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

/** Segundos → [h, min, s] para rellenar los campos («» si no hay). */
const enCampos = (segundos: number | null | undefined): [string, string, string] =>
  typeof segundos === "number" && segundos > 0 ? [String(Math.floor(segundos / 3600)), String(Math.floor((segundos % 3600) / 60)), String(segundos % 60)] : ["", "", ""];

const duracion = (seg: number) => (seg % 3600 === 0 ? `${seg / 3600} h` : seg >= 3600 ? `${Math.floor(seg / 3600)} h ${Math.round((seg % 3600) / 60)} min` : `${Math.round(seg / 60)} min`);
const [OBJ_MIN, OBJ_MAX] = LIMITES_NUMERICOS_DE_RESPUESTA.tiempo_objetivo_min;
const [MARCA_MIN, MARCA_MAX] = LIMITES_NUMERICOS_DE_RESPUESTA.marca_s;

/**
 * Qué campo no vale, antes de mandarlo (los mismos límites que la base). Los
 * tramos no pueden salirse; los números sí. null = todo bien.
 */
export function campoQueNoVale(p: {
  tiempoObjetivoMin: number | null;
  objetivoEscrito: boolean;
  marcaS: number | null;
  marcaEscrita: boolean;
  marcaDistancia: string | null | undefined;
}): string | null {
  if (p.objetivoEscrito && (p.tiempoObjetivoMin === null || p.tiempoObjetivoMin < OBJ_MIN || p.tiempoObjetivoMin > OBJ_MAX)) {
    return `Tiempo objetivo: entre ${duracion(OBJ_MIN * 60)} y ${duracion(OBJ_MAX * 60)}.`;
  }
  if (p.marcaEscrita && (p.marcaS === null || p.marcaS < MARCA_MIN || p.marcaS > MARCA_MAX)) {
    return `Marca reciente: entre ${duracion(MARCA_MIN)} y ${duracion(MARCA_MAX)}.`;
  }
  if (p.marcaS && !p.marcaDistancia) return "Falta la distancia de la marca.";
  return null;
}

/** ¿Encaja la carrera con lo escrito? Sin tildes ni mayúsculas, todas las palabras. */
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function carrerasQueCasan(carreras: readonly OpcionDelCatalogo[], busca: string): OpcionDelCatalogo[] {
  const palabras = sinTildes(busca.trim()).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [...carreras];
  return carreras.filter((c) => {
    const todo = sinTildes(`${c.nombre} ${c.edicion} ${c.ciudad ?? ""} ${fechaCorta(c.fecha)}`);
    return palabras.every((p) => todo.includes(p));
  });
}

function Fila({ etiqueta, children, id, delAtleta = false }: { etiqueta: string; children: React.ReactNode; id?: string; delAtleta?: boolean }) {
  return (
    <tr className="border-t border-border align-middle">
      <th scope="row" className="w-48 px-3 py-2 text-left text-sm font-medium text-muted-foreground">
        {id ? <label htmlFor={id}>{etiqueta}</label> : etiqueta}
        {delAtleta ? <span className="mt-0.5 block text-xs font-normal text-primary">del atleta</span> : null}
      </th>
      <td className="px-3 py-2">{children}</td>
    </tr>
  );
}

/** Un renglón de carrera: nombre, edición, fecha y sede. */
function Renglon({ c }: { c: OpcionDelCatalogo }) {
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <span className="font-medium text-foreground">{c.nombre}</span>
      <span className="tabular-nums text-muted-foreground">{c.edicion}</span>
      <span className="tabular-nums text-muted-foreground">· {fechaCorta(c.fecha)}</span>
      {c.ciudad ? <span className="text-muted-foreground">· {c.ciudad}</span> : null}
    </span>
  );
}

/** El buscador de carrera: escribir filtra; tocar una la elige; «Cambiar» vuelve a buscar. */
function ElegirCarrera({ carreras, valor, onChange, disabled }: { carreras: OpcionDelCatalogo[]; valor: string; onChange: (id: string) => void; disabled: boolean }) {
  const [busca, setBusca] = React.useState("");
  const elegida = carreras.find((c) => c.id === valor) ?? null;
  if (elegida) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Renglon c={elegida} />
        <Button variant="outline" size="lg" className="min-h-11" disabled={disabled} onClick={() => onChange("")}>
          Cambiar
        </Button>
      </div>
    );
  }
  const casan = carrerasQueCasan(carreras, busca);
  return (
    <div className="flex flex-col gap-1.5">
      <Input id="lanzar-carrera" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" disabled={disabled} className="h-11" autoComplete="off" />
      <ul aria-label="Carreras" className="max-h-72 overflow-y-auto rounded-md border border-border">
        {casan.length === 0 ? (
          <li className="px-3 py-3 text-sm text-muted-foreground">Nada.</li>
        ) : (
          casan.map((c) => (
            <li key={c.id} className="border-t border-border first:border-t-0">
              <button type="button" disabled={disabled} onClick={() => onChange(c.id)} className="flex min-h-11 w-full items-center px-3 py-1.5 text-left text-sm hover:bg-muted/60 foco">
                <Renglon c={c} />
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

/** La opción «por defecto» (null en el servidor): la del entrenador o, si no tiene, la del sistema. */
export const POR_DEFECTO = "";

export function rotuloPorDefecto(opciones: readonly OpcionDeBiblioteca[]): string {
  const d = opciones.find((o) => o.por_defecto);
  return d ? `Por defecto · ${d.nombre}` : "Por defecto · del sistema";
}

/** «Ideas de hidratos: [por defecto ▾]»: las bibliotecas aprobadas del entrenador. `valor` = POR_DEFECTO o un id. */
export function SelectorDeIdeas({
  id,
  opciones,
  valor,
  onChange,
  disabled,
}: {
  id: string;
  opciones: readonly OpcionDeBiblioteca[];
  valor: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <select id={id} className={SELECT} value={valor} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value={POR_DEFECTO}>{rotuloPorDefecto(opciones)}</option>
      {opciones.map((o) => (
        <option key={o.id} value={o.id}>
          {o.nombre} · v{o.version}
        </option>
      ))}
    </select>
  );
}

/** Copia la primera capa del aviso de privacidad (para pegarla en el mensaje al externo). */
function CopiarAviso({ texto, disabled }: { texto: string; disabled: boolean }) {
  return (
    <Button
      variant="outline"
      size="lg"
      className="min-h-11 self-start"
      disabled={disabled}
      onClick={() => {
        navigator.clipboard.writeText(texto).then(
          () => toast.success("Aviso copiado"),
          () => toast.error("No se pudo copiar"),
        );
      }}
    >
      Copiar el aviso de privacidad
    </Button>
  );
}

export function Lanzar({
  para,
  carreras,
  atletas,
  catalogoInicial,
  atletaInicial = null,
  solicitudes = [],
  productos = [],
  avisoDelExterno = null,
  desde = null,
  bibliotecas = null,
}: {
  para: ParaQuien;
  carreras: OpcionDelCatalogo[];
  atletas: Array<{ id: string; nombre: string; adulto: boolean | null }>;
  catalogoInicial: string | null;
  atletaInicial?: string | null;
  solicitudes?: SolicitudDelAtleta[];
  /** Los activos del catálogo de productos (`leerCatalogoDeProductos`). */
  productos?: ProductoDeNutricion[];
  /** Externo: la primera capa del aviso de privacidad, para copiarla en el mensaje (`avisoParaCopiar`). */
  avisoDelExterno?: string | null;
  /** «Nueva versión» de lo entregado: destinatario y carrera fijos, sus respuestas rellenas. */
  desde?: DesdeLoEntregado | null;
  /** Las bibliotecas de ideas de hidratos aprobadas (`bibliotecasParaElegir`); null = sin selector (la por defecto). */
  bibliotecas?: BibliotecasParaElegir | null;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const solicitudDe = (a: string, cat: string) => (para === "atleta" ? (solicitudes.find((s) => s.athleteId === a && s.catalogoId === cat)?.respuestas ?? null) : null);
  // Lo que pidió el atleta, si lo hay para el atleta y la carrera iniciales.
  const inicial = desde ? desde.respuestas : solicitudDe(atletaInicial ?? "", catalogoInicial ?? "");
  const [catalogo, setCatalogo] = React.useState(catalogoInicial ?? "");
  const [atleta, setAtleta] = React.useState(atletaInicial ?? "");
  const [etiqueta, setEtiqueta] = React.useState("");
  // El externo: su tramo de edad (con menos de 14, no) y la casilla del entrenador (VALIDACION-DATOS §2 y §6).
  const [edad, setEdad] = React.useState<EdadDelExterno | null>(null);
  const [informado, setInformado] = React.useState(false);
  const [r, setR] = React.useState<RespuestasDelFormulario>(inicial ?? {});
  // «del atleta» marca lo que pidió él; en una versión nueva de lo entregado, nada.
  const [delAtleta, setDelAtleta] = React.useState<RespuestasDelFormulario | null>(desde ? null : inicial);
  const [objetivo, setObjetivo] = React.useState(() => enCampos((inicial?.tiempo_objetivo_min ?? 0) * 60));
  const [marca, setMarca] = React.useState(() => enCampos(inicial?.marca_s));
  const [error, setError] = React.useState<string | null>(null);
  const [biblioteca, setBiblioteca] = React.useState(POR_DEFECTO);

  /** Al cambiar de atleta o de carrera: si ya lo pidió desde Nexo, sus respuestas. */
  function traerLaSolicitud(a: string, cat: string) {
    const s = solicitudDe(a, cat);
    if (!s) {
      setDelAtleta(null);
      return;
    }
    setR(s);
    setDelAtleta(s);
    setObjetivo(enCampos((s.tiempo_objetivo_min ?? 0) * 60));
    setMarca(enCampos(s.marca_s));
  }

  const poner = <K extends ClaveDeTramo>(k: K, v: string | null) => setR((x) => ({ ...x, [k]: v }));
  const personal = para !== "guia";
  const tiempo = aSegundos(objetivo[0], objetivo[1], "");
  const tiempoMin = tiempo ? Math.round(tiempo / 60) : null;
  const marcaS = aSegundos(marca[0], marca[1], marca[2]);
  /** ¿Sigue como lo dejó el atleta? */
  const suya = (k: keyof RespuestasDelFormulario, valor: unknown) => delAtleta !== null && delAtleta[k] !== undefined && delAtleta[k] !== null && delAtleta[k] === valor;
  // Las ideas del entrenador, solo a quien consta adulto (X9): el motor tampoco las usa con nadie más.
  const constaAdulto = para === "atleta" ? atletas.find((a) => a.id === atleta)?.adulto === true : para === "externo" && edad === "18_o_mas";
  const conIdeas = !desde && !!bibliotecas && bibliotecas.opciones.length > 0 && constaAdulto;

  function generar() {
    setError(null);
    const noVale = campoQueNoVale({
      tiempoObjetivoMin: tiempoMin,
      objetivoEscrito: objetivo.slice(0, 2).some((x) => x.trim() !== ""),
      marcaS,
      marcaEscrita: marca.some((x) => x.trim() !== ""),
      marcaDistancia: r.marca_distancia,
    });
    if (noVale) {
      setError(noVale);
      return;
    }
    const respuestas: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (v !== null && v !== undefined && k !== "tiempo_objetivo_min" && k !== "marca_s" && k !== "productos") respuestas[k] = v;
    // Sin productos, la respuesta no va (una lista vacía no dice nada).
    if (r.productos && r.productos.length > 0) respuestas.productos = r.productos;
    if (tiempoMin) respuestas.tiempo_objetivo_min = tiempoMin;
    if (marcaS) respuestas.marca_s = marcaS;
    if (para === "externo" && edad === "menos_de_14") {
      setError(SIN_EXTERNO_MENOR_DE_14);
      return;
    }
    // El servidor valida el externo (`validarDestino`) y pone la versión de la casilla: aquí, el tramo y el «sí».
    const destino: DestinoPedido = para === "guia" ? { tipo: "guia" } : para === "atleta" ? { tipo: "atleta", athlete_id: atleta } : { tipo: "externo", etiqueta, edad, informado };
    startTransition(async () => {
      const res = desde
        ? await nuevaVersionAction(desde.informeId, personal ? respuestas : {})
        : await lanzarAction({ destino, catalogoId: catalogo, respuestas: personal ? respuestas : {}, adulto: null, bibliotecaId: conIdeas && biblioteca !== POR_DEFECTO ? biblioteca : null });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`v${res.datos.n}: generando`);
      // El tope de versiones con IA del día: esta salió por reglas.
      if (res.datos.aviso) toast.warning(res.datos.aviso);
      router.push(`/competiciones/${res.datos.informeId}?v=${res.datos.n}`);
    });
  }

  const numero = (valor: string, cambiar: (v: string) => void, etiquetaAria: string, ancho = "w-16") => (
    <Input inputMode="numeric" aria-label={etiquetaAria} value={valor} onChange={(e) => cambiar(e.target.value)} disabled={pendiente} className={`h-11 ${ancho} text-center tabular-nums`} />
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <tbody>
            {desde ? (
              <>
                <Fila etiqueta="Para">{desde.para}</Fila>
                <Fila etiqueta="Carrera">{desde.carrera}</Fila>
              </>
            ) : null}
            {desde ? null : (
            <Fila etiqueta="Carrera" id="lanzar-carrera">
              <ElegirCarrera
                carreras={carreras}
                valor={catalogo}
                disabled={pendiente}
                onChange={(id) => {
                  setCatalogo(id);
                  if (id) traerLaSolicitud(atleta, id);
                }}
              />
            </Fila>
            )}
            {para === "atleta" && !desde ? (
              <Fila etiqueta="Atleta" id="lanzar-atleta">
                <select
                  id="lanzar-atleta"
                  className={SELECT}
                  value={atleta}
                  disabled={pendiente}
                  onChange={(e) => {
                    setAtleta(e.target.value);
                    traerLaSolicitud(e.target.value, catalogo);
                  }}
                >
                  <option value="">—</option>
                  {atletas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                      {a.adulto === false ? " · menor" : ""}
                      {solicitudes.some((s) => s.athleteId === a.id) ? " · lo pidió" : ""}
                    </option>
                  ))}
                </select>
              </Fila>
            ) : null}
            {para === "externo" && !desde ? (
              <>
                <Fila etiqueta="Etiqueta" id="lanzar-etiqueta">
                  <Input id="lanzar-etiqueta" value={etiqueta} maxLength={60} disabled={pendiente} onChange={(e) => setEtiqueta(e.target.value)} className="h-11" />
                </Fila>
                <Fila etiqueta="Edad">
                  <div className="flex flex-col gap-1.5">
                    <div role="radiogroup" aria-label="Edad" className="flex flex-wrap gap-1.5">
                      {EDADES_DEL_EXTERNO.map((e) => (
                        <OptionButton key={e} selected={edad === e} disabled={pendiente} onClick={() => setEdad(edad === e ? null : e)}>
                          {ROTULO_DE_EDAD[e]}
                        </OptionButton>
                      ))}
                    </div>
                    {edad === "menos_de_14" ? <p className="text-sm text-destructive">{SIN_EXTERNO_MENOR_DE_14}</p> : null}
                  </div>
                </Fila>
                <Fila etiqueta="Privacidad">
                  <div className="flex flex-col gap-2">
                    <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
                      <input type="checkbox" className="size-5 shrink-0" checked={informado} disabled={pendiente} onChange={(e) => setInformado(e.target.checked)} />
                      <span>{CASILLA_DEL_EXTERNO}</span>
                    </label>
                    {avisoDelExterno ? <CopiarAviso texto={avisoDelExterno} disabled={pendiente} /> : null}
                  </div>
                </Fila>
              </>
            ) : null}
            {personal ? (
              <>
                <Fila etiqueta={PREGUNTA.objetivo} delAtleta={suya("objetivo", r.objetivo)}>
                  <Tramos clave="objetivo" etiqueta="Objetivo" valor={r.objetivo} onChange={(v) => poner("objetivo", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta={PREGUNTA.tiempo_objetivo_min} delAtleta={suya("tiempo_objetivo_min", tiempoMin)}>
                  <div className="flex items-center gap-1.5">
                    {numero(objetivo[0], (v) => setObjetivo([v, objetivo[1], ""]), "Horas")}
                    <span className="text-muted-foreground">h</span>
                    {numero(objetivo[1], (v) => setObjetivo([objetivo[0], v, ""]), "Minutos")}
                    <span className="text-muted-foreground">min</span>
                  </div>
                </Fila>
                <Fila etiqueta={PREGUNTA.marca_s} delAtleta={suya("marca_s", marcaS) && suya("marca_distancia", r.marca_distancia)}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tramos clave="marca_distancia" etiqueta={PREGUNTA.marca_distancia} valor={r.marca_distancia} onChange={(v) => poner("marca_distancia", v)} disabled={pendiente} />
                    {numero(marca[0], (v) => setMarca([v, marca[1], marca[2]]), "Horas de la marca", "w-14")}
                    <span className="text-muted-foreground">h</span>
                    {numero(marca[1], (v) => setMarca([marca[0], v, marca[2]]), "Minutos de la marca", "w-14")}
                    <span className="text-muted-foreground">min</span>
                    {numero(marca[2], (v) => setMarca([marca[0], marca[1], v]), "Segundos de la marca", "w-14")}
                    <span className="text-muted-foreground">s</span>
                  </div>
                </Fila>
                <Fila etiqueta={PREGUNTA.experiencia} delAtleta={suya("experiencia", r.experiencia)}>
                  <Tramos clave="experiencia" etiqueta="Experiencia" valor={r.experiencia} onChange={(v) => poner("experiencia", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta={PREGUNTA.volumen_semanal_h} delAtleta={suya("volumen_semanal_h", r.volumen_semanal_h)}>
                  <Tramos clave="volumen_semanal_h" etiqueta="Volumen semanal" valor={r.volumen_semanal_h} onChange={(v) => poner("volumen_semanal_h", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta={PREGUNTA.sesion_larga_min} delAtleta={suya("sesion_larga_min", r.sesion_larga_min)}>
                  <Tramos clave="sesion_larga_min" etiqueta="Sesión larga" valor={r.sesion_larga_min} onChange={(v) => poner("sesion_larga_min", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta={PREGUNTA.hidratos_entreno_g_h} delAtleta={suya("hidratos_entreno_g_h", r.hidratos_entreno_g_h)}>
                  <Tramos clave="hidratos_entreno_g_h" etiqueta="Hidratos en entreno" valor={r.hidratos_entreno_g_h} onChange={(v) => poner("hidratos_entreno_g_h", v)} disabled={pendiente} />
                </Fila>
                <Fila etiqueta={PREGUNTA.productos} delAtleta={delAtleta !== null && (delAtleta.productos?.length ?? 0) > 0 && mismosProductos(delAtleta.productos, r.productos)}>
                  <EditorDeProductos catalogo={productos} valor={r.productos ?? []} onChange={(v) => setR((x) => ({ ...x, productos: v }))} disabled={pendiente} />
                </Fila>
                <Fila etiqueta={PREGUNTA.cafeina_quiere} delAtleta={suya("cafeina_quiere", r.cafeina_quiere) && (r.cafeina_quiere !== "si" || suya("cafeina_probada", r.cafeina_probada))}>
                  <ElegirCafeina quiere={r.cafeina_quiere} probada={r.cafeina_probada} onChange={(v) => setR((x) => ({ ...x, ...v }))} disabled={pendiente} />
                </Fila>
                {conIdeas && bibliotecas ? (
                  <Fila etiqueta="Ideas de hidratos" id="lanzar-ideas">
                    <SelectorDeIdeas id="lanzar-ideas" opciones={bibliotecas.opciones} valor={biblioteca} onChange={setBiblioteca} disabled={pendiente} />
                  </Fila>
                ) : null}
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
        {desde ? (
          <ConfirmarGasto rotulo={pendiente ? "Generando…" : "Generar versión nueva"} titulo="¿Generar una versión nueva?" disabled={pendiente} principal className="min-h-11 px-5" confirmar={generar} />
        ) : (
          <Button size="lg" className="min-h-11 px-5" disabled={pendiente || !catalogo || (para === "atleta" && !atleta) || (para === "externo" && (!etiqueta.trim() || edad === null || edad === "menos_de_14" || !informado))} onClick={generar}>
            {pendiente ? "Generando…" : "Generar borrador"}
          </Button>
        )}
      </div>
    </div>
  );
}
