/**
 * unread-dot.tsx — el punto de "mensajes sin leer" de la tarjeta del
 * calendario.
 *
 * Es el HERMANO del `FeedbackDot` de `assignment-card.tsx` (mismo tamaño,
 * misma discreción, mismo sitio en el flex del encabezado — nunca
 * `position: absolute`, para que no pueda solaparse con la zona/duración ni
 * con las hit-areas de 24px de los botones de acción).
 *
 * Diferencia deliberada: ÁMBAR y MANDA sobre el azul de "hay feedback". El
 * feedback es un estado ("el atleta reportó"); un mensaje sin leer es una
 * DEUDA del coach. Cuando coinciden se pinta solo el ámbar, y la
 * accesibilidad va por el `aria-label` del card completo, que suma
 * "· N mensajes sin leer".
 */

export function UnreadDot({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      title={
        count === 1 ? "1 mensaje sin leer" : `${count} mensajes sin leer`
      }
      className="inline-block size-1.5 shrink-0 rounded-full bg-amber-500 dark:bg-amber-400"
    />
  );
}

/** Sufijo del `aria-label` de la tarjeta/fila. Compartido para que la tabla del
 *  roster y la tarjeta del calendario digan LO MISMO. */
export function unreadLabel(count: number): string {
  if (count <= 0) return "";
  return count === 1 ? "1 mensaje sin leer" : `${count} mensajes sin leer`;
}
