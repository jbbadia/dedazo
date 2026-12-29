/** Rocío, la jefa del juego. */
export function Rocio({ size = 96, className = '' }: { size?: number; className?: string }) {
  return (
    <img className={`rocio ${className}`} src={`${import.meta.env.BASE_URL}icono.png`} width={size} height={size} alt="Rocío" />
  );
}
