/**
 * Stock is counted in single units (e.g. tablets) while suppliers price whole
 * packs (e.g. a strip of 10). Batch mrp/purchase/selling prices are per unit;
 * the pack figures are kept alongside them.
 */
export function batchPricing(
  pack: { mrpPaise: number; purchaseRatePaise: number; sellingPricePaise: number },
  unitsPerPack: number,
) {
  const size = unitsPerPack > 0 ? unitsPerPack : 1;
  return {
    packSize: size,
    packMrpPaise: pack.mrpPaise,
    packRatePaise: pack.purchaseRatePaise,
    // Rounded down so a unit is never billed above its share of the pack MRP.
    mrpPaise: Math.floor(pack.mrpPaise / size),
    purchaseRatePaise: Math.round(pack.purchaseRatePaise / size),
    sellingPricePaise: Math.floor(pack.sellingPricePaise / size),
  };
}
