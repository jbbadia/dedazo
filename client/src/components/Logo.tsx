export function Logo({ size = 'md' }: { size?: 'md' | 'xl' }) {
  return (
    <span className={`logo logo-${size}`}>
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
      <span>Fábrica de Verdes</span>
    </span>
  );
}
