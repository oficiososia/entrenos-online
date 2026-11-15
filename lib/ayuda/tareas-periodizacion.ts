/**
 * tareas-periodizacion.ts — Las tareas de ayuda de Periodización y grupo,
 * escritas contra la UI de hoy: la temporada (el mapa) de un atleta
 * (`/athletes/[id]/temporada`) y la de un grupo (su ficha, pestaña Temporada:
 * `/athletes/grupos/[id]`), la Foto, la primera semana (biblioteca o el
 * importador de TrainingPeaks), el modal del hueco, «Duplicar» con
 * «Progresar», «Aplicar a los atletas» y «Al reloj». Mismo formato que
 * `tareas-atletas.ts`; las junta `tareas.ts`.
 *
 * Cada tarea empieza en `/athletes` y lista en `pantallas` las de su sitio: si
 * el entrenador ya está en la ficha del grupo o en la temporada del atleta, el
 * paso a paso empieza ahí, y sus primeros pasos («abre el grupo», «abre su
 * ficha») son opcionales y se saltan solos. Lo que solo sale a veces (el
 * borrador sin plan, el marco propuesto, un conflicto) también es opcional.
 */

import type { PasoDeAyuda, TareaDeAyuda } from "@/lib/ayuda/tipos";

const ABRIR_EL_GRUPO: PasoDeAyuda = { donde: "grupo-tarjeta", frase: "Abre el grupo.", opcional: true };
const ABRIR_SU_FICHA: PasoDeAyuda = { donde: "atletas-fila", frase: "Abre su ficha.", opcional: true };
const PESTANA_TEMPORADA: PasoDeAyuda = { donde: "pestana-temporada", frase: "Toca «Temporada»." };
/** La pestaña Grupo es la que abre por defecto: el paso solo hace falta si está en otra. */
const PESTANA_GRUPO: PasoDeAyuda = { donde: "pestana-grupo", frase: "Toca «Grupo».", opcional: true };

const GRUPO = ["/athletes", "/athletes/grupos/[id]"];
const ATLETA = ["/athletes", "/athletes/[id]", "/athletes/[id]/temporada"];

/** Del borrador a «Crear el plan»: solo sale si aún no tiene temporada. */
const CREAR_EL_PLAN: PasoDeAyuda[] = [
  { donde: "mapa-desde", frase: "Elige el lunes en que empieza.", avanza: "siguiente", opcional: true },
  { donde: "mapa-hasta", frase: "Y hasta cuándo va.", avanza: "siguiente", opcional: true },
  { donde: "mapa-crear", frase: "Toca «Crear el plan…».", opcional: true },
  { donde: "mapa-confirmar", frase: "Mira lo que se va a escribir y toca «Crear el plan».", opcional: true },
  { donde: "mapa-bloques", frase: "Ya está. Sus bloques se cambian aquí.", avanza: "siguiente" },
];

export const TAREAS_DE_PERIODIZACION: TareaDeAyuda[] = [
  // ── La pestaña Grupo (15-nov-2026): todo se guarda solo al tocar, sin botón,
  // salvo el material, que lleva su «Guardar material». Lo que el grupo marca
  // lo heredan sus atletas mientras no pongan lo suyo.
  {
    id: "periodizacion-lo-que-decide-el-grupo",
    seccion: "periodizacion",
    titulo: "Fijar el ciclo, los días y las horas del grupo",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["ciclo", "recuperación", "descarga", "horas", "días", "disponibilidad", "grupo"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_GRUPO,
      { donde: "grupo-ciclo", frase: "Elige su ciclo de recuperación: se guarda al tocarlo.", avanza: "siguiente" },
      { donde: "grupo-horas", frase: "Escribe sus horas; se guardan al salir de las tres casillas.", avanza: "siguiente" },
    ],
  },
  {
    id: "periodizacion-semana-tipo-grupo",
    seccion: "periodizacion",
    titulo: "Marcar la semana tipo del grupo",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["semana tipo", "larga", "calidad", "días", "grupo"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_GRUPO,
      {
        donde: "grupo-semana-tipo",
        frase: "Toca el día de la larga y los de calidad de cada deporte: se guarda solo.",
        avanza: "siguiente",
      },
    ],
  },
  {
    id: "periodizacion-tecnica-grupo",
    seccion: "periodizacion",
    titulo: "Marcar la técnica de natación del grupo",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["técnica", "natación", "carencias", "respiración", "patada", "piscina", "grupo"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_GRUPO,
      {
        donde: "grupo-tecnica",
        frase: "Toca lo que trabaja el grupo; sus atletas lo heredan si no tienen lo suyo.",
        avanza: "siguiente",
      },
    ],
  },
  {
    id: "periodizacion-material-grupo",
    seccion: "periodizacion",
    titulo: "Poner el material y entorno del grupo",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["material", "rodillo", "gimnasio", "piscina", "días", "entorno", "grupo"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_GRUPO,
      {
        donde: "grupo-material",
        frase: "Marca su material y sus días; sus atletas lo heredan si no ponen lo suyo.",
        avanza: "siguiente",
      },
      { donde: "material-guardar", frase: "Toca «Guardar material»." },
    ],
  },
  {
    id: "periodizacion-crear-temporada-atleta",
    seccion: "periodizacion",
    titulo: "Crear la temporada de un atleta",
    empieza: "/athletes",
    pantallas: ATLETA,
    palabras: ["plan", "nueva", "empezar", "temporada", "bloques", "periodizar"],
    pasos: [ABRIR_SU_FICHA, PESTANA_TEMPORADA, ...CREAR_EL_PLAN],
  },
  {
    id: "periodizacion-crear-temporada-grupo",
    seccion: "periodizacion",
    titulo: "Crear la temporada de un grupo",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["plan", "nueva", "empezar", "temporada", "bloques", "equipo"],
    pasos: [ABRIR_EL_GRUPO, PESTANA_TEMPORADA, ...CREAR_EL_PLAN],
  },
  {
    id: "periodizacion-carrera-objetivo",
    seccion: "periodizacion",
    titulo: "Poner su carrera objetivo",
    empieza: "/athletes",
    pantallas: ["/athletes/[id]", "/athletes/[id]/temporada", "/athletes/grupos/[id]"],
    palabras: ["carrera", "evento", "competición", "objetivo", "prioridad", "grupo"],
    pasos: [
      { donde: "atletas-fila", frase: "Abre su ficha, o la de su grupo.", opcional: true },
      { donde: "pestana-carreras", frase: "Toca «Carreras»." },
      { donde: "carrera-anadir", frase: "Toca «Añadir evento»." },
      { donde: "carrera-nombre", frase: "Escribe su nombre.", avanza: "siguiente" },
      { donde: "carrera-fecha", frase: "Pon la fecha.", avanza: "siguiente" },
      { donde: "carrera-prioridad", frase: "Prioridad A: es la carrera objetivo.", avanza: "siguiente" },
      { donde: "carrera-guardar", frase: "Toca «Crear evento». Sale en el mapa, en su semana." },
    ],
  },
  {
    id: "periodizacion-mapa",
    seccion: "periodizacion",
    titulo: "Ajustar el mapa: horas, fases, ciclo y subida",
    empieza: "/athletes",
    pantallas: ["/athletes/[id]/temporada", "/athletes/grupos/[id]"],
    palabras: ["horas", "fases", "bloque", "ciclo", "descarga", "carga", "subida", "progresión", "%"],
    pasos: [
      { donde: "atletas-fila", frase: "Abre su ficha, o la de su grupo.", opcional: true },
      PESTANA_TEMPORADA,
      { donde: "mapa-bloques", frase: "Toca un bloque para sus semanas; arrastra su borde para alargarlo.", avanza: "siguiente" },
      { donde: "mapa-deportes", frase: "Toca la casilla de un deporte: su fase y su zona.", avanza: "siguiente" },
      { donde: "mapa-tipo", frase: "El ciclo: toca una semana para pasarla de carga a descarga.", avanza: "siguiente" },
      { donde: "mapa-horas", frase: "Toca las horas de una semana para ponerlas a mano.", avanza: "siguiente" },
      { donde: "mapa-subida", frase: "Subida por semana: suave, la tuya, rápida o tu %.", avanza: "siguiente" },
      { donde: "mapa-guardar", frase: "Toca «Guardar cambios…».", opcional: true },
      { donde: "mapa-confirmar", frase: "Mira lo que cambia y toca «Guardar los cambios».", opcional: true },
    ],
  },
  {
    id: "periodizacion-foto",
    seccion: "periodizacion",
    titulo: "Ver la Foto y el reparto de la semana",
    empieza: "/athletes",
    pantallas: ["/athletes/[id]", "/athletes/[id]/temporada"],
    palabras: ["foto", "resumen", "reparto", "volumen", "horas", "km", "zonas"],
    pasos: [
      ABRIR_SU_FICHA,
      PESTANA_TEMPORADA,
      { donde: "temporada-foto", frase: "Toca «Foto»." },
      { donde: "foto-tabla", frase: "Semana a semana: horas, km y sesiones por deporte, y zonas.", avanza: "siguiente" },
      { donde: "temporada-mapa", frase: "Vuelve a «Mapa»." },
      { donde: "semana-reparto", frase: "Bajo cada semana, su reparto por deporte frente al mapa.", avanza: "siguiente" },
    ],
  },
  {
    id: "periodizacion-primera-semana-biblioteca",
    seccion: "periodizacion",
    titulo: "Poner la primera semana desde la biblioteca",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["semana", "añadir", "sesión", "entreno", "biblioteca", "rellenar"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_TEMPORADA,
      { donde: "semana-anadir", frase: "Toca «＋ Añadir» en el día." },
      { donde: "hueco-pide", frase: "Escribe lo que quieres y toca la lupa, o elige deporte.", avanza: "siguiente" },
      { donde: "hueco-poner", frase: "Toca «Poner» en el que quieras." },
      { donde: "semana-duplicar", frase: "Así cada día. Luego «Duplicar» la lleva a las siguientes.", avanza: "siguiente" },
    ],
  },
  {
    id: "periodizacion-importar-de-trainingpeaks",
    seccion: "periodizacion",
    titulo: "Meter entrenos de TrainingPeaks con el importador",
    empieza: "/library",
    pantallas: ["/library", "/library/new"],
    palabras: ["trainingpeaks", "tp", "pegar", "importar", "copiar", "zip", "csv", "export data", "biblioteca", "semana"],
    pasos: [
      { donde: "biblioteca-nuevo", frase: "Toca «Nuevo»." },
      { donde: "biblioteca-importar-tp", frase: "Toca «Importar de TrainingPeaks»." },
      { donde: "importar-tp-fichero", frase: "Elige el ZIP o el CSV de «Export Data», o pégalo debajo.", avanza: "siguiente" },
      { donde: "importar-tp-mirar", frase: "Toca «Ver qué pasaría»: mirar no escribe nada." },
      { donde: "importar-tp-escribir", frase: "Marca las casillas y toca «Escribir en la biblioteca»." },
      { donde: "importar-tp-confirmar", frase: "Toca «Sí, escribir»." },
      { donde: "nav-atletas", frase: "Ya están en tu biblioteca: ponlos en la semana con «＋ Añadir».", avanza: "siguiente" },
    ],
  },
  {
    id: "periodizacion-editar-entreno",
    seccion: "periodizacion",
    titulo: "Editar un entreno del grupo",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["modal", "hueco", "estructura", "marco", "niveles", "nivel", "alternativas", "cambiar"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_TEMPORADA,
      { donde: "hueco-tarjeta", frase: "Toca un entreno para abrirlo." },
      { donde: "hueco-estructura", frase: "Su estructura: cámbiala aquí si quieres.", avanza: "siguiente" },
      { donde: "hueco-marco", frase: "Marco propuesto: «Aceptar» o «Quitar».", avanza: "siguiente", opcional: true },
      { donde: "hueco-niveles", frase: "«Niveles»: lo que le toca a cada atleta.", avanza: "siguiente" },
      { donde: "hueco-nivel", frase: "Toca un nivel para ajustarlo solo para ellos." },
      { donde: "hueco-alternativas", frase: "Toca «Alternativas»: otras de la misma función.", opcional: true },
      { donde: "hueco-guardar", frase: "Toca «Guardar y cerrar»." },
    ],
  },
  {
    id: "periodizacion-duplicar-progresar",
    seccion: "periodizacion",
    titulo: "Duplicar una semana y progresarla",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["duplicar", "copiar", "progresar", "progresión", "meseta", "racha", "regla", "siguientes"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_TEMPORADA,
      { donde: "semana-duplicar", frase: "Toca «Duplicar» en la semana." },
      { donde: "duplicar-cuantas", frase: "Elige a cuántas semanas.", avanza: "siguiente" },
      { donde: "duplicar-progresar", frase: "Enciende «Progresar los entrenos»." },
      { donde: "duplicar-vista", frase: "Revisa: cada etiqueta dice por qué (meseta, racha, regla).", avanza: "siguiente" },
      { donde: "duplicar-nueva", frase: "«nueva»: una sesión que añade para llegar a las horas.", avanza: "siguiente", opcional: true },
      { donde: "duplicar-copia", frase: "Toca una copia para quitarla o editarla.", opcional: true },
      { donde: "duplicar-editor", frase: "«Quitar», o cambia su texto; luego «Hecho».", avanza: "siguiente", opcional: true },
      { donde: "duplicar-confirmar", frase: "Toca «Duplicar». Se deshace desde el aviso." },
    ],
  },
  {
    id: "periodizacion-aplicar",
    seccion: "periodizacion",
    titulo: "Aplicar a los atletas y resolver un conflicto",
    empieza: "/athletes",
    pantallas: GRUPO,
    palabras: ["aplicar", "conflicto", "cambio individual", "mantener", "volver a lo del grupo", "versión"],
    pasos: [
      ABRIR_EL_GRUPO,
      PESTANA_TEMPORADA,
      {
        donde: "grupo-cambios",
        frase: "Tus cambios a un atleta: «Volver a lo del grupo» o «Mantener tu cambio».",
        avanza: "siguiente",
        opcional: true,
      },
      { donde: "grupo-aplicar", frase: "Toca «Aplicar a los atletas»." },
      { donde: "aplicar-resumen", frase: "La vista previa: qué recibe cada atleta. Aún no se escribe nada.", avanza: "siguiente" },
      { donde: "aplicar-conflictos", frase: "En cada conflicto elige: lo del grupo o tu cambio.", avanza: "siguiente", opcional: true },
      { donde: "aplicar-confirmar", frase: "Toca «Aplicar a … atletas»." },
      { donde: "grupo-deshacer", frase: "Si no te gusta, «Deshacer versión» lo vuelve atrás.", avanza: "siguiente", opcional: true },
    ],
  },
  {
    id: "periodizacion-publicar-semana",
    seccion: "periodizacion",
    titulo: "Publicar la semana en intervals.icu",
    empieza: "/athletes",
    pantallas: ATLETA,
    palabras: ["publicar", "reloj", "intervals", "icu", "garmin", "mandar", "enviar"],
    pasos: [
      ABRIR_SU_FICHA,
      PESTANA_TEMPORADA,
      { donde: "semana-al-reloj", frase: "Toca «Al reloj» en su semana: va a intervals.icu y a su reloj." },
      { donde: "semana-estado-icu", frase: "Aquí ves cuántas se publicaron.", avanza: "siguiente", opcional: true },
    ],
  },
];
