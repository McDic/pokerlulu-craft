#!/usr/bin/env bash
# Builds the all-in equity WebAssembly module (crates/equity, on top of Pokercraft Local's core)
# into web/src/wasm/, and copies Pokercraft Local's heads-up preflop equity table into web/public/.
# Both outputs are generated, not committed. Needs the Rust wasm32 target and wasm-pack.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CORE="$ROOT/external/pokercraft-local"
OUT="$ROOT/web/src/wasm"

if [ ! -f "$CORE/Cargo.toml" ]; then
  echo "Pokercraft Local is missing. Run: git submodule update --init" >&2
  exit 1
fi
if ! command -v wasm-pack > /dev/null; then
  echo "wasm-pack is not installed: https://rustwasm.github.io/wasm-pack/installer/" >&2
  exit 1
fi

# Rust keeps source paths in the binary for panic messages: those of this checkout, of the Cargo
# registry and of the toolchain, all under the builder's home directory. Write them relative to it
# instead, so the published module names no one's machine. (Later remaps win: the checkout last.)
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=~ --remap-path-prefix=$ROOT=pokerlulu-craft"
wasm-pack build "$ROOT/crates/equity" --target web --release --out-dir "$OUT" --out-name pokerlulu_equity
# wasm-pack writes these for publishing to npm; the app imports the module directly.
rm -f "$OUT/.gitignore" "$OUT/package.json" "$OUT/README.md"

cp "$CORE/web/public/hu_preflop_cache.bin" "$ROOT/web/public/hu_preflop_cache.bin"

echo "Built $OUT and web/public/hu_preflop_cache.bin"
