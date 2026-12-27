# Flathub submission files

What goes into the Flathub pull request for `io.github.krzysztof_zapior.video_edit`:

- `io.github.krzysztof_zapior.video_edit.yml` — the manifest; builds both repositories from source, pinned by commit
- `cargo-sources.json` — every Rust crate with its checksum (`python3 scripts/cargo-sources.py`)
- `node-sources.json` — every npm package with its checksum
  (`flatpak-node-generator npm package-lock.json -o flatpak/flathub/node-sources.json`)
- `flathub.json` — builds for x86_64 only (the only architecture tested)

For a new version: push both repositories, put the two new commit ids into the manifest, regenerate the two
source lists if `Cargo.lock` or `package-lock.json` changed, add a `<release>` entry to the metainfo file, and
run the **Flathub manifest check** workflow (Actions → Run workflow), which builds the manifest the way Flathub
does and runs Flathub's linter.

Submitting: https://docs.flathub.org/docs/for-app-authors/submission
