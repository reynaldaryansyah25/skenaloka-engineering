import type { Insights, Sample } from '../../features/insights/metrics';
import type { Comparison, ReplayBundle } from '../../types/replay';

export type Tour='order'|'deficit'|'recovery';
export type SupplyCase='shortfall'|'redistribute'|'replenish';
export type DemoRun = SupplyCase | Tour | 'consolidation'|'manual'|'incident'|'automated'|'suggestion'| 'baseline' | 'alternative' | Sample
  | 'picking-ml' | 'wave-lengkap' | 'pesanan-lengkap';

export const demoFile = (name:string) =>
  ['baseline','alternative','comparison'].includes(name) ? 'wave-33871/' + name : name;

async function load<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}demo/${demoFile(name)}.json`);
  if (!response.ok) throw new Error('Paket demo gagal dimuat.');
  return response.json() as Promise<T>;
}

type Issues = Record<string, Record<string, import('../../types/intelligence').Issue>>;
let issues: Promise<Issues> | undefined;
export const demo = {
  orderIssue:async(run:string,id:string)=>{
    issues??=load<Issues>('order-issues').catch(e=>{issues=undefined;throw e});
    return (await issues)[run]?.[id];
  },
  intelligence: () => load<import('../../types/intelligence').Packet>('intelligence'),
  replay: (name: DemoRun) => load<ReplayBundle>(name),
  insights: () => load<Insights>('dashboard'),
  comparison: () => load<Comparison>('comparison'),
};
