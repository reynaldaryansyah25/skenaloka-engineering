import type { Insights, Sample } from '../../features/insights/metrics';
import type { Comparison, ReplayBundle } from '../../types/replay';

export type Tour='order'|'deficit'|'recovery';
export type DemoRun = Tour | 'consolidation'|'manual'|'incident'|'automated'|'suggestion'| 'baseline' | 'alternative' | Sample;

export const demoFile = (name:string) =>
  ['baseline','alternative','comparison'].includes(name) ? 'wave-33871/' + name : name;

async function load<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}demo/${demoFile(name)}.json`);
  if (!response.ok) throw new Error('Paket demo gagal dimuat.');
  return response.json() as Promise<T>;
}

export const demo = {
  replay: (name: DemoRun) => load<ReplayBundle>(name),
  insights: () => load<Insights>('dashboard'),
  comparison: () => load<Comparison>('comparison'),
};
