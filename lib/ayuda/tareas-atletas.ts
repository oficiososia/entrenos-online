/**
 * tareas-atletas.ts — Las tareas de ayuda de la sección Atletas, escritas
 * contra la UI de `/athletes` y de la ficha del atleta (`/athletes/[id]`) tal
 * como está. Cada `donde` es un `data-ayuda` puesto en el elemento real; si
 * se cambia la pantalla, `selectores.test.ts` avisa. Las junta `tareas.ts`.
 */

import type { TareaDeAyuda } from "@/lib/ayuda/tipos";

const ABRIR_SU_FICHA = { donde: "atletas-fila", frase: "Abre su ficha." } as const;

export const TAREAS_DE_ATLETAS: TareaDeAyuda[] = [
  {
    id: "atletas-alta-a-mano",
    seccion: "atletas",
    titulo: "Dar de alta un atleta a mano",
    empieza: "/athletes",
    palabras: ["nuevo", "crear", "ficha", "añadir"],
    pasos: [
      { donde: "atletas-nuevo", frase: "Toca «Nuevo atleta»." },
      { donde: "alta-nombre", frase: "Escribe su nombre y sus apellidos.", avanza: "siguiente" },
      { donde: "alta-email", frase: "Pon su correo: con él entra en su app.", avanza: "siguiente" },
      { donde: "alta-crear", frase: "Toca «Crear atleta». Te lleva a su ficha." },
    ],
  },
  {
    id: "atletas-alta-invitacion",
    seccion: "atletas",
    titulo: "Invitar a un atleta con un enlace",
    empieza: "/athletes",
    palabras: ["alta", "cuestionario", "nuevo", "grupo", "enlace"],
    pasos: [
      { donde: "atletas-invitar", frase: "Toca «Invitar»." },
      { donde: "invitar-tipo", frase: "Elige «Una persona» o «Grupo».", avanza: "siguiente" },
      { donde: "invitar-para", frase: "Escribe para quién es.", avanza: "siguiente", opcional: true },
      { donde: "invitar-crear", frase: "Toca «Crear enlace»." },
      { donde: "invitar-copiar", frase: "Cópialo y mándaselo. Lo que rellene te llega a «Por verificar»." },
    ],
  },
  {
    id: "atletas-enlace-de-ficha",
    seccion: "atletas",
    titulo: "Mandarle el enlace de ficha y verificarla",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["cuestionario", "completar", "verificar", "por verificar"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "ficha-acceso-copiar", frase: "Toca «Mandar enlace de ficha» y pégaselo." },
      { donde: "nav-atletas", frase: "Cuando la mande, vuelve a Atletas." },
      { donde: "altas-fila", frase: "Tócala en «Por verificar»." },
      { donde: "alta-nivel", frase: "Ponle su nivel en cada deporte.", avanza: "siguiente", opcional: true },
      { donde: "alta-confirmar", frase: "Toca «Crear atleta» o «Completar ficha»." },
    ],
  },
  {
    id: "atletas-enlace-de-acceso",
    seccion: "atletas",
    titulo: "Copiar su enlace de acceso a la app",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["entrar", "app del atleta", "contraseña", "acceso"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "ficha-acceso-copiar", frase: "Toca «Copiar enlace de acceso» y mándaselo: vale una vez." },
    ],
  },
  {
    id: "atletas-intervals",
    seccion: "atletas",
    titulo: "Emparejarlo con intervals.icu y comprobar su reloj",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["garmin", "coros", "wahoo", "reloj", "icu", "conectar"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "ficha-conexiones", frase: "Esto es su conexión con intervals.icu.", avanza: "siguiente" },
      { donde: "icu-buscar", frase: "Toca «Buscar su cuenta»: lo empareja por su correo.", opcional: true },
      { donde: "icu-comprobar", frase: "Toca «Comprobar ahora»." },
      { donde: "icu-estado", frase: "Aquí ves si el entreno le baja al reloj.", avanza: "siguiente" },
    ],
  },
  {
    id: "atletas-grupo-y-excepcion",
    seccion: "atletas",
    titulo: "Meterlo en un grupo y fijar una excepción de días u horas",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["mover", "grupo", "disponibilidad", "horas", "días", "excepción"],
    pasos: [
      { donde: "atletas-seleccionar", frase: "Marca su casilla." },
      { donde: "atletas-mover-grupo", frase: "Toca «Mover a grupo»." },
      { donde: "atletas-grupo-destino", frase: "Elige el grupo." },
      ABRIR_SU_FICHA,
      {
        donde: "ficha-excepcion-dias-horas",
        frase: "Toca «Fijar excepción para este atleta»: mandan sus días y sus horas.",
        opcional: true,
      },
      { donde: "ficha-disponibilidad", frase: "Cambia sus días o sus horas.", avanza: "siguiente" },
      { donde: "ficha-guardar", frase: "Toca «Guardar cambios»." },
    ],
  },
  {
    id: "atletas-tecnica-y-material-propios",
    seccion: "atletas",
    titulo: "Ponerle su propia técnica o su material (si no, manda el del grupo)",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["técnica", "natación", "material", "heredar", "del grupo", "propio", "excepción"],
    pasos: [
      ABRIR_SU_FICHA,
      {
        donde: "ficha-tecnica",
        frase: "Lo marcado «Del grupo» es del grupo; tócalo y pasa a ser suyo.",
        avanza: "siguiente",
      },
      {
        donde: "ficha-material",
        frase: "Igual con el material: cada apartado «Del grupo» se hace suyo al tocarlo.",
        avanza: "siguiente",
      },
      { donde: "material-guardar", frase: "Toca «Guardar material».", opcional: true },
    ],
  },
  {
    id: "atletas-lesion",
    seccion: "atletas",
    titulo: "Registrar una lesión",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["lesión", "dolor", "restricción", "baja"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "lesion-anadir", frase: "Toca «Añadir lesión»." },
      { donde: "lesion-zona", frase: "Elige la zona.", avanza: "siguiente" },
      { donde: "lesion-diagnostico", frase: "Escribe el diagnóstico.", avanza: "siguiente" },
      { donde: "lesion-guardar", frase: "Toca «Registrar lesión»." },
    ],
  },
];
