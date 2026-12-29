---
name: Orval under Node 20
description: Compatibility note for running the current Orval code generator with the project's Node 20 runtime.
---

When Orval codegen fails with `Map.groupBy is not a function` under Node 20, use a temporary Node preload polyfill for `Map.groupBy` for that one codegen invocation. Do not change the app runtime toolchain solely to work around this generator API requirement.

**Why:** The current Replit runtime is Node 20, while the installed Orval release calls the newer `Map.groupBy` API.

**How to apply:** Check the active Node and Orval versions first. Use a one-run preload only while the project stays on Node 20 and the generator still requires `Map.groupBy`.
