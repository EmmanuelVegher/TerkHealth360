export interface PatientAgeWeight {
  ageYears: number | null;
  ageLabel: string;
  weightKg: number | null;
  weightLabel: string;
  isPaediatric: boolean;
}

export function extractPatientAgeAndWeight(sources: {
  birthDate?: string | Date | null;
  age?: number | string | null;
  weight?: number | string | null;
  triageRecords?: any[] | null;
  vitals?: any[] | null;
}): PatientAgeWeight {
  let ageYears: number | null = null;

  if (sources.birthDate) {
    const d = new Date(sources.birthDate);
    if (!Number.isNaN(d.getTime())) {
      const diffMs = Date.now() - d.getTime();
      if (diffMs >= 0) {
        ageYears = Math.round((diffMs / (365.25 * 24 * 60 * 60 * 1000)) * 10) / 10;
      }
    }
  } else if (sources.age !== undefined && sources.age !== null && sources.age !== '') {
    const n = Number(String(sources.age).replace(/[^0-9.]/g, ''));
    if (!Number.isNaN(n) && n >= 0) ageYears = n;
  }

  let weightKg: number | null = null;
  const directW = Number(sources.weight);
  if (!Number.isNaN(directW) && directW > 0) {
    weightKg = Math.round(directW * 10) / 10;
  }
  if (weightKg === null && Array.isArray(sources.triageRecords)) {
    const withWeight = sources.triageRecords.find((t: any) => Number(t?.weight) > 0);
    if (withWeight) weightKg = Math.round(Number(withWeight.weight) * 10) / 10;
  }
  if (weightKg === null && Array.isArray(sources.vitals)) {
    const withWeight = sources.vitals.find((v: any) => Number(v?.weight || v?.weightKg) > 0);
    if (withWeight) weightKg = Math.round(Number(withWeight.weight || withWeight.weightKg) * 10) / 10;
  }

  const ageLabel =
    ageYears === null
      ? 'Age N/A'
      : ageYears < 1
      ? `${Math.max(1, Math.round(ageYears * 12))} mo`
      : `${Math.floor(ageYears)} yrs`;

  const weightLabel = weightKg !== null ? `${weightKg} kg` : 'Weight N/A';
  const isPaediatric = (ageYears !== null && ageYears < 12) || (weightKg !== null && weightKg < 35);

  return { ageYears, ageLabel, weightKg, weightLabel, isPaediatric };
}
