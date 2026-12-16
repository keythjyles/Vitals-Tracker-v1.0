"""Real-source acceptance checks; no model/provider charge or actor generation."""
import argparse
import copy
import fcntl
import json
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from cine.analyze import analyze
from cine.common import sha256, write_json
from cine.render import motion, recipe, render
from cine.qa import validate
from engine import ingest


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--source", type=Path, required=True)
    p.add_argument("--cache", type=Path, required=True)
    p.add_argument("--models", type=Path, required=True)
    p.add_argument("--family", type=Path, required=True)
    p.add_argument("--replay", action="store_true")
    a = p.parse_args()
    checks = []
    original_hash = sha256(a.source)
    full = a.family / "renders/Full_R1"
    for out in sorted(full.glob("40[1-5]*.mp4")):
        qa = validate(a.source, out)
        assert qa["pass"], qa
        write_json(out.with_suffix(".qa.json"), qa)
        checks.append(dict(check="actual_full_mp4", file=out.name, passed=True, sha256=qa["sha256"]))
    assert len([c for c in checks if c["check"] == "actual_full_mp4"]) == 5
    start = time.monotonic()
    hit = analyze(a.source, a.cache.parent, a.models)
    assert hit.resolve() == a.cache.resolve()
    checks.append(dict(check="warm_cache_reused", passed=True, seconds=time.monotonic()-start))
    cfg = recipe(ROOT / "presets.json", "conviction+reflection+emotional_isolation")
    assert cfg["focus"]["far_blur_px"] == 5 and cfg["lighting"]["background_ev"] < 0
    checks.append(dict(check="composable_presets", passed=True))
    cfg["emotional_cues"] = [{"frame":325, "transition_frames":0,
        "parameters":{"lighting.background_ev":-.75}}]
    before = motion(cfg, 324, 519, 324, 25)[0]["lighting"]["background_ev"]
    exact = motion(cfg, 325, 519, 325, 25)[0]["lighting"]["background_ev"]
    assert before != -.75 and exact == -.75
    checks.append(dict(check="instant_cue_begins_at_exact_source_frame_325", passed=True))
    bound = json.loads((full / "403_26206_C_parallax.recipe.json").read_text())
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        changed = copy.deepcopy(bound["settings"])
        changed["analysis_data_sha256"] = "0"*64
        try:
            render(a.source, a.cache, td/"changed_cache.mp4", changed, 950)
        except ValueError as error:
            assert "analysis data changed" in str(error)
        else:
            raise AssertionError("Changed cached analysis accepted")
        assert not (td/"changed_cache.mp4").exists()
        checks.append(dict(check="changed_analysis_binding_rejected_before_export", passed=True))
        changed = copy.deepcopy(bound["settings"])
        changed["scene_assets"]["near_mask.png"] = "0"*64
        try:
            render(a.source, a.cache, td/"changed_scene.mp4", changed, 951)
        except ValueError as error:
            assert "scene asset hashes changed" in str(error)
        else:
            raise AssertionError("Changed scene accepted")
        checks.append(dict(check="changed_scene_binding_rejected_before_export", passed=True))
        f1, f2 = td/"first.mp4", td/"other.mp4"
        f1.write_bytes(b"source identity A")
        f2.write_bytes(b"source identity B")
        fam = td/"family"
        kept = ingest(f1, fam)
        try:
            ingest(f2, fam)
        except ValueError:
            pass
        else:
            raise AssertionError("Family original replaced")
        assert kept.read_bytes() == b"source identity A" and not (fam/"originals/other.mp4").exists()
        checks.append(dict(check="source_collision_preserves_original_without_partial_copy", passed=True))
        try:
            render(a.source, a.cache, full/"403_26206_C_parallax.mp4", bound["settings"], 952)
        except FileExistsError:
            pass
        else:
            raise AssertionError("Existing output overwritten")
        checks.append(dict(check="immutable_output_overwrite_rejected", passed=True))
        locked = td/"inflight.mp4"
        with locked.with_suffix(".render.lock").open("a") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                render(a.source, a.cache, locked, bound["settings"], 953)
            except RuntimeError as error:
                assert "active render" in str(error)
            else:
                raise AssertionError("Concurrent exact output accepted")
        checks.append(dict(check="concurrent_exact_output_rejected", passed=True))
    if a.replay:
        target = a.family / "tests/replay/901_26206_C_exact_replay.mp4"
        result = render(a.source, a.cache, target, bound["settings"], 901,
                        bound["start_frame"], bound["frames"])
        assert result["output_sha256"] == bound["output_sha256"]
        checks.append(dict(check="full_C_exact_cached_replay_byte_identical", passed=True,
            original_sha256=bound["output_sha256"], replay_sha256=result["output_sha256"]))
    assert sha256(a.source) == original_hash
    result = dict(schema="GS-Cinematic-Acceptance-1", passed=True, checks=checks,
        original_sha256=original_hash, source_unchanged=True,
        note="Technical/recovery evidence; independent artistic review is separate")
    write_json(a.family / "reviews/ACCEPTANCE_TESTS.json", result)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
