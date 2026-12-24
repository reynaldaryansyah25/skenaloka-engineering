import type { LayoutNode, ReplayBundle, ReplayEvent, Stock } from '../../types/replay';

type Movement = Extract<ReplayEvent, { event_type: 'MOVE_STARTED' | 'MOVE_COMPLETED' }>;
export interface PickerState {
  id: string; position: LayoutNode; phase: 'staging' | 'moving' | 'picking' | 'returning' | 'done' | 'waiting' | 'unloading' | 'break' | 'lift';
  wave?: string; since?: number; pickDuration?: number; pickQuantity?:number;
  cartUnits: number; activeLocation: string | null; movement?: Movement;
  heading: number;
}

export const stockKey = (stock: Pick<Stock, 'location_id' | 'reference' | 'size'>) =>
  JSON.stringify([stock.location_id, stock.reference, stock.size]);

function interpolatePath(path: LayoutNode[], progress: number) {
  const lengths = path.slice(1).map((point, i) => Math.hypot(point.x - path[i].x, point.y - path[i].y));
  let distance = Math.min(1, Math.max(0, progress)) * lengths.reduce((sum, length) => sum + length, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (distance <= lengths[i] && lengths[i] > 0) {
      const ratio = distance / lengths[i];
      const dx = path[i + 1].x - path[i].x;
      const dy = path[i + 1].y - path[i].y;
      return {
        position: { ...path[i], x: path[i].x + dx * ratio, y: path[i].y + dy * ratio },
        heading: Math.atan2(dy, dx),
      };
    }
    distance -= lengths[i];
  }
  return { position: path.at(-1)!, heading: 0 };
}

export interface ReplayState {
  pickers: PickerState[]; remainingStock: Stock[]; pickedUnits: number; deliveredUnits: number;
  currentEvent: ReplayEvent | null;
}

// Cache the last folded event, never the screen-space interpolation. Seeking
// backwards rebuilds the fold from the immutable engine snapshot.
const cursors = new WeakMap<ReplayBundle, {
  nodes: Record<string,LayoutNode>; stock: Map<string,Stock>; pickers: Map<string,PickerState>;
  pickedUnits: number; deliveredUnits: number; index: number;
}>();

export function replayAt(bundle: ReplayBundle, seconds: number): ReplayState {
  let cursor = cursors.get(bundle);
  if (!cursor || (cursor.index > 0 && bundle.events[cursor.index-1].sim_time_s > seconds)) {
    const nodes = Object.fromEntries(bundle.layout.nodes.map(node => [node.id, node]));
    const stock = new Map(bundle.summary.initial_stock.map(level => [stockKey(level), level]));
    const pickers = new Map<string, PickerState>();
    for (const id of Object.keys(bundle.summary.report?.workers ?? {})) {
      pickers.set(id, { id, position: nodes[bundle.summary.report?.workers[id].home??bundle.layout.staging_node_id], phase: 'done', cartUnits: 0, activeLocation: null, heading: Math.PI / 2 });
    }
    cursor = {nodes,stock,pickers,pickedUnits:0,deliveredUnits:0,index:0};
    cursors.set(bundle,cursor);
  }
  const {nodes,stock,pickers} = cursor;
  for (;cursor.index < bundle.events.length;cursor.index++) {
    const event = bundle.events[cursor.index];
    if (event.sim_time_s > seconds) break;
    const id = event.entity_id;
    const current = pickers.get(id);
    if (event.event_type === 'WAVE_ASSIGNED' || event.event_type === 'TRIP_ASSIGNED') {
      pickers.set(id, { id, wave: event.payload.wave_number, position: nodes[event.payload.staging_node_id], phase: 'staging', cartUnits: 0, activeLocation: null, heading: Math.PI / 2 });
    } else if (current) {
      switch (event.event_type) {
        case 'WAIT_STARTED':
        case 'BREAK_STARTED':
        case 'LIFT_STARTED':
        case 'UNLOADING':
          pickers.set(id, { ...current, since: event.sim_time_s, activeLocation: null,
            phase: event.event_type === 'WAIT_STARTED' ? 'waiting' : event.event_type === 'BREAK_STARTED' ? 'break' :
              event.event_type === 'LIFT_STARTED' ? 'lift' : 'unloading' });
          break;
        case 'BREAK_ENDED':
          pickers.set(id, { ...current, phase: 'done' });
          break;
        case 'TRIP_DELIVERED':
          cursor.deliveredUnits += event.payload.quantity;
          pickers.set(id, { ...current, position: nodes[event.payload.staging_node_id], phase: 'done', cartUnits: 0, activeLocation: null });
          break;
        case 'MOVE_STARTED':
          pickers.set(id, { ...current, phase: event.payload.phase === 'return_to_staging' ? 'returning' : 'moving', activeLocation: null, movement: event });
          break;
        case 'MOVE_COMPLETED':
          pickers.set(id, { ...current, ...interpolatePath(event.payload.path_node_ids.map(key => nodes[key]), 1), movement: undefined });
          break;
        case 'PICK_STARTED':
          pickers.set(id, { ...current, phase: 'picking', pickDuration:event.payload.duration_s, pickQuantity:event.payload.quantity, activeLocation: event.payload.location_id, since: event.sim_time_s });
          break;
        case 'PICK_COMPLETED': {
          const { location_id, reference, size, stock_remaining_units, quantity, cart_load_units } = event.payload;
          const level = { location_id, reference, size, quantity: stock_remaining_units };
          stock.set(stockKey(level), level);
          cursor.pickedUnits += quantity;
          pickers.set(id, { ...current, cartUnits: cart_load_units });
          break;
        }
        case 'WAVE_COMPLETED':
          cursor.deliveredUnits += event.payload.delivered_units;
          pickers.set(id, { ...current, position: nodes[event.payload.staging_node_id], phase: 'done', cartUnits: 0, activeLocation: null });
          break;
      }
    }
  }

  const displayed = [...pickers.values()].map(picker => {
    const move = picker.movement;
    if (move) {
      const path = move.payload.path_node_ids.map(id => nodes[id]);
      return {...picker,...interpolatePath(path, (seconds - move.sim_time_s) / (move.payload.duration_s || 1))};
    }
    return picker;
  });
  return { pickers: displayed, remainingStock: [...stock.values()], pickedUnits:cursor.pickedUnits,
    deliveredUnits:cursor.deliveredUnits, currentEvent:bundle.events[cursor.index-1] ?? null };
}
