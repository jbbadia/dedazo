import { useEffect, useState } from 'react';
import { Rocio } from './Rocio.tsx';

/** El alojamiento gratuito se duerme: avisa si la conexión tarda. */
export function WakingHint() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(id);
  }, []);
  return slow ? (
    <div className="waking" role="status">
      <Rocio pose="dormida" size={140} />
      <p className="muted small">Despertando a Rocío… puede tardar un minuto. 💤</p>
    </div>
  ) : null;
}
