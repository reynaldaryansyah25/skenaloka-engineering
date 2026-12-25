import json

import pytest

from skenaloka_warehouse.data.catalog import catalog
from skenaloka_warehouse.ml.picking_dataset import PARTS, features, sample, split


def test_temporal_partitions_do_not_share_orders():
    data = catalog()
    parts, excluded = split(data)
    assert [len(parts[k]) for k in PARTS] == [3211, 672, 893]
    assert sum(map(len, parts.values())) + sum(excluded.values()) == len(data["waves"])
    assert parts == split(data)[0] and "42857" in parts["test"]
    previous, latest = set(), ""
    for k in PARTS:
        ids = {line[0] for n in parts[k] for line in data["order_lines"][n]}
        assert ids.isdisjoint(previous)
        previous.update(ids)
        days = [data["waves"][n]["date"] for n in parts[k]]
        assert min(days) > latest
        latest = max(days)


def test_label_is_reproducible_and_separate_from_inputs():
    data = catalog()
    row = sample(data, "42857")
    assert row == sample(data, "42857")
    assert row["x"] == features(data, data["waves"]["42857"])
    assert row["duration_s"] == pytest.approx(653)


def test_offline_training_and_corrupt_features_do_not_replace_model(tmp_path, monkeypatch):
    from skenaloka_warehouse.ml import picking_dataset, train_picking
    from skenaloka_warehouse.ml.picking import Artifact

    # Keep the CI sample small while exercising the real generator, fitting and JSON inference.
    parts, excluded = split(catalog())
    subset = {name: parts[name][:size] for name,size in zip(PARTS,(160,60,40),strict=True)}
    for module in (picking_dataset, train_picking):
        monkeypatch.setattr(module, "split", lambda data: (subset, excluded))
    source, target = tmp_path/"dataset.json", tmp_path/"model.json"
    picking_dataset.build(source)
    report = train_picking.train(source, target)
    original = target.read_bytes()
    assert Artifact.model_validate_json(original).evaluation == report
    assert report.counts == dict(train=160, validation=60, test=40)
    dataset = json.loads(source.read_bytes())
    dataset["rows"]["train"][0]["x"][0] += 1
    source.write_text(json.dumps(dataset))
    with pytest.raises(ValueError, match="tidak valid"):
        train_picking.train(source, target)
    assert target.read_bytes() == original
