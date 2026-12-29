export function Logo({ size = 'md' }: { size?: 'md' | 'xl' }) {
  return (
    <span className={`logo logo-${size}`}>
      <img src={`${import.meta.env.BASE_URL}icono.webp`} alt="" />
      <span>Rociobable</span>
    </span>
  );
}
