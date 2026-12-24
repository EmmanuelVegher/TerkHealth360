import { prisma } from '../prisma.js';

export interface OutcomeSyncSummary {
  deceasedUpdated: number;
  transferredOutUpdated: number;
  ltfuUpdated: number;
  inactiveUpdated: number;
  registrationDatesUpdated: number;
  totalUpdated: number;
}

/**
 * Synchronizes imported NMRS / Specialty Clinic termination outcomes (Death, Transferred Out,
 * Lost to Follow-Up, Discontinued Care) and Hospital Mortuary deaths into Patient.status & Patient.isActive.
 *
 * Rules:
 * - Death is terminal: any documented Death termination sets status = 'DECEASED', isActive = false.
 * - Transferred Out / LTFU / Discontinued Care: applies if the patient has no newer pharmacy/clinical
 *   return encounter AFTER the termination date.
 */
export async function syncImportedPatientOutcomes(): Promise<OutcomeSyncSummary> {
  const rows = await prisma.$queryRaw<Array<{
    patient_id: string;
    reason: string;
    term_date: Date | null;
    latest_return_date: Date | null;
  }>>`
    WITH term_events AS (
      SELECT
        e.patient_id,
        COALESCE(
          e.form_data->>'Reason for Termination',
          e.form_data->>'Discontinued Care',
          ''
        ) AS reason,
        COALESCE(
          CASE
            WHEN e.form_data->>'Date of Termination' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
              THEN (substring(e.form_data->>'Date of Termination' from '^[0-9]{4}-[0-9]{2}-[0-9]{2}'))::timestamp
            ELSE NULL
          END,
          e.encounter_date
        ) AS term_date
      FROM nmrs_encounter_records e
      JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
      WHERE (s.form_code = 'CLIENT_TRACKING_AND_TERMINATION' OR e.form_data ? 'Reason for Termination')
        AND COALESCE(e.form_data->>'Reason for Termination', '') <> ''
    ),
    latest_term AS (
      SELECT DISTINCT ON (patient_id)
        patient_id,
        reason,
        term_date
      FROM term_events
      ORDER BY
        patient_id,
        CASE WHEN reason ILIKE '%death%' OR reason ILIKE '%dead%' OR reason ILIKE '%died%' THEN 0 ELSE 1 END,
        term_date DESC
    ),
    latest_care AS (
      SELECT
        e.patient_id,
        MAX(e.encounter_date) AS latest_return_date
      FROM nmrs_encounter_records e
      JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
      WHERE s.form_code <> 'CLIENT_TRACKING_AND_TERMINATION'
        AND (e.encounter_type ILIKE '%pharmacy%' OR e.encounter_type ILIKE '%care%' OR s.category IN ('PHARMACY', 'HIV_PROGRAM'))
      GROUP BY e.patient_id
    )
    SELECT
      lt.patient_id,
      lt.reason,
      lt.term_date,
      lc.latest_return_date
    FROM latest_term lt
    LEFT JOIN latest_care lc ON lc.patient_id = lt.patient_id
  `;

  const deceasedIds: string[] = [];
  const transferredOutIds: string[] = [];
  const ltfuIds: string[] = [];
  const inactiveIds: string[] = [];

  for (const r of rows) {
    const reasonLower = String(r.reason || '').toLowerCase().trim();
    const isDeath = reasonLower.includes('death') || reasonLower.includes('dead') || reasonLower.includes('died');
    if (isDeath) {
      deceasedIds.push(r.patient_id);
      continue;
    }

    // If patient returned for a newer care/pharmacy visit strictly AFTER termination date, keep them active
    const returnedAfterTerm = Boolean(
      r.term_date &&
      r.latest_return_date &&
      new Date(r.latest_return_date).getTime() > new Date(r.term_date).getTime() + 86400000
    );
    if (returnedAfterTerm) continue;

    if (reasonLower.includes('transfer') || reasonLower === '159492aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') {
      transferredOutIds.push(r.patient_id);
    } else if (reasonLower.includes('lost to follow') || reasonLower.includes('ltfu')) {
      ltfuIds.push(r.patient_id);
    } else if (
      reasonLower.includes('discontinued') ||
      reasonLower.includes('could not verify') ||
      reasonLower.includes('duplicate')
    ) {
      inactiveIds.push(r.patient_id);
    }
  }

  let deceasedUpdated = 0;
  let transferredOutUpdated = 0;
  let ltfuUpdated = 0;
  let inactiveUpdated = 0;

  if (deceasedIds.length > 0) {
    const res = await prisma.patient.updateMany({
      where: { id: { in: deceasedIds }, NOT: { status: 'DECEASED', isActive: false } },
      data: { status: 'DECEASED', isActive: false },
    });
    deceasedUpdated = res.count;
  }

  if (transferredOutIds.length > 0) {
    const res = await prisma.patient.updateMany({
      where: { id: { in: transferredOutIds }, NOT: { status: 'TRANSFERRED_OUT', isActive: false } },
      data: { status: 'TRANSFERRED_OUT', isActive: false },
    });
    transferredOutUpdated = res.count;
  }

  if (ltfuIds.length > 0) {
    const res = await prisma.patient.updateMany({
      where: { id: { in: ltfuIds }, NOT: { status: 'LTFU', isActive: false } },
      data: { status: 'LTFU', isActive: false },
    });
    ltfuUpdated = res.count;
  }

  if (inactiveIds.length > 0) {
    const res = await prisma.patient.updateMany({
      where: { id: { in: inactiveIds }, NOT: { status: 'INACTIVE', isActive: false } },
      data: { status: 'INACTIVE', isActive: false },
    });
    inactiveUpdated = res.count;
  }

  // 5. Backfill historical registration date (createdAt) for imported NMRS patients using:
  //    explicit enrollment/ART start date from enrollment forms OR nmrsMapping.artStartDate,
  //    falling back to the earliest encounter date across all imported forms.
  let registrationDatesUpdated = 0;
  try {
    const regResult = await prisma.$executeRaw`
      WITH patient_dates AS (
        SELECT
          p.id AS patient_id,
          LEAST(
            MIN(CASE
              WHEN e.encounter_date >= '1990-01-01'::timestamp AND e.encounter_date <= NOW()
              THEN e.encounter_date
              ELSE NULL
            END),
            MIN(CASE
              WHEN COALESCE(
                e.form_data->>'Antiretroviral treatment start date',
                e.form_data->>'Date Enrolled in HIV Care',
                e.form_data->>'Enrollment Date',
                e.form_data->>'Date of Enrollment',
                e.form_data->>'TUBERCULOSIS DRUG TREATMENT START DATE'
              ) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
              THEN (substring(COALESCE(
                e.form_data->>'Antiretroviral treatment start date',
                e.form_data->>'Date Enrolled in HIV Care',
                e.form_data->>'Enrollment Date',
                e.form_data->>'Date of Enrollment',
                e.form_data->>'TUBERCULOSIS DRUG TREATMENT START DATE'
              ) from '^[0-9]{4}-[0-9]{2}-[0-9]{2}'))::timestamp
              ELSE NULL
            END),
            MIN(CASE
              WHEN m.art_start_date >= '1990-01-01'::timestamp AND m.art_start_date <= NOW()
              THEN m.art_start_date
              ELSE NULL
            END)
          ) AS earliest_reg_date
        FROM patients p
        LEFT JOIN nmrs_encounter_records e ON e.patient_id = p.id
        LEFT JOIN nmrs_patient_mappings m ON m.patient_id = p.id
        WHERE e.id IS NOT NULL OR m.id IS NOT NULL
        GROUP BY p.id
      )
      UPDATE patients p
      SET "createdAt" = pd.earliest_reg_date
      FROM patient_dates pd
      WHERE p.id = pd.patient_id
        AND pd.earliest_reg_date IS NOT NULL
        AND pd.earliest_reg_date >= '1990-01-01'::timestamp
        AND pd.earliest_reg_date < (p."createdAt" - INTERVAL '1 day')
    `;
    registrationDatesUpdated = Number(regResult || 0);
  } catch (err: any) {
    console.warn('[PatientOutcomeSync] Historical registration date backfill warning:', err?.message || err);
  }

  return {
    deceasedUpdated,
    transferredOutUpdated,
    ltfuUpdated,
    inactiveUpdated,
    registrationDatesUpdated,
    totalUpdated: deceasedUpdated + transferredOutUpdated + ltfuUpdated + inactiveUpdated + registrationDatesUpdated,
  };
}
