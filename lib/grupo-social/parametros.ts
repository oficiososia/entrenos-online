// ESPEJO en entrenos-atleta/lib/grupo-social/parametros.ts — idéntico (ORIGINAL aquí, 1-nov-2026; la copia la hace la tanda de Nexo con la cabecera «// ESPEJO de entrenos-online/lib/grupo-social/parametros.ts — idéntico»). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LOS PARÁMETROS de la sección social del grupo: los umbrales que el dueño dijo
 * que son configurables y NO constantes enterradas (spec
 * `docs/specs/grupo-social/PLAN.md` §Insignias). UN concepto, UN sitio.
 *
 * Los que también usa la base de datos (los que deciden QUÉ se comparte o
 * quién entra en un ranking: edad mínima, franjas, semana cumplida, meta)
 * viven además en `private.grupo_social_parametros` (migración
 * `20261101160000_grupo_social.sql`), sembrados con ESTOS valores; el test
 * `parametros.test.ts` falla si se separan. La edad mínima y las franjas NO se
 * pasan como parámetro a las RPC: un cliente podría mandarlas a 0.
 *
 * Los usan `insignias.ts` (puro), `franja.ts`, `semana.ts`, `rankings.ts`, y
 * las pantallas de las dos apps (vitrina, consentimiento).
 */

/** Distancias de «primera vez» por deporte, en METROS. */
export interface HitosDeDistancia {
  natacion: readonly number[];
  carrera: readonly number[];
  ciclismo: readonly number[];
}

export interface ParametrosGrupoSocial {
  /** «Semana cumplida»: fracción de lo planificado hecho (0,8 = 80 %). */
  semanaCumplida: number;
  /** Sesiones planificadas mínimas para que una semana cuente (sin ellas, neutra). */
  minimoSesionesSemana: number;
  /** «Mes constante»: fracción del mes hecha (0,85 = 85 %). */
  mesConstante: number;
  /** Sesiones planificadas mínimas para que un mes cuente. */
  minimoSesionesMes: number;
  /** «Vuelta»: por debajo de esta fracción, la semana es «baja» (0,3 = 30 %). */
  vueltaBaja: number;
  /** «Vuelta»: semanas bajas (o con lesión) seguidas que hacen falta antes. */
  vueltaSemanasBajas: number;
  /** «Vuelta»: semanas cumplidas seguidas que la cierran. */
  vueltaSemanasCumplidas: number;
  /** Longitudes de racha que dan insignia. */
  rachas: readonly number[];
  /** «Agua constante»: nados hechos por semana… */
  aguaNadosPorSemana: number;
  /** …durante tantas semanas seguidas. */
  aguaSemanasSeguidas: number;
  /** «Primera distancia». */
  hitos: HitosDeDistancia;
  /** «Mes récord»: meses de histórico ANTES del mes para que cuente. */
  mesRecordMinimoMeses: number;
  /** Meta común del grupo por defecto (0,85 = 85 %); cada grupo puede tener la suya. */
  metaDelGrupo: number;
  /**
   * Con menos miembros con plan esa semana, la meta común no enseña cifras
   * (planificadas, hechas, %), solo si se alcanzó: en un grupo de dos, el
   * agregado deja entrever lo de cada uno.
   */
  metaMinimoParticipantes: number;
  /** Como mucho un aviso de aplausos por destinatario cada tantas horas. */
  ventanaAplausosHoras: number;
  /** Como mucho un aviso de comentario por autor y destinatario cada tantos minutos (y cada comentario avisa una vez). */
  ventanaComentariosMinutos: number;
  /** Menores de esta edad fuera del feed y de los rankings. */
  edadMinima: number;
  /** Semanas anteriores con que se compara «Mejora». */
  semanasMejora: number;
  /** Franjas horarias (hora local de inicio, 0-23): mañana [5,14), tarde [14,21), noche el resto. */
  franjas: { mananaDesde: number; tardeDesde: number; nocheDesde: number };
  /** Caracteres máximos de un comentario. */
  maxComentario: number;
  /** Días hacia atrás que enseña el feed (y en los que se puede aplaudir, comentar y leer comentarios). */
  diasDelFeed: number;
  /**
   * Las insignias celebran lo que pasa DESDE el lanzamiento: un periodo que
   * acaba antes de esta fecha no se otorga (si no, la primera pasada del cron
   * repartiría años de histórico de golpe). `null` = todo el histórico.
   */
  inicioInsignias: string | null;
  /**
   * Versión del texto de consentimiento. Cambiarla obliga a volver a pedirlo
   * (la pantalla compara la guardada con esta).
   */
  versionConsentimiento: string;
}

export const PARAMETROS_GRUPO_SOCIAL: ParametrosGrupoSocial = {
  semanaCumplida: 0.8,
  minimoSesionesSemana: 2,
  mesConstante: 0.85,
  minimoSesionesMes: 4,
  vueltaBaja: 0.3,
  vueltaSemanasBajas: 2,
  vueltaSemanasCumplidas: 2,
  rachas: [4, 8, 12, 26],
  aguaNadosPorSemana: 3,
  aguaSemanasSeguidas: 4,
  hitos: {
    natacion: [2000, 3000, 4000],
    carrera: [10000, 21100, 42200],
    ciclismo: [100000, 160000],
  },
  mesRecordMinimoMeses: 3,
  metaDelGrupo: 0.85,
  metaMinimoParticipantes: 3,
  ventanaAplausosHoras: 3,
  ventanaComentariosMinutos: 10,
  edadMinima: 16,
  semanasMejora: 4,
  franjas: { mananaDesde: 5, tardeDesde: 14, nocheDesde: 21 },
  maxComentario: 500,
  diasDelFeed: 90,
  inicioInsignias: "2026-11-02",
  versionConsentimiento: "2026-11-01",
};

/**
 * Las claves con que la base de datos guarda los parámetros que también usa
 * (`private.grupo_social_parametros`), y su valor aquí. El test de paridad lee
 * la migración y compara.
 */
export function parametrosParaLaBase(p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL): Record<string, number> {
  return {
    semana_cumplida: p.semanaCumplida,
    minimo_sesiones_semana: p.minimoSesionesSemana,
    meta_del_grupo: p.metaDelGrupo,
    ventana_aplausos_horas: p.ventanaAplausosHoras,
    ventana_comentarios_minutos: p.ventanaComentariosMinutos,
    edad_minima: p.edadMinima,
    franja_manana_desde: p.franjas.mananaDesde,
    franja_tarde_desde: p.franjas.tardeDesde,
    franja_noche_desde: p.franjas.nocheDesde,
    max_comentario: p.maxComentario,
    dias_del_feed: p.diasDelFeed,
    meta_minimo_participantes: p.metaMinimoParticipantes,
  };
}
