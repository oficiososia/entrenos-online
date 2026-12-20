"use client";

/**
 * panel-hueco-grupo.tsx — el «＋ Añadir» de un día del PLAN DEL GRUPO: qué
 * poner. El MISMO diálogo centrado que el «＋» de la semana de un atleta
 * (`panel-del-hueco.tsx`), con sus mismas piezas (selector-del-hueco.tsx):
 *   · arriba, «Pide un entreno» (components/library/pide-un-entreno.tsx): busca
 *     y pone en N10, y la tabla de niveles es la del detalle (los del grupo con
 *     sus nombres y N10);
 *   · el selector deporte → zona → tipo, solo con lo que existe en su
 *     biblioteca; con los tres, los peldaños de esa celda en N10 y el detalle
 *     de uno, con una fila por cada nivel que hay en el grupo (y los nombres
 *     de quien está en él) más N10 de referencia;
 *   · las sugerencias por reglas de su biblioteca, cada una con su entreno
 *     ENTERO antes de ponerla (`SugerenciasDeDisciplina` /
 *     `TarjetaDeSugerencia`); aquí salen del sugeridor del grupo
 *     (lib/grupos/sugeridor-del-grupo.ts), al nivel de referencia del grupo
 *     (la mediana de sus atletas), y cada paso del selector las acota;
 *   · el buscador de su biblioteca (`BuscadorDeBiblioteca`, el mismo, acotado
 *     por el selector);
 *   · texto libre (fuerza, «test en pista»): el mismo para todos.
 * Lo que cambia es qué escribe «Poner»: un HUECO (la escalera y el peldaño
 * del entreno elegido; desde el detalle, el de N10, así que `nivel_ref` = 10),
 * con «Deshacer»; a cada atleta le llegará el de su nivel al «Aplicar». Tras
 * «Poner» el diálogo se cierra. Con «Opcional» encendido (decisión 15), la
 * sesión se pone ya marcada opcional (`marcarHuecoOpcionalAction`). Lo monta
 * `plan-del-grupo.tsx` (y la semana del grupo de la Temporada).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { BuscadorDeBiblioteca } from "@/components/periodization/buscador-de-biblioteca";
import { SugerenciasDeDisciplina } from "@/components/periodization/panel-del-hueco";
import {
  CabeceraDelHueco,
  CeldaDelHuecoVista,
  CuerpoDelHueco,
  DialogoDelHueco,
  SelectorDelHueco,
  useCeldasDelHueco,
} from "@/components/periodization/selector-del-hueco";
import { formatLongDate } from "@/lib/periodization/utils";
import { PideUnEntreno } from "@/components/library/pide-un-entreno";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";
import {
  SIN_SELECCION,
  bloqueDelHueco,
  celdaElegida,
  deporteConCatalogo,
  disciplinaDelPedido,
  textoInicialDelDia,
  nivelesDelGrupo,
  sugerenciasDeLaSeleccion,
  tiposDeLaZona,
  type SeleccionDelHueco,
} from "@/lib/periodization/selector-del-hueco";
import type { SugerenciaParaPantalla } from "@/lib/periodization/sugeridor-de-huecos-datos";
import type { SugerenciasDelGrupo } from "@/lib/grupos/sugeridor-del-grupo";
import {
  ponerHuecoAction,
  quitarHuecoAction,
  sugerenciasParaHuecoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { marcarHuecoOpcionalAction } from "@/app/(app)/temporada/opcional-actions";
import type { HuecoAbiertoDelGrupo } from "./semanas-del-grupo";

type DisciplinaDelHueco = "natacion" | "ciclismo" | "carrera" | "gimnasio";
const NOMBRE: Record<DisciplinaDelHueco, string> = { natacion: "Natación", carrera: "Carrera", ciclismo: "Bici", gimnasio: "Fuerza" };

export function PanelHuecoDelGrupo({
  hueco,
  onClose,
  grupoId,
  planId,
  conOpcional = false,
}: {
  hueco: HuecoAbiertoDelGrupo | null;
  onClose: () => void;
  grupoId: string;
  planId: string;
  /** ¿Se ofrece «Opcional»? (la base tiene la columna: lo dicen los huecos leídos). */
  conOpcional?: boolean;
}) {
  return (
    <DialogoDelHueco abierto={hueco != null} onClose={onClose}>
      {hueco ? (
        <Contenido
          key={`${hueco.microcycleId}|${hueco.dia}`}
          hueco={hueco}
          grupoId={grupoId}
          planId={planId}
          conOpcional={conOpcional}
          onClose={onClose}
        />
      ) : null}
    </DialogoDelHueco>
  );
}

function Contenido({
  hueco,
  grupoId,
  planId,
  conOpcional,
  onClose,
}: {
  hueco: HuecoAbiertoDelGrupo;
  grupoId: string;
  planId: string;
  conOpcional: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [opcional, setOpcional] = React.useState(false);
  const [respuesta, setRespuesta] = React.useState<
    { tipo: "cargando" } | { tipo: "ok"; data: SugerenciasDelGrupo } | { tipo: "error"; error: string }
  >({ tipo: "cargando" });
  const [seleccion, setSeleccion] = React.useState<SeleccionDelHueco>(SIN_SELECCION);
  const cargarCelda = useCeldasDelHueco();

  React.useEffect(() => {
    let vivo = true;
    sugerenciasParaHuecoDelGrupoAction({ grupoId, planId, microcycleId: hueco.microcycleId, dia: hueco.dia })
      .then((r) => vivo && setRespuesta(r.ok ? { tipo: "ok", data: r.data } : { tipo: "error", error: r.error }))
      .catch(() => vivo && setRespuesta({ tipo: "error", error: "No he podido calcular las sugerencias." }));
    return () => {
      vivo = false;
    };
  }, [grupoId, planId, hueco.microcycleId, hueco.dia]);

  /** Pone el hueco y cierra; `true` si quedó puesto. «Deshacer» lo quita (y llama a `alDeshacer`). */
  async function poner(
    entrada: {
      workoutId?: number | null;
      titulo?: string | null;
      disciplina?: DisciplinaDelHueco | null;
      duracionPedidaS?: number | null;
      marcoEditado?: MarcoEditado | null;
    },
    alDeshacer?: () => void,
  ): Promise<boolean> {
    const r = await ponerHuecoAction({ grupoId, planId, microcycleId: hueco.microcycleId, dia: hueco.dia, ...entrada });
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    if (r.data.aviso) toast.warning(r.data.aviso, { duration: 15_000 });
    if (conOpcional && opcional) {
      const o = await marcarHuecoOpcionalAction(grupoId, r.data.id, true);
      if (!o.ok) toast.error(o.error);
    }
    // La misma frase que el diálogo del atleta («Puesto el …»).
    toast.success(`Puesto el ${formatLongDate(hueco.fecha)}.`, {
      description: "Pendiente de aplicar",
      duration: 15_000,
      action: {
        label: "Deshacer",
        onClick: () =>
          void quitarHuecoAction(grupoId, r.data.id).then((d) => {
            if (!d.ok) toast.error(d.error);
            alDeshacer?.();
            router.refresh();
          }),
      },
    });
    router.refresh();
    onClose();
    return true;
  }

  const datos = respuesta.tipo === "ok" ? respuesta.data : null;
  const niveles = React.useMemo(() => datos?.niveles ?? {}, [datos]);
  const miembros = datos?.miembros;
  const paraElGrupo = React.useCallback(
    (d: string) => ({ tipo: "grupo" as const, niveles: nivelesDelGrupo(miembros ?? [], d) }),
    [miembros],
  );
  // `undefined` mientras llega; `null` si no se pudo leer.
  const menu = datos ? datos.menu : respuesta.tipo === "error" ? null : undefined;
  const celda = celdaElegida(seleccion);
  const nombreDelTipo =
    tiposDeLaZona(menu ?? null, seleccion.deporte, seleccion.zona).find((t) => t.objetivo === seleccion.objetivo)?.nombre ??
    seleccion.objetivo ??
    "";

  /** Una sugerencia del grupo como hueco: su entreno, o lo copiado de la semana pasada. */
  function ponerSugerencia(s: SugerenciaParaPantalla, alDeshacer: () => void): Promise<boolean> {
    const copiado = s.copiarDe ? (datos?.copiables[s.copiarDe] ?? null) : null;
    const workoutId = s.workoutId ?? copiado?.workoutId ?? null;
    if (workoutId != null) return poner({ workoutId }, alDeshacer);
    if (copiado?.titulo) {
      return poner({ titulo: copiado.titulo, disciplina: copiado.disciplina as DisciplinaDelHueco }, alDeshacer);
    }
    toast.error("Esa sugerencia no tiene entreno que poner.");
    return Promise.resolve(false);
  }

  return (
    <>
      <CabeceraDelHueco
        titulo={`Nueva sesión · ${formatLongDate(hueco.fecha)}`}
        subtitulo={
          <>
            {hueco.etiquetaSemana}
            {datos
              ? ` · ${datos.semana.fase} · ${
                  datos.semana.deload
                    ? "semana de descarga"
                    : `semana ${datos.semana.weekInBlock} de ${datos.semana.loadWeeksInBlock} de carga`
                }`
              : null}
          </>
        }
      />
      <CuerpoDelHueco>
        {conOpcional ? (
          <label className="flex min-h-11 w-fit items-center gap-2 text-sm">
            <Switch checked={opcional} onCheckedChange={setOpcional} aria-label="Opcional: no cuenta como no hecha ni suma a lo previsto" />
            Opcional
          </label>
        ) : null}
        <PideUnEntreno
          textoInicial={textoInicialDelDia(datos?.pedidosDelDia, seleccion.deporte)}
          disciplina={disciplinaDelPedido(seleccion.deporte)}
          zona={seleccion.zona}
          objetivo={seleccion.objetivo}
          paraQuien={paraElGrupo}
          para={{ tipo: "grupo", id: grupoId }}
          fecha={hueco.fecha}
          bloque={bloqueDelHueco(datos?.semana)}
          // En N10: el hueco guarda su escalera y su peldaño (`nivel_ref` = 10)
          // y cada atleta recibe el suyo al «Aplicar», con la duración que
          // pidió (`duracion_pedida_s` → su `planned_duration_s`) y el marco que
          // editó en «lo que se copia» (`marco_editado`, alrededor de SU principal).
          onPoner={async (e) => {
            await poner({
              workoutId: e.workout_id,
              ...(e.duracion_s != null ? { duracionPedidaS: Math.round(e.duracion_s) } : {}),
              ...(e.marco ? { marcoEditado: e.marco } : {}),
            });
          }}
        />

        <SelectorDelHueco menu={menu} seleccion={seleccion} onCambio={setSeleccion} />

        {celda ? (
          <CeldaDelHuecoVista
            key={`${celda.disciplina}|${celda.zona}|${celda.objetivo}`}
            coord={celda}
            nombre={nombreDelTipo}
            modo={{ tipo: "grupo", niveles: nivelesDelGrupo(datos?.miembros ?? [], celda.disciplina) }}
            cargar={cargarCelda}
            // El de N10: el hueco guarda su escalera y su peldaño, y cada
            // atleta recibe el suyo al «Aplicar» (lib/grupos/hueco.ts).
            alPoner={(workoutId) => poner({ workoutId })}
          />
        ) : (
          <section aria-label="Sugerencias" className="flex flex-col gap-3">
            {respuesta.tipo === "cargando" ? (
              <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Buscando en tu biblioteca…
              </div>
            ) : respuesta.tipo === "error" ? (
              <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">{respuesta.error}</p>
            ) : (
              sugerenciasDeLaSeleccion(
                respuesta.data.porDisciplina.filter((d) => d.disciplina !== "fuerza"),
                seleccion,
              ).map((d) => (
                <SugerenciasDeDisciplina
                  key={d.disciplina}
                  disciplina={d.disciplina}
                  sugerencias={d.sugerencias}
                  nota={d.nota}
                  nivel={niveles[d.disciplina] ?? null}
                  alPoner={ponerSugerencia}
                />
              ))
            )}
          </section>
        )}

        {deporteConCatalogo(seleccion.deporte) ? (
          <>
            <Separator />
            <section aria-labelledby="buscar-grupo" className="flex flex-col gap-2">
              <h3 id="buscar-grupo" className="text-sm font-semibold text-foreground">
                Buscar en tu biblioteca
              </h3>
              <BuscadorDeBiblioteca
                microcycleId={hueco.microcycleId}
                date={hueco.fecha}
                periodizationId={null}
                athleteLevels={niveles}
                filtro={{ disciplina: seleccion.deporte, zona: seleccion.zona, objetivo: seleccion.objetivo }}
                alElegir={async (w) => {
                  await poner({ workoutId: w.id });
                }}
              />
            </section>
          </>
        ) : null}

        <Separator />

        <TextoLibre
          key={seleccion.deporte ?? "todos"}
          inicial={seleccion.deporte === "fuerza" || seleccion.deporte == null ? "gimnasio" : seleccion.deporte}
          onPoner={(titulo, disciplina) => poner({ titulo, disciplina })}
        />
      </CuerpoDelHueco>
    </>
  );
}

function TextoLibre({
  inicial,
  onPoner,
}: {
  inicial: DisciplinaDelHueco;
  onPoner: (titulo: string, disciplina: DisciplinaDelHueco) => Promise<boolean>;
}) {
  const [titulo, setTitulo] = React.useState("");
  const [disciplina, setDisciplina] = React.useState<DisciplinaDelHueco>(inicial);
  const [pendiente, startTransition] = React.useTransition();
  return (
    <section aria-labelledby="libre-grupo" className="flex flex-col gap-2">
      <h3 id="libre-grupo" className="text-sm font-semibold text-foreground">
        Texto libre
      </h3>
      <div className="flex flex-wrap gap-1.5">
        {(["gimnasio", "carrera", "ciclismo", "natacion"] as const).map((d) => (
          <Button
            key={d}
            size="sm"
            className="min-h-11"
            variant={disciplina === d ? "default" : "outline"}
            onClick={() => setDisciplina(d)}
            aria-pressed={disciplina === d}
          >
            {NOMBRE[d]}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={200}
          placeholder="Fuerza A · Test de 3 km en pista…"
          aria-label="Qué es"
          className="min-h-11"
        />
        <Button
          size="sm"
          className="min-h-11"
          disabled={pendiente || titulo.trim().length === 0}
          onClick={() =>
            startTransition(async () => {
              if (await onPoner(titulo.trim(), disciplina)) setTitulo("");
            })
          }
        >
          {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Poner
        </Button>
      </div>
    </section>
  );
}
