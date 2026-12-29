---
name: Pharmacy stock units
description: Stock is counted in single units while suppliers price packs
---
Stock quantity and billing are in single units; batch per-unit prices drive billing, with pack size and pack MRP/rate kept alongside. Purchases are entered in packs and converted.

**Why:** the clinic's previous software counted loose units and priced per pack. Liquids (shampoo, serum etc.) recorded there in ml are counted as whole bottles here.

**How to apply:** any new stock-in path must convert packs to units. Never treat pack MRP as the per-unit price. The development preview and published app share one database, so data writes and schema meaning changes must stay compatible with the published code.
