"""Reconstruct custodian and order links, including picks shared by multiple orders."""
from collections import defaultdict, deque

from ..contracts.fulfillment import Fulfillment, Order, PickLine, Stage, UnfilledLine
from ..data.catalog import size_key


def trace(req, source, events):
    # The WMS does not link individual identical boxes to an order. Use stable
    # CSV line order within wave + reference + size. Do not expose customer IDs.
    queues = defaultdict(deque)
    orders = {}
    for wave in req.waves:
        if req.pilot:
            # The pilot schema has no customer orders. Track each wave as one explicit lot.
            lines = [("LOT-"+wave, row.reference, size_key(row.size), row.quantity)
                     for row in req.pilot if row.wave == wave]
        else:
            lines = source["order_lines"][wave]
        for oid, ref, size, qty in lines:
            if oid not in orders:
                totals = ({wave: sum(line[3] for line in lines)} if req.pilot else source["order_totals"][oid])
                orders[oid] = Order(id=oid, required=sum(totals.values()), planned=0, waves=totals,
                                    verified=oid not in source["invalid_orders"])
            orders[oid].planned += qty
            queues[wave,ref,size].append([oid,qty])

    trips, loads, picks, stages = {}, defaultdict(list), [], []
    trip_count = 0
    event_home = {}
    for event in events:
        who, p, t = event.entity_id, event.payload, event.sim_time_s
        if event.event_type == "TRIP_ASSIGNED":
            trip_count += 1
            event_home[who] = p.staging_node_id
            trips[who] = (p.wave_number, f"T-{trip_count:04d}")
        elif event.event_type == "PICK_COMPLETED":
            wave, trip = trips[who]
            waiting = queues[wave,p.reference,p.size]
            remaining = p.quantity
            while remaining:
                if not waiting:
                    raise RuntimeError("SKU di luar permintaan wave")
                oid, qty = waiting[0]
                amount = min(remaining, qty)
                line = PickLine(staging=event_home[who], order=oid, wave=wave, trip=trip, picker=who, location=p.location_id,
                                reference=p.reference, size=p.size, units=amount, start=max(0,t-p.duration_s),
                                scan=t-min(1.2,p.duration_s*.35), end=t, handoff=0)
                picks.append(line)
                loads[who].append(line)
                if amount == qty:
                    waiting.popleft()
                else:
                    waiting[0][1] -= amount
                remaining -= amount
        elif event.event_type == "TRIP_DELIVERED":
            _, trip = trips[who]
            lines = loads.pop(who)
            if sum(x.units for x in lines) != p.quantity:
                raise RuntimeError("Muatan troli tidak cocok")
            for line in lines:
                line.handoff = t
                line.staging = p.staging_node_id
                orders[line.order].delivered += line.units
            stages.append(Stage(stage="unload", staging=p.staging_node_id,
                                staging_y=source["points"][p.staging_node_id][1], trip=trip, actor=who, order="", units=p.quantity,
                                start=max(0,t-req.unload_s), end=t))
    for (wave, ref, size), pending in queues.items():
        for oid, units in pending:
            orders[oid].unfilled.append(UnfilledLine(wave=wave, reference=ref, size=size, units=units))
    if any(sum(line.units for line in o.unfilled) + o.delivered != o.planned for o in orders.values()):
        raise RuntimeError("Rekonsiliasi kekurangan pesanan gagal")
    if loads or any(o.delivered > o.planned or o.planned > o.required for o in orders.values()):
        raise RuntimeError("Rekonsiliasi pesanan gagal")
    return Fulfillment(source="pilot" if req.pilot else "catalog", orders=list(orders.values()),
                       picks=picks, stages=stages, pick_finish_s=events[-1].sim_time_s)
