from collections import Counter
from skenaloka_warehouse.data.catalog import catalog


def test_every_admitted_wave_matches_order_lines():
    db = catalog()
    checked = 0
    for number, wave in db["waves"].items():
        if wave["status"]=="blocked":
            continue
        lines, tasks, orders = Counter(), Counter(), Counter()
        for oid, reference, size, qty in db["order_lines"][number]:
            lines[reference,size]+=qty
            orders[oid]+=qty
        for loc, reference, size, qty in wave["tasks"]:
            assert loc in db["slots"]
            tasks[reference,size]+=qty
        assert lines==tasks and sum(orders.values())==wave["units"]
        assert all(db["order_totals"][oid][number]==qty for oid,qty in orders.items())
        checked+=1
    assert checked==5662
