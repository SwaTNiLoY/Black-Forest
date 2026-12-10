import { RESOURCES, type Resource, type ResourceHand } from './types';
import { fail } from './errors';

export const emptyHand = (): ResourceHand => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
export const handTotal = (h: Partial<ResourceHand>): number => RESOURCES.reduce((a, r) => a + (h[r] ?? 0), 0);
export const covers = (have: ResourceHand, cost: Partial<ResourceHand>): boolean => RESOURCES.every((r) => have[r] >= (cost[r] ?? 0));
export function addHand(a: ResourceHand, b: Partial<ResourceHand>) { for (const r of RESOURCES) a[r] += b[r] ?? 0; }
export function subHand(a: ResourceHand, b: Partial<ResourceHand>) {
  if (!covers(a, b)) fail('Not enough resources');
  for (const r of RESOURCES) a[r] -= b[r] ?? 0;
}
/** Validate untrusted client input into a clean hand (non-negative integers, known keys only). */
export function cleanHand(x: unknown): ResourceHand {
  const out = emptyHand();
  if (x == null) return out;
  if (typeof x !== 'object') fail('Invalid resources');
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (!(RESOURCES as readonly string[]).includes(k)) fail('Unknown resource');
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1000) fail('Invalid amount');
    out[k as Resource] = v as number;
  }
  return out;
}
export const isResource = (x: unknown): x is Resource => typeof x === 'string' && (RESOURCES as readonly string[]).includes(x);
