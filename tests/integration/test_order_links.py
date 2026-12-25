import pytest
from fastapi.testclient import TestClient

from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.data.catalog import catalog
from skenaloka_warehouse.data.intelligence import check_wave, order_links
from skenaloka_warehouse.simulation.engine import SimulationError


def test_join_across_waves(tmp_path):
    with TestClient(create_app(database=tmp_path / "local.db")) as client:
        result = client.get("/api/v1/orders/89518").json()
        assert client.get("/api/v1/orders/unknown").status_code == 404
    assert result["verified"] and result["required"] == 132 and len(result["waves"]) == 6
    assert sum(row["units"] for row in result["items"]) == 132
    assert result["waves"]["33172"] == 12
    for item in result["items"]:
        assert item["bins"]
        for loc in item["bins"]:
            key = loc["location"], item["reference"], item["size"]
            assert loc["on_hand"] == catalog()["stock"].get(key, 0)


def test_catalog_audit_and_rejections():
    c = catalog()
    valid = [n for n, w in c["waves"].items() if w["status"] != "blocked"]
    assert len(valid) == 5662
    for number in valid:
        check_wave(c, number)
    assert not order_links(c["invalid_orders"][0]).verified
    blocked = next(n for n, w in c["waves"].items() if w["status"] == "blocked" and c["order_lines"].get(n))
    assert blocked in order_links(c["order_lines"][blocked][0][0]).blocked
    n = "42857"
    wave = c["waves"][n]
    loc, ref, size, qty = wave["tasks"][0]
    for row in [["unknown",ref,size,qty],[loc,ref,"999",qty],[loc,ref,size,qty+1]]:
        corrupt = dict(wave, tasks=[row, *wave["tasks"][1:]])
        with pytest.raises(SimulationError):
            check_wave(dict(c, waves={n:corrupt}), n)
