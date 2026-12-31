import type { Solo } from '../game/saves';
import type { Attack } from '../engine';

export const MODES: Record<Solo, { name: string; text: string }> = {
  marathon: { name: 'Marathon', text: 'Clear lines, gather points, last as long as you can.' },
  sprint: { name: 'Sprint', text: 'Clear 40 lines as fast as you can.' },
  ultra: { name: 'Ultra', text: 'As many points as you can in two minutes.' },
};
export const ATTACKS: { id: Attack; name: string; text: string }[] = [
  { id: 'classic', name: 'Classic', text: 'Only a Stack, four lines at once, sends blocks: 4 rows.' },
  { id: 'modern', name: 'Modern', text: 'Doubles, triples, T-spins, combos and back-to-back send some too.' },
];
export function time(steps: number, exact = false): string {
  const seconds = steps / 60;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${exact ? (Math.floor(rest * 100) / 100).toFixed(2).padStart(5, '0') : String(Math.floor(rest)).padStart(2, '0')}`;
}
export const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
