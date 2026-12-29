export function Logo({ size = 'md' }: { size?: 'md' | 'xl' }) {
  return (
    <span className={`logo logo-${size}`}>
      <img src="/favicon.svg" alt="" />
      <span>Dedazo</span>
    </span>
  );
}
