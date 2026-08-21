import * as React from "react";
import type { Metadata } from "next";

/**
 * Política de privacidad — pública, sin sesión (el grupo `(legal)` no pasa por
 * la puerta de auth).
 *
 * Es gemela de la de la app del atleta
 * (`entrenos-atleta/app/privacidad/page.tsx`), que es la que se declara en el
 * alta de OAuth de intervals.icu. Si se cambia una, hay que cambiar la otra:
 * son dos despliegues del mismo producto y dos versiones distintas de lo mismo
 * serían peor que ninguna.
 *
 * La diferencia entre las dos es a quién le habla: allí al atleta, aquí al
 * entrenador, que además de tener sus propios datos maneja los de sus atletas.
 */

export const metadata: Metadata = {
  title: "Política de privacidad — Entrenos Online",
  description:
    "Qué datos trata Entrenos, para qué, quién los ve y cómo ejercer los derechos.",
};

/**
 * TODO(privacidad): sustituir por el correo de contacto real antes de publicar
 * esta URL en ningún sitio. Se deja vacío a propósito en vez de poner un correo
 * personal por defecto.
 */
const CONTACTO = "(pendiente de rellenar)";

const RESPONSABLE = "Miguel Benito Castellanos";
const ACTUALIZADA = "21 de agosto de 2026";

export default function PrivacyPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Política de privacidad
        </h1>
        <p className="text-sm text-muted-foreground">
          Última actualización: {ACTUALIZADA}
        </p>
      </header>

      <p className="text-sm leading-relaxed text-muted-foreground">
        Entrenos es una plataforma de entrenamiento de triatlón con dos
        aplicaciones: esta, la del entrenador, donde se planifica la temporada, y
        la del atleta, donde ve sus entrenos y se recoge lo que hace. Esta
        política vale para las dos.
      </p>

      <Seccion n={1} titulo="Quién trata los datos">
        <p>
          El responsable es <strong>{RESPONSABLE}</strong>, entrenador, que usa
          esta plataforma para entrenar a sus atletas. Contacto para cualquier
          cuestión sobre datos: <strong>{CONTACTO}</strong>.
        </p>
      </Seccion>

      <Seccion n={2} titulo="Qué datos se tratan y para qué">
        <Dato
          que="Identidad y contacto del atleta"
          detalle="Nombre y apellidos, correo, fecha de nacimiento, sexo y foto si la sube."
          para="Identificarle y poder comunicarse con él."
        />
        <Dato
          que="Perfil deportivo"
          detalle="Peso, nivel por disciplina, umbrales (FTP, ritmo umbral, CSS, frecuencia cardiaca máxima y de reposo), años de experiencia, horas y días disponibles, material y piscina."
          para="Calcular sus zonas y ajustar el plan a lo que puede hacer."
        />
        <Dato
          que="Salud"
          detalle="Lesiones y restricciones anotadas por el atleta o por el entrenador, y el seguimiento del ciclo menstrual si el atleta lo activa."
          para="No prescribir lo que pueda hacerle daño y adaptar la carga."
          especial
        />
        <Dato
          que="Entrenamiento y actividad"
          detalle="Entrenos planificados y ejecutados: duración, distancia, ritmo, potencia, frecuencia cardiaca, cadencia, calorías, vueltas y la ruta GPS cuando la actividad la trae."
          para="Seguir el progreso, medir la carga y comparar lo planificado con lo hecho."
        />
        <Dato
          que="Ubicación"
          detalle="El municipio o las coordenadas que se indiquen, solo al buscar instalaciones o consultar el tiempo."
          para="Encontrar piscinas y pistas cerca y saber qué tiempo va a hacer."
        />
        <Dato
          que="Mensajes"
          detalle="Lo que se escriben entrenador y atleta dentro de la plataforma."
          para="Que puedan hablar sin salir de ella."
        />
        <Dato
          que="Conversaciones con el copiloto"
          detalle="Lo que se le pregunta al asistente de inteligencia artificial y el contexto de entrenamiento que necesita para responder."
          para="Preparar y explicar las sesiones."
        />
        <Dato
          que="Datos técnicos"
          detalle="La sesión y, si se activan los avisos, la suscripción del navegador para poder enviarlos."
          para="Que la plataforma funcione y puedan recibirse notificaciones."
        />
        <p className="pt-2">
          La base legal es la <strong>ejecución de la relación de entrenamiento</strong>.
          Los datos de salud son una categoría especial y se tratan{" "}
          <strong>solo con el consentimiento explícito del atleta</strong>, que
          puede retirarlo cuando quiera.
        </p>
      </Seccion>

      <Seccion n={3} titulo="De dónde salen">
        <p>
          Los introducen el atleta o el entrenador, o llegan de las plataformas que
          el <strong>atleta</strong> conecta: Strava e intervals.icu, que a su vez
          recoge de Garmin, COROS, Wahoo, Polar, Suunto o Zwift. Nada se conecta sin
          su autorización, y puede retirarla cuando quiera desde su app.
        </p>
      </Seccion>

      <Seccion n={4} titulo="Quién los ve">
        <p>
          El atleta y su entrenador. Nadie más. No se venden, no se ceden con fines
          publicitarios y no se usan para entrenar modelos de inteligencia
          artificial.
        </p>
      </Seccion>

      <Seccion n={5} titulo="Proveedores necesarios para que esto funcione">
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            <strong>Supabase</strong> — base de datos y sistema de cuentas.
          </li>
          <li>
            <strong>Vercel</strong> — alojamiento de las dos aplicaciones.
          </li>
          <li>
            <strong>OpenAI</strong> — el copiloto y el dictado por voz. Recibe el
            contexto de entrenamiento necesario para responder y, según sus
            condiciones para la API, no lo usa para entrenar sus modelos.
          </li>
          <li>
            <strong>intervals.icu</strong> — cuando el atleta conecta su cuenta:
            para dejar su plan en el calendario (y que baje a su reloj) y leer sus
            actividades.
          </li>
          <li>
            <strong>Strava</strong> — cuando el atleta conecta su cuenta: para leer
            sus actividades.
          </li>
          <li>
            <strong>Open-Meteo</strong> y <strong>OpenStreetMap</strong> —
            meteorología e instalaciones deportivas. Reciben una coordenada, nunca
            una identidad.
          </li>
        </ul>
        <p className="pt-2">
          Algunos de estos proveedores están fuera de la Unión Europea. En ese caso
          la transferencia se ampara en las cláusulas contractuales tipo aprobadas
          por la Comisión Europea.
        </p>
      </Seccion>

      <Seccion n={6} titulo="Cuánto tiempo se conservan">
        <p>
          Mientras dure la relación de entrenamiento, y después el tiempo necesario
          para mantener el histórico deportivo. A petición del atleta, se borran.
        </p>
      </Seccion>

      <Seccion n={7} titulo="Derechos">
        <p>
          Acceso, rectificación, supresión, oposición, limitación y portabilidad.
          Para ejercerlos, escribir a <strong>{CONTACTO}</strong>. También cabe
          reclamar ante la Agencia Española de Protección de Datos (
          <a
            href="https://www.aepd.es"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            aepd.es
          </a>
          ).
        </p>
      </Seccion>

      <Seccion n={8} titulo="Cambios en esta política">
        <p>
          Si cambia algo importante se avisa dentro de la plataforma, y aquí siempre
          está la fecha de la última revisión.
        </p>
      </Seccion>
    </div>
  );
}

function Seccion({
  n,
  titulo,
  children,
}: {
  n: number;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-foreground">
        {n}. {titulo}
      </h2>
      <div className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

function Dato({
  que,
  detalle,
  para,
  especial = false,
}: {
  que: string;
  detalle: string;
  para: string;
  /** Categoría especial del RGPD (salud): se marca, porque cambia las reglas. */
  especial?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-l-2 border-border pl-3">
      <p className="text-sm font-medium text-foreground">
        {que}
        {especial ? (
          <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-normal text-amber-700 dark:text-amber-300">
            datos de salud
          </span>
        ) : null}
      </p>
      <p>{detalle}</p>
      <p className="text-muted-foreground/80">Para qué: {para}</p>
    </div>
  );
}
