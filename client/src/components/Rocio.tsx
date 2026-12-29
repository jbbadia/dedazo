const POSES = {
  brindis: 'Rocío brindando',
  campeona: 'Rocío con una copa y una medalla',
  dormida: 'Rocío dormida',
  olfateando: 'Rocío olfateando un rastro',
};
type Pose = keyof typeof POSES;

const source = (pose: Pose) => `${import.meta.env.BASE_URL}rocio/${pose}.jpg`;

/** Las descarga antes de necesitarlas: la del olfateo solo se ve un instante. */
export function preloadRocio() {
  for (const pose of Object.keys(POSES) as Pose[]) new Image().src = source(pose);
}

export function Rocio({ pose, size = 180, className = '' }: { pose: Pose; size?: number; className?: string }) {
  return <img className={`rocio ${className}`} src={source(pose)} width={size} height={size} alt={POSES[pose]} />;
}
