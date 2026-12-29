import { useEffect, useState } from 'react';

/** El alojamiento gratuito se duerme: avisa si la conexión tarda. */
export function WakingHint() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(id);
  }, []);
  return slow ? (
    <p className="muted small" role="status">Despertando el servidor… puede tardar un minuto.</p>
  ) : null;
}
