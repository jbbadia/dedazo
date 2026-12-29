/** Rocío, jefa de producción de la fábrica. */
export function Rocio({ size = 96, className = '' }: { size?: number; className?: string }) {
  return (
    <img className={className} src={`${import.meta.env.BASE_URL}favicon.svg`} width={size} height={size} alt="Rocío con casco de obra" />
  );
}
