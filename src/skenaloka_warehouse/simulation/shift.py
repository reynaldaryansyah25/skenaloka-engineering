"""Discrete-event shift with a shared priority queue, finite capacity and a drain period."""
from collections import Counter, defaultdict
from uuid import uuid4

import simpy
from pydantic import TypeAdapter

from .trace import trace
from ..analytics.operations import analyze
from .outbound import dispatch
from ..analytics.metrics.summary import BaselineKPIs
from ..contracts.replay import StockRecord
from ..contracts.shift import Report, ResourceStats, ShiftEvent, ShiftReplay, ShiftRequest, ShiftSummary, WorkerStats
from ..data.catalog import catalog
from ..data.shift import schedule
from ..navigation.facility import STAGING, Facility
from ..optimization.shift import ordered as order_route

EVENT = TypeAdapter(ShiftEvent)


def records(stock):
    return [StockRecord(location_id=k, reference=sku, size=size, quantity=qty)
            for (k, sku, size), qty in sorted(stock.items())]


def simulate(req: ShiftRequest, run_id: str | None = None) -> ShiftReplay:
    source = catalog()
    floor = Facility(source, req.closed, req.outbound)
    initial, extra, swaps, waves, jobs, blocked, changes = schedule(req, source, floor)
    run_id = run_id or uuid4().hex
    env = simpy.Environment()
    events, stock = [], initial.copy()
    visited, heat = set(), Counter()
    queue = simpy.PriorityStore(env)
    workers = {f"picker-{i+1}": WorkerStats() for i in range(req.picker_count)}
    for i, worker_info in enumerate(workers.values()):
        worker_info.available_s = i * req.stagger_s
        if req.second_staging and i % 2:
            worker_info.home = "CC-13"
        visited.add(worker_info.home)
    stats = defaultdict(ResourceStats)
    occupancy = Counter()
    resources = {lane: simpy.Resource(env, req.aisle_capacity) for lane in floor.sections}
    resources["Staging"] = simpy.Resource(env, req.staging_capacity)
    if req.second_staging:
        resources["Staging CC-13"] = simpy.Resource(env, req.staging_capacity)
    if req.lift_count:
        resources["Lift"] = simpy.Resource(env, req.lift_count)

    # A token covers a complete wave, including every cart and partial stock.
    limit = req.active_wave_limit or len(waves)
    slots = simpy.Container(env, capacity=limit, init=limit)
    pending = Counter(job[3] for job in jobs)

    def release():
        from itertools import groupby
        for number, parts in groupby(jobs, key=lambda job: job[3]):
            wave = waves[number]
            wave.scheduled_s = wave.release_s
            if wave.scheduled_s > env.now:
                yield env.timeout(wave.scheduled_s - env.now)
            yield slots.get(1)
            wave.release_s = env.now
            for _, priority, index, number, trip in parts:
                yield queue.put((priority, index, number, trip))

    unassigned = len(jobs)
    approaches = Counter()

    def staging_lane(node):
        return "Staging" if node == STAGING else "Staging " + node

    def destination(current, previous):
        # Greedy estimate at the last pick. Count carts already heading to the
        # station, waiting there or being unloaded. Actual waits remain SimPy events.
        def estimate(node):
            dock = resources[staging_lane(node)]
            load = approaches[node] + dock.count + len(dock.queue)
            service = (load // dock.capacity) * req.unload_s
            return floor.cost(current, node) / req.walking_speed_source_units_per_s + service
        return min([previous, "CC-13" if previous == STAGING else STAGING], key=estimate)

    def worker(name, index):
        nonlocal unassigned
        due = req.break_after_s + index * req.break_stagger_s
        number = "SHIFT"
        metrics = workers[name]
        rest_taken = not req.break_after_s
        current = metrics.home
        base = current
        if metrics.available_s:
            yield env.timeout(metrics.available_s)
        held, ticket = None, None

        def emit(event_type, **payload):
            if event_type not in ("MOVE_STARTED", "MOVE_COMPLETED", "PICK_STARTED", "PICK_COMPLETED"):
                payload["wave_number"] = number
                payload["staging_node_id"] = base
            events.append(EVENT.validate_python(dict(schema_version="1.0", event_type=event_type,
                run_id=run_id, sequence=len(events)+1, entity_id=name, sim_time_s=env.now, payload=payload)))

        def acquire(lane):
            resource = resources[lane]
            start = env.now
            request = resource.request()
            waiting = not request.triggered
            if waiting:
                emit("WAIT_STARTED", resource=lane)
            yield request
            if waiting:
                duration = env.now - start
                metrics.wait_s += duration
                stats[lane].wait_s += duration
                emit("WAIT_ENDED", resource=lane, duration_s=duration)
            request.acquired_s = env.now
            return request

        def free(lane, request):
            occupancy[lane] += env.now - request.acquired_s
            resources[lane].release(request)

        def leave():
            nonlocal held, ticket
            if held:
                free(held, ticket)
                held, ticket = None, None

        def walk(target, phase):
            nonlocal current, held, ticket
            for lane, nodes, distance in floor.legs(current, target):
                if lane != held:
                    leave()
                    stats[lane].visits += 1
                    if lane in resources:
                        ticket = yield from acquire(lane)
                        held = lane
                duration = distance / req.walking_speed_source_units_per_s
                data = dict(phase=phase, from_node_id=nodes[0], to_node_id=nodes[-1], path_node_ids=nodes,
                            distance_source_units=distance, duration_s=duration)
                emit("MOVE_STARTED", **data)
                yield env.timeout(duration)
                visited.update(nodes)
                stats[lane].distance += distance
                metrics.busy_s += duration
                current = nodes[-1]
                emit("MOVE_COMPLETED", **data)
                if "@" not in current:
                    leave()

        while unassigned:
            # Finish a trip safely. An idle worker takes a scheduled break
            # without reserving the next job or changing its priority.
            if not rest_taken and env.now >= due:
                rest_taken = True
                number = "SHIFT"
                emit("BREAK_STARTED", duration_s=req.break_duration_s)
                yield env.timeout(req.break_duration_s)
                emit("BREAK_ENDED")
                continue
            request = queue.get()
            if rest_taken:
                job = yield request
            else:
                yield request | env.timeout(due - env.now)
                if not request.triggered:
                    request.cancel()
                    continue
                job = request.value
                if env.now >= due:
                    yield queue.put(job)
                    continue
            _, _, number, tasks = job
            unassigned -= 1
            if req.adaptive_staging:
                tasks = order_route(tasks, req.strategy, floor, origin=current)
            load = 0
            emit("TRIP_ASSIGNED", quantity=sum(q for _, q in tasks))
            for key, qty in tasks:
                loc, ref, size = key
                target = floor.access[loc]
                yield from walk(target, "to_pick")
                lift = None
                if floor.locations[loc][2] > 2:
                    stats["Lift"].visits += 1
                    lift = yield from acquire("Lift")
                    emit("LIFT_STARTED", resource="Lift", duration_s=req.lift_time_s)
                    yield env.timeout(req.lift_time_s)
                    metrics.busy_s += req.lift_time_s
                duration = qty * req.pick_time_s_per_unit
                pick = dict(location_id=loc, access_node_id=target, reference=ref, size=size, quantity=qty, duration_s=duration)
                emit("PICK_STARTED", **pick)
                yield env.timeout(duration)
                stock[key] -= qty
                load += qty
                heat[loc] += qty
                metrics.busy_s += duration
                emit("PICK_COMPLETED", **pick, stock_remaining_units=stock[key], cart_load_units=load)
                if lift is not None:
                    free("Lift", lift)
            if req.adaptive_staging:
                base = destination(current, base)
            approaches[base] += 1
            yield from walk(base, "return_to_staging")
            approaches[base] -= 1
            staging = staging_lane(base)
            leave()
            stats[staging].visits += 1
            dock = yield from acquire(staging)
            emit("UNLOADING", resource=staging, duration_s=req.unload_s)
            yield env.timeout(req.unload_s)
            free(staging, dock)
            metrics.busy_s += req.unload_s
            metrics.trips += 1
            metrics.units += load
            waves[number].delivered += load
            if waves[number].delivered == waves[number].units:
                waves[number].completed_s = env.now
            emit("TRIP_DELIVERED", quantity=load)
            pending[number] -= 1
            if not pending[number]:
                yield slots.put(1)

    env.process(release())
    for index, worker_id in enumerate(workers):
        env.process(worker(worker_id, index))
    env.run()
    # Idle workers may still be resting at the last delivery. Only include
    # observed activity up to that time in the picking trace.
    finish = max(e.sim_time_s for e in events if e.event_type == "TRIP_DELIVERED")
    while events[-1].sim_time_s > finish:
        events.pop()
    if any(pending.values()):
        raise RuntimeError("Masih ada trip yang belum diselesaikan.")
    flow = trace(req, source, events)
    if req.outbound_enabled:
        dispatch(req, source, flow)
    duration = max([flow.pick_finish_s, *(s.end for s in flow.stages)])
    ordered = sum(w.units for w in waves.values())
    delivered = sum(w.delivered for w in waves.values())
    if any(w.delivered + w.backlog != w.units for w in waves.values()) or sum(initial.values()) - sum(stock.values()) != delivered:
        raise RuntimeError("Shift quantities failed reconciliation.")
    for worker_stats in workers.values():
        worker_stats.utilization = worker_stats.busy_s / duration
    waiting = sum(r.wait_s for r in stats.values())
    kpis = BaselineKPIs(
        ordered_units=ordered, picked_units=sum(heat.values()), delivered_units=delivered,
        backlog_units=ordered-delivered, visited_picking_locations=len(heat),
        peak_cart_load_units=max(e.payload.cart_load_units for e in events if e.event_type == "PICK_COMPLETED"),
        distance_source_units=sum(r.distance for r in stats.values()),
        walking_time_s=sum(e.payload.duration_s for e in events if e.event_type == "MOVE_COMPLETED"),
        picking_time_s=sum(e.payload.duration_s for e in events if e.event_type == "PICK_COMPLETED"),
        makespan_s=duration, throughput_units_per_hour=delivered * 3600 / duration,
        picker_utilization_fraction=sum(w.utilization for w in workers.values()) / req.picker_count,
        returned_to_staging=True)
    done = sum(e.payload.quantity for e in events if e.event_type == "TRIP_DELIVERED" and e.sim_time_s <= req.shift_duration_s)
    report = Report(flow=flow, allocations=changes, corridors=floor.corridors, waves=list(waves.values()), resources=dict(stats), workers=workers, heat=dict(heat),
        swaps=swaps, provisioned=records(extra), blocked_units=blocked, at_cutoff_backlog=ordered-done,
        overtime_s=max(0, duration - req.shift_duration_s), wait_s=waiting,
        bottleneck=max(stats, key=lambda lane: stats[lane].wait_s) if waiting else None,
        dataset="CSV pilot" if req.pilot else source["audit"]["source"])
    report.operations = analyze(req, kpis, report, resources, occupancy)
    summary = ShiftSummary(run_id=run_id, wave_number=req.waves[0] if len(req.waves)==1 else f"{len(req.waves)} wave",
                           scenario=req, report=report, event_count=len(events), kpis=kpis,
                           initial_stock=records(initial), final_stock=records(stock))
    from .verification import verify
    replay = ShiftReplay(summary=summary, layout=floor.layout({key[0] for key in stock}, visited), events=events)
    replay.summary.report.provenance = verify(replay)
    return replay
