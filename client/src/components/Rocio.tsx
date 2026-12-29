const POSES = {
  brindis: 'Rocío brindando',
  campeona: 'Rocío con una copa y una medalla',
  dormida: 'Rocío dormida',
  olfateando: 'Rocío olfateando un rastro',
  boton: 'Rocío pulsando el botón de emergencia',
  patata: 'Rocío con la patata caliente',
  hueso: 'Rocío saltando a por un hueso',
  duelo: 'Rocío de árbitra',
  reloj: 'Rocío con los ojos tapados y un cronómetro',
  interrogatorio: 'Rocío interrogando con un micrófono',
  trampa: 'Rocío preparando una trampa',
  ruleta: 'Rocío girando la ruleta',
  caos: 'Rocío en un torbellino de cervezas',
  bomba: 'Rocío sujetando una bomba',
  reves: 'Rocío colgada boca abajo',
  bano: 'Rocío en la bañera',
  premio: 'Rocío abriendo un regalo',
};
export type Pose = keyof typeof POSES;

const source = (pose: Pose) => `${import.meta.env.BASE_URL}rocio/${pose}.webp`;

/** Las descarga antes de necesitarlas: la del olfateo solo se ve un instante. */
export function preloadRocio() {
  for (const pose of Object.keys(POSES) as Pose[]) new Image().src = source(pose);
}

export function Rocio({ pose, size = 180, className = '' }: { pose: Pose; size?: number; className?: string }) {
  return <img className={`rocio ${className}`} src={source(pose)} width={size} height={size} alt={POSES[pose]} />;
}
