#!/usr/bin/env python3
"""Writes flatpak/flathub/cargo-sources.json from src-tauri/Cargo.lock: every crate as a download
with its checksum, laid out as a vendor directory, so Flathub can build without network access.
Run after any change to Cargo.lock:  python3 scripts/cargo-sources.py"""
import json
import pathlib
import tomllib

root = pathlib.Path(__file__).resolve().parent.parent
lock = tomllib.loads((root / "src-tauri" / "Cargo.lock").read_text())
REGISTRY = "registry+https://github.com/rust-lang/crates.io-index"

sources = []
for p in sorted(lock["package"], key=lambda p: (p["name"], p["version"])):
    src = p.get("source")
    if src is None:
        continue  # this project and the shared code next to it
    if src != REGISTRY:
        raise SystemExit(f"{p['name']} comes from {src}: only crates.io is handled")
    name = f"{p['name']}-{p['version']}"
    dest = f"cargo/vendor/{name}"
    sources.append({
        "type": "archive",
        "archive-type": "tar-gzip",
        "url": f"https://static.crates.io/crates/{p['name']}/{name}.crate",
        "sha256": p["checksum"],
        "dest": dest,
    })
    sources.append({
        "type": "inline",
        "contents": json.dumps({"package": p["checksum"], "files": {}}),
        "dest": dest,
        "dest-filename": ".cargo-checksum.json",
    })
sources.append({
    "type": "inline",
    "contents": '[source.vendored-sources]\ndirectory = "cargo/vendor"\n\n[source.crates-io]\nreplace-with = "vendored-sources"\n',
    "dest": "cargo",
    "dest-filename": "config.toml",
})
out = root / "flatpak" / "flathub" / "cargo-sources.json"
out.write_text(json.dumps(sources, indent=1) + "\n")
print(f"{out.relative_to(root)}: {(len(sources) - 1) // 2} crates")
