export function Logo({ size = 'md' }: { size?: 'md' | 'xl' }) {
  return (
    <span className={`logo logo-${size}`}>
      <img src={`${import.meta.env.BASE_URL}icono.png`} alt="" />
      <span>Rociobable</span>
    </span>
  );
}
