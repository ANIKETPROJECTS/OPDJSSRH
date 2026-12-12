---
name: Node CLI bundling
description: Bundling one-off Node scripts that connect through Mongoose.
---

When building standalone command-line scripts that use Mongoose or the MongoDB driver, compile with packages external and CommonJS output.

**Why:** Bundling the MongoDB driver into an ESM file caused a runtime dynamic-require failure for the Node `zlib` module.

**How to apply:** For API-package audit or maintenance scripts, use esbuild with `--packages=external --platform=node --format=cjs`, write a `.cjs` file, and run it with Node from the package directory.
