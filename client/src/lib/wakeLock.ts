import { useEffect } from 'react';

/** Evita que el móvil se bloquee mientras se juega. Si no se puede, se sigue como siempre. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock?.request('screen');
        if (gone) void next?.release();
        else lock = next;
      } catch {
        // Batería baja o navegador sin soporte.
      }
    };
    // El navegador lo suelta al cambiar de app: hay que volver a pedirlo.
    document.addEventListener('visibilitychange', request);
    void request();
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, []);
}
