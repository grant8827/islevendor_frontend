// IsleDash delivery pricing, as the admin sets it (Admin → Settings →
// Shipping). Mirrors backend-node/src/lib/isleDashPricing.ts, for previews
// only — checkout is always priced by the server.

export const money = (n) => `J$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** The first item's fee for `roadKm` (already road-adjusted). */
export function distanceFee(p, roadKm) {
  const charged = Math.max(roadKm - (num(p.includedKm) ?? 0), 0);
  let fee = (num(p.baseFeeJmd) ?? 0) + charged * (num(p.perKmJmd) ?? 0);
  fee = Math.max(fee, num(p.minFeeJmd) ?? 0);
  if (num(p.maxFeeJmd) !== null) fee = Math.min(fee, num(p.maxFeeJmd));
  return Math.round(fee);
}

/** Straight-line km turned into the road km a delivery is priced for. */
export function roadKm(p, straightKm) {
  return Math.round((straightKm * (100 + (num(p.roadAdjustPercent) ?? 0))) / 10) / 10;
}

/** Whether `roadKm` is further than IsleDash goes. */
export function beyondLimit(p, km) {
  return num(p.maxKm) !== null && km > num(p.maxKm);
}

/** How a fee is shared: the driver's part (rounded down to the cent) and IsleVendor's. */
export function splitFee(p, fee) {
  const driver = Math.floor(fee * (num(p.driverSharePercent) ?? 100)) / 100;
  return { driver, platform: Math.round((fee - driver) * 100) / 100 };
}

/** What each further item from the same seller costs, for a first-item `fee`. */
export function extraItemFee(p, fee) {
  return Math.round(fee * (num(p.extraItemPercent) ?? 0)) / 100;
}

/** What `weightLb` pounds add to the fee (whole delivery from one seller). */
export function weightFee(p, weightLb) {
  return Math.round(Math.max(weightLb - (num(p.includedWeightLb) ?? 0), 0) * (num(p.perPoundJmd) ?? 0));
}

/** Whether weight pricing is on — it then replaces the extra-item charge. */
export const chargesByWeight = (p) => (num(p.perPoundJmd) ?? 0) > 0;

/** Whether `weightLb` is heavier than IsleDash takes. */
export function overWeightLimit(p, weightLb) {
  return num(p.maxWeightLb) !== null && weightLb > num(p.maxWeightLb);
}

/** "Over 10 lb, J$50 a pound (up to 100 lb)", or null when weight isn't charged or limited. */
export function describeWeight(p) {
  if (!p) return null;
  const parts = [];
  if (chargesByWeight(p)) parts.push(`over ${num(p.includedWeightLb) ?? 0} lb, ${money(p.perPoundJmd)} a pound`);
  if (num(p.maxWeightLb) !== null) parts.push(`up to ${num(p.maxWeightLb)} lb per delivery`);
  return parts.length ? parts.join('; ') : null;
}

/** A one-line summary for sellers: "J$500 covers the first 5 km, then J$60 a km (J$500–J$2,500)". */
export function describePricing(p) {
  if (!p) return null;
  const perKm = num(p.perKmJmd) ?? 0;
  if (perKm === 0) return `${money(p.baseFeeJmd)} per delivery`;
  const included = num(p.includedKm) ?? 0;
  const parts = [included > 0 ? `${money(p.baseFeeJmd)} covers the first ${included} km, then ${money(perKm)} a km` : `${money(p.baseFeeJmd)} plus ${money(perKm)} a km`];
  const min = num(p.minFeeJmd) ?? 0;
  const max = num(p.maxFeeJmd);
  if (min > 0 && max !== null) parts.push(`(${money(min)}–${money(max)})`);
  else if (max !== null) parts.push(`(up to ${money(max)})`);
  else if (min > 0) parts.push(`(at least ${money(min)})`);
  return parts.join(' ');
}
