const FACES = ['🦊', '🐸', '🐙', '🦄', '🐼', '🐯', '🦖', '🐧', '🦉', '🐵', '🐨', '🦁', '🐷', '🐰', '🦩', '🐝', '🦈', '🐺', '🦔', '🐲', '🦜', '🐳', '🦝', '🐮'];
const COLORS = ['#c8ff4d', '#ff6b5e', '#8f7bff', '#3ee6c4', '#ffc53d', '#ff7ac8', '#5cc8ff', '#ffa25c'];

export function Avatar({ index, size = 44 }: { index: number; size?: number }) {
  return (
    <span
      className="avatar"
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.56, background: COLORS[index % COLORS.length] }}
    >
      {FACES[index % FACES.length]}
    </span>
  );
}
