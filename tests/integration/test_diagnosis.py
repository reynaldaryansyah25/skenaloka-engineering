from fastapi.testclient import TestClient
from skenaloka_warehouse.api.main import create_app


def test_outside_shift_then_stock_then_complete(tmp_path):
    api = TestClient(create_app(database=tmp_path/"orders.db"))
    def diagnosis(last, policy, outbound=True):
        req = dict(waves=[str(i) for i in range(33171, last+1)], outbound_enabled=outbound,
                   stock_policy=policy, strategy="two_opt", cart_capacity_units=8, release_interval_s=0)
        run = api.post("/api/v1/shifts", json=req).json()["summary"]["run_id"]
        assert api.get(f"/api/v1/shifts/{run}/orders/unknown").status_code == 409
        return api.get(f"/api/v1/shifts/{run}/orders/89518").json()
    initial = diagnosis(33172, "alternate")
    assert sum(initial["missing_waves"].values()) == 120 and not initial["gaps"]
    expanded = diagnosis(33177, "alternate")
    assert expanded["delivered"] == 119 and expanded["shipped"] == 0
    assert not expanded["missing_waves"]
    assert sum(r["units"] for r in expanded["gaps"]) == 13
    assert all(r["cause"]=="stock" and r["locations"] for r in expanded["gaps"])
    complete = diagnosis(33177, "replenish")
    assert complete["shipped"] == 132 and complete["shipped_s"] > 0
    assert not complete["missing_waves"] and not complete["gaps"]
    picking = diagnosis(33177, "replenish", False)
    assert picking["delivered"] == 132 and picking["shipped"] is None
    assert len(api.get("/api/v1/shifts").json()) == 4


def test_closed_aisle_is_not_labeled_as_stock(tmp_path):
    api = TestClient(create_app(database=tmp_path/"orders.db"))
    request = dict(waves=["33871","33168"], stock_policy="backlog", closed=["R-13"])
    result = api.post("/api/v1/shifts", json=request).json()["summary"]
    d = api.get("/api/v1/shifts/"+result["run_id"]+"/orders/92489").json()
    assert d["gaps"] and all(g["cause"]=="access" for g in d["gaps"])
