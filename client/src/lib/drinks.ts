export const sipsLabel = (n: number) => `${n} ${n === 1 ? 'trago' : 'tragos'}`;

export function drinkOrder(names: string[], sips: number): string {
  if (names.length === 1) return `${names[0]} bebe ${sipsLabel(sips)}`;
  return `Beben ${names.slice(0, -1).join(', ')} y ${names.at(-1)}: ${sipsLabel(sips)} cada uno`;
}
