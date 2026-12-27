/**
 * Shared Pack-to-Tablet prescription quantity & cost calculator.
 * Mirrors backend/src/routes/pharmacy.ts `calculatePrescriptionItemBilling`.
 */
export function parseDoseMultiplier(dose?: string): number {
  if (!dose) return 1;
  const s = String(dose).trim().toLowerCase();
  const explicitUnit = s.match(/^(\d+(?:\.\d+)?)\s*(?:tab|tablet|cap|capsule|vial|amp|ampoule|sachet|drop|puff|pack|card|bottle|unit)/i);
  if (explicitUnit) return Math.max(0.5, parseFloat(explicitUnit[1]) || 1);
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    return n > 0 && n <= 10 ? n : 1;
  }
  return 1;
}

export function parseFreqPerDay(frequency?: string): { perDay: number; isStat: boolean } {
  if (!frequency) return { perDay: 1, isStat: false };
  const f = String(frequency).toLowerCase();
  if (/\bstat\b|single\s*dose|once\s*only/.test(f)) return { perDay: 1, isStat: true };
  if (/\bq4h\b|6x|six\s*times/.test(f)) return { perDay: 6, isStat: false };
  if (/\bqds\b|\bqid\b|\bq6h\b|4x|four\s*times/.test(f)) return { perDay: 4, isStat: false };
  if (/\btds\b|\btid\b|\bq8h\b|3x|three\s*times/.test(f)) return { perDay: 3, isStat: false };
  if (/\bbd\b|\bbid\b|\bq12h\b|2x|twice/.test(f)) return { perDay: 2, isStat: false };
  if (/\bod\b|\bq24h\b|\bnocte\b|\bmane\b|once\s*daily|1x/.test(f)) return { perDay: 1, isStat: false };
  return { perDay: 1, isStat: false };
}

export function parseDurationDays(duration?: string): number {
  if (!duration) return 1;
  const d = String(duration).trim().toLowerCase();
  const numMatch = d.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 1;
  const val = parseFloat(numMatch[1]) || 1;
  if (/month|mo\b/.test(d)) return Math.round(val * 30);
  if (/week|wk|w\b/.test(d)) return Math.round(val * 7);
  return Math.max(1, Math.round(val));
}

export function calculateRxQuantityAndCost(
  med: any,
  dose?: string,
  frequency?: string,
  duration?: string
): { quantityPrescribed: number; estimatedCost: number; unitLabel: string; perUnitPrice: number } {
  const packPrice = Number(med?.price ?? med?.unitPrice ?? 0);
  const unitsPerPack = Math.max(1, Number(med?.unitsPerPack || 1));
  const allowSplit = Boolean(med?.allowSplitDispensing) && unitsPerPack > 1;
  const baseUnit = med?.baseDispensingUnit || (unitsPerPack > 1 ? 'Tablet' : (med?.unitOfMeasure || 'Unit'));
  const packUnit = med?.unitOfMeasure || 'Pack';

  const doseCount = parseDoseMultiplier(dose);
  const { perDay, isStat } = parseFreqPerDay(frequency);
  const days = isStat ? 1 : parseDurationDays(duration);
  const autoUnits = Math.max(1, Math.ceil(doseCount * perDay * days));

  if (allowSplit) {
    const perUnitPrice = packPrice / unitsPerPack;
    return {
      quantityPrescribed: autoUnits,
      estimatedCost: Math.round(perUnitPrice * autoUnits),
      unitLabel: baseUnit,
      perUnitPrice: Math.round(perUnitPrice),
    };
  }

  const packsNeeded = unitsPerPack > 1 && autoUnits > unitsPerPack
    ? Math.ceil(autoUnits / unitsPerPack)
    : 1;
  return {
    quantityPrescribed: packsNeeded,
    estimatedCost: Math.round(packPrice * packsNeeded),
    unitLabel: packUnit,
    perUnitPrice: packPrice,
  };
}
