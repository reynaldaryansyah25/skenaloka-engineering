"""Outbound cells fed by the pickers' timestamps. No backpressure at the handoff buffer."""
from collections import Counter, defaultdict

import simpy

from ..contracts.fulfillment import Stage
from ..data.catalog import size_key


def dispatch(req, source, flow):
    env = simpy.Environment()
    transfer = simpy.Resource(env, 1)
    agv = req.transfer_mode == "agv"
    carrier = "AGV-01" if agv else "Petugas transfer"
    transit = req.agv_s if agv else req.transfer_s
    hub = source["points"]["CC-08"][1]
    inspect = simpy.Resource(env, 1)
    dock = simpy.Resource(env, 1)
    packing = simpy.Store(env, capacity=req.packers)
    for i in range(req.packers):
        packing.put(f"Packing {i+1}")
    orders = {o.id: o for o in flow.orders}
    manifest, received = defaultdict(Counter), defaultdict(Counter)
    loads = defaultdict(lambda: defaultdict(Counter))
    if req.pilot:
        for line in req.pilot:
            manifest["LOT-"+line.wave][line.reference,size_key(line.size)] += line.quantity
    else:
        for wave in req.waves:
            for oid, ref, size, units in source["order_lines"][wave]:
                manifest[oid][ref,size] += units
    for line in flow.picks:
        loads[line.trip][line.order][line.reference,line.size] += line.units

    def process(stage, actor, seconds, trip, oid, units, wait=0, origin=None):
        flow.stages.append(Stage(stage=stage, actor=actor, start=env.now, end=env.now+seconds, trip=trip,
                                 order=oid, units=units, wait=wait,
                                 staging=origin.staging if origin else "CC-08",
                                 staging_y=origin.staging_y if origin else hub))
        yield env.timeout(seconds)

    def finish(order):
        oid, n = order.id, order.required
        carton = "CT-"+oid
        start = env.now
        with inspect.request() as ticket:
            yield ticket
            yield from process("qc", "Pemeriksa", n*req.qc_s_per_unit, "", oid, n, env.now-start)
            if received[oid] != manifest[oid] or sum(received[oid].values()) != n:
                raise RuntimeError("Isi pesanan tidak sesuai manifest")
        start = env.now
        packer = yield packing.get()
        # Planned shutdown across all tables. Never start a carton that would overlap it.
        resume = req.packing_stop_s + req.packing_resume_after_s
        if req.packing_resume_after_s and env.now < resume and env.now + req.pack_s > req.packing_stop_s:
            yield env.timeout(resume - env.now)
        yield from process("pack", packer, req.pack_s, carton, oid, n, env.now-start)
        yield packing.put(packer)
        arrived = env.now
        yield env.timeout(req.stage_s)
        with dock.request() as ticket:
            yield ticket
            # Staging includes queue time until the single loading bay is available.
            flow.stages.append(Stage(stage="stage", actor="Area kirim", start=arrived, end=env.now,
                                     trip=carton, order=oid, units=n, wait=max(0,env.now-arrived-req.stage_s)))
            yield from process("load", "Dock 02", req.load_s, carton, oid, n)
        order.shipped = n
        yield from process("shipped", "Ekspedisi", 0, carton, oid, n)

    def receive(arrival):
        yield env.timeout(arrival.end)
        with transfer.request() as ticket:
            yield ticket
            trip = arrival.trip
            extra = abs(arrival.staging_y - hub) / req.walking_speed_source_units_per_s
            wait = env.now - arrival.end
            if extra:
                yield from process("fetch",carrier,extra,trip,"",0,wait,arrival)
                wait = 0
            yield from process("transfer",carrier,transit+extra,trip,"",arrival.units,wait,arrival)
            for oid, content in loads[trip].items():
                n = sum(content.values())
                yield from process("sort","Konsolidasi",n*req.sort_s_per_unit,trip,oid,n)
                received[oid].update(content)
                order = orders[oid]
                order.consolidated += n
                if order.verified and order.consolidated == order.required:
                    env.process(finish(order))
            yield from process("return_cart",carrier,transit,trip,"",0)

    for handoff in list(flow.stages):
        env.process(receive(handoff))
    env.run()
    flow.stages.sort(key=lambda s:s.start)
    flow.shipped = sum(o.shipped for o in flow.orders)
    flow.waiting = sum(o.consolidated-o.shipped for o in flow.orders)
    if any(o.consolidated != o.delivered or o.shipped not in (0,o.required) for o in flow.orders):
        raise RuntimeError("Rekonsiliasi outbound gagal")
