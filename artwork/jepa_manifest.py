"""Rebuild docs/web/jepa-weights.json from the pinned local safetensors.

Run python artwork/jepa_manifest.py from the project root. Set
MUSICGENIA_JEPA_DIR to override the local checkpoint directory (a/ and v/).
No network access or model code execution. All offsets are absolute file
positions in bytes. Ends are exclusive. A tensor entry is [start, end, shape].
"""
import hashlib
import json
import math
import mmap
import re
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "desktop"))
from lab.encoders import WEIGHTS, weights


def describe(kind):
    repo, rev, expected_size, sha = WEIGHTS[kind]
    blocks, count = (12, 12) if kind == "a" else (24, 16)
    prefix = "adapter.encoder.blocks." if kind == "a" else "encoder.layer."
    parts = {"pre": [], **{str(i): [] for i in range(blocks)}}
    path = weights(kind)
    with path.open("rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as file:
        if len(file) != expected_size or hashlib.sha256(file).hexdigest() != sha:
            raise ValueError(f"{path} does not match the pinned checkpoint")
        base = 8 + int.from_bytes(file[:8], "little")
        header = json.loads(file[8:base])
        header.pop("__metadata__", None)
        for name, spec in sorted(header.items(), key=lambda item: item[1]["data_offsets"][0]):
            if kind == "v" and not name.startswith("encoder."):
                continue  # The video predictor is not used for inference.
            start, end = [base + x for x in spec["data_offsets"]]
            if (spec["dtype"] != "F32" or start % 4 or
                    end - start != 4 * math.prod(spec["shape"]) or end > len(file)):
                raise ValueError(f"Invalid float32 tensor {name}")
            layer = re.match(re.escape(prefix) + r"(\d+)\.", name)
            ranges = parts[layer[1] if layer else "pre"]
            if not ranges or ranges[-1]["end"] != start:
                ranges.append({"start": start, "end": start, "tensors": {}})
            ranges[-1]["end"] = end
            ranges[-1]["tensors"][name] = [start, end, spec["shape"]]
        for part, ranges in parts.items():
            if part != "pre" and (len(ranges) != 1 or len(ranges[0]["tensors"]) != count):
                raise ValueError(f"Unexpected encoder layout: {kind}/{part}")
            for block in ranges:
                with memoryview(file)[block["start"]:block["end"]] as raw:
                    block["sha256"] = hashlib.sha256(raw).hexdigest()
    total = sum(b["end"] - b["start"] for ranges in parts.values() for b in ranges)
    print(f"{kind}: {total:,} bytes in {sum(map(len, parts.values()))} ranges")
    return {"url": f"https://huggingface.co/{repo}/resolve/{rev}/model.safetensors",
            "size": expected_size, "sha256": sha, "parts": parts}


if __name__ == "__main__":
    manifest = {"version": 1, **{k: describe(k) for k in ("a", "v")}}
    target = PROJECT / "docs/web/jepa-weights.json"
    target.write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
