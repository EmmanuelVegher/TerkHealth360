import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { NmrsDataBridge } from '../services/nmrs/nmrsDataBridge.js';
import {
  PROGRAMS, JUNK_FORM_CODES, programById, groupForm, ensureDiseaseClinicSchemas, NEW_CATEGORIES,
} from '../services/diseaseClinicCatalog.js';

const router = Router();

const clean = (v: any): any => JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'bigint' ? Number(val) : val)));
const q = async (sql: Prisma.Sql) => clean(await prisma.$queryRaw(sql));
const catList = (cats: string[]) => Prisma.join(cats);
const junk = () => Prisma.join(JUNK_FORM_CODES);
const age = (d?: Date | null) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 31557600000) : null);
const fail = (res: Response, e: any) => {
  console.error('[disease-clinics]', e);
  res.status(500).json({ success: false, message: e?.message || 'Server error' });
};

router.use(async (_req, _res, next) => {
  try { await ensureDiseaseClinicSchemas(); } catch (e) { console.warn('schema seed failed', e); }
  next();
});

/**
 * PEPFAR / NACA ART Retention Calculation (TX_CURR vs IIT):
 * - Take each patient's most recent Pharmacy drug pickup date
 * - Add number of days of drugs dispensed to get Estimated Scheduled Appointment Date
 *   (falling back to explicit RETURN VISIT DATE / Next Appointment Date if days dispensed is absent)
 * - Grace period = 28 days after Estimated Scheduled Appointment Date:
 *   • <= 28 days past scheduled appointment -> ACTIVE (TX_CURR)
 *   • >= 29 days past scheduled appointment -> IIT (Interruption in Treatment; no longer Active)
 */
const ART_RETENTION_CTE = Prisma.sql`
WITH latest_pharm AS (
  SELECT DISTINCT ON (e.patient_id)
    e.patient_id,
    e.encounter_date,
    e.form_data->>'Medication duration' AS med_dur1,
    e.form_data->>'Medication Duration Dispensed' AS med_dur2,
    e.form_data->>'daysDispensed' AS med_dur3,
    e.form_data->>'durationDays' AS med_dur4,
    e.form_data->>'Multi-Month Dispensing (MMD)' AS mmd1,
    e.form_data->>'Multi-month Dispensing (MMD)' AS mmd2,
    e.form_data->>'RETURN VISIT DATE' AS ret_date,
    e.form_data->>'Next Appointment Date' AS next_appt
  FROM nmrs_encounter_records e
  JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
  WHERE e.encounter_type ILIKE '%pharmacy%' OR s.category = 'PHARMACY'
  ORDER BY e.patient_id, e.encounter_date DESC
),
calc AS (
  SELECT
    patient_id,
    encounter_date,
    CASE
      WHEN COALESCE(med_dur1, med_dur2, med_dur3, med_dur4) ~ '^[0-9]+(\.[0-9]+)?$'
        THEN (COALESCE(med_dur1, med_dur2, med_dur3, med_dur4))::numeric
      WHEN COALESCE(mmd1, mmd2) ~ '[0-9]+'
        THEN (substring(COALESCE(mmd1, mmd2) from '[0-9]+'))::numeric * 30
      ELSE NULL
    END AS days_dispensed,
    CASE
      WHEN COALESCE(ret_date, next_appt) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
        THEN (substring(COALESCE(ret_date, next_appt) from '^[0-9]{4}-[0-9]{2}-[0-9]{2}'))::date
      ELSE NULL
    END AS explicit_next_date
  FROM latest_pharm
),
resolved AS (
  SELECT
    patient_id,
    encounter_date::date AS pickup_date,
    days_dispensed,
    COALESCE(
      CASE WHEN days_dispensed IS NOT NULL AND days_dispensed > 0
        THEN (encounter_date::date + (days_dispensed::int || ' days')::interval)::date
        ELSE NULL
      END,
      explicit_next_date,
      (encounter_date::date + INTERVAL '30 days')::date
    ) AS est_next_pickup
  FROM calc
)
`;

async function computeArtRetentionSummary(): Promise<{ activeTxCurr: number; iitCount: number; totalWithPickup: number }> {
  const [row] = await q(Prisma.sql`
    ${ART_RETENTION_CTE}
    SELECT
      COUNT(*) AS "totalWithPickup",
      COUNT(*) FILTER (WHERE CURRENT_DATE <= (est_next_pickup + INTERVAL '28 days')::date) AS "activeTxCurr",
      COUNT(*) FILTER (WHERE CURRENT_DATE >= (est_next_pickup + INTERVAL '29 days')::date) AS "iitCount"
    FROM resolved
  `);
  return {
    activeTxCurr: Number(row?.activeTxCurr || 0),
    iitCount: Number(row?.iitCount || 0),
    totalWithPickup: Number(row?.totalWithPickup || 0),
  };
}

async function computeArtPatientStatuses(patientIds: string[]): Promise<Record<string, {
  artStatus: 'ACTIVE' | 'IIT';
  lastPickupDate: string;
  daysDispensed: number | null;
  estimatedNextPickup: string;
  daysOverdue: number;
}>> {
  if (!patientIds.length) return {};
  const rows = await q(Prisma.sql`
    ${ART_RETENTION_CTE}
    SELECT
      patient_id AS "patientId",
      pickup_date AS "lastPickupDate",
      days_dispensed AS "daysDispensed",
      est_next_pickup AS "estimatedNextPickup",
      (CURRENT_DATE - est_next_pickup)::int AS "daysOverdue",
      CASE WHEN CURRENT_DATE <= (est_next_pickup + INTERVAL '28 days')::date THEN 'ACTIVE' ELSE 'IIT' END AS "artStatus"
    FROM resolved
    WHERE patient_id IN (${Prisma.join(patientIds)})
  `);
  const out: Record<string, any> = {};
  for (const r of rows) {
    out[r.patientId] = {
      artStatus: r.artStatus === 'ACTIVE' ? 'ACTIVE' : 'IIT',
      lastPickupDate: r.lastPickupDate,
      daysDispensed: r.daysDispensed != null ? Number(r.daysDispensed) : null,
      estimatedNextPickup: r.estimatedNextPickup,
      daysOverdue: Math.max(0, Number(r.daysOverdue || 0)),
    };
  }
  return out;
}

/** Metrics for one program, used for hub cards and dashboards */
async function programSummary(id: string) {
  const p = programById(id)!;
  if (id === 'immunization') {
    await ensureImmunizationCardsTable();
    await ensureImmunizationScheduleTables();
    const [cardTot] = await q(Prisma.sql`
      SELECT
        COUNT(DISTINCT patient_id) AS patients,
        COUNT(DISTINCT patient_id) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days') AS reg30
      FROM immunization_child_cards
    `);
    const [doseTot] = await q(Prisma.sql`
      SELECT
        COUNT(*) AS doses,
        COUNT(*) FILTER (WHERE (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) >= (CURRENT_DATE - INTERVAL '30 days')::date) AS doses30,
        COUNT(DISTINCT patient_id) FILTER (WHERE (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) >= (CURRENT_DATE - INTERVAL '30 days')::date) AS active30
      FROM immunization_dose_records
    `);
    const [activeUnion] = await q(Prisma.sql`
      SELECT COUNT(DISTINCT pid) AS n FROM (
        SELECT patient_id AS pid FROM immunization_child_cards WHERE created_at >= NOW() - INTERVAL '30 days'
        UNION
        SELECT patient_id AS pid FROM immunization_dose_records
          WHERE (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) >= (CURRENT_DATE - INTERVAL '30 days')::date
      ) u
    `);
    const spark = await q(Prisma.sql`
      SELECT to_char(date_trunc('month', CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END), 'Mon') AS m,
             date_trunc('month', CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) AS d,
             COUNT(*) AS v
      FROM immunization_dose_records
      WHERE (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) >= date_trunc('month', NOW()) - INTERVAL '5 months'
        AND (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) <= CURRENT_DATE
      GROUP BY 1, 2 ORDER BY 2
    `);
    return {
      ...p,
      patients: cardTot?.patients || 0,
      encounters: doseTot?.doses || 0,
      last30: doseTot?.doses30 || 0,
      active30: activeUnion?.n || doseTot?.active30 || cardTot?.reg30 || 0,
      iitCount: undefined as number | undefined,
      forms: 0,
      sparkline: spark.map((r: any) => ({ m: r.m, v: r.v })),
    };
  }

  const base = Prisma.sql`FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
    WHERE s.category IN (${catList(p.categories)}) AND s.form_code NOT IN (${junk()})`;
  const [tot] = await q(Prisma.sql`SELECT COUNT(DISTINCT e.patient_id) AS patients, COUNT(*) AS encounters,
    COUNT(*) FILTER (WHERE e.encounter_date >= NOW() - INTERVAL '30 days') AS last30,
    COUNT(DISTINCT e.patient_id) FILTER (WHERE e.encounter_date >= NOW() - INTERVAL '30 days') AS active30 ${base}`);
  const [fc] = await q(Prisma.sql`SELECT COUNT(*) AS n FROM nmrs_form_schemas s WHERE s.is_active AND s.category IN (${catList(p.categories)}) AND s.form_code NOT IN (${junk()})`);
  const spark = await q(Prisma.sql`SELECT to_char(date_trunc('month', e.encounter_date), 'Mon') AS m, date_trunc('month', e.encounter_date) AS d, COUNT(*) AS v
    ${base} AND e.encounter_date >= date_trunc('month', NOW()) - INTERVAL '5 months' AND e.encounter_date <= NOW()
    GROUP BY 1, 2 ORDER BY 2`);
  const artRetention = id === 'hiv-art' ? await computeArtRetentionSummary() : null;
  return {
    ...p,
    patients: tot?.patients || 0,
    encounters: tot?.encounters || 0,
    last30: tot?.last30 || 0,
    active30: artRetention ? artRetention.activeTxCurr : (tot?.active30 || 0),
    iitCount: artRetention ? artRetention.iitCount : undefined,
    forms: fc?.n || 0,
    sparkline: spark.map((r: any) => ({ m: r.m, v: r.v })),
  };
}

let programsCache: { at: number; data: any[] } | null = null;
router.get('/programs', async (_req, res) => {
  try {
    if (!programsCache || Date.now() - programsCache.at > 60000) {
      const data = [];
      for (const p of PROGRAMS) data.push(await programSummary(p.id));
      programsCache = { at: Date.now(), data };
    }
    res.json({ success: true, data: programsCache.data });
  } catch (e) { fail(res, e); }
});

/** Global patient search with per-program enrolment chips */
router.get('/patients/search', async (req, res) => {
  try {
    const term = String(req.query.q || '').trim();
    if (term.length < 2) return res.json({ success: true, data: [] });
    const rows = await prisma.patient.findMany({
      where: { OR: [
        { firstName: { contains: term, mode: 'insensitive' } }, { lastName: { contains: term, mode: 'insensitive' } },
        { patientNumber: { contains: term, mode: 'insensitive' } }, { nin: { contains: term } },
        { nmrsMapping: { pepfarId: { contains: term, mode: 'insensitive' } } },
      ] },
      include: { nmrsMapping: true }, take: 20, orderBy: { updatedAt: 'desc' },
    });
    res.json({ success: true, data: await decoratePatients(rows) });
  } catch (e) { fail(res, e); }
});

async function enrolments(ids: string[]) {
  if (!ids.length) return {} as Record<string, Record<string, { n: number; last: string }>>;
  const rows = await q(Prisma.sql`SELECT e.patient_id AS pid, s.category AS cat, COUNT(*) AS n, MAX(e.encounter_date) AS last
    FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
    WHERE e.patient_id IN (${Prisma.join(ids)}) AND s.form_code NOT IN (${junk()}) GROUP BY 1, 2`);
  const out: Record<string, Record<string, { n: number; last: string }>> = {};
  for (const r of rows) {
    for (const p of PROGRAMS) {
      if (!p.categories.includes(r.cat)) continue;
      const m = (out[r.pid] ||= {});
      const cur = m[p.id] || { n: 0, last: '' };
      m[p.id] = { n: cur.n + r.n, last: !cur.last || r.last > cur.last ? r.last : cur.last };
    }
  }
  // Include real Immunization (EPI) Child Cards & Dose Records
  try {
    await ensureImmunizationCardsTable();
    await ensureImmunizationScheduleTables();
    const epiRows = await q(Prisma.sql`
      SELECT c.patient_id AS pid,
             COUNT(d.id) AS doses,
             GREATEST(
               c.created_at::date,
               MAX(CASE WHEN d.given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN d.given_date::date ELSE NULL END)
             ) AS last_date
      FROM immunization_child_cards c
      LEFT JOIN immunization_dose_records d ON d.patient_id = c.patient_id
      WHERE c.patient_id IN (${Prisma.join(ids)})
      GROUP BY c.patient_id, c.created_at
    `);
    for (const r of epiRows) {
      const m = (out[r.pid] ||= {});
      const lastStr = r.last_date ? new Date(r.last_date).toISOString() : '';
      const cur = m['immunization'] || { n: 0, last: '' };
      m['immunization'] = {
        n: Math.max(cur.n, Number(r.doses || 0)),
        last: !cur.last || (lastStr && lastStr > cur.last) ? lastStr : cur.last,
      };
    }
  } catch { /* non-fatal */ }
  return out;
}

async function decoratePatients(rows: any[]) {
  const en = await enrolments(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id, patientNumber: r.patientNumber, name: `${r.firstName} ${r.lastName}`.trim(), gender: r.gender, age: age(r.birthDate),
    artNumber: r.nmrsMapping?.pepfarId || null, regimen: r.nmrsMapping?.currentRegimen || null,
    programs: en[r.id] || {},
  }));
}

router.get('/patients/:patientId/overview', async (req, res) => {
  try {
    const { patientId } = req.params;
    const p = await prisma.patient.findUnique({
      where: { id: patientId },
      include: { nmrsMapping: true, allergies: true, telecoms: true,
        triageRecords: { orderBy: { createdAt: 'desc' }, take: 1 } },
    } as any) as any;
    if (!p) return res.status(404).json({ success: false, message: 'Patient not found' });
    const en = (await enrolments([patientId]))[patientId] || {};
    const recent = await q(Prisma.sql`SELECT e.id, e.encounter_number AS "encounterNumber", e.encounter_date AS "encounterDate", e.sync_status AS "syncStatus",
      s.form_name AS "formName", s.form_code AS "formCode", s.category FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
      WHERE e.patient_id = ${patientId} ORDER BY e.encounter_date DESC LIMIT 60`);
    const programs = PROGRAMS.map((pr) => {
      const items = recent.filter((r: any) => pr.categories.includes(r.category) && !JUNK_FORM_CODES.includes(r.formCode));
      return { id: pr.id, title: pr.title, color: pr.color, enrolled: !!en[pr.id], encounters: en[pr.id]?.n || 0, lastVisit: en[pr.id]?.last || null, recent: items.slice(0, 3) };
    });
    const m = p.nmrsMapping;
    const alerts: { level: string; program: string; text: string }[] = [];
    const days = (d?: string | null) => (d ? (Date.now() - new Date(d).getTime()) / 86400000 : Infinity);
    const hiv = en['hiv-art'], tb = en['tb-dots'], mch = en['mch'];
    if (hiv && days(tb?.last) > 180) alerts.push({ level: 'warning', program: 'tb-dots', text: 'HIV client without TB screening in the last 180 days. Screen for TB (and offer TPT if eligible).' });
    if (m?.lastViralLoad != null && Number(m.lastViralLoad) >= 1000) alerts.push({ level: 'error', program: 'hiv-art', text: `Unsuppressed viral load (${m.lastViralLoad} cp/mL). Start Enhanced Adherence Counselling.` });
    if (m?.lastCd4Count != null && Number(m.lastCd4Count) < 200) alerts.push({ level: 'error', program: 'hiv-art', text: `CD4 ${m.lastCd4Count} (<200): advanced HIV disease package.` });
    if (hiv && days(m?.lastVlDate?.toISOString?.() ?? null) > 365) alerts.push({ level: 'warning', program: 'hiv-art', text: 'Viral load overdue (>12 months).' });
    if (hiv && mch && p.gender === 'FEMALE') alerts.push({ level: 'info', program: 'mch', text: 'HIV-positive woman attending MCH: ensure PMTCT enrolment and infant prophylaxis.' });
    const t = p.triageRecords?.[0];
    res.json({ success: true, data: {
      id: p.id, patientNumber: p.patientNumber, name: `${p.firstName} ${p.lastName}`.trim(), gender: p.gender, age: age(p.birthDate), birthDate: p.birthDate,
      phone: p.telecoms?.find((x: any) => x.system === 'phone')?.value || null, address: [p.lga, p.stateOfOrigin].filter(Boolean).join(', ') || null,
      bloodGroup: p.bloodGroup, genotype: p.genotype, allergies: (p.allergies || []).map((a: any) => a.substance || a.allergen || a.name).filter(Boolean),
      vitals: t ? { systolic: t.systolic, diastolic: t.diastolic, temperature: t.temperature, pulse: t.pulseRate, spo2: t.spo2, weight: t.weight, height: t.height, at: t.createdAt } : null,
      hiv: m ? { artNumber: m.pepfarId, regimen: m.currentRegimen, viralLoad: m.lastViralLoad, vlDate: m.lastVlDate, cd4: m.lastCd4Count, artStart: m.artStartDate } : null,
      programs, alerts,
    } });
  } catch (e) { fail(res, e); }
});

router.get('/patients/:patientId/encounters', async (req, res) => {
  try {
    const prog = req.query.program ? programById(String(req.query.program)) : null;
    const cats = prog ? prog.categories : PROGRAMS.flatMap((x) => x.categories);
    const rows = await q(Prisma.sql`SELECT e.id, e.encounter_number AS "encounterNumber", e.encounter_date AS "encounterDate", e.sync_status AS "syncStatus",
      e.clinician_name AS "clinicianName", e.form_data AS "formData", s.id AS "formSchemaId", s.form_name AS "formName", s.form_code AS "formCode", s.category
      FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
      WHERE e.patient_id = ${req.params.patientId} AND s.category IN (${catList(cats)}) AND s.form_code NOT IN (${junk()})
      ORDER BY e.encounter_date DESC LIMIT 200`);
    res.json({ success: true, data: rows });
  } catch (e) { fail(res, e); }
});

router.get('/forms/:id', async (req, res) => {
  try {
    const f = await prisma.nmrsFormSchema.findUnique({ where: { id: req.params.id } });
    if (!f) return res.status(404).json({ success: false, message: 'Form not found' });
    res.json({ success: true, data: f });
  } catch (e) { fail(res, e); }
});

import { ClinicalIntegrationService } from '../services/clinicalIntegrationService.js';

router.post('/patients/:patientId/forms/:formId/submit', async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { patientId, formId } = req.params;
    const { formData = {}, encounterDate } = req.body || {};
    const form = await prisma.nmrsFormSchema.findUnique({ where: { id: formId } });
    if (!form) return res.status(404).json({ success: false, message: 'Form not found' });
    const patient = await prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

    const isNational = NEW_CATEGORIES.includes(form.category);
    const raw = encounterDate || formData.visitDate || formData.encounterDate || formData.visit_date;
    const when = raw ? new Date(raw) : new Date();
    const resolvedDate = isNaN(when.getTime()) ? new Date() : when;
    const clinicianName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username : 'Clinician';
    let data = formData;
    if (!isNational) {
      try { data = (await NmrsDataBridge.verifyAndEnrichFormDataWithLiveConcepts(formData)) || formData; } catch { /* offline OpenMRS */ }
    }

    // Attach standard data dictionary metadata
    const standardVitals = ClinicalIntegrationService.extractVitals(data);
    const standardMeds = ClinicalIntegrationService.extractPrescriptions(data, form.formCode, form.formName);
    const standardLabs = ClinicalIntegrationService.extractLabInvestigations(data, form.formCode, form.formName);
    data._dataDictionary = {
      standard: 'WHO_CIEL_LOINC_RXNORM',
      mappedAt: new Date().toISOString(),
      vitalsCodes: standardVitals ? Object.keys(standardVitals) : [],
      medicationCodes: standardMeds.map(m => m.medicationCode),
      labCodes: standardLabs.map(l => l.loincCode || l.testCode),
    };

    const enc = await prisma.nmrsEncounterRecord.create({
      data: {
        encounterNumber: `DC-ENC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        patientId, formSchemaId: formId, encounterType: form.formCode, encounterDate: resolvedDate,
        clinicianName, clinicianId: user?.id || 'STAFF-SYSTEM', formData: data, syncStatus: isNational ? 'LOCAL' : 'PENDING',
      },
    });

    // Clinically integrate vitals into TriageRecords, prescriptions into MedicationRequests, and labs into LabOrders
    try {
      await ClinicalIntegrationService.integrateEncounter({
        patientId,
        formSchemaId: formId,
        formCode: form.formCode,
        formName: form.formName,
        category: form.category,
        formData: data,
        encounterDate: resolvedDate,
        clinicianName,
        clinicianId: user?.id,
        encounterRecordId: enc.id,
      });
    } catch (intErr: any) {
      console.warn('[disease-clinics] Clinical integration warning:', intErr.message);
    }

    if (!isNational) {
      const u: any = {};
      if (formData.viralLoadValue !== undefined) { u.lastViralLoad = Number(formData.viralLoadValue); u.lastVlDate = resolvedDate; }
      if (formData.cd4Value !== undefined) u.lastCd4Count = Number(formData.cd4Value);
      if (formData.currentArvRegimen) u.currentRegimen = formData.currentArvRegimen;
      if (formData.prescribedRegimen) u.currentRegimen = formData.prescribedRegimen;
      if (Object.keys(u).length) {
        await prisma.nmrsPatientMapping.upsert({
          where: { patientId },
          create: { id: `npm_${patientId.replace(/-/g, '').slice(0, 24)}`, patientId, pepfarId: `ART-${patient.patientNumber}`, ...u, syncStatus: 'SYNCED', lastSyncedAt: new Date() },
          update: u,
        });
      }
      try {
        const r: any = await NmrsDataBridge.pushNmrsEncounterRecord(enc.id);
        if (r?.success) await prisma.nmrsEncounterRecord.update({ where: { id: enc.id }, data: { syncStatus: 'SYNCED', syncedAt: new Date(), openmrsEncounterUuid: r.openmrsEncounterUuid || undefined } });
      } catch (err: any) { console.warn('[disease-clinics] push failed', err.message); }
    }
    res.json({ success: true, data: enc });
  } catch (e) { fail(res, e); }
});

router.get('/patients/:patientId/longitudinal', async (req, res) => {
  try {
    const { patientId } = req.params;
    const rows = await q(Prisma.sql`SELECT e.id, e.encounter_date AS date, e.encounter_number AS "encounterNumber", e.form_data AS "formData", e.sync_status AS "syncStatus",
      e.clinician_name AS "clinicianName", s.id AS "formSchemaId", s.form_name AS "formName", s.form_code AS "formCode", s.category
      FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
      WHERE e.patient_id = ${patientId} AND s.form_code NOT IN (${junk()}) ORDER BY e.encounter_date ASC LIMIT 1000`);
    const events = rows.map((r: any) => {
      const pr = PROGRAMS.find((p) => p.categories.includes(r.category));
      return { id: r.id, date: r.date, formName: r.formName, formCode: r.formCode, formSchemaId: r.formSchemaId, clinicianName: r.clinicianName, syncStatus: r.syncStatus,
        program: pr?.id || 'other', programTitle: pr?.title || 'Other', color: pr?.color || '#64748b', formData: r.formData };
    });
    const num = (v: any): number | null => {
      if (v === undefined || v === null || v === '') return null;
      if (typeof v === 'number' && !isNaN(v)) return v;
      const s = String(v).trim();
      if (!s) return null;
      if (/^(tnd|undetectable|not\s*detected|target\s*not\s*detected|ldl)$/i.test(s)) return 0;
      const ltMatch = s.match(/^[<>≤≥]\s*(\d+(?:\.\d+)?)/);
      if (ltMatch) return Number(ltMatch[1]);
      const n = Number(s);
      return isNaN(n) ? null : n;
    };
    const pickNum = (fd: any, ...keys: string[]): number | null => {
      if (!fd || typeof fd !== 'object') return null;
      for (const k of keys) {
        const val = num(fd[k]);
        if (val !== null) return val;
      }
      return null;
    };
    const series = (...keys: string[]) => {
      const seen = new Set<string>();
      return events
        .map((e: any) => ({ date: e.date, value: pickNum(e.formData, ...keys) }))
        .filter((x: any) => {
          if (x.value === null) return false;
          const dayKey = `${new Date(x.date).toISOString().slice(0, 10)}::${x.value}`;
          if (seen.has(dayKey)) return false;
          seen.add(dayKey);
          return true;
        });
    };

    const patientRec = (await prisma.patient.findUnique({
      where: { id: patientId },
      include: {
        nmrsMapping: true,
        triageRecords: { orderBy: { createdAt: 'asc' }, take: 60 },
      },
    } as any)) as any;

    const tri = patientRec?.triageRecords || [];
    const vitalsByDay = new Map<string, { date: any; systolic: number | null; diastolic: number | null; weight: number | null; pulse: number | null; spo2: number | null; temp: number | null }>();

    // 1. Vitals from dedicated hospital TriageRecords
    tri.forEach((t: any) => {
      const dayKey = new Date(t.createdAt).toISOString().slice(0, 10);
      vitalsByDay.set(dayKey, {
        date: t.createdAt,
        systolic: num(t.systolic),
        diastolic: num(t.diastolic),
        weight: num(t.weight),
        pulse: num(t.pulseRate),
        spo2: num(t.spo2),
        temp: num(t.temperature),
      });
    });

    // 2. Vitals captured on Care Cards, ART Commencement, IPT & Clinical Evaluation forms
    events.forEach((e: any) => {
      const fd = e.formData;
      const systolic = pickNum(fd, 'Systolic blood pressure', 'systolic', 'systolic_bp', 'Systolic BP');
      const diastolic = pickNum(fd, 'Diastolic blood pressure', 'diastolic', 'diastolic_bp', 'Diastolic BP');
      const weight = pickNum(fd, 'Weight', 'Weight (kg)', 'weight', 'Weight at Start of ART', 'Weight at Start of IPT', 'Weight at start of IPT');
      const pulse = pickNum(fd, 'Pulse', 'pulse', 'pulseRate', 'Heart Rate');
      const temp = pickNum(fd, 'Temperature (C)', 'temperature', 'temp');
      if (systolic === null && diastolic === null && weight === null && pulse === null && temp === null) return;
      const dayKey = new Date(e.date).toISOString().slice(0, 10);
      const existing = vitalsByDay.get(dayKey);
      vitalsByDay.set(dayKey, {
        date: existing?.date || e.date,
        systolic: existing?.systolic ?? systolic,
        diastolic: existing?.diastolic ?? diastolic,
        weight: existing?.weight ?? weight,
        pulse: existing?.pulse ?? pulse,
        spo2: existing?.spo2 ?? null,
        temp: existing?.temp ?? temp,
      });
    });

    const vitals = Array.from(vitalsByDay.values()).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const viralLoad = series(
      'viralLoadValue',
      'HIV VIRAL LOAD',
      'HIV Viral Load (Quantitative)',
      'Alphanumeric Viral Load Result',
      'Viral Load at 32 to 36 Weeks GA',
      'Viral Load at any Other Point During PMTCT',
    );
    if (viralLoad.length === 0 && patientRec?.nmrsMapping?.lastViralLoad != null) {
      const vlVal = num(patientRec.nmrsMapping.lastViralLoad);
      if (vlVal !== null) {
        viralLoad.push({ date: patientRec.nmrsMapping.lastVlDate || new Date().toISOString(), value: vlVal });
      }
    }

    const cd4 = series('cd4Value', 'CD4 COUNT', 'CD4 Absolute Count (cells/µL)', 'CD4 count at start of ART');
    if (cd4.length === 0 && patientRec?.nmrsMapping?.lastCd4Count != null) {
      const cd4Val = num(patientRec.nmrsMapping.lastCd4Count);
      if (cd4Val !== null) {
        cd4.push({ date: patientRec.nmrsMapping.artStartDate || new Date().toISOString(), value: cd4Val });
      }
    }

    const strip = events.map(({ formData, ...e }: any) => e);
    const counts: Record<string, number> = {};
    events.forEach((e: any) => { counts[e.program] = (counts[e.program] || 0) + 1; });
    res.json({ success: true, data: { events: strip.reverse(), vitals, viralLoad, cd4,
      malariaPositives: events.filter((e: any) => e.formCode === 'NG_MALARIA_OPD_CASE_REGISTER' && String(e.formData?.mrdt_result).toUpperCase() === 'POSITIVE').map((e: any) => ({ date: e.date })),
      vaccinations: events.filter((e: any) => e.formCode === 'NG_EPI_VACCINATION_SESSION').map((e: any) => ({ date: e.date, antigens: e.formData?.antigens_administered || [] })),
      counts } });
  } catch (e) { fail(res, e); }
});

// ═══════════════════════════════════════════════════════════════════════════════
// IMMUNIZATION (EPI) — HOSPITAL-BORN BABY & EXTERNAL WALK-IN CHILD REGISTRATION
// Official Nigerian NPHCDA Child Immunization Card Registry
// ═══════════════════════════════════════════════════════════════════════════════
let immunizationCardsReady = false;
async function ensureImmunizationCardsTable() {
  if (immunizationCardsReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS immunization_child_cards (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      card_number TEXT NOT NULL UNIQUE,
      child_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      sex TEXT NOT NULL DEFAULT 'M',
      birth_certificate_no TEXT,
      mother_name TEXT NOT NULL,
      mother_patient_id TEXT,
      father_name TEXT,
      caregiver_name TEXT,
      contact_number TEXT,
      village_settlement TEXT,
      follow_up_address TEXT,
      phc_facility TEXT DEFAULT 'Faith Foundation Mission Hospital, Nsukka',
      lga TEXT DEFAULT 'Nsukka',
      state TEXT DEFAULT 'Enugu',
      source_type TEXT NOT NULL DEFAULT 'HOSPITAL_BORN',
      neonatal_record_id TEXT,
      delivery_record_id TEXT,
      next_vaccination_dates JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  immunizationCardsReady = true;
}

// GET /api/disease-clinics/immunization/hospital-deliveries
// Returns hospital-delivered babies grouped/searchable by mother name, baby name, or patient number
router.get('/immunization/hospital-deliveries', async (req, res) => {
  try {
    await ensureImmunizationCardsTable();
    const search = String(req.query.search || '').trim().toLowerCase();

    const neonates = await prisma.neonatalRecord.findMany({
      include: {
        mother: true,
        delivery: true,
        birthNotification: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const existingCards = (await prisma.$queryRawUnsafe(
      `SELECT neonatal_record_id, card_number, patient_id FROM immunization_child_cards WHERE neonatal_record_id IS NOT NULL`
    ).catch(() => [])) as any[];
    const cardByNeonate = new Map<string, { cardNumber: string; patientId: string }>();
    for (const c of existingCards) {
      cardByNeonate.set(String(c.neonatal_record_id), { cardNumber: c.card_number, patientId: c.patient_id });
    }

    const mapped = neonates.map((n: any) => {
      const motherName = n.mother ? `${n.mother.firstName || ''} ${n.mother.lastName || ''}`.trim() : 'Hospital Mother';
      const dob = n.delivery?.birthTimestamp
        ? new Date(n.delivery.birthTimestamp).toISOString().slice(0, 10)
        : new Date(n.createdAt).toISOString().slice(0, 10);
      const sexShort = String(n.sex || 'MALE').toUpperCase().startsWith('F') ? 'F' : 'M';
      const existing = cardByNeonate.get(n.id);
      return {
        neonatalRecordId: n.id,
        deliveryRecordId: n.deliveryRecordId,
        motherId: n.motherId,
        motherName,
        motherPatientNumber: n.mother?.patientNumber || '',
        motherPhone: n.mother?.nokPhone || n.mother?.emergencyPhone || '',
        motherAddress: n.mother?.nokAddress || n.mother?.emergencyAddress || '',
        motherCity: n.mother?.lga || 'Nsukka',
        motherState: n.mother?.stateOfOrigin || 'Enugu',
        fatherName: n.mother?.nokName || '',
        babyName: n.babyName || `Baby of ${motherName}`,
        dateOfBirth: dob,
        sex: sexShort,
        birthWeight: n.birthWeight,
        birthCertificateNo: n.birthNotification?.birthCertNumber || n.birthNotification?.notificationRef || '',
        deliveryType: n.delivery?.deliveryType || 'VAGINAL',
        alreadyRegistered: Boolean(existing),
        existingCardNumber: existing?.cardNumber || null,
        existingPatientId: existing?.patientId || null,
      };
    });

    const filtered = search
      ? mapped.filter(
          (r) =>
            r.motherName.toLowerCase().includes(search) ||
            r.babyName.toLowerCase().includes(search) ||
            r.motherPatientNumber.toLowerCase().includes(search) ||
            r.birthCertificateNo.toLowerCase().includes(search)
        )
      : mapped;

    res.json({ success: true, data: filtered });
  } catch (e) {
    fail(res, e);
  }
});

// GET /api/disease-clinics/immunization/cards
router.get('/immunization/cards', async (req, res) => {
  try {
    await ensureImmunizationCardsTable();
    const search = String(req.query.search || '').trim().toLowerCase();
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT * FROM immunization_child_cards ORDER BY created_at DESC LIMIT 200`
    )) as any[];
    const mapped = rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      cardNumber: r.card_number,
      childName: r.child_name,
      dateOfBirth: r.date_of_birth,
      sex: r.sex,
      birthCertificateNo: r.birth_certificate_no || '',
      motherName: r.mother_name,
      motherPatientId: r.mother_patient_id || null,
      fatherName: r.father_name || '',
      caregiverName: r.caregiver_name || '',
      contactNumber: r.contact_number || '',
      villageSettlement: r.village_settlement || '',
      followUpAddress: r.follow_up_address || '',
      phcFacility: r.phc_facility || 'Faith Foundation Mission Hospital, Nsukka',
      lga: r.lga || 'Nsukka',
      state: r.state || 'Enugu',
      sourceType: r.source_type || 'HOSPITAL_BORN',
      neonatalRecordId: r.neonatal_record_id || null,
      deliveryRecordId: r.delivery_record_id || null,
      nextVaccinationDates: Array.isArray(r.next_vaccination_dates) ? r.next_vaccination_dates : [],
      createdAt: r.created_at,
    }));
    const filtered = search
      ? mapped.filter(
          (c) =>
            c.childName.toLowerCase().includes(search) ||
            c.cardNumber.toLowerCase().includes(search) ||
            c.motherName.toLowerCase().includes(search) ||
            c.birthCertificateNo.toLowerCase().includes(search) ||
            c.contactNumber.toLowerCase().includes(search)
        )
      : mapped;
    res.json({ success: true, data: filtered });
  } catch (e) {
    fail(res, e);
  }
});

// POST /api/disease-clinics/immunization/register-child
router.post('/immunization/register-child', async (req: Request, res: Response) => {
  try {
    await ensureImmunizationCardsTable();
    const {
      sourceType = 'HOSPITAL_BORN',
      neonatalRecordId,
      deliveryRecordId,
      motherPatientId,
      cardNumber: rawCardNo,
      childName,
      dateOfBirth,
      sex = 'M',
      birthCertificateNo = '',
      motherName,
      fatherName = '',
      caregiverName = '',
      contactNumber = '',
      villageSettlement = '',
      followUpAddress = '',
      phcFacility = 'Faith Foundation Mission Hospital, Nsukka',
      lga = 'Nsukka',
      state = 'Enugu',
    } = req.body || {};

    if (!childName?.trim() || !dateOfBirth || !motherName?.trim()) {
      return res.status(400).json({ success: false, message: 'Child Name, Date of Birth, and Mother Name are required.' });
    }

    // Prevent duplicate registration of the same hospital-born baby
    if (neonatalRecordId) {
      const dup = (await prisma.$queryRawUnsafe(
        `SELECT id, patient_id, card_number FROM immunization_child_cards WHERE neonatal_record_id = $1 LIMIT 1`,
        String(neonatalRecordId)
      )) as any[];
      if (dup.length > 0) {
        return res.json({
          success: true,
          alreadyExisted: true,
          message: `This baby is already registered for Immunization (Card #${dup[0].card_number}).`,
          data: { id: dup[0].id, patientId: dup[0].patient_id, cardNumber: dup[0].card_number },
        });
      }
    }

    const cleanChildName = String(childName).trim();
    const nameParts = cleanChildName.split(/\s+/);
    const firstName = nameParts[0] || cleanChildName;
    const lastName = nameParts.slice(1).join(' ') || String(motherName).trim().split(/\s+/).slice(-1)[0] || 'Child';
    const genderFull = String(sex).toUpperCase().startsWith('F') ? 'FEMALE' : 'MALE';
    const sexShort = genderFull === 'FEMALE' ? 'F' : 'M';
    const parsedDob = new Date(dateOfBirth);
    const validDob = isNaN(parsedDob.getTime()) ? new Date() : parsedDob;

    // 1. Find or create child Patient record in MPI (with linked User)
    let childPatient = await prisma.patient.findFirst({
      where: {
        firstName: { equals: firstName, mode: 'insensitive' },
        lastName: { equals: lastName, mode: 'insensitive' },
        ...(contactNumber ? { nokPhone: String(contactNumber).trim() } : {}),
      },
    }).catch(() => null);

    if (!childPatient) {
      const randTag = `${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
      const patNum = sourceType === 'EXTERNAL_WALKIN' ? `EPI-EXT-${randTag}` : `EPI-NB-${randTag}`;
      const childUser = await prisma.user.create({
        data: {
          username: patNum.toLowerCase(),
          email: `${patNum.toLowerCase()}@epi.ffhospital.local`,
          passwordHash: 'EPI_CHILD_RECORD_NO_LOGIN',
          role: 'PATIENT',
          isActive: true,
        },
      });
      childPatient = await prisma.patient.create({
        data: {
          userId: childUser.id,
          patientNumber: patNum,
          firstName,
          lastName,
          birthDate: validDob,
          gender: genderFull,
          lga: String(lga || villageSettlement || 'Nsukka').trim(),
          stateOfOrigin: String(state || 'Enugu').trim(),
          nokName: String(motherName).trim(),
          nokPhone: String(contactNumber || '').trim() || undefined,
          nokRelationship: 'Mother',
          nokAddress: String(followUpAddress || villageSettlement || '').trim() || undefined,
          status: 'ACTIVE',
        },
      });
    }

    // 2. Generate Card Number & Save NPHCDA Child Immunization Card
    const cardNumber = String(rawCardNo || '').trim() || `FFH-EPI-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const cardId = `epic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    await prisma.$executeRawUnsafe(
      `INSERT INTO immunization_child_cards (
        id, patient_id, card_number, child_name, date_of_birth, sex, birth_certificate_no,
        mother_name, mother_patient_id, father_name, caregiver_name, contact_number,
        village_settlement, follow_up_address, phc_facility, lga, state,
        source_type, neonatal_record_id, delivery_record_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
      cardId,
      childPatient.id,
      cardNumber,
      cleanChildName,
      String(dateOfBirth).slice(0, 10),
      sexShort,
      String(birthCertificateNo || '').trim() || null,
      String(motherName).trim(),
      motherPatientId || null,
      String(fatherName || '').trim() || null,
      String(caregiverName || motherName).trim(),
      String(contactNumber || '').trim() || null,
      String(villageSettlement || '').trim() || null,
      String(followUpAddress || '').trim() || null,
      String(phcFacility || 'Faith Foundation Mission Hospital, Nsukka').trim(),
      String(lga || 'Nsukka').trim(),
      String(state || 'Enugu').trim(),
      sourceType === 'EXTERNAL_WALKIN' ? 'EXTERNAL_WALKIN' : 'HOSPITAL_BORN',
      neonatalRecordId || null,
      deliveryRecordId || null
    );

    programsCache = null;
    res.status(201).json({
      success: true,
      message: `${cleanChildName} registered for Routine Immunization (Card #${cardNumber}).`,
      data: {
        id: cardId,
        patientId: childPatient.id,
        patientNumber: childPatient.patientNumber,
        cardNumber,
        childName: cleanChildName,
        sourceType,
      },
    });
  } catch (e) {
    fail(res, e);
  }
});

// ── Immunization Schedule, Weight & Configurable Clinic Days ──────────────────
let immunizationScheduleTablesReady = false;
async function ensureImmunizationScheduleTables() {
  if (immunizationScheduleTablesReady) return;
  await ensureImmunizationCardsTable();
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS immunization_clinic_settings (
      id TEXT PRIMARY KEY,
      clinic_days JSONB NOT NULL DEFAULT '["Tuesday","Thursday"]'::jsonb,
      clinic_time TEXT NOT NULL DEFAULT '09:00',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await prisma.$executeRawUnsafe(`
    INSERT INTO immunization_clinic_settings (id, clinic_days, clinic_time)
    VALUES ('DEFAULT', '["Tuesday","Thursday"]'::jsonb, '09:00')
    ON CONFLICT (id) DO NOTHING
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS immunization_dose_records (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      antigen TEXT NOT NULL,
      milestone TEXT NOT NULL,
      dose_label TEXT NOT NULL DEFAULT '✓',
      given_date TEXT NOT NULL,
      batch_number TEXT,
      given_by TEXT,
      notes TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(patient_id, antigen, milestone)
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS immunization_weight_records (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      visit_date TEXT NOT NULL,
      milestone TEXT,
      weight_kg NUMERIC(6,2) NOT NULL,
      height_cm NUMERIC(6,2),
      muac_cm NUMERIC(6,2),
      notes TEXT,
      recorded_by TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  immunizationScheduleTablesReady = true;
}

router.get('/immunization/settings', async (_req, res) => {
  try {
    await ensureImmunizationScheduleTables();
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT clinic_days, clinic_time, updated_at FROM immunization_clinic_settings WHERE id = 'DEFAULT' LIMIT 1`
    )) as any[];
    const row = rows[0];
    res.json({
      success: true,
      data: {
        clinicDays: Array.isArray(row?.clinic_days) ? row.clinic_days : ['Tuesday', 'Thursday'],
        clinicTime: row?.clinic_time || '09:00',
        updatedAt: row?.updated_at || null,
      },
    });
  } catch (e) {
    fail(res, e);
  }
});

router.put('/immunization/settings', async (req: Request, res: Response) => {
  try {
    await ensureImmunizationScheduleTables();
    const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const rawDays = Array.isArray(req.body?.clinicDays) ? req.body.clinicDays : ['Tuesday', 'Thursday'];
    const clinicDays = rawDays.filter((d: any) => validDays.includes(String(d)));
    const finalDays = clinicDays.length > 0 ? clinicDays : ['Tuesday', 'Thursday'];
    const clinicTime = String(req.body?.clinicTime || '09:00').trim() || '09:00';

    await prisma.$executeRawUnsafe(
      `INSERT INTO immunization_clinic_settings (id, clinic_days, clinic_time, updated_at)
       VALUES ('DEFAULT', $1::jsonb, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET clinic_days = EXCLUDED.clinic_days, clinic_time = EXCLUDED.clinic_time, updated_at = NOW()`,
      JSON.stringify(finalDays),
      clinicTime
    );

    res.json({
      success: true,
      message: `Immunization Clinic Days saved (${finalDays.join(', ')} at ${clinicTime}).`,
      data: { clinicDays: finalDays, clinicTime },
    });
  } catch (e) {
    fail(res, e);
  }
});

router.get('/immunization/patient/:patientId/card', async (req, res) => {
  try {
    await ensureImmunizationScheduleTables();
    const { patientId } = req.params;

    const [patient, cardRows, doseRows, weightRows, settingRows] = await Promise.all([
      prisma.patient.findUnique({ where: { id: patientId } }),
      prisma.$queryRawUnsafe(`SELECT * FROM immunization_child_cards WHERE patient_id = $1 LIMIT 1`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT * FROM immunization_dose_records WHERE patient_id = $1 ORDER BY given_date ASC`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT * FROM immunization_weight_records WHERE patient_id = $1 ORDER BY visit_date DESC, created_at DESC`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT clinic_days, clinic_time FROM immunization_clinic_settings WHERE id = 'DEFAULT' LIMIT 1`) as Promise<any[]>,
    ]);

    const c = cardRows[0] || null;
    const setting = settingRows[0];

    res.json({
      success: true,
      data: {
        patient: patient
          ? {
              id: patient.id,
              name: `${patient.firstName} ${patient.lastName}`.trim(),
              patientNumber: patient.patientNumber,
              birthDate: patient.birthDate ? new Date(patient.birthDate).toISOString().slice(0, 10) : null,
              gender: patient.gender,
            }
          : null,
        card: c
          ? {
              id: c.id,
              cardNumber: c.card_number,
              childName: c.child_name,
              dateOfBirth: c.date_of_birth,
              sex: c.sex,
              birthCertificateNo: c.birth_certificate_no || '',
              motherName: c.mother_name,
              fatherName: c.father_name || '',
              caregiverName: c.caregiver_name || '',
              contactNumber: c.contact_number || '',
              villageSettlement: c.village_settlement || '',
              followUpAddress: c.follow_up_address || '',
              phcFacility: c.phc_facility || 'Faith Foundation Mission Hospital, Nsukka',
              lga: c.lga || 'Nsukka',
              state: c.state || 'Enugu',
              sourceType: c.source_type,
              nextVaccinationDates: Array.isArray(c.next_vaccination_dates) ? c.next_vaccination_dates : [],
            }
          : null,
        doses: doseRows.map((d) => ({
          id: d.id,
          antigen: d.antigen,
          milestone: d.milestone,
          doseLabel: d.dose_label,
          givenDate: d.given_date,
          batchNumber: d.batch_number || '',
          givenBy: d.given_by || '',
          notes: d.notes || '',
        })),
        weights: weightRows.map((w) => ({
          id: w.id,
          visitDate: w.visit_date,
          milestone: w.milestone || '',
          weightKg: Number(w.weight_kg),
          heightCm: w.height_cm !== null ? Number(w.height_cm) : null,
          muacCm: w.muac_cm !== null ? Number(w.muac_cm) : null,
          notes: w.notes || '',
          recordedBy: w.recorded_by || '',
        })),
        clinicDays: Array.isArray(setting?.clinic_days) ? setting.clinic_days : ['Tuesday', 'Thursday'],
        clinicTime: setting?.clinic_time || '09:00',
      },
    });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/immunization/patient/:patientId/record', async (req: any, res: Response) => {
  try {
    await ensureImmunizationScheduleTables();
    const { patientId } = req.params;
    const {
      doses = [],
      removedDoses = [],
      weightKg,
      heightCm,
      muacCm,
      weightMilestone = '',
      weightNotes = '',
      visitDate = new Date().toISOString().slice(0, 10),
      nextAppointmentDate = '',
      nextMilestone = '',
      appointmentNotes = '',
    } = req.body || {};

    const actorName = `${req.user?.firstName || ''} ${req.user?.lastName || ''}`.trim() || req.user?.username || 'Immunization Nurse';

    // 1. Upsert ticked doses
    for (const d of Array.isArray(doses) ? doses : []) {
      if (!d?.antigen || !d?.milestone) continue;
      const id = `epid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO immunization_dose_records (id, patient_id, antigen, milestone, dose_label, given_date, batch_number, given_by, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (patient_id, antigen, milestone) DO UPDATE SET
           given_date = EXCLUDED.given_date,
           batch_number = COALESCE(NULLIF(EXCLUDED.batch_number, ''), immunization_dose_records.batch_number),
           given_by = EXCLUDED.given_by,
           notes = COALESCE(NULLIF(EXCLUDED.notes, ''), immunization_dose_records.notes)`,
        id,
        patientId,
        String(d.antigen),
        String(d.milestone),
        String(d.doseLabel || '✓'),
        String(d.givenDate || visitDate),
        String(d.batchNumber || ''),
        actorName,
        String(d.notes || '')
      );
    }

    // 2. Remove any unticked doses
    for (const r of Array.isArray(removedDoses) ? removedDoses : []) {
      if (!r?.antigen || !r?.milestone) continue;
      await prisma.$executeRawUnsafe(
        `DELETE FROM immunization_dose_records WHERE patient_id = $1 AND antigen = $2 AND milestone = $3`,
        patientId,
        String(r.antigen),
        String(r.milestone)
      );
    }

    // 3. Log baby's weight if entered
    if (weightKg !== undefined && weightKg !== '' && Number(weightKg) > 0) {
      const wId = `epiw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO immunization_weight_records (id, patient_id, visit_date, milestone, weight_kg, height_cm, muac_cm, notes, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        wId,
        patientId,
        String(visitDate),
        String(weightMilestone || ''),
        Number(weightKg),
        heightCm !== undefined && heightCm !== '' ? Number(heightCm) : null,
        muacCm !== undefined && muacCm !== '' ? Number(muacCm) : null,
        String(weightNotes || ''),
        actorName
      );
    }

    // 4. Save next vaccination appointment date (into card slots 1..8 + Hospital Appointments Calendar)
    let bookedAppointmentId: string | null = null;
    if (nextAppointmentDate && String(nextAppointmentDate).trim()) {
      const cleanDate = String(nextAppointmentDate).trim().slice(0, 10);
      const cardRows = (await prisma.$queryRawUnsafe(
        `SELECT id, next_vaccination_dates FROM immunization_child_cards WHERE patient_id = $1 LIMIT 1`,
        patientId
      )) as any[];
      if (cardRows[0]) {
        const existingDates: any[] = Array.isArray(cardRows[0].next_vaccination_dates) ? cardRows[0].next_vaccination_dates : [];
        const entry = { date: cleanDate, milestone: nextMilestone || 'Next EPI Visit', bookedAt: new Date().toISOString() };
        const updatedDates = [...existingDates.filter((x: any) => (typeof x === 'string' ? x : x?.date) !== cleanDate), entry].slice(-8);
        await prisma.$executeRawUnsafe(
          `UPDATE immunization_child_cards SET next_vaccination_dates = $1::jsonb, updated_at = NOW() WHERE id = $2`,
          JSON.stringify(updatedDates),
          cardRows[0].id
        );
      }

      // Also create a real Hospital Appointment so Records & Appointments desk see the baby's return date
      try {
        const settingRows = (await prisma.$queryRawUnsafe(
          `SELECT clinic_time FROM immunization_clinic_settings WHERE id = 'DEFAULT' LIMIT 1`
        )) as any[];
        const clinicTime = settingRows[0]?.clinic_time || '09:00';
        const startDt = new Date(`${cleanDate}T${clinicTime}:00`);
        if (!isNaN(startDt.getTime())) {
          const endDt = new Date(startDt.getTime() + 30 * 60000);
          const anyStaff = await prisma.staff.findFirst({ select: { id: true } });
          if (anyStaff) {
            const appt = await prisma.appointment.create({
              data: {
                patientId,
                staffId: anyStaff.id,
                serviceType: 'Immunization (EPI) Clinic',
                start: startDt,
                end: endDt,
                status: 'BOOKED',
                appointmentType: 'IMMUNIZATION',
                reasonText: `Routine Immunization (${nextMilestone || 'EPI Follow-Up'})${appointmentNotes ? ` — ${appointmentNotes}` : ''}`,
              },
            });
            bookedAppointmentId = appt.id;
          }
        }
      } catch (apptErr) {
        console.warn('[Immunization] Non-fatal appointment booking warning:', apptErr);
      }
    }

    programsCache = null;
    res.json({
      success: true,
      message: nextAppointmentDate
        ? `Immunization record saved & next clinic appointment booked for ${nextAppointmentDate}.`
        : 'Immunization schedule & baby weight saved successfully.',
      data: { bookedAppointmentId },
    });
  } catch (e) {
    fail(res, e);
  }
});

router.get('/:program/dashboard', async (req, res) => {
  try {
    const p = programById(req.params.program);
    if (!p) return res.status(404).json({ success: false, message: 'Unknown program' });

    // Dedicated real-time dashboard for Immunization (EPI) backed by immunization_child_cards & immunization_dose_records
    if (p.id === 'immunization') {
      await ensureImmunizationCardsTable();
      await ensureImmunizationScheduleTables();
      const summary = await programSummary('immunization');

      const [cardStats] = await q(Prisma.sql`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE source_type = 'HOSPITAL_BORN') AS hospital_born,
          COUNT(*) FILTER (WHERE source_type = 'EXTERNAL_WALKIN') AS walk_in
        FROM immunization_child_cards
      `);
      const [doseStats] = await q(Prisma.sql`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) >= (CURRENT_DATE - INTERVAL '30 days')::date) AS last30
        FROM immunization_dose_records
      `);
      const [aefiRow] = await q(Prisma.sql`
        SELECT COUNT(*) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
        WHERE s.form_code = 'NG_EPI_AEFI_REPORT' AND UPPER(e.form_data->>'seriousness') = 'SERIOUS_HOSPITALISED'
      `);

      const trend = await q(Prisma.sql`
        WITH dose_events AS (
          SELECT
            date_trunc('month', CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) AS d,
            patient_id
          FROM immunization_dose_records
          WHERE (CASE WHEN given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN given_date::date ELSE created_at::date END) >= date_trunc('month', NOW()) - INTERVAL '11 months'
        ),
        card_events AS (
          SELECT date_trunc('month', created_at::date) AS d, patient_id
          FROM immunization_child_cards
          WHERE created_at >= date_trunc('month', NOW()) - INTERVAL '11 months'
        ),
        months AS (
          SELECT DISTINCT d FROM dose_events
          UNION
          SELECT DISTINCT d FROM card_events
        )
        SELECT
          to_char(m.d, 'Mon YY') AS month,
          m.d,
          (SELECT COUNT(*) FROM dose_events de WHERE de.d = m.d) AS encounters,
          (SELECT COUNT(DISTINCT pid) FROM (
            SELECT patient_id AS pid FROM dose_events de WHERE de.d = m.d
            UNION
            SELECT patient_id AS pid FROM card_events ce WHERE ce.d = m.d
          ) u) AS patients
        FROM months m
        ORDER BY m.d
      `);

      const topForms = await q(Prisma.sql`
        SELECT antigen AS name, COUNT(*) AS value
        FROM immunization_dose_records
        GROUP BY antigen
        ORDER BY value DESC, antigen ASC
        LIMIT 12
      `);

      const byMilestone = await q(Prisma.sql`
        SELECT milestone AS name, COUNT(*) AS value
        FROM immunization_dose_records
        GROUP BY milestone
        ORDER BY CASE milestone
          WHEN 'Birth' THEN 1
          WHEN '6w' THEN 2
          WHEN '10w' THEN 3
          WHEN '14w' THEN 4
          WHEN '6m' THEN 5
          WHEN '9m' THEN 6
          WHEN '12m' THEN 7
          WHEN '15m' THEN 8
          ELSE 9
        END
      `);

      const sex = await q(Prisma.sql`
        SELECT
          CASE
            WHEN UPPER(sex) IN ('M', 'MALE') THEN 'Male'
            WHEN UPPER(sex) IN ('F', 'FEMALE') THEN 'Female'
            ELSE COALESCE(NULLIF(sex, ''), 'Unknown')
          END AS name,
          COUNT(*) AS value
        FROM immunization_child_cards
        GROUP BY 1
      `);

      const overlap = [];
      for (const o of PROGRAMS.filter((x) => x.id !== 'immunization')) {
        const [r] = await q(Prisma.sql`
          SELECT COUNT(DISTINCT c.patient_id) AS n
          FROM immunization_child_cards c
          WHERE c.patient_id IN (
            SELECT b.patient_id FROM nmrs_encounter_records b
            JOIN nmrs_form_schemas sb ON sb.id = b.form_schema_id
            WHERE sb.category IN (${catList(o.categories)}) AND sb.form_code NOT IN (${junk()})
          )
        `);
        overlap.push({ id: o.id, title: o.title, color: o.color, patients: r?.n || 0 });
      }

      const kpis = [
        { label: 'Registered Children', value: cardStats?.total || 0, hint: 'NPHCDA cards' },
        { label: 'Active (30 days)', value: summary.active30 || 0, hint: 'children seen / dosed' },
        { label: 'Vaccine Doses Given', value: doseStats?.total || 0, hint: 'all-time ticked doses', tone: 'success' },
        { label: 'Doses (30 days)', value: doseStats?.last30 || 0, hint: 'given this month' },
        { label: 'Hospital-Born', value: cardStats?.hospital_born || 0, hint: `${cardStats?.walk_in || 0} external walk-in` },
        { label: 'Serious AEFI', value: aefiRow?.n || 0, tone: 'danger' },
      ];

      return res.json({
        success: true,
        data: {
          program: p,
          summary,
          kpis,
          trend,
          topForms,
          topAntigens: topForms,
          byMilestone,
          categories: byMilestone,
          sex,
          distribution: { title: 'Children by sex', data: sex },
          barChartTitle: 'Antigens administered',
          overlap,
        },
      });
    }

    const summary = await programSummary(p.id);
    const base = Prisma.sql`FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
      WHERE s.category IN (${catList(p.categories)}) AND s.form_code NOT IN (${junk()})`;
    const trend = await q(Prisma.sql`SELECT to_char(date_trunc('month', e.encounter_date), 'Mon YY') AS month, date_trunc('month', e.encounter_date) AS d,
      COUNT(*) AS encounters, COUNT(DISTINCT e.patient_id) AS patients ${base}
      AND e.encounter_date >= date_trunc('month', NOW()) - INTERVAL '11 months' AND e.encounter_date <= NOW() GROUP BY 1, 2 ORDER BY 2`);
    const topForms = await q(Prisma.sql`SELECT s.form_name AS name, COUNT(*) AS value ${base} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`);
    const byCat = await q(Prisma.sql`SELECT s.category AS name, COUNT(*) AS value ${base} GROUP BY 1 ORDER BY 2 DESC`);
    const sex = await q(Prisma.sql`SELECT pt.gender AS name, COUNT(DISTINCT e.patient_id) AS value FROM nmrs_encounter_records e
      JOIN nmrs_form_schemas s ON s.id = e.form_schema_id JOIN patients pt ON pt.id = e.patient_id
      WHERE s.category IN (${catList(p.categories)}) AND s.form_code NOT IN (${junk()}) GROUP BY 1`);

    const kpis: { label: string; value: string | number; hint?: string; tone?: string }[] = p.id === 'hiv-art'
      ? [
          { label: 'Patients served', value: summary.patients, hint: 'unique, all-time' },
          { label: 'Active on ART (TX_CURR)', value: summary.active30, hint: '≤ 28 days past next pickup', tone: 'success' },
          { label: 'IIT (≥ 29 Days Missed)', value: summary.iitCount ?? 0, hint: 'interruption in treatment', tone: 'danger' },
          { label: 'Forms available', value: summary.forms },
        ]
      : [
          { label: 'Patients served', value: summary.patients, hint: 'unique, all-time' },
          { label: 'Active (30 days)', value: summary.active30, hint: 'patients with a visit' },
          { label: 'Encounters (30 days)', value: summary.last30 },
          { label: 'Forms available', value: summary.forms },
        ];
    let extra: any = {};
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
    const jsonCount = async (code: string, key: string, val: string) => {
      const [r] = await q(Prisma.sql`SELECT COUNT(*) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
        WHERE s.form_code = ${code} AND UPPER(e.form_data->>${key}) = ${val}`);
      return r?.n || 0;
    };
    if (p.id === 'hiv-art') {
      const onArt = await prisma.nmrsPatientMapping.count({ where: { currentRegimen: { not: null } } });
      const vlDone = await prisma.nmrsPatientMapping.count({ where: { lastViralLoad: { not: null } } });
      const supp = await prisma.nmrsPatientMapping.count({ where: { lastViralLoad: { not: null, lt: 1000 } } });
      const lowCd4 = await prisma.nmrsPatientMapping.count({ where: { lastCd4Count: { lt: 200 } } });
      const reg = await prisma.nmrsPatientMapping.groupBy({ by: ['currentRegimen'], where: { currentRegimen: { not: null } }, _count: { _all: true }, orderBy: { _count: { currentRegimen: 'desc' } }, take: 6 });
      kpis.push({ label: 'Cumulative Regimen Records', value: onArt, hint: 'ever initiated on ART' }, { label: 'VL suppression', value: pct(supp, vlDone), hint: `${supp}/${vlDone} with VL <1000`, tone: 'success' }, { label: 'CD4 < 200', value: lowCd4, tone: 'danger' });
      extra.distribution = { title: 'Regimen mix', data: reg.map((r) => ({ name: r.currentRegimen, value: r._count._all })) };
    } else if (p.id === 'tb-dots') {
      const [scr] = await q(Prisma.sql`SELECT COUNT(DISTINCT e.patient_id) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id WHERE s.form_code IN ('TB_SCREENING_FORM','PRESUMPTIVE_TB_REGISTER_FORM')`);
      const [tpt] = await q(Prisma.sql`SELECT COUNT(DISTINCT e.patient_id) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id WHERE s.form_code IN ('IPT','TB_PREVENTIVE_THERAPHY')`);
      const [trt] = await q(Prisma.sql`SELECT COUNT(DISTINCT e.patient_id) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id WHERE s.form_code IN ('TB_PATIENT_TREATMENT_CARD_FORM','TB_TREATMENT_MONITORING_FORM')`);
      kpis.push({ label: 'Screened / presumptive', value: scr?.n || 0 }, { label: 'On TB treatment', value: trt?.n || 0, tone: 'warning' }, { label: 'On TPT', value: tpt?.n || 0, tone: 'success' });
    } else if (p.id === 'malaria') {
      const pos = await jsonCount('NG_MALARIA_OPD_CASE_REGISTER', 'mrdt_result', 'POSITIVE');
      const sev = await jsonCount('NG_MALARIA_OPD_CASE_REGISTER', 'classification', 'SEVERE_MALARIA');
      kpis.push({ label: 'mRDT positive', value: pos, tone: 'danger' }, { label: 'Severe cases', value: sev, tone: 'danger' });
    } else if (p.id === 'immunization') {
      const aefi = await jsonCount('NG_EPI_AEFI_REPORT', 'seriousness', 'SERIOUS_HOSPITALISED');
      kpis.push({ label: 'Serious AEFI', value: aefi, tone: 'danger' });
    } else if (p.id === 'polio-afp') {
      const adequate = await jsonCount('NG_AFP_STOOL_SPECIMEN_LAB', 'adequate_stool_2_specimens_24_48h_apart_within_14_days', 'YES');
      const [cases] = await q(Prisma.sql`SELECT COUNT(*) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id WHERE s.form_code = 'NG_AFP_CASE_INVESTIGATION'`);
      kpis.push({ label: 'AFP cases investigated', value: cases?.n || 0 }, { label: 'Adequate stool', value: pct(adequate, cases?.n || 0), tone: 'success' });
    } else if (p.id === 'mch') {
      const [anc] = await q(Prisma.sql`SELECT COUNT(DISTINCT e.patient_id) AS n FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id WHERE s.form_code IN ('ANTENATAL_CARE_DETAILS','NG_MCH_ANC_VISIT_REGISTER')`);
      kpis.push({ label: 'ANC clients', value: anc?.n || 0 });
    }

    // cross-clinic overlap
    const overlap = [];
    for (const o of PROGRAMS.filter((x) => x.id !== p.id)) {
      const [r] = await q(Prisma.sql`SELECT COUNT(DISTINCT a.patient_id) AS n FROM nmrs_encounter_records a JOIN nmrs_form_schemas sa ON sa.id = a.form_schema_id
        WHERE sa.category IN (${catList(p.categories)}) AND sa.form_code NOT IN (${junk()}) AND a.patient_id IN (
          SELECT b.patient_id FROM nmrs_encounter_records b JOIN nmrs_form_schemas sb ON sb.id = b.form_schema_id WHERE sb.category IN (${catList(o.categories)}) AND sb.form_code NOT IN (${junk()}))`);
      overlap.push({ id: o.id, title: o.title, color: o.color, patients: r?.n || 0 });
    }
    res.json({ success: true, data: { program: p, summary, kpis, trend, topForms, categories: byCat, sex, overlap, ...extra } });
  } catch (e) { fail(res, e); }
});

router.get('/:program/forms', async (req, res) => {
  try {
    const p = programById(req.params.program);
    if (!p) return res.status(404).json({ success: false, message: 'Unknown program' });
    if (p.id === 'immunization') {
      return res.json({ success: true, data: [], groups: [] });
    }
    const patientId = req.query.patientId ? String(req.query.patientId) : null;
    const rows = await q(Prisma.sql`SELECT s.id, s.form_code AS "formCode", s.form_name AS "formName", s.description, s.category, s.version,
      jsonb_array_length(COALESCE(s.schema_json->'pages', '[]'::jsonb)) AS pages,
      COALESCE(c.n, 0) AS "filledCount", c.last AS "lastFilled"
      FROM nmrs_form_schemas s LEFT JOIN (
        SELECT form_schema_id, COUNT(*) AS n, MAX(encounter_date) AS last FROM nmrs_encounter_records
        WHERE ${patientId ? Prisma.sql`patient_id = ${patientId}` : Prisma.sql`FALSE`} GROUP BY 1) c ON c.form_schema_id = s.id
      WHERE s.is_active AND s.category IN (${catList(p.categories)}) AND s.form_code NOT IN (${junk()}) AND s.form_code NOT LIKE 'COVID19%'
      ORDER BY s.form_name`);
    const forms = rows.map((r: any) => ({ ...r, group: groupForm(r.category, r.formCode, r.formName) }));
    const groups = Array.from(new Set(forms.map((f: any) => f.group)));
    res.json({ success: true, data: forms, groups });
  } catch (e) { fail(res, e); }
});

router.get('/:program/patients', async (req, res) => {
  try {
    const p = programById(req.params.program);
    if (!p) return res.status(404).json({ success: false, message: 'Unknown program' });
    const term = String(req.query.search || '').trim();
    let rows: any[];
    if (term.length >= 2) {
      rows = await prisma.patient.findMany({
        where: { OR: [
          { firstName: { contains: term, mode: 'insensitive' } }, { lastName: { contains: term, mode: 'insensitive' } },
          { patientNumber: { contains: term, mode: 'insensitive' } }, { nin: { contains: term } },
          { nmrsMapping: { pepfarId: { contains: term, mode: 'insensitive' } } },
        ] }, include: { nmrsMapping: true }, take: 30, orderBy: { updatedAt: 'desc' },
      });
    } else if (p.id === 'immunization') {
      await ensureImmunizationCardsTable();
      await ensureImmunizationScheduleTables();
      const ids = await q(Prisma.sql`
        SELECT c.patient_id AS id,
               GREATEST(
                 c.created_at::date,
                 MAX(CASE WHEN d.given_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN d.given_date::date ELSE NULL END)
               ) AS last_dt
        FROM immunization_child_cards c
        LEFT JOIN immunization_dose_records d ON d.patient_id = c.patient_id
        GROUP BY c.patient_id, c.created_at
        ORDER BY last_dt DESC NULLS LAST
        LIMIT 30
      `);
      rows = ids.length ? await prisma.patient.findMany({ where: { id: { in: ids.map((r: any) => r.id) } }, include: { nmrsMapping: true } }) : [];
      const order = new Map(ids.map((r: any, i: number) => [r.id, i]));
      rows.sort((a, b) => (order.get(a.id) as number) - (order.get(b.id) as number));
    } else {
      const ids = await q(Prisma.sql`SELECT e.patient_id AS id FROM nmrs_encounter_records e JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
        WHERE s.category IN (${catList(p.categories)}) AND s.form_code NOT IN (${junk()}) GROUP BY 1 ORDER BY MAX(e.encounter_date) DESC LIMIT 25`);
      rows = ids.length ? await prisma.patient.findMany({ where: { id: { in: ids.map((r: any) => r.id) } }, include: { nmrsMapping: true } }) : [];
      const order = new Map(ids.map((r: any, i: number) => [r.id, i]));
      rows.sort((a, b) => (order.get(a.id) as number) - (order.get(b.id) as number));
    }
    const artStatuses = p.id === 'hiv-art' ? await computeArtPatientStatuses(rows.map((r) => r.id)) : {};
    const data = (await decoratePatients(rows)).map((x) => {
      const art = artStatuses[x.id];
      return {
        ...x,
        enrolled: !!x.programs[p.id],
        lastVisit: x.programs[p.id]?.last || null,
        encounters: x.programs[p.id]?.n || 0,
        ...(art ? art : {}),
      };
    });
    res.json({ success: true, data });
  } catch (e) { fail(res, e); }
});

export default router;
