import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();

let clinicalChartsTablesEnsured = false;

export async function ensureClinicalChartsTables() {
  if (clinicalChartsTablesEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS patient_fluid_charts (
        id VARCHAR(64) PRIMARY KEY,
        patient_id VARCHAR(64) NOT NULL,
        ward_name VARCHAR(120),
        bed_no VARCHAR(40),
        recorded_at TIMESTAMP NOT NULL DEFAULT NOW(),
        fluid_type_qty VARCHAR(255),
        intake_oral_ml DOUBLE PRECISION DEFAULT 0,
        intake_iv_drip_ml DOUBLE PRECISION DEFAULT 0,
        drops_per_min VARCHAR(60),
        output_urine_ml DOUBLE PRECISION DEFAULT 0,
        output_vomit_aspiration_ml DOUBLE PRECISION DEFAULT 0,
        output_count_no VARCHAR(40),
        output_bowel_other VARCHAR(160),
        notes TEXT,
        nurse_name VARCHAR(160),
        source VARCHAR(40) DEFAULT 'LIVE',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS patient_sugar_charts (
        id VARCHAR(64) PRIMARY KEY,
        patient_id VARCHAR(64) NOT NULL,
        recorded_at TIMESTAMP NOT NULL DEFAULT NOW(),
        fbs_value VARCHAR(60),
        rbs_value VARCHAR(60),
        unit VARCHAR(20) DEFAULT 'mg/dL',
        notes TEXT,
        signed_by VARCHAR(160),
        source VARCHAR(40) DEFAULT 'LIVE',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS patient_insulin_charts (
        id VARCHAR(64) PRIMARY KEY,
        patient_id VARCHAR(64) NOT NULL,
        recorded_at TIMESTAMP NOT NULL DEFAULT NOW(),
        insulin_type VARCHAR(160) NOT NULL,
        route VARCHAR(60) DEFAULT 'S/C',
        dose VARCHAR(80) NOT NULL,
        notes TEXT,
        nurse_name VARCHAR(160),
        source VARCHAR(40) DEFAULT 'LIVE',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS patient_oxygen_charts (
        id VARCHAR(64) PRIMARY KEY,
        patient_id VARCHAR(64) NOT NULL,
        patient_name VARCHAR(200),
        folder_number VARCHAR(80),
        ward_name VARCHAR(120),
        recorded_at TIMESTAMP NOT NULL DEFAULT NOW(),
        oxygen_unit_used VARCHAR(120),
        oxygen_concentrator VARCHAR(120),
        flow_rate VARCHAR(60),
        duration_hours DOUBLE PRECISION DEFAULT 0,
        nurse_name VARCHAR(160),
        signature VARCHAR(160),
        notes TEXT,
        source VARCHAR(40) DEFAULT 'LIVE',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS patient_treatment_chart_entries (
        id VARCHAR(64) PRIMARY KEY,
        patient_id VARCHAR(64) NOT NULL,
        ward_name VARCHAR(120),
        bed_no VARCHAR(40),
        prescribed_date TIMESTAMP NOT NULL DEFAULT NOW(),
        drug_name VARCHAR(255) NOT NULL,
        drug_dosage VARCHAR(255),
        administered_at TIMESTAMP,
        nurse_sign VARCHAR(160),
        notes TEXT,
        source VARCHAR(40) DEFAULT 'LIVE',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS patient_referral_letters (
        id VARCHAR(64) PRIMARY KEY,
        patient_id VARCHAR(64) NOT NULL,
        referral_number VARCHAR(64) UNIQUE NOT NULL,
        recipient_name VARCHAR(200),
        recipient_facility VARCHAR(255),
        recipient_address TEXT,
        patient_name VARCHAR(200),
        folder_number VARCHAR(80),
        sex VARCHAR(30),
        age VARCHAR(40),
        presenting_complaints TEXT,
        clinical_findings TEXT,
        impression TEXT,
        previous_medication TEXT,
        reason_for_referral TEXT,
        doctor_name VARCHAR(160),
        doctor_signature TEXT,
        referral_date TIMESTAMP NOT NULL DEFAULT NOW(),
        unit VARCHAR(60) DEFAULT 'OPD',
        source VARCHAR(40) DEFAULT 'LIVE',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_fluid_patient ON patient_fluid_charts(patient_id, recorded_at DESC);`).catch(() => {});
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_sugar_patient ON patient_sugar_charts(patient_id, recorded_at DESC);`).catch(() => {});
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_insulin_patient ON patient_insulin_charts(patient_id, recorded_at DESC);`).catch(() => {});
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_oxygen_patient ON patient_oxygen_charts(patient_id, recorded_at DESC);`).catch(() => {});
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_treatment_patient ON patient_treatment_chart_entries(patient_id, prescribed_date DESC);`).catch(() => {});
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_referral_patient ON patient_referral_letters(patient_id, referral_date DESC);`).catch(() => {});

    clinicalChartsTablesEnsured = true;
  } catch (err) {
    console.error('[ClinicalCharts] Error ensuring tables:', err);
  }
}

async function resolveStaffDisplayName(req: any): Promise<string> {
  const userId = req.user?.userId || req.user?.id;
  if (userId) {
    const staff = await prisma.staff.findFirst({ where: { userId } }).catch(() => null);
    if (staff) {
      const full = `${staff.firstName || ''} ${staff.lastName || ''}`.trim();
      if (full) return full;
    }
  }
  return req.user?.fullName || req.user?.username || 'Clinical Staff';
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function computeAgeLabel(birthDate?: Date | string | null): string {
  if (!birthDate) return '';
  const d = new Date(birthDate);
  if (isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const years = Math.floor(diffMs / (365.25 * 24 * 60 * 60 * 1000));
  if (years >= 1) return `${years} yrs`;
  const months = Math.max(0, Math.floor(diffMs / (30.44 * 24 * 60 * 60 * 1000)));
  return `${months} mos`;
}

// ── GET /api/clinical-charts/patient/:patientId ─────────────────────────────
// Unified payload for Fluid, Sugar, Insulin, Oxygen, Treatment & Referral charts
router.get('/patient/:patientId', authMiddleware, async (req, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;

    const [
      patient,
      activeAdmission,
      fluidRows,
      sugarRows,
      insulinRows,
      oxygenRows,
      manualTreatmentRows,
      emarRows,
      rxRows,
      referralRows,
    ] = await Promise.all([
      prisma.patient.findUnique({
        where: { id: patientId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          patientNumber: true,
          gender: true,
          birthDate: true,
          status: true,
        },
      }),
      prisma.admission.findFirst({
        where: { patientId, status: { in: ['ADMITTED', 'CRITICAL', 'STABLE'] } },
        orderBy: { admittedAt: 'desc' },
        include: { bed: { include: { ward: true } } },
      }).catch(() => null),
      prisma.$queryRawUnsafe(`SELECT * FROM patient_fluid_charts WHERE patient_id = $1 ORDER BY recorded_at DESC`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT * FROM patient_sugar_charts WHERE patient_id = $1 ORDER BY recorded_at DESC`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT * FROM patient_insulin_charts WHERE patient_id = $1 ORDER BY recorded_at DESC`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT * FROM patient_oxygen_charts WHERE patient_id = $1 ORDER BY recorded_at DESC`, patientId) as Promise<any[]>,
      prisma.$queryRawUnsafe(`SELECT * FROM patient_treatment_chart_entries WHERE patient_id = $1 ORDER BY prescribed_date DESC`, patientId) as Promise<any[]>,
      prisma.eMARRecord.findMany({
        where: { patientId },
        orderBy: { scheduledTime: 'desc' },
        take: 150,
        include: { administerer: true },
      }).catch(() => [] as any[]),
      prisma.pharmacyPrescription.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }).catch(() => [] as any[]),
      prisma.$queryRawUnsafe(`SELECT * FROM patient_referral_letters WHERE patient_id = $1 ORDER BY referral_date DESC`, patientId) as Promise<any[]>,
    ]);

    if (!patient) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    const wardName = (activeAdmission as any)?.bed?.ward?.name || '';
    const bedNo = (activeAdmission as any)?.bed?.number || '';

    // Merge live eMAR records + prescriptions + manual/migrated treatment chart entries
    const treatmentEntries: any[] = [];
    for (const m of emarRows as any[]) {
      const nurse = m.administerer
        ? `${m.administerer.firstName || ''} ${m.administerer.lastName || ''}`.trim()
        : (m.status === 'ADMINISTERED' ? 'Ward Nurse' : '');
      treatmentEntries.push({
        id: `EMAR-${m.id}`,
        prescribedDate: m.scheduledTime || m.createdAt,
        drugName: m.medicationName,
        drugDosage: `${m.dosage || ''}${m.route ? ` (${m.route})` : ''}`.trim(),
        administeredAt: m.administeredTime || null,
        status: m.status || 'SCHEDULED',
        nurseSign: nurse,
        wardName,
        bedNo,
        source: 'EMAR',
      });
    }
    for (const t of manualTreatmentRows) {
      treatmentEntries.push({
        id: t.id,
        prescribedDate: t.prescribed_date,
        drugName: t.drug_name,
        drugDosage: t.drug_dosage || '',
        administeredAt: t.administered_at || t.prescribed_date,
        status: 'RECORDED',
        nurseSign: t.nurse_sign || '',
        wardName: t.ward_name || wardName,
        bedNo: t.bed_no || bedNo,
        source: t.source || 'LIVE',
      });
    }
    // Include prescriptions that aren't already listed in eMAR
    const existingDrugKeys = new Set(treatmentEntries.map((e) => `${String(e.drugName || '').toLowerCase()}::${new Date(e.prescribedDate).toISOString().slice(0, 10)}`));
    for (const rx of rxRows as any[]) {
      const items = Array.isArray(rx.medications) ? rx.medications : [];
      for (const item of items) {
        const dName = item.name || item.drugName || item.medicationName || '';
        if (!dName) continue;
        const key = `${String(dName).toLowerCase()}::${new Date(rx.createdAt).toISOString().slice(0, 10)}`;
        if (existingDrugKeys.has(key)) continue;
        existingDrugKeys.add(key);
        treatmentEntries.push({
          id: `RX-${rx.id}-${dName.slice(0, 8)}`,
          prescribedDate: rx.createdAt,
          drugName: dName,
          drugDosage: [item.dosage, item.frequency, item.duration].filter(Boolean).join(' · '),
          administeredAt: rx.dispensedAt || null,
          status: rx.status || 'PRESCRIBED',
          nurseSign: rx.prescriberName || '',
          wardName,
          bedNo,
          source: 'PRESCRIPTION',
        });
      }
    }
    treatmentEntries.sort((a, b) => new Date(b.prescribedDate).getTime() - new Date(a.prescribedDate).getTime());

    // Compute Fluid I/O summary (24h totals)
    const nowMs = Date.now();
    const last24hFluids = fluidRows.filter((f) => nowMs - new Date(f.recorded_at).getTime() <= 24 * 60 * 60 * 1000);
    const totalIntake24h = last24hFluids.reduce((acc, f) => acc + Number(f.intake_oral_ml || 0) + Number(f.intake_iv_drip_ml || 0), 0);
    const totalOutput24h = last24hFluids.reduce((acc, f) => acc + Number(f.output_urine_ml || 0) + Number(f.output_vomit_aspiration_ml || 0), 0);

    const latestWeightRec = await prisma.triageRecord.findFirst({
      where: { patientId, weight: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { weight: true },
    }).catch(() => null);

    res.json({
      success: true,
      data: {
        patient: {
          ...patient,
          fullName: `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
          age: computeAgeLabel(patient.birthDate),
          latestWeightKg: latestWeightRec?.weight ? Number(latestWeightRec.weight) : null,
          wardName,
          bedNo,
        },
        fluid: {
          records: fluidRows.map((r) => ({
            id: r.id,
            wardName: r.ward_name || wardName,
            bedNo: r.bed_no || bedNo,
            recordedAt: r.recorded_at,
            fluidTypeQty: r.fluid_type_qty || '',
            intakeOralMl: Number(r.intake_oral_ml || 0),
            intakeIvDripMl: Number(r.intake_iv_drip_ml || 0),
            dropsPerMin: r.drops_per_min || '',
            outputUrineMl: Number(r.output_urine_ml || 0),
            outputVomitAspirationMl: Number(r.output_vomit_aspiration_ml || 0),
            outputCountNo: r.output_count_no || '',
            outputBowelOther: r.output_bowel_other || '',
            notes: r.notes || '',
            nurseName: r.nurse_name || '',
            source: r.source || 'LIVE',
          })),
          summary24h: {
            totalIntakeMl: totalIntake24h,
            totalOutputMl: totalOutput24h,
            netBalanceMl: totalIntake24h - totalOutput24h,
          },
        },
        sugar: {
          records: sugarRows.map((r) => ({
            id: r.id,
            recordedAt: r.recorded_at,
            fbsValue: r.fbs_value || '',
            rbsValue: r.rbs_value || '',
            unit: r.unit || 'mg/dL',
            notes: r.notes || '',
            signedBy: r.signed_by || '',
            source: r.source || 'LIVE',
          })),
        },
        insulin: {
          records: insulinRows.map((r) => ({
            id: r.id,
            recordedAt: r.recorded_at,
            insulinType: r.insulin_type || '',
            route: r.route || 'S/C',
            dose: r.dose || '',
            notes: r.notes || '',
            nurseName: r.nurse_name || '',
            source: r.source || 'LIVE',
          })),
        },
        oxygen: {
          records: oxygenRows.map((r) => ({
            id: r.id,
            patientName: r.patient_name || `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
            folderNumber: r.folder_number || patient.patientNumber || '',
            wardName: r.ward_name || wardName,
            recordedAt: r.recorded_at,
            oxygenUnitUsed: r.oxygen_unit_used || '',
            oxygenConcentrator: r.oxygen_concentrator || '',
            flowRate: r.flow_rate || '',
            durationHours: Number(r.duration_hours || 0),
            nurseName: r.nurse_name || '',
            signature: r.signature || r.nurse_name || '',
            notes: r.notes || '',
            source: r.source || 'LIVE',
          })),
        },
        treatment: {
          records: treatmentEntries,
        },
        referrals: {
          records: referralRows.map((r) => ({
            id: r.id,
            referralNumber: r.referral_number,
            recipientName: r.recipient_name || '',
            recipientFacility: r.recipient_facility || '',
            recipientAddress: r.recipient_address || '',
            patientName: r.patient_name || `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
            folderNumber: r.folder_number || patient.patientNumber || '',
            sex: r.sex || patient.gender || '',
            age: r.age || computeAgeLabel(patient.birthDate),
            presentingComplaints: r.presenting_complaints || '',
            clinicalFindings: r.clinical_findings || '',
            impression: r.impression || '',
            previousMedication: r.previous_medication || '',
            reasonForReferral: r.reason_for_referral || '',
            doctorName: r.doctor_name || '',
            doctorSignature: r.doctor_signature || null,
            referralDate: r.referral_date,
            unit: r.unit || 'OPD',
            source: r.source || 'LIVE',
          })),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── POST /api/clinical-charts/patient/:patientId/fluid ──────────────────────
router.post('/patient/:patientId/fluid', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;
    const body = z.object({
      wardName: z.string().optional().nullable(),
      bedNo: z.string().optional().nullable(),
      recordedAt: z.string().optional(),
      fluidTypeQty: z.string().optional().default(''),
      intakeOralMl: z.number().optional().default(0),
      intakeIvDripMl: z.number().optional().default(0),
      dropsPerMin: z.string().optional().default(''),
      outputUrineMl: z.number().optional().default(0),
      outputVomitAspirationMl: z.number().optional().default(0),
      outputCountNo: z.string().optional().default(''),
      outputBowelOther: z.string().optional().default(''),
      notes: z.string().optional().default(''),
    }).parse(req.body);

    const id = makeId('FLD');
    const nurseName = await resolveStaffDisplayName(req);
    const recAt = body.recordedAt ? new Date(body.recordedAt) : new Date();

    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_fluid_charts (
        id, patient_id, ward_name, bed_no, recorded_at, fluid_type_qty,
        intake_oral_ml, intake_iv_drip_ml, drops_per_min,
        output_urine_ml, output_vomit_aspiration_ml, output_count_no, output_bowel_other,
        notes, nurse_name, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'LIVE')`,
      id, patientId, body.wardName || null, body.bedNo || null, isNaN(recAt.getTime()) ? new Date() : recAt,
      body.fluidTypeQty, body.intakeOralMl, body.intakeIvDripMl, body.dropsPerMin,
      body.outputUrineMl, body.outputVomitAspirationMl, body.outputCountNo, body.outputBowelOther,
      body.notes, nurseName
    );

    res.status(201).json({ success: true, id, message: 'Fluid intake/output entry recorded.' });
  } catch (err) {
    next(err);
  }
});

// ── POST /api/clinical-charts/patient/:patientId/sugar ──────────────────────
router.post('/patient/:patientId/sugar', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;
    const body = z.object({
      recordedAt: z.string().optional(),
      fbsValue: z.string().optional().default(''),
      rbsValue: z.string().optional().default(''),
      unit: z.string().optional().default('mg/dL'),
      notes: z.string().optional().default(''),
    }).parse(req.body);

    if (!body.fbsValue.trim() && !body.rbsValue.trim()) {
      return res.status(400).json({ success: false, message: 'Enter at least an FBS or RBS blood sugar value.' });
    }

    const id = makeId('SUG');
    const signedBy = await resolveStaffDisplayName(req);
    const recAt = body.recordedAt ? new Date(body.recordedAt) : new Date();

    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_sugar_charts (id, patient_id, recorded_at, fbs_value, rbs_value, unit, notes, signed_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'LIVE')`,
      id, patientId, isNaN(recAt.getTime()) ? new Date() : recAt,
      body.fbsValue.trim(), body.rbsValue.trim(), body.unit, body.notes, signedBy
    );

    res.status(201).json({ success: true, id, message: 'Blood sugar check recorded and signed.' });
  } catch (err) {
    next(err);
  }
});

// ── POST /api/clinical-charts/patient/:patientId/insulin ────────────────────
router.post('/patient/:patientId/insulin', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;
    const body = z.object({
      recordedAt: z.string().optional(),
      insulinType: z.string().min(1, 'Insulin type is required'),
      route: z.string().optional().default('S/C'),
      dose: z.string().min(1, 'Dose is required'),
      notes: z.string().optional().default(''),
    }).parse(req.body);

    const id = makeId('INS');
    const nurseName = await resolveStaffDisplayName(req);
    const recAt = body.recordedAt ? new Date(body.recordedAt) : new Date();

    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_insulin_charts (id, patient_id, recorded_at, insulin_type, route, dose, notes, nurse_name, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'LIVE')`,
      id, patientId, isNaN(recAt.getTime()) ? new Date() : recAt,
      body.insulinType.trim(), body.route.trim(), body.dose.trim(), body.notes, nurseName
    );

    res.status(201).json({ success: true, id, message: 'Insulin dose recorded and signed.' });
  } catch (err) {
    next(err);
  }
});

// ── POST /api/clinical-charts/patient/:patientId/oxygen ─────────────────────
router.post('/patient/:patientId/oxygen', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;
    const body = z.object({
      recordedAt: z.string().optional(),
      wardName: z.string().optional().default(''),
      oxygenUnitUsed: z.string().min(1, 'Oxygen unit used is required'),
      oxygenConcentrator: z.string().optional().default(''),
      flowRate: z.string().optional().default(''),
      durationHours: z.number().optional().default(0),
      notes: z.string().optional().default(''),
    }).parse(req.body);

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { firstName: true, lastName: true, patientNumber: true },
    });

    const id = makeId('OXY');
    const nurseName = await resolveStaffDisplayName(req);
    const recAt = body.recordedAt ? new Date(body.recordedAt) : new Date();
    const pName = patient ? `${patient.firstName || ''} ${patient.lastName || ''}`.trim() : 'Patient';

    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_oxygen_charts (
        id, patient_id, patient_name, folder_number, ward_name, recorded_at,
        oxygen_unit_used, oxygen_concentrator, flow_rate, duration_hours,
        nurse_name, signature, notes, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'LIVE')`,
      id, patientId, pName, patient?.patientNumber || '', body.wardName,
      isNaN(recAt.getTime()) ? new Date() : recAt,
      body.oxygenUnitUsed.trim(), body.oxygenConcentrator.trim(), body.flowRate.trim(),
      body.durationHours, nurseName, nurseName, body.notes
    );

    res.status(201).json({ success: true, id, message: 'Oxygen therapy usage logged.' });
  } catch (err) {
    next(err);
  }
});

// ── POST /api/clinical-charts/patient/:patientId/treatment ──────────────────
router.post('/patient/:patientId/treatment', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;
    const body = z.object({
      prescribedDate: z.string().optional(),
      drugName: z.string().min(1, 'Drug name is required'),
      drugDosage: z.string().optional().default(''),
      administeredAt: z.string().optional(),
      wardName: z.string().optional().default(''),
      bedNo: z.string().optional().default(''),
      notes: z.string().optional().default(''),
      sendToBilling: z.boolean().optional().default(false),
      inventoryItemId: z.string().optional().nullable(),
      quantity: z.number().optional().default(1),
      unitPrice: z.number().optional().default(0),
      dispensingUnit: z.string().optional().default('Unit'),
    }).parse(req.body);

    const id = makeId('TRT');
    const nurseSign = await resolveStaffDisplayName(req);
    const pDate = body.prescribedDate ? new Date(body.prescribedDate) : new Date();
    const aDate = body.administeredAt ? new Date(body.administeredAt) : new Date();

    const qty = Math.max(1, Math.round(Number(body.quantity || 1)));
    let resolvedUnitPrice = Number(body.unitPrice || 0);
    let resolvedInventoryItem: any = null;

    if (body.inventoryItemId) {
      resolvedInventoryItem = await prisma.pharmacyInventoryItem.findUnique({
        where: { id: body.inventoryItemId },
      }).catch(() => null);
      if (resolvedInventoryItem) {
        const packQty = Math.max(1, Number((resolvedInventoryItem as any).unitsPerPack || 1));
        const canSplit = Boolean((resolvedInventoryItem as any).allowSplitDispensing) && packQty > 1;
        const packPrice = Number(resolvedInventoryItem.price || 0);
        resolvedUnitPrice = canSplit ? Math.round((packPrice / packQty) * 100) / 100 : packPrice;
      }
    }

    const totalCost = Math.round(qty * resolvedUnitPrice * 100) / 100;
    const enrichedNotes = [
      body.notes,
      body.sendToBilling && totalCost > 0 ? `Billed: ${qty} ${body.dispensingUnit} × ₦${resolvedUnitPrice.toLocaleString()} = ₦${totalCost.toLocaleString()}` : '',
    ].filter(Boolean).join(' · ');

    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_treatment_chart_entries (
        id, patient_id, ward_name, bed_no, prescribed_date, drug_name, drug_dosage, administered_at, nurse_sign, notes, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'LIVE')`,
      id, patientId, body.wardName, body.bedNo,
      isNaN(pDate.getTime()) ? new Date() : pDate,
      body.drugName.trim(), body.drugDosage.trim(),
      isNaN(aDate.getTime()) ? new Date() : aDate,
      nurseSign, enrichedNotes
    );

    let prescriptionNumber: string | null = null;
    let invoiceNo: string | null = null;

    // Optional live Cashier & Pharmacy billing integration for stocked medications
    if (body.sendToBilling && resolvedInventoryItem && totalCost > 0) {
      try {
        prescriptionNumber = `RX-${Date.now().toString().slice(-8)}`;
        const staffRow = req.user?.id
          ? await prisma.staff.findFirst({ where: { userId: req.user.id }, select: { id: true } }).catch(() => null)
          : null;
        const fallbackStaff = staffRow || await prisma.staff.findFirst({ select: { id: true } }).catch(() => null);

        if (fallbackStaff) {
          await prisma.pharmacyPrescription.create({
            data: {
              prescriptionNumber,
              patientId,
              prescribedById: fallbackStaff.id,
              department: body.wardName || 'Clinical Treatment Sheet',
              priority: 'ROUTINE',
              status: 'PENDING_VERIFICATION',
              clinicalNotes: enrichedNotes || `Ordered from Treatment Chart by ${nurseSign}`,
              paymentStatus: 'UNPAID',
              totalAmount: totalCost,
              orderedAt: new Date(),
              items: {
                create: [{
                  medicationId: resolvedInventoryItem.id,
                  strength: resolvedInventoryItem.strength || 'Standard',
                  dosageForm: resolvedInventoryItem.dosageForm || body.dispensingUnit || 'Tablet',
                  dose: body.drugDosage || `${qty} ${body.dispensingUnit}`,
                  route: 'Oral',
                  frequency: body.drugDosage || 'As directed',
                  duration: 'Per treatment sheet',
                  quantityPrescribed: qty,
                  status: 'PENDING',
                }],
              },
            },
          });
        }

        invoiceNo = `RX-INV-${prescriptionNumber}`;
        await prisma.invoice.create({
          data: {
            patientId,
            status: 'ISSUED',
            total: totalCost,
            amountPaid: 0,
            reasonText: `Pharmacy Treatment (${prescriptionNumber}): ${body.drugName.trim()} (${body.drugDosage || `${qty} ${body.dispensingUnit}`}) — ${qty} ${body.dispensingUnit}(s) @ ₦${resolvedUnitPrice.toLocaleString()}`,
            fhirId: invoiceNo,
            createdAt: new Date(),
          },
        });
      } catch (billErr) {
        console.warn('Non-fatal: Treatment sheet saved, but Cashier/Pharmacy billing sync failed:', billErr);
      }
    }

    res.status(201).json({
      success: true,
      id,
      prescriptionNumber,
      invoiceNo,
      totalCost,
      message: prescriptionNumber
        ? `Treatment recorded & billed to Cashier/Pharmacy (${prescriptionNumber} · ₦${totalCost.toLocaleString()}).`
        : 'Treatment sheet entry recorded.',
    });
  } catch (err) {
    next(err);
  }
});

// ── GET /api/clinical-charts/patient/:patientId/referral-prefill ────────────
router.get('/patient/:patientId/referral-prefill', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;

    const [patient, latestTriage, latestNote, latestRx, doctorName] = await Promise.all([
      prisma.patient.findUnique({
        where: { id: patientId },
        select: { id: true, firstName: true, lastName: true, patientNumber: true, gender: true, birthDate: true },
      }),
      prisma.triageRecord.findFirst({ where: { patientId }, orderBy: { createdAt: 'desc' } }).catch(() => null),
      prisma.consultationNote.findFirst({ where: { patientId }, orderBy: { createdAt: 'desc' } }).catch(() => null),
      prisma.pharmacyPrescription.findMany({ where: { patientId }, orderBy: { createdAt: 'desc' }, take: 5 }).catch(() => [] as any[]),
      resolveStaffDisplayName(req),
    ]);

    if (!patient) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    const complaints = [
      (latestNote as any)?.subjective,
      latestTriage?.presentingComplaints,
    ].filter(Boolean).join('\n');

    const vitalsStr = latestTriage
      ? `Vitals: BP ${latestTriage.systolic}/${latestTriage.diastolic} mmHg, Temp ${latestTriage.temperature}°C, Pulse ${latestTriage.pulseRate} bpm, RR ${latestTriage.respiratoryRate}/min, SpO2 ${latestTriage.spo2}%.`
      : '';
    const findings = [vitalsStr, (latestNote as any)?.objective].filter(Boolean).join('\n');
    const impression = (latestNote as any)?.assessment || '';

    const medNames: string[] = [];
    for (const rx of latestRx as any[]) {
      const meds = Array.isArray(rx.medications) ? rx.medications : [];
      for (const m of meds) {
        const label = [m.name || m.drugName, m.dosage, m.frequency].filter(Boolean).join(' ');
        if (label && !medNames.includes(label)) medNames.push(label);
      }
    }

    res.json({
      success: true,
      data: {
        patientName: `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
        folderNumber: patient.patientNumber || '',
        sex: patient.gender || '',
        age: computeAgeLabel(patient.birthDate),
        presentingComplaints: complaints,
        clinicalFindings: findings,
        impression,
        previousMedication: medNames.join(', '),
        doctorName,
        referralDate: new Date().toISOString().slice(0, 10),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── POST /api/clinical-charts/patient/:patientId/referral ───────────────────
router.post('/patient/:patientId/referral', authMiddleware, async (req: any, res, next) => {
  try {
    await ensureClinicalChartsTables();
    const { patientId } = req.params;
    const body = z.object({
      recipientName: z.string().optional().default('The Medical Director / Consultant'),
      recipientFacility: z.string().min(2, 'Receiving hospital or specialist unit is required'),
      recipientAddress: z.string().optional().default(''),
      presentingComplaints: z.string().optional().default(''),
      clinicalFindings: z.string().optional().default(''),
      impression: z.string().optional().default(''),
      previousMedication: z.string().optional().default(''),
      reasonForReferral: z.string().min(2, 'Reason for referral is required'),
      doctorName: z.string().optional(),
      doctorSignature: z.string().optional().nullable(),
      referralDate: z.string().optional(),
      unit: z.string().optional().default('OPD'),
    }).parse(req.body);

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { firstName: true, lastName: true, patientNumber: true, gender: true, birthDate: true },
    });
    if (!patient) {
      return res.status(404).json({ success: false, message: 'Patient not found' });
    }

    const id = makeId('REF');
    const referralNumber = `FFH-REF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    const resolvedDoc = body.doctorName?.trim() || (await resolveStaffDisplayName(req));
    const refDate = body.referralDate ? new Date(body.referralDate) : new Date();
    const pName = `${patient.firstName || ''} ${patient.lastName || ''}`.trim();
    const age = computeAgeLabel(patient.birthDate);

    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_referral_letters (
        id, patient_id, referral_number, recipient_name, recipient_facility, recipient_address,
        patient_name, folder_number, sex, age,
        presenting_complaints, clinical_findings, impression, previous_medication, reason_for_referral,
        doctor_name, doctor_signature, referral_date, unit, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'LIVE')`,
      id, patientId, referralNumber, body.recipientName, body.recipientFacility, body.recipientAddress,
      pName, patient.patientNumber || '', patient.gender || '', age,
      body.presentingComplaints, body.clinicalFindings, body.impression, body.previousMedication, body.reasonForReferral,
      resolvedDoc, body.doctorSignature || null, isNaN(refDate.getTime()) ? new Date() : refDate, body.unit
    );

    res.status(201).json({
      success: true,
      message: `Referral Letter ${referralNumber} saved to patient EMR.`,
      data: {
        id,
        referralNumber,
        patientName: pName,
        folderNumber: patient.patientNumber || '',
        sex: patient.gender || '',
        age,
        ...body,
        doctorName: resolvedDoc,
        referralDate: isNaN(refDate.getTime()) ? new Date().toISOString() : refDate.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── Helper for AI Paper Folder Scan (/record-migration) ─────────────────────
// Persists scanned Fluid, Sugar, Insulin, Oxygen, Treatment & Referral charts
// directly into the exact same live PostgreSQL tables!
export async function saveMigratedClinicalCharts(
  patientId: string,
  patientMeta: { fullName: string; folderNumber?: string; sex?: string; age?: string },
  payload: {
    fluidCharts?: Array<any>;
    sugarCharts?: Array<any>;
    insulinCharts?: Array<any>;
    oxygenCharts?: Array<any>;
    treatmentCharts?: Array<any>;
    referralLetters?: Array<any>;
  }
) {
  await ensureClinicalChartsTables();
  const counts = {
    fluidCharts: 0,
    sugarCharts: 0,
    insulinCharts: 0,
    oxygenCharts: 0,
    treatmentCharts: 0,
    referralLetters: 0,
  };

  for (const f of payload.fluidCharts || []) {
    const recAt = f.recordedDate || f.date ? new Date(f.recordedDate || f.date) : new Date();
    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_fluid_charts (
        id, patient_id, ward_name, bed_no, recorded_at, fluid_type_qty,
        intake_oral_ml, intake_iv_drip_ml, drops_per_min,
        output_urine_ml, output_vomit_aspiration_ml, output_count_no, output_bowel_other,
        notes, nurse_name, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'MIGRATED_SCAN')`,
      makeId('FLD-MIG'), patientId, f.wardName || null, f.bedNo || null,
      isNaN(recAt.getTime()) ? new Date() : recAt,
      f.fluidTypeQty || f.fluidType || '',
      Number(f.intakeOralMl || 0), Number(f.intakeIvDripMl || 0), String(f.dropsPerMin || ''),
      Number(f.outputUrineMl || 0), Number(f.outputVomitAspirationMl || 0),
      String(f.outputCountNo || ''), String(f.outputBowelOther || ''),
      String(f.notes || ''), String(f.nurseName || 'Scanned Paper Chart')
    ).catch(() => {});
    counts.fluidCharts++;
  }

  for (const s of payload.sugarCharts || []) {
    if (!s.fbsValue && !s.rbsValue) continue;
    const recAt = s.recordedDate || s.date ? new Date(s.recordedDate || s.date) : new Date();
    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_sugar_charts (id, patient_id, recorded_at, fbs_value, rbs_value, unit, notes, signed_by, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'MIGRATED_SCAN')`,
      makeId('SUG-MIG'), patientId, isNaN(recAt.getTime()) ? new Date() : recAt,
      String(s.fbsValue || ''), String(s.rbsValue || ''), String(s.unit || 'mg/dL'),
      String(s.notes || ''), String(s.signedBy || s.nurseName || 'Scanned Paper Chart')
    ).catch(() => {});
    counts.sugarCharts++;
  }

  for (const ins of payload.insulinCharts || []) {
    if (!ins.insulinType && !ins.dose) continue;
    const recAt = ins.recordedDate || ins.date ? new Date(ins.recordedDate || ins.date) : new Date();
    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_insulin_charts (id, patient_id, recorded_at, insulin_type, route, dose, notes, nurse_name, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'MIGRATED_SCAN')`,
      makeId('INS-MIG'), patientId, isNaN(recAt.getTime()) ? new Date() : recAt,
      String(ins.insulinType || 'Insulin'), String(ins.route || 'S/C'), String(ins.dose || ''),
      String(ins.notes || ''), String(ins.nurseName || 'Scanned Paper Chart')
    ).catch(() => {});
    counts.insulinCharts++;
  }

  for (const ox of payload.oxygenCharts || []) {
    const recAt = ox.recordedDate || ox.date ? new Date(ox.recordedDate || ox.date) : new Date();
    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_oxygen_charts (
        id, patient_id, patient_name, folder_number, ward_name, recorded_at,
        oxygen_unit_used, oxygen_concentrator, flow_rate, duration_hours,
        nurse_name, signature, notes, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'MIGRATED_SCAN')`,
      makeId('OXY-MIG'), patientId, patientMeta.fullName, patientMeta.folderNumber || '',
      String(ox.wardName || ''), isNaN(recAt.getTime()) ? new Date() : recAt,
      String(ox.oxygenUnitUsed || ''), String(ox.oxygenConcentrator || ''),
      String(ox.flowRate || ''), Number(ox.durationHours || 0),
      String(ox.nurseName || 'Scanned Paper Chart'), String(ox.signature || ox.nurseName || ''),
      String(ox.notes || '')
    ).catch(() => {});
    counts.oxygenCharts++;
  }

  for (const tr of payload.treatmentCharts || []) {
    if (!tr.drugName) continue;
    const pDate = tr.prescribedDate || tr.date ? new Date(tr.prescribedDate || tr.date) : new Date();
    const aDate = tr.administeredAt ? new Date(tr.administeredAt) : pDate;
    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_treatment_chart_entries (
        id, patient_id, ward_name, bed_no, prescribed_date, drug_name, drug_dosage, administered_at, nurse_sign, notes, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'MIGRATED_SCAN')`,
      makeId('TRT-MIG'), patientId, String(tr.wardName || ''), String(tr.bedNo || ''),
      isNaN(pDate.getTime()) ? new Date() : pDate,
      String(tr.drugName), String(tr.drugDosage || tr.dosage || ''),
      isNaN(aDate.getTime()) ? new Date() : aDate,
      String(tr.nurseSign || tr.sign || 'Scanned Paper Chart'), String(tr.notes || '')
    ).catch(() => {});
    counts.treatmentCharts++;
  }

  for (const ref of payload.referralLetters || []) {
    const rDate = ref.referralDate || ref.date ? new Date(ref.referralDate || ref.date) : new Date();
    const refNo = `FFH-REF-MIG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO patient_referral_letters (
        id, patient_id, referral_number, recipient_name, recipient_facility, recipient_address,
        patient_name, folder_number, sex, age,
        presenting_complaints, clinical_findings, impression, previous_medication, reason_for_referral,
        doctor_name, referral_date, unit, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'MIGRATED_SCAN')`,
      makeId('REF-MIG'), patientId, refNo,
      String(ref.recipientName || ''), String(ref.recipientFacility || 'External Facility'), String(ref.recipientAddress || ''),
      patientMeta.fullName, patientMeta.folderNumber || '',
      String(ref.sex || patientMeta.sex || ''), String(ref.age || patientMeta.age || ''),
      String(ref.presentingComplaints || ''), String(ref.clinicalFindings || ''),
      String(ref.impression || ''), String(ref.previousMedication || ''),
      String(ref.reasonForReferral || ''), String(ref.doctorName || 'Hospital Doctor'),
      isNaN(rDate.getTime()) ? new Date() : rDate, String(ref.unit || 'OPD')
    ).catch(() => {});
    counts.referralLetters++;
  }

  return counts;
}

export default router;
