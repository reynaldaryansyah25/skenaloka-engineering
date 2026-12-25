"""Triage missing storage references without modifying the source or its eligibility."""
from collections import Counter


def location_review(data: dict) -> dict:
    waves, audit = data["waves"], data["audit"]
    if (dict(Counter(w["status"] for w in waves.values())) != audit["statuses"]
            or len(waves) != audit["waves"]):
        raise ValueError("Status wave tidak sesuai manifest.")
    # The catalog merges repeated SKU lines. Count raw CSV rows from the source audit only.
    missing = Counter(audit["missing_locations"])
    observed = set()
    affected, candidates = [], []
    for number, wave in waves.items():
        codes = [t[0] for t in wave["tasks"] if t[0] not in data["slots"]]
        observed.update(codes)
        if "RC-01" in codes:
            affected.append(number)
            if wave["reasons"] == ["Lokasi tidak dikenal"] and set(codes) == {"RC-01"}:
                candidates.append(number)
    if observed != set(missing) or missing.total() != audit["missing_rows"]:
        raise ValueError("Jumlah lokasi tidak sesuai manifest.")
    return {"rows": missing["RC-01"], "waves": len(affected), "review": sorted(candidates),
            "other": len(affected)-len(candidates)}
