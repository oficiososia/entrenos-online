/**
 * EL INFORME EN A4, para ENTREGARLO EN PDF (MOTOR-UNICO.md §5.4, canal
 * `pdf`; D4: el externo lo recibe así, por WhatsApp, sin guardar su correo).
 * Pinta la versión APROBADA (`versiones.final`): lo que verá la persona, sin
 * reglas, grados ni orígenes, y sin las secciones ocultas. El navegador lo
 * guarda en PDF («Guardar en PDF» de `acciones-del-pdf.tsx`), sin
 * dependencias, como el informe de Nexo.
 *
 * Los textos legales (descargo, a quién consultar, la bebida y las señales de
 * alarma: TEXTOS.md §4.1–§4.3) NO se escriben aquí: salen de `guia-textos.ts`.
 * El calendario y el día D, de `informe-denso.tsx` sin trazas. Es papel: se
 * ve claro también con el tema oscuro (los tokens se fijan a neutros). Lo monta
 * `app/(app)/competiciones/[id]/imprimir/page.tsx`.
 */
import { CONSULTA_ANTES, DESCARGO_CORTO, PAUTAS_DE_COMER_Y_BEBER, PRUEBA_CORTA, SENALES_DE_ALARMA } from "@/lib/preparacion-carrera/guia-textos";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import type { CifrasDelInforme, FotoDeLaCarrera, RespuestasDelFormulario, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";

import { CalendarioDelPlan, DiaDeLaCarrera, filasDeCifras } from "./informe-denso";

export interface DatosDelInformeA4 {
  carrera: FotoDeLaCarrera;
  cifras: CifrasDelInforme;
  secciones: readonly SeccionDelInforme[];
  respuestas: RespuestasDelFormulario;
  version: number;
  /** AAAA-MM-DD de la aprobación. */
  fecha: string | null;
}

/** El id que deja ver la hoja al imprimir (la página oculta todo lo demás). */
export const ID_DE_LA_HOJA = "informe-a4";

export function InformeA4({ datos }: { datos: DatosDelInformeA4 }) {
  const { carrera, cifras, version, fecha } = datos;
  const plan = (cifras.plan ?? null) as PlanDelInforme | null;
  const secciones = datos.secciones.filter((s) => s.visible !== false && s.texto.trim() !== "");
  // A la persona, solo las cifras que hay: ni «—», ni «sin fijar», ni el motivo en clave («sin_datos»).
  const filas = plan ? filasDeCifras(plan, cifras, datos.respuestas).filter((f) => f.valor !== "—" && f.valor !== "sin fijar" && !/^[a-z]+_[a-z_]+$/.test(f.valor)) : [];
  const fuentes = [...new Set(secciones.flatMap((s) => s.fuentes ?? []))];
  const corta = cifras.hidratacion?.motivo === "menos_de_60_min";

  return (
    <article id={ID_DE_LA_HOJA} lang="es" className="mx-auto w-full max-w-[210mm] bg-white p-[14mm] [--border:var(--color-neutral-300)] [--foreground:var(--color-neutral-900)] [--muted-foreground:var(--color-neutral-600)] text-[13px] leading-snug text-neutral-900 shadow-sm print:p-0 print:shadow-none">
      <header className="flex flex-col gap-1 border-b border-neutral-300 pb-3">
        <h1 className="text-2xl font-bold tracking-tight">{carrera.nombre}</h1>
        <p className="text-sm text-neutral-700">
          {[carrera.distancia_oficial, carrera.fecha ? fmtFecha(carrera.fecha) : null, carrera.ciudad, carrera.hora_salida ? `salida ${carrera.hora_salida}` : null].filter(Boolean).join(" · ")}
        </p>
        <p className="text-xs text-neutral-600">
          Versión {version}
          {fecha ? ` · ${fmtFecha(fecha, true, false)}` : ""}
          {cifras.clima ? ` · ${cifras.clima.origen === "prevision" ? "con la previsión del tiempo" : "con el tiempo típico del mes"}` : ""}
        </p>
      </header>

      <aside aria-label="Antes de usar este informe" className="mt-3 rounded border border-neutral-400 p-3 text-xs">
        <p className="font-semibold">{DESCARGO_CORTO}</p>
        <p className="mt-1">{CONSULTA_ANTES}</p>
      </aside>

      {filas.length > 0 ? (
        <table className="mt-4 w-full border-collapse text-sm">
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave} className="border-t border-neutral-200">
                <th scope="row" className="w-40 py-1 pr-3 text-left font-normal text-neutral-600">{f.dato}</th>
                <td className="py-1 font-semibold tabular-nums">{f.valor}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <div className="mt-4 flex flex-col gap-3">
        {secciones.map((s) => (
          <section key={s.clave} aria-label={s.titulo} className="break-inside-avoid">
            <h2 className="text-base font-semibold">{s.titulo}</h2>
            <p className="whitespace-pre-line">{s.texto}</p>
          </section>
        ))}
      </div>

      <aside aria-label="Sobre la bebida" className="mt-4 break-inside-avoid rounded border border-neutral-400 p-3 text-xs">
        {corta ? (
          <p>{PRUEBA_CORTA}</p>
        ) : (
          <ul className="list-disc pl-4">
            {PAUTAS_DE_COMER_Y_BEBER.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        <p className="mt-1 font-semibold">{SENALES_DE_ALARMA}</p>
      </aside>

      {plan ? (
        <div className="mt-4 break-inside-avoid">
          <CalendarioDelPlan plan={plan} carrera={carrera} />
        </div>
      ) : null}
      <div className="mt-4 break-inside-avoid">
        <DiaDeLaCarrera cifras={cifras} />
      </div>

      <footer className="mt-6 border-t border-neutral-300 pt-2 text-[11px] text-neutral-600">
        {fuentes.length > 0 ? <p className="break-all">Fuentes: {fuentes.join(" · ")}</p> : null}
        {carrera.normativa_url ? <p className="break-all">Reglamento oficial: {carrera.normativa_url}</p> : null}
        <p className="mt-1">{DESCARGO_CORTO}</p>
      </footer>
    </article>
  );
}
