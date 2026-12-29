import type { Session } from '../../../shared/types.ts';

const KEY = 'dedazo.session';

const read = (store: () => Storage): Session | null => {
  try {
    return JSON.parse(store().getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};

const attempt = (fn: () => void) => {
  try {
    fn();
  } catch {
    // Navegación privada o almacenamiento bloqueado: se juega sin recordar la sesión.
  }
};

/**
 * sessionStorage recupera la partida al recargar; localStorage permite volver
 * tras cerrar el navegador, pero sin imponerlo (así se pueden abrir varias pestañas).
 */
export const savedSession = {
  active: () => read(() => sessionStorage),
  last: () => read(() => localStorage),
  save(session: Session) {
    attempt(() => sessionStorage.setItem(KEY, JSON.stringify(session)));
    attempt(() => localStorage.setItem(KEY, JSON.stringify(session)));
  },
  resumeLast() {
    const last = read(() => localStorage);
    if (last) attempt(() => sessionStorage.setItem(KEY, JSON.stringify(last)));
    return last;
  },
  clear() {
    const current = read(() => sessionStorage);
    attempt(() => sessionStorage.removeItem(KEY));
    if (!current || read(() => localStorage)?.token === current.token) attempt(() => localStorage.removeItem(KEY));
  },
};
