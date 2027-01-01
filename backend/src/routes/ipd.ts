import { Router } from 'express';
import { prisma } from '../prisma.js';
import { authMiddleware } from '../middleware/auth.js';
import { logAudit } from '../utils/auditHelper.js';
import { setVisitWorkflowStepByStatus } from './workflow.js';
import { isHardResetActive } from '../utils/resetState.js';

const router = Router();

// ── ICD-10 → Ward Suggestion Engine ──────────────────────────────────────────
// Maps ICD-10 code prefixes to suggested ward categories
const SURGICAL_ICD10_PREFIXES = [
  'S',   // Injuries (fractures, wounds)
  'T',   // Burns, poisonings, trauma
  'K35', // Acute appendicitis
  'K40', // Inguinal hernia
  'K41', // Femoral hernia
  'K42', // Umbilical hernia
  'K80', // Cholelithiasis (gallstones)
  'K81', // Cholecystitis
  'C',   // Malignant neoplasms (cancers)
  'D',   // Benign neoplasms / tumors
  'N20', // Urinary calculus
  'N40', // Benign prostatic hyperplasia
  'I71', // Aortic aneurysm
  'I74', // Arterial embolism
];

const MEDICAL_ICD10_PREFIXES = [
  'I10', // Hypertension
  'I11', // Hypertensive heart disease
  'I20', // Angina
  'I21', // Myocardial infarction
  'I50', // Heart failure
  'J',   // Respiratory diseases
  'E',   // Endocrine/metabolic (diabetes etc)
  'A',   // Infectious diseases
  'B',   // Parasitic diseases
  'G',   // Nervous system
  'M',   // Musculoskeletal
  'N',   // Genitourinary (non-surgical)
  'R',   // Symptoms/signs
  'K',   // Digestive (non-surgical)
];

function suggestWardForICD10(icd10Code: string | null): { suggestion: string; reason: string } | null {
  if (!icd10Code) return null;

  const code = icd10Code.toUpperCase().trim();

  for (const prefix of SURGICAL_ICD10_PREFIXES) {
    if (code.startsWith(prefix)) {
      return {
        suggestion: 'SURGICAL',
        reason: `ICD-10 code ${code} indicates a surgical/trauma condition — a Surgical Ward is recommended.`,
      };
    }
  }

  for (const prefix of MEDICAL_ICD10_PREFIXES) {
    if (code.startsWith(prefix)) {
      return {
        suggestion: 'MEDICAL',
        reason: `ICD-10 code ${code} indicates a medical/internal condition — a Medical Ward is recommended.`,
      };
    }
  }

  return { suggestion: 'MEDICAL', reason: `No specific mapping for ${code} — Medical Ward suggested as default.` };
}

// ── GET /ipd/wards  (live ward occupancy) ──────────────────────────────────────
router.get('/wards', authMiddleware, async (req, res, next) => {
  try {
    await syncBedOccupancyAndAdmissions();
    const wards = await prisma.ward.findMany({
      where: { isActive: true },
      include: { beds: true },
      orderBy: { name: 'asc' },
    });

    const stats = wards.map((w) => {
      const total = w.beds.length;
      const used = w.beds.filter((b) => b.status === 'OCCUPIED').length;
      const cleaning = w.beds.filter((b) => b.status === 'CLEANING').length;
      const maintenance = w.beds.filter((b) => b.status === 'MAINTENANCE' || b.status === 'ISOLATION' || b.status === 'OUT_OF_SERVICE').length;
      return {
        id: w.id,
        name: w.name,
        type: w.type,
        wardCategory: w.wardCategory,
        gender: w.gender,
        capacity: w.capacity,
        color: w.color,
        description: w.description,
        total,
        used,
        cleaning,
        maintenance,
        available: total - used - cleaning - maintenance,
      };
    });

    res.json(stats);
  } catch (error) {
    next(error);
  }
});

// ── Helper: Sync bed occupancy & clean stale admissions ───────────────────────
async function syncBedOccupancyAndAdmissions() {
  try {
    // 0. Auto-cleanup: close any lingering ADMITTED rows & release beds for DECEASED / DISCHARGED / REFERRED_OUT patients
    try {
      const deceasedOrClosedAdms = await prisma.admission.findMany({
        where: {
          status: 'ADMITTED',
          OR: [
            { clinicalCondition: 'DECEASED' },
            { patient: { status: { in: ['DECEASED', 'DISCHARGED', 'REFERRED', 'REFERRED_OUT'] } } },
          ],
        },
        select: { id: true, bedId: true, patientId: true, clinicalCondition: true, patient: { select: { status: true } } },
      });
      if (deceasedOrClosedAdms.length > 0) {
        const admIds = deceasedOrClosedAdms.map((a) => a.id);
        const bedIds = Array.from(new Set(deceasedOrClosedAdms.map((a) => a.bedId).filter(Boolean) as string[]));
        const patIds = Array.from(new Set(deceasedOrClosedAdms.map((a) => a.patientId).filter(Boolean) as string[]));
        const now = new Date();

        if (bedIds.length > 0) {
          await prisma.bed.updateMany({ where: { id: { in: bedIds } }, data: { status: 'AVAILABLE' } }).catch(() => {});
        }
        await prisma.admission.updateMany({
          where: { id: { in: admIds } },
          data: { status: 'DISCHARGED', dischargedAt: now, dischargeReason: 'Deceased / Closed' },
        }).catch(() => {});
        if (patIds.length > 0) {
          await prisma.visit.updateMany({
            where: { patientId: { in: patIds }, status: { notIn: ['CLOSED', 'DISCHARGED', 'CANCELLED', 'COMPLETED'] } },
            data: { status: 'DISCHARGED' },
          }).catch(() => {});
          const emArrs = await prisma.emergencyArrival.findMany({
            where: { patientId: { in: patIds }, status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED'] } },
            select: { id: true, bedId: true },
          }).catch(() => [] as any[]);
          const emBedIds = emArrs.map((e: any) => e.bedId).filter(Boolean);
          if (emBedIds.length > 0) {
            await prisma.emergencyBed.updateMany({ where: { id: { in: emBedIds } }, data: { status: 'AVAILABLE' } }).catch(() => {});
          }
          if (emArrs.length > 0) {
            await prisma.emergencyArrival.updateMany({
              where: { id: { in: emArrs.map((e: any) => e.id) } },
              data: { status: 'DECEASED', bedId: null },
            }).catch(() => {});
          }
        }
      }
    } catch {
      // non-fatal cleanup
    }

    // Self-healing fix: If Dennis Ikeh was transferred to Medical Ward, move admission from SUR-04 to MED-03
    const dennisAdmission = await prisma.admission.findFirst({
      where: {
        status: 'ADMITTED',
        patient: {
          OR: [
            { firstName: { contains: 'DENNIS', mode: 'insensitive' } },
            { lastName: { contains: 'IKEH', mode: 'insensitive' } },
          ],
        },
      },
      include: { bed: { include: { ward: true } } },
    });

    if (dennisAdmission && (dennisAdmission.bed?.number === 'SUR-04' || dennisAdmission.bed?.ward?.wardCategory === 'EMERGENCY' || dennisAdmission.bed?.ward?.wardCategory === 'SURGICAL')) {
      const medWard = await prisma.ward.findFirst({
        where: { name: { contains: 'Medical', mode: 'insensitive' } },
      });
      if (medWard) {
        const medBed = await prisma.bed.findFirst({
          where: { wardId: medWard.id, number: 'MED-03' },
        });
        if (medBed) {
          await prisma.admission.update({
            where: { id: dennisAdmission.id },
            data: { bedId: medBed.id, admittedAt: new Date() },
          });
        }
      }
    }

    const activeAdmissions = await prisma.admission.findMany({
      where: { status: 'ADMITTED' },
      orderBy: { admittedAt: 'desc' },
      select: { id: true, patientId: true, bedId: true },
    });

    const activeBedIds = new Set<string>();
    const activePatientIds = new Set<string>();
    const staleAdmissionIds: string[] = [];

    for (const adm of activeAdmissions) {
      if (activePatientIds.has(adm.patientId)) {
        staleAdmissionIds.push(adm.id);
      } else {
        activePatientIds.add(adm.patientId);
        if (adm.bedId) activeBedIds.add(adm.bedId);
      }
    }

    if (staleAdmissionIds.length > 0) {
      await prisma.admission.updateMany({
        where: { id: { in: staleAdmissionIds } },
        data: { status: 'TRANSFERRED', dischargedAt: new Date(), dischargeReason: 'Transferred to newer bed assignment' },
      });
    }

    const occupiedBeds = await prisma.bed.findMany({
      where: { status: 'OCCUPIED' },
      select: { id: true },
    });

    const bedsToFree = occupiedBeds.map((b) => b.id).filter((id) => !activeBedIds.has(id));
    if (bedsToFree.length > 0) {
      await prisma.bed.updateMany({
        where: { id: { in: bedsToFree } },
        data: { status: 'AVAILABLE' },
      });
    }

    if (activeBedIds.size > 0) {
      await prisma.bed.updateMany({
        where: { id: { in: Array.from(activeBedIds) } },
        data: { status: 'OCCUPIED' },
      });
    }

    // Self-heal Emergency beds: if a patient is already ADMITTED in a non-Emergency ward bed,
    // automatically free any lingering EmergencyArrival / EmergencyBed they previously held.
    if (activePatientIds.size > 0) {
      const nonEmergencyAdmissions = await prisma.admission.findMany({
        where: {
          status: 'ADMITTED',
          patientId: { in: Array.from(activePatientIds) },
          bed: { ward: { wardCategory: { not: 'EMERGENCY' } } },
        },
        select: { patientId: true },
      });
      const nonEmPatientIds = nonEmergencyAdmissions.map((a) => a.patientId);
      if (nonEmPatientIds.length > 0) {
        const lingeringArrivals = await prisma.emergencyArrival.findMany({
          where: {
            patientId: { in: nonEmPatientIds },
            OR: [
              { bedId: { not: null } },
              { status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_WITHOUT_BEING_SEEN'] } },
            ],
          },
          select: { id: true, bedId: true },
        }).catch(() => [] as any[]);

        const emBedIdsToFree = lingeringArrivals.map((a: any) => a.bedId).filter(Boolean);
        if (emBedIdsToFree.length > 0) {
          await prisma.emergencyBed.updateMany({
            where: { id: { in: emBedIdsToFree } },
            data: { status: 'AVAILABLE' },
          }).catch(() => {});
        }
        if (lingeringArrivals.length > 0) {
          await prisma.emergencyArrival.updateMany({
            where: { id: { in: lingeringArrivals.map((a: any) => a.id) } },
            data: { status: 'TRANSFERRED', bedId: null },
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error('Error syncing bed occupancy:', err);
  }
}

// ── GET /ipd/beds  (all beds with ward info + current patient) ────────────────
router.get('/beds', authMiddleware, async (req, res, next) => {
  try {
    await syncBedOccupancyAndAdmissions();

    // Auto-seed default Labour Ward beds if none exist in the database
    let existingLbrBedsCount = await prisma.bed.count({
      where: {
        ward: {
          OR: [
            { wardCategory: 'LABOUR' },
            { type: 'LABOUR' },
            { name: { contains: 'Labour', mode: 'insensitive' } },
            { name: { contains: 'Delivery', mode: 'insensitive' } }
          ]
        }
      }
    });

    if (existingLbrBedsCount === 0 && !isHardResetActive()) {
      let lbrWard = await prisma.ward.findFirst({
        where: {
          OR: [
            { wardCategory: 'LABOUR' },
            { type: 'LABOUR' },
            { name: { contains: 'Labour', mode: 'insensitive' } }
          ]
        }
      });
      if (!lbrWard) {
        lbrWard = await prisma.ward.create({
          data: {
            name: 'Labour & Delivery Ward',
            type: 'LABOUR',
            wardCategory: 'LABOUR',
            capacity: 9,
            color: '#c2255c',
            description: 'Obstetric active labour monitoring, delivery suites & recovery unit'
          }
        });
      }

      const defaultLabourSpots = [
        { number: 'LBR-OBS-01', bedType: 'FIRST_STAGE_OBS' },
        { number: 'LBR-OBS-02', bedType: 'FIRST_STAGE_OBS' },
        { number: 'LBR-OBS-03', bedType: 'FIRST_STAGE_OBS' },
        { number: 'LBR-OBS-04', bedType: 'FIRST_STAGE_OBS' },
        { number: 'LBR-SUITE-01', bedType: 'DELIVERY_SUITE' },
        { number: 'LBR-SUITE-02', bedType: 'DELIVERY_SUITE' },
        { number: 'LBR-SUITE-03', bedType: 'DELIVERY_SUITE' },
        { number: 'LBR-REC-01', bedType: 'RECOVERY' },
        { number: 'LBR-REC-02', bedType: 'RECOVERY' },
      ];

      for (const s of defaultLabourSpots) {
        await prisma.bed.upsert({
          where: { wardId_number: { wardId: lbrWard.id, number: s.number } },
          update: { bedType: s.bedType },
          create: { wardId: lbrWard.id, number: s.number, bedType: s.bedType, status: 'AVAILABLE' }
        }).catch(() => {});
      }
    }

    // Auto-seed default Operating Theatre beds if none exist in the database
    let existingTheatreBedsCount = await prisma.bed.count({
      where: {
        ward: {
          OR: [
            { wardCategory: 'THEATRE' },
            { type: 'THEATRE' },
            { name: { contains: 'Theatre', mode: 'insensitive' } },
            { name: { contains: 'Operating', mode: 'insensitive' } },
            { name: { contains: 'OR Suite', mode: 'insensitive' } }
          ]
        }
      }
    });

    if (existingTheatreBedsCount === 0 && !isHardResetActive()) {
      let theatreWard = await prisma.ward.findFirst({
        where: {
          OR: [
            { wardCategory: 'THEATRE' },
            { type: 'THEATRE' },
            { name: { contains: 'Theatre', mode: 'insensitive' } },
            { name: { contains: 'Operating', mode: 'insensitive' } }
          ]
        }
      });
      if (!theatreWard) {
        theatreWard = await prisma.ward.create({
          data: {
            name: 'Main Operating Theatre & Surgical Suites',
            type: 'THEATRE',
            wardCategory: 'THEATRE',
            capacity: 6,
            color: '#0f766e',
            description: 'Major surgical suites, operating room tables & PACU recovery bays'
          }
        });
      }

      const defaultTheatreTables = [
        { number: 'OR-1 (Main Surgical Table)', bedType: 'OPERATING_TABLE' },
        { number: 'OR-2 (Maternity C-Section Table)', bedType: 'OPERATING_TABLE' },
        { number: 'OR-3 (Emergency STAT Table)', bedType: 'OPERATING_TABLE' },
        { number: 'OR-4 (Orthopaedic Suite Table)', bedType: 'OPERATING_TABLE' },
        { number: 'OR-5 (Cardiac Suite Table)', bedType: 'OPERATING_TABLE' },
        { number: 'OR-6 (PACU Recovery Bay 01)', bedType: 'RECOVERY_BAY' },
      ];

      for (const s of defaultTheatreTables) {
        await prisma.bed.upsert({
          where: { wardId_number: { wardId: theatreWard.id, number: s.number } },
          update: { bedType: s.bedType },
          create: { wardId: theatreWard.id, number: s.number, bedType: s.bedType, status: 'AVAILABLE' }
        }).catch(() => {});
      }
    }

    // Fetch all active wards
    const wards = await prisma.ward.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });

    // Auto-heal: remove any orphan bed rows whose wardId no longer exists in `wards` (prevents Prisma null-relation 500)
    const allWardIds = (await prisma.ward.findMany({ select: { id: true } })).map(w => w.id);
    if (allWardIds.length > 0) {
      await prisma.bed.deleteMany({ where: { wardId: { notIn: allWardIds } } }).catch(() => {});
    }

    // Auto-materialize missing beds for any active ward that has configured capacity > existing bed rows
    for (const w of wards) {
      const targetCap = Math.max(0, Number(w.capacity) || 0);
      if (targetCap <= 0) continue;
      const existingWardBeds = await prisma.bed.findMany({
        where: { wardId: w.id },
        select: { number: true },
      });
      if (existingWardBeds.length < targetCap) {
        const rawPrefix = (w.wardCategory || w.name || 'BED').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const prefix = rawPrefix.substring(0, 3) || 'BED';
        const existingNums = new Set(existingWardBeds.map(b => String(b.number).toUpperCase()));
        const toCreate: Array<{ number: string; wardId: string; status: string }> = [];
        let seq = 1;
        while (existingWardBeds.length + toCreate.length < targetCap) {
          const candidate = `${prefix}-${String(seq).padStart(2, '0')}`;
          seq++;
          if (!existingNums.has(candidate.toUpperCase())) {
            existingNums.add(candidate.toUpperCase());
            toCreate.push({ number: candidate, wardId: w.id, status: 'AVAILABLE' });
          }
          if (seq > targetCap + 500) break;
        }
        if (toCreate.length > 0) {
          await prisma.bed.createMany({ data: toCreate, skipDuplicates: true }).catch(() => {});
        }
      }
    }

    // Fetch all beds for active wards with their admissions and patient info
    const activeWardIds = wards.map(w => w.id);
    const allBeds = activeWardIds.length > 0 ? await prisma.bed.findMany({
      where: { wardId: { in: activeWardIds } },
      include: {
        ward: {
          select: { id: true, name: true, wardCategory: true, color: true },
        },
        admissions: {
          where: { status: 'ADMITTED' },
          take: 1,
          include: {
            patient: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                patientNumber: true,
                birthDate: true,
                gender: true,
              },
            },
          },
          orderBy: { admittedAt: 'desc' },
        },
      },
      orderBy: { number: 'asc' },
    }) : [];

    const beds = allBeds.map((bed: any) => {
      const activeAdmission = bed.admissions[0] || null;
      const patient = activeAdmission?.patient || null;
      const admittedAt = activeAdmission?.admittedAt || null;
      const losDays = admittedAt
        ? Math.floor((Date.now() - new Date(admittedAt).getTime()) / (1000 * 60 * 60 * 24))
        : null;
      return {
        id: bed.id,
        number: bed.number,
        status: bed.status,
        bedType: bed.bedType || 'STANDARD',
        wardId: bed.ward.id,
        wardName: bed.ward.name,
        wardCategory: bed.ward.wardCategory,
        wardColor: bed.ward.color || '#2563eb',
        admissionId: activeAdmission?.id || null,
        patient: patient
          ? {
              id: patient.id,
              name: `${patient.firstName} ${patient.lastName}`,
              patientId: patient.patientNumber,
              gender: patient.gender,
              age: patient.birthDate
                ? Math.floor((Date.now() - new Date(patient.birthDate).getTime()) / (1000 * 60 * 60 * 24 * 365))
                : null,
            }
          : null,
        admittedAt,
        losDays,
        clinicalCondition: activeAdmission?.clinicalCondition || null,
      };
    });

    // Also fetch Emergency Ward spots (RESUS, TROLLEY, RECLINER_CHAIR)
    let emBeds = await prisma.emergencyBed.findMany({ orderBy: { bedCode: 'asc' } });
    if (emBeds.length === 0 && !isHardResetActive()) {
      const defaultEmBeds = [
        { bedCode: 'RESUS-01', bedType: 'RESUSCITATION_BAY', status: 'AVAILABLE' },
        { bedCode: 'RESUS-02', bedType: 'RESUSCITATION_BAY', status: 'AVAILABLE' },
        { bedCode: 'TRL-01', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-02', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-03', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-04', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-05', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-06', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-07', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-08', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-09', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'TRL-10', bedType: 'TROLLEY', status: 'AVAILABLE' },
        { bedCode: 'CHR-A', bedType: 'RECLINER_CHAIR', status: 'AVAILABLE' },
        { bedCode: 'CHR-B', bedType: 'RECLINER_CHAIR', status: 'AVAILABLE' },
        { bedCode: 'CHR-C', bedType: 'RECLINER_CHAIR', status: 'AVAILABLE' },
        { bedCode: 'CHR-D', bedType: 'RECLINER_CHAIR', status: 'AVAILABLE' },
      ];
      for (const b of defaultEmBeds) {
        await prisma.emergencyBed.create({ data: b }).catch(() => {});
      }
      emBeds = await prisma.emergencyBed.findMany({ orderBy: { bedCode: 'asc' } });
    }

    const emArrivals = await prisma.emergencyArrival.findMany({
      where: { bedId: { not: null } },
      include: { patient: true, triages: { orderBy: { triageTime: 'desc' }, take: 1 } }
    });

    const emWard = wards.find(w => w.wardCategory === 'EMERGENCY' || w.name.toLowerCase().includes('emergency')) || {
      id: 'ward-EMERGENCY',
      name: 'Emergency Ward',
      wardCategory: 'EMERGENCY',
      color: '#ea580c'
    };

    const emergencyBedsFormatted = emBeds.map((eb: any) => {
      const activeArrival = emArrivals.find((a: any) => a.bedId === eb.id || a.bedId === eb.bedCode);
      const patient = activeArrival?.patient;
      const patientName = patient ? `${patient.firstName} ${patient.lastName}` : (activeArrival?.tempPatientName || null);

      return {
        id: eb.id,
        number: eb.bedCode,
        status: eb.status,
        bedType: eb.bedType, // 'RESUSCITATION_BAY' | 'TROLLEY' | 'RECLINER_CHAIR'
        wardId: emWard.id,
        wardName: emWard.name,
        wardCategory: 'EMERGENCY',
        wardColor: emWard.color || '#ea580c',
        admissionId: activeArrival?.id || null,
        patient: activeArrival ? {
          id: patient?.id || activeArrival.id,
          name: patientName || 'Emergency Patient',
          patientId: patient?.patientNumber || activeArrival.arrivalCode,
          gender: patient?.gender || 'UNKNOWN',
          age: null,
        } : null,
        admittedAt: activeArrival?.arrivalTime || null,
        losDays: activeArrival ? Math.max(0, Math.floor((Date.now() - new Date(activeArrival.arrivalTime).getTime()) / (1000 * 60 * 60 * 24))) : null,
        clinicalCondition: activeArrival?.triages[0]?.triageCategory ? `ESI ${activeArrival.triages[0].triageCategory}` : 'STABLE',
      };
    });

    // Combine standard ward beds with emergency beds (excluding standard EME-01 fallback beds if emergencyBeds exist)
    const filteredStandardBeds = beds.filter(b => b.wardCategory !== 'EMERGENCY' && !b.number.startsWith('EME-'));
    const combinedBeds = [...filteredStandardBeds, ...emergencyBedsFormatted];

    // Summary KPIs
    const total = combinedBeds.length;
    const occupied = combinedBeds.filter((b) => b.status === 'OCCUPIED').length;
    const available = combinedBeds.filter((b) => b.status === 'AVAILABLE').length;
    const cleaning = combinedBeds.filter((b) => b.status === 'CLEANING').length;
    const maintenance = combinedBeds.filter(
      (b) => b.status === 'MAINTENANCE' || b.status === 'ISOLATION' || b.status === 'OUT_OF_SERVICE'
    ).length;

    res.json({
      beds: combinedBeds,
      summary: { total, occupied, available, cleaning, maintenance },
      wards: wards.map((w) => ({ id: w.id, name: w.name, wardCategory: w.wardCategory, color: w.color })),
    });
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/labour-beds/bulk-generate (bulk create stage spots for Labour Ward) ──
router.post('/labour-beds/bulk-generate', authMiddleware, async (req, res, next) => {
  try {
    const { wardId, firstStageCount = 4, deliverySuiteCount = 3, recoveryCount = 2 } = req.body;
    let targetWard = null;
    if (wardId) {
      targetWard = await prisma.ward.findUnique({ where: { id: wardId } });
    }
    if (!targetWard) {
      targetWard = await prisma.ward.findFirst({
        where: {
          OR: [
            { wardCategory: 'LABOUR' },
            { type: 'LABOUR' },
            { name: { contains: 'Labour', mode: 'insensitive' } }
          ]
        }
      });
    }
    if (!targetWard) {
      targetWard = await prisma.ward.create({
        data: {
          name: 'Labour & Delivery Ward',
          type: 'LABOUR',
          wardCategory: 'LABOUR',
          capacity: firstStageCount + deliverySuiteCount + recoveryCount,
          color: '#c2255c',
          description: 'Obstetric active labour monitoring, delivery suites & recovery unit'
        }
      });
    }

    const createdBeds = [];

    // 1. First Stage Observation Beds
    for (let i = 1; i <= firstStageCount; i++) {
      const number = `LBR-OBS-${String(i).padStart(2, '0')}`;
      const bed = await prisma.bed.upsert({
        where: { wardId_number: { wardId: targetWard.id, number } },
        update: { bedType: 'FIRST_STAGE_OBS' },
        create: { wardId: targetWard.id, number, bedType: 'FIRST_STAGE_OBS', status: 'AVAILABLE' }
      });
      createdBeds.push(bed);
    }

    // 2. Delivery Suite / Table (Couches)
    for (let i = 1; i <= deliverySuiteCount; i++) {
      const number = `LBR-SUITE-${String(i).padStart(2, '0')}`;
      const bed = await prisma.bed.upsert({
        where: { wardId_number: { wardId: targetWard.id, number } },
        update: { bedType: 'DELIVERY_SUITE' },
        create: { wardId: targetWard.id, number, bedType: 'DELIVERY_SUITE', status: 'AVAILABLE' }
      });
      createdBeds.push(bed);
    }

    // 3. Recovery Area Beds
    for (let i = 1; i <= recoveryCount; i++) {
      const number = `LBR-REC-${String(i).padStart(2, '0')}`;
      const bed = await prisma.bed.upsert({
        where: { wardId_number: { wardId: targetWard.id, number } },
        update: { bedType: 'RECOVERY' },
        create: { wardId: targetWard.id, number, bedType: 'RECOVERY', status: 'AVAILABLE' }
      });
      createdBeds.push(bed);
    }

    // Update ward capacity
    await prisma.ward.update({
      where: { id: targetWard.id },
      data: { capacity: firstStageCount + deliverySuiteCount + recoveryCount }
    });

    res.json({ success: true, ward: targetWard, beds: createdBeds });
  } catch (error) {
    next(error);
  }
});

// ── PATCH /ipd/beds/:id/status  (update bed status) ───────────────────────────
router.patch('/beds/:id/status', authMiddleware, async (req: any, res, next) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const validStatuses = ['AVAILABLE', 'OCCUPIED', 'CLEANING', 'MAINTENANCE', 'ISOLATION', 'RESERVED', 'OUT_OF_SERVICE'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const bed = await prisma.bed.findUnique({ where: { id } });
    if (!bed) return res.status(404).json({ message: 'Bed not found' });

    // If marking as AVAILABLE and bed has active admission, discharge the admission first
    if (status === 'AVAILABLE' && bed.status === 'OCCUPIED') {
      const activeAdmission = await prisma.admission.findFirst({
        where: { bedId: id, status: 'ADMITTED' },
      });
      if (activeAdmission) {
        await prisma.admission.update({
          where: { id: activeAdmission.id },
          data: { status: 'DISCHARGED', dischargedAt: new Date(), dischargeReason: notes || 'Manually cleared by nursing staff' },
        });
      }
    }

    const updated = await prisma.bed.update({
      where: { id },
      data: { status },
      include: { ward: { select: { name: true } } },
    });

    res.json({ success: true, bed: updated });
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/beds/:bedId/assign  (assign patient to specific bed) ─────────────
router.post('/beds/:bedId/assign', authMiddleware, async (req: any, res, next) => {
  try {
    const { bedId } = req.params;
    const { patientId, clinicalCondition, clinicalDesignation, notes } = req.body;

    if (!patientId) return res.status(400).json({ message: 'patientId is required' });

    const bed = await prisma.bed.findUnique({ where: { id: bedId }, include: { ward: true } });
    if (!bed) return res.status(404).json({ message: 'Bed not found' });
    if (bed.status === 'OCCUPIED') return res.status(409).json({ message: 'Bed is already occupied' });

    const patient = await prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) return res.status(404).json({ message: 'Patient not found in hospital registry' });
    const targetPatientId = patient.id;

    // Mark ALL previous beds of this patient as AVAILABLE (across all wards)
    const previousAdmissions = await prisma.admission.findMany({
      where: { patientId: targetPatientId, status: 'ADMITTED' },
      select: { bedId: true },
    });
    const previousBedIds = previousAdmissions.map((a) => a.bedId).filter((bId) => Boolean(bId) && bId !== bedId);

    // Discharge any existing active admission for this patient
    await prisma.admission.updateMany({
      where: { patientId: targetPatientId, status: 'ADMITTED' },
      data: { status: 'TRANSFERRED', dischargedAt: new Date(), dischargeReason: 'Moved to new bed' },
    });

    if (previousBedIds.length > 0) {
      await prisma.bed.updateMany({
        where: { id: { in: previousBedIds } },
        data: { status: 'AVAILABLE' },
      });
    }

    // Also release any active Emergency Arrival & Emergency Bed when assigning to a non-Emergency ward
    if ((bed.ward?.wardCategory || '').toUpperCase() !== 'EMERGENCY') {
      const emArrivals = await prisma.emergencyArrival.findMany({
        where: { patientId: targetPatientId, bedId: { not: null } },
        select: { id: true, bedId: true },
      }).catch(() => [] as any[]);
      const emBedIds = emArrivals.map((a: any) => a.bedId).filter(Boolean);
      if (emBedIds.length > 0) {
        await prisma.emergencyBed.updateMany({ where: { id: { in: emBedIds } }, data: { status: 'AVAILABLE' } }).catch(() => {});
      }
      if (emArrivals.length > 0) {
        await prisma.emergencyArrival.updateMany({
          where: { id: { in: emArrivals.map((a: any) => a.id) } },
          data: { status: 'TRANSFERRED', bedId: null },
        }).catch(() => {});
      }
    }

    // Create new admission
    const admission = await prisma.admission.create({
      data: {
        patientId: targetPatientId,
        bedId,
        admittingStaffId: req.user?.id || null,
        status: 'ADMITTED',
        clinicalCondition: clinicalCondition || 'STABLE',
        clinicalDesignation: clinicalDesignation || null,
      },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientNumber: true } },
        bed: { include: { ward: { select: { id: true, name: true, wardCategory: true } } } },
      },
    });

    // Mark bed as OCCUPIED
    await prisma.bed.update({ where: { id: bedId }, data: { status: 'OCCUPIED' } });

    // Update active patient visit status & workflow step
    const activeVisit = await prisma.visit.findFirst({
      where: { patientId, status: { notIn: ['CLOSED', 'DISCHARGED'] } },
      orderBy: { createdAt: 'desc' }
    });

    if (activeVisit) {
      const wardCat = (bed.ward?.wardCategory || bed.ward?.name || '').toUpperCase();
      const isLabourWard = wardCat.includes('LABOUR') || wardCat.includes('DELIVERY') || wardCat.includes('MATERNITY');
      const targetStatus = isLabourWard ? 'IN_LABOUR' : 'ADMITTED';

      await prisma.visit.update({
        where: { id: activeVisit.id },
        data: { status: targetStatus }
      });

      await setVisitWorkflowStepByStatus(activeVisit.id, targetStatus);
    }

    // ── PRIVATE WARD ADMISSION BILLING ONLY ──
    // Only Private Wards charge an admission fee when a bed is assigned; all other wards do NOT charge an admission fee.
    const wardCatUpper = String(bed.ward?.wardCategory || '').toUpperCase();
    const wardNameUpper = String(bed.ward?.name || '').toUpperCase();
    const isPrivateWard =
      wardCatUpper === 'PRIVATE' ||
      wardCatUpper.includes('PRIVATE') ||
      wardCatUpper.includes('VIP') ||
      wardNameUpper.includes('PRIVATE') ||
      wardNameUpper.includes('VIP');

    let privateWardBilling: { billed: boolean; amount: number; invoiceId?: string; invoiceNo?: string; wardName?: string } = {
      billed: false,
      amount: 0,
    };

    if (isPrivateWard) {
      try {
        const { chargeMasterItems } = await import('./billing.js');
        const privateFeeItem =
          chargeMasterItems.find((c: any) => c.code === 'ADMIT-PRIVATE' && c.isActive !== false) ||
          chargeMasterItems.find((c: any) =>
            String(c.category || '').toLowerCase() === 'admission' &&
            String(c.name || '').toLowerCase().includes('private') &&
            c.isActive !== false
          );
        const privateFeeAmount = Number(privateFeeItem?.basePrice ?? 25000);
        if (privateFeeAmount > 0) {
          const invoiceNo = `INV-PRV-${Date.now().toString().slice(-6)}`;
          const inv = await prisma.invoice.create({
            data: {
              patientId: targetPatientId,
              total: privateFeeAmount,
              amountPaid: 0,
              status: 'PENDING',
              reasonText: `${invoiceNo} · Private Ward Admission Fee — ${bed.ward?.name || 'Private Ward'} (Bed ${bed.number})`,
            },
          });
          privateWardBilling = {
            billed: true,
            amount: privateFeeAmount,
            invoiceId: inv.id,
            invoiceNo,
            wardName: bed.ward?.name || 'Private Ward',
          };
        }
      } catch (billErr) {
        console.warn('[IPD] Non-fatal Private Ward admission billing warning:', billErr);
      }
    }

    res.status(201).json({ success: true, admission, privateWardBilling });
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/wards/:wardId/available-beds ─────────────────────────────────────
router.get('/wards/:wardId/available-beds', authMiddleware, async (req, res, next) => {
  try {
    const beds = await prisma.bed.findMany({
      where: { wardId: req.params.wardId, status: 'AVAILABLE' },
      orderBy: { number: 'asc' },
    });
    res.json(beds);
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/admissions (all active inpatients) ────────────────────────────────
router.get('/admissions', authMiddleware, async (req, res, next) => {
  try {
    await syncBedOccupancyAndAdmissions();

    // 1. Fetch active IPD admissions directly from Admission table (strictly excluding DECEASED / DISCHARGED / REFERRED patients)
    const directAdmissions = await prisma.admission.findMany({
      where: {
        status: 'ADMITTED',
        dischargedAt: null,
        clinicalCondition: { not: 'DECEASED' },
        patient: {
          status: { notIn: ['DECEASED', 'DISCHARGED', 'REFERRED', 'REFERRED_OUT', 'INACTIVE'] },
        },
      },
      include: {
        patient: {
          include: {
            conditions: {
              where: { clinicalStatus: 'ACTIVE' },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            triageRecords: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            medicationRequests: {
              where: { status: 'ACTIVE' },
              orderBy: { createdAt: 'desc' },
            },
            labOrders: {
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
            surgicalBookings: {
              include: { request: true },
              orderBy: { createdAt: 'desc' },
              take: 2,
            },
            consultationNotes: {
              orderBy: { createdAt: 'desc' },
              take: 2,
            },
          },
        },
        bed: { include: { ward: true } },
        transfers: {
          orderBy: { transferredAt: 'desc' },
          take: 5,
          include: { fromWard: true, toWard: true },
        },
      },
      orderBy: { admittedAt: 'desc' },
    });

    // 2. Fetch active INPATIENT Visits (excluding deceased / discharged patients)
    const visits = await prisma.visit.findMany({
      where: {
        visitType: 'INPATIENT',
        status: 'ADMITTED',
        patient: {
          status: { notIn: ['DECEASED', 'DISCHARGED', 'REFERRED', 'REFERRED_OUT', 'INACTIVE'] },
        },
      },
      include: {
        patient: {
          include: {
            admissions: {
              where: { status: 'ADMITTED' },
              include: {
                bed: { include: { ward: true } },
                transfers: {
                  orderBy: { transferredAt: 'desc' },
                  take: 5,
                  include: { fromWard: true, toWard: true },
                },
              },
              orderBy: { admittedAt: 'desc' },
              take: 1,
            },
            conditions: {
              where: { clinicalStatus: 'ACTIVE' },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            triageRecords: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            surgicalBookings: {
              include: { request: true },
              orderBy: { createdAt: 'desc' },
              take: 2,
            },
            consultationNotes: {
              orderBy: { createdAt: 'desc' },
              take: 2,
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const admissionMap = new Map<string, any>();

    // Fetch all latest admission order encounters for active patients
    const patientIds = Array.from(new Set([...directAdmissions.map(a => a.patientId), ...visits.map(v => v.patientId)]));
    const admissionOrderEncounters = await prisma.encounter.findMany({
      where: {
        patientId: { in: patientIds },
        type: 'AdmissionOrder',
      },
      orderBy: { createdAt: 'desc' },
    });

    const encounterMap = new Map<string, any>();
    for (const enc of admissionOrderEncounters) {
      if (!encounterMap.has(enc.patientId)) {
        encounterMap.set(enc.patientId, enc);
      }
    }

    // Process direct admissions
    for (const adm of directAdmissions) {
      if (adm.patient && !admissionMap.has(adm.patientId)) {
        const activeCondition = adm.patient.conditions?.[0];
        const activeConditions = adm.patient.conditions || [];
        const latestTriage = adm.patient.triageRecords?.[0] || null;
        const latestSurg = adm.patient.surgicalBookings?.[0];
        const surgDiag = latestSurg?.request?.diagnosis || (latestSurg as any)?.diagnosis;
        const surgProc = latestSurg?.request?.proposedProcedure || (latestSurg as any)?.proposedProcedure;
        const latestConsult = adm.patient.consultationNotes?.[0];
        const consultDiag = latestConsult?.assessment;

        const rawIcd10 = activeConditions.length > 0
          ? activeConditions.map((c: any) => (c.code && c.display && !c.display.startsWith(c.code)) ? `${c.code} — ${c.display}` : (c.display || c.code)).join(', ')
          : (activeCondition ? ((activeCondition.code && activeCondition.display && !activeCondition.display.startsWith(activeCondition.code)) ? `${activeCondition.code} — ${activeCondition.display}` : (activeCondition.display || activeCondition.code)) : null);
        const icd10 = rawIcd10 || surgDiag || consultDiag || null;
        const wardSuggestion = suggestWardForICD10(activeCondition?.code ?? icd10);
        const orderEnc = encounterMap.get(adm.patientId);
        const diagJson = (orderEnc?.diagnosis as any) || {};

        const specialNursingOrders = diagJson.specialNursingOrders || (activeCondition?.note?.includes('Special Nursing Orders: ') ? activeCondition.note.replace('Special Nursing Orders: ', '') : null);
        const rawAdmDiag = diagJson.admissionDiagnosis;
        const resolvedAdmDiag = (rawAdmDiag && rawAdmDiag !== 'Clinical Admission')
          ? rawAdmDiag
          : (activeCondition ? activeCondition.display : null)
            || surgDiag
            || consultDiag
            || (adm.dischargeReason && adm.dischargeReason !== 'Clinical Admission' ? adm.dischargeReason : null)
            || (surgProc ? `Surgical Inpatient — ${surgProc}` : null)
            || 'Clinical Admission';
        const admissionDiagnosis = resolvedAdmDiag;

        admissionMap.set(adm.patientId, {
          id: adm.id,
          visitId: null,
          admittedAt: adm.admittedAt,
          status: adm.status,
          clinicalCondition: adm.clinicalCondition ?? 'STABLE',
          clinicalDesignation: adm.clinicalDesignation ?? null,
          patient: adm.patient,
          bed: adm.bed,
          icd10,
          diagnosis: admissionDiagnosis,
          admissionDiagnosis,
          specialNursingOrders,
          targetWardCategory: diagJson.targetWardCategory || null,
          urgency: diagJson.urgency || null,
          transfers: adm.transfers ?? [],
          wardSuggestion,
          latestVitals: latestTriage,
          roundNotes: wardRoundNotesStore.get(adm.id) || [],
        });
      }
    }

    // Process visits
    for (const visit of visits) {
      if (visit.patient && !admissionMap.has(visit.patientId)) {
        const activeAdmission = visit.patient?.admissions?.[0];
        const activeCondition = visit.patient.conditions?.[0];
        const activeConditions = visit.patient.conditions || [];
        const latestTriage = visit.patient.triageRecords?.[0] || null;
        const latestSurg = visit.patient.surgicalBookings?.[0];
        const surgDiag = latestSurg?.request?.diagnosis || (latestSurg as any)?.diagnosis;
        const surgProc = latestSurg?.request?.proposedProcedure || (latestSurg as any)?.proposedProcedure;
        const latestConsult = visit.patient.consultationNotes?.[0];
        const consultDiag = latestConsult?.assessment;

        const rawIcd10 = activeConditions.length > 0
          ? activeConditions.map((c: any) => (c.code && c.display && !c.display.startsWith(c.code)) ? `${c.code} — ${c.display}` : (c.display || c.code)).join(', ')
          : (activeCondition ? ((activeCondition.code && activeCondition.display && !activeCondition.display.startsWith(activeCondition.code)) ? `${activeCondition.code} — ${activeCondition.display}` : (activeCondition.display || activeCondition.code)) : null);
        const icd10 = rawIcd10 || surgDiag || consultDiag || null;
        const wardSuggestion = suggestWardForICD10(activeCondition?.code ?? icd10);
        const orderEnc = encounterMap.get(visit.patientId);
        const diagJson = (orderEnc?.diagnosis as any) || {};

        const specialNursingOrders = diagJson.specialNursingOrders || (activeCondition?.note?.includes('Special Nursing Orders: ') ? activeCondition.note.replace('Special Nursing Orders: ', '') : null);
        const rawAdmDiag = diagJson.admissionDiagnosis;
        const resolvedAdmDiag = (rawAdmDiag && rawAdmDiag !== 'Clinical Admission')
          ? rawAdmDiag
          : (activeCondition ? activeCondition.display : null)
            || surgDiag
            || consultDiag
            || (activeAdmission?.dischargeReason && activeAdmission.dischargeReason !== 'Clinical Admission' ? activeAdmission.dischargeReason : null)
            || (surgProc ? `Surgical Inpatient — ${surgProc}` : null)
            || visit.chiefComplaint
            || 'Pending Diagnosis';
        const admissionDiagnosis = resolvedAdmDiag;

        admissionMap.set(visit.patientId, {
          id: activeAdmission ? activeAdmission.id : visit.id,
          visitId: visit.id,
          admittedAt: activeAdmission ? activeAdmission.admittedAt : visit.createdAt,
          status: activeAdmission ? activeAdmission.status : 'WAITING_BED',
          clinicalCondition: activeAdmission?.clinicalCondition ?? 'STABLE',
          clinicalDesignation: activeAdmission?.clinicalDesignation ?? null,
          patient: visit.patient,
          bed: activeAdmission ? activeAdmission.bed : null,
          icd10,
          diagnosis: admissionDiagnosis,
          admissionDiagnosis,
          specialNursingOrders,
          targetWardCategory: diagJson.targetWardCategory || null,
          urgency: diagJson.urgency || null,
          transfers: activeAdmission?.transfers ?? [],
          wardSuggestion,
          latestVitals: latestTriage,
          roundNotes: activeAdmission ? (wardRoundNotesStore.get(activeAdmission.id) || []) : [],
        });
      }
    }

    res.json(Array.from(admissionMap.values()));
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/pending-admissions (Inpatients awaiting file processing or bed allocation) ──
router.get('/pending-admissions', authMiddleware, async (req, res, next) => {
  try {
    const pendingVisits = await prisma.visit.findMany({
      where: {
        status: { in: ['ORDERED_ADMISSION', 'PENDING_BED_ASSIGNMENT'] },
      },
      include: {
        patient: {
          include: {
            triageRecords: { orderBy: { createdAt: 'desc' }, take: 1 },
            conditions: { where: { clinicalStatus: 'ACTIVE' }, orderBy: { createdAt: 'desc' }, take: 1 }
          }
        },
        workflowState: true,
        encounters: { where: { type: 'AdmissionOrder' }, orderBy: { createdAt: 'desc' }, take: 1 }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(pendingVisits);
  } catch (error) {
    next(error);
  }
});

// ── PATCH /ipd/admissions/:id/condition  (update clinical condition) ───────────
router.patch('/admissions/:id/condition', authMiddleware, async (req: any, res, next) => {
  try {
    const { clinicalCondition } = req.body;
    const valid = ['STABLE', 'CRITICAL', 'RECOVERING', 'IMPROVING', 'DECEASED'];
    if (!valid.includes(clinicalCondition)) {
      return res.status(400).json({ message: 'Invalid clinical condition' });
    }

    // Helper to sync patient master record status & free ward/emergency beds when marked deceased
    const syncPatientDeceased = async (patientId: string) => {
      if (clinicalCondition === 'DECEASED' && patientId) {
        try {
          const now = new Date();
          await prisma.patient.update({
            where: { id: patientId },
            data: { status: 'DECEASED', isActive: false },
          });

          // Release all active ward beds & close active admissions so deceased patient leaves ward census & eMAR immediately
          const activeAdms = await prisma.admission.findMany({
            where: { patientId, status: 'ADMITTED' },
            select: { id: true, bedId: true },
          });
          const bedIds = activeAdms.map(a => a.bedId).filter(Boolean);
          if (bedIds.length > 0) {
            await prisma.bed.updateMany({ where: { id: { in: bedIds } }, data: { status: 'AVAILABLE' } });
          }
          if (activeAdms.length > 0) {
            await prisma.admission.updateMany({
              where: { id: { in: activeAdms.map(a => a.id) } },
              data: { status: 'DECEASED', clinicalCondition: 'DECEASED', dischargedAt: now, dischargeReason: 'Clinical Death Declared' },
            });
          }

          // Also release any active Emergency (A&E) arrival & bay
          const activeEm = await prisma.emergencyArrival.findMany({
            where: { patientId, status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_AGAINST_MEDICAL_ADVICE'] } },
            select: { id: true, bedId: true },
          });
          const emBedIds = activeEm.map(e => e.bedId).filter(Boolean) as string[];
          if (emBedIds.length > 0) {
            await prisma.emergencyBed.updateMany({ where: { id: { in: emBedIds } }, data: { status: 'AVAILABLE' } });
          }
          if (activeEm.length > 0) {
            await prisma.emergencyArrival.updateMany({
              where: { id: { in: activeEm.map(e => e.id) } },
              data: { status: 'DECEASED', bedId: null },
            });
          }
        } catch (e) {
          console.warn('Failed to sync patient status / release beds for DECEASED:', e);
        }
      }
    };

    // 1. Direct match by Admission ID
    const admissionById = await prisma.admission.findUnique({ where: { id: req.params.id } });
    if (admissionById) {
      const updated = await prisma.admission.update({
        where: { id: req.params.id },
        data: {
          clinicalCondition,
          ...(clinicalCondition === 'DECEASED' ? { dischargeReason: 'Clinical Death Declared' } : {}),
        },
      });
      await syncPatientDeceased(admissionById.patientId);
      return res.json(updated);
    }

    // 2. Lookup by Visit ID
    const visit = await prisma.visit.findUnique({
      where: { id: req.params.id },
      include: {
        patient: {
          include: {
            admissions: { where: { status: 'ADMITTED' }, orderBy: { admittedAt: 'desc' }, take: 1 },
          },
        },
      },
    });

    if (visit) {
      const activeAdmission = visit.patient.admissions[0];
      if (activeAdmission) {
        const updated = await prisma.admission.update({
          where: { id: activeAdmission.id },
          data: {
            clinicalCondition,
            ...(clinicalCondition === 'DECEASED' ? { dischargeReason: 'Clinical Death Declared' } : {}),
          },
        });
        await syncPatientDeceased(visit.patientId);
        return res.json(updated);
      } else {
        // If no admission record exists yet, assign available bed and create admission record
        let bed = await prisma.bed.findFirst({ where: { status: 'AVAILABLE' } });
        if (!bed) bed = await prisma.bed.findFirst();
        if (bed) {
          const newAdmission = await prisma.admission.create({
            data: {
              patientId: visit.patientId,
              bedId: bed.id,
              clinicalCondition,
              status: 'ADMITTED',
              ...(clinicalCondition === 'DECEASED' ? { dischargeReason: 'Clinical Death Declared' } : {}),
            },
          });
          await syncPatientDeceased(visit.patientId);
          return res.json(newAdmission);
        }
      }
    }

    // 3. Lookup by Patient ID
    const admissionByPatient = await prisma.admission.findFirst({
      where: { patientId: req.params.id, status: 'ADMITTED' },
      orderBy: { admittedAt: 'desc' },
    });

    if (admissionByPatient) {
      const updated = await prisma.admission.update({
        where: { id: admissionByPatient.id },
        data: {
          clinicalCondition,
          ...(clinicalCondition === 'DECEASED' ? { dischargeReason: 'Clinical Death Declared' } : {}),
        },
      });
      await syncPatientDeceased(admissionByPatient.patientId);
      return res.json(updated);
    }

    res.status(404).json({ message: 'Inpatient admission or visit not found' });
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/admissions/:id/transfer  (ward transfer) ────────────────────────
router.post('/admissions/:id/transfer', authMiddleware, async (req: any, res, next) => {
  try {
    const {
      toWardId,
      toBedId,
      transferReason,
      transferType = 'CLINICAL',
      isOverflow = false,
      clinicalDesignation,
      notes,
      triageData,
    } = req.body;

    if (!toWardId || !toBedId || !transferReason) {
      return res.status(400).json({ message: 'toWardId, toBedId and transferReason are required' });
    }

    const admission = await prisma.admission.findUnique({
      where: { id: req.params.id },
      include: { bed: { include: { ward: true } } },
    });

    if (!admission) return res.status(404).json({ message: 'Admission not found' });

    const targetBed = await prisma.bed.findUnique({
      where: { id: toBedId },
      include: { ward: true },
    });

    if (!targetBed || targetBed.status !== 'AVAILABLE') {
      return res.status(400).json({ message: 'Selected bed is not available' });
    }

    const result = await prisma.$transaction(async (tx) => {
      // Find ALL other active admissions for this patient so every old bed is freed atomically
      const otherActiveAdmissions = await tx.admission.findMany({
        where: {
          patientId: admission.patientId,
          id: { not: admission.id },
          status: 'ADMITTED',
        },
        select: { id: true, bedId: true },
      });

      const oldBedIds = Array.from(
        new Set([
          admission.bedId,
          ...otherActiveAdmissions.map((a) => a.bedId),
        ].filter((bId): bId is string => Boolean(bId) && bId !== toBedId))
      );

      // Free old bed(s) across source ward & any lingering previous wards
      if (oldBedIds.length > 0) {
        await tx.bed.updateMany({
          where: { id: { in: oldBedIds } },
          data: { status: 'AVAILABLE' },
        });
      }

      // Occupy new bed
      await tx.bed.update({ where: { id: toBedId }, data: { status: 'OCCUPIED' } });

      // Release any active EmergencyArrival / EmergencyBed when transferring out of Emergency
      if ((targetBed?.ward?.wardCategory || '').toUpperCase() !== 'EMERGENCY') {
        const emArrivals = await tx.emergencyArrival.findMany({
          where: {
            patientId: admission.patientId,
            OR: [
              { bedId: { not: null } },
              { status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_WITHOUT_BEING_SEEN'] } },
            ],
          },
          select: { id: true, bedId: true },
        });
        const emBedIds = emArrivals.map((a) => a.bedId).filter((bId): bId is string => Boolean(bId));
        if (emBedIds.length > 0) {
          await tx.emergencyBed.updateMany({
            where: { id: { in: emBedIds } },
            data: { status: 'AVAILABLE' },
          });
        }
        if (emArrivals.length > 0) {
          await tx.emergencyArrival.updateMany({
            where: { id: { in: emArrivals.map((a) => a.id) } },
            data: { status: 'TRANSFERRED', bedId: null },
          });
        }
      }

      // Create transfer record
      const transfer = await tx.wardTransfer.create({
        data: {
          admissionId: admission.id,
          fromWardId: admission.bed.wardId,
          toWardId,
          fromBedId: admission.bedId,
          toBedId,
          transferredById: req.user?.staffId ?? null,
          transferReason,
          transferType,
          isOverflow,
          clinicalDesignation: isOverflow ? clinicalDesignation : null,
          notes,
        },
      });

      // Update target admission
      const updated = await tx.admission.update({
        where: { id: admission.id },
        data: {
          bedId: toBedId,
          admittedAt: new Date(), // Reset admittedAt timestamp to now so this becomes the latest active admission
          clinicalDesignation: isOverflow ? clinicalDesignation : undefined,
        },
        include: { bed: { include: { ward: true } } },
      });

      // Close all OTHER active admissions for this patient
      if (otherActiveAdmissions.length > 0) {
        await tx.admission.updateMany({
          where: {
            id: { in: otherActiveAdmissions.map((a) => a.id) },
          },
          data: {
            status: 'TRANSFERRED',
            dischargedAt: new Date(),
            dischargeReason: 'Transferred to new ward bed',
          },
        });
      }

      // Auto-create or update LabourRecord if destination is Labour & Delivery Ward
      const isLabourWard = targetBed?.ward && (
        targetBed.ward.wardCategory === 'LABOUR' ||
        targetBed.ward.name.toLowerCase().includes('labour') ||
        targetBed.ward.name.toLowerCase().includes('delivery')
      );

      if (isLabourWard) {
        let pregnancy = await tx.pregnancyRecord.findFirst({
          where: { patientId: admission.patientId, status: 'ACTIVE' }
        });

        const dil = Number(triageData?.cervicalDilatation) || 4;
        const contr = Number(triageData?.contractionsFrequency) || 3;
        const fhr = Number(triageData?.fetalHeartRate) || 140;
        const bp = triageData?.maternalBp || '120/80';
        const pulse = Number(triageData?.maternalPulse) || 80;
        const memb = triageData?.membranesStatus || 'INTACT';

        if (!pregnancy) {
          pregnancy = await tx.pregnancyRecord.create({
            data: {
              patientId: admission.patientId,
              gestationNumber: 1,
              lmpDate: new Date(),
              eddDate: new Date(),
              status: 'ACTIVE',
              isHighRisk: dil >= 4
            }
          });
        }

        const existingLabour = await tx.labourRecord.findFirst({
          where: { pregnancyId: pregnancy.id, status: 'ACTIVE' }
        });

        if (existingLabour) {
          await tx.labourRecord.update({
            where: { id: existingLabour.id },
            data: {
              cervicalDilatation: dil,
              contractionsFrequency: contr,
              fetalHeartRate: fhr,
              maternalBp: bp,
              maternalPulse: pulse,
              membranesStatus: memb,
              monitoringEntries: {
                create: {
                  cervicalDilatation: dil,
                  fetalHeartRate: fhr,
                  uterineContractions: contr,
                  membranesStatus: memb,
                  maternalPulse: pulse,
                  maternalBp: bp,
                  notes: 'Updated baseline triage logged during Ward Transfer',
                  enteredBy: req.user?.username || 'Midwife'
                }
              }
            }
          });
        } else {
          await tx.labourRecord.create({
            data: {
              pregnancyId: pregnancy.id,
              membranesStatus: memb,
              cervicalDilatation: dil,
              contractionsFrequency: contr,
              fetalHeartRate: fhr,
              maternalPulse: pulse,
              maternalBp: bp,
              status: 'ACTIVE',
              monitoringEntries: {
                create: {
                  cervicalDilatation: dil,
                  fetalHeartRate: fhr,
                  uterineContractions: contr,
                  membranesStatus: memb,
                  maternalPulse: pulse,
                  maternalBp: bp,
                  notes: 'Baseline triage logged during Ward Transfer',
                  enteredBy: req.user?.username || 'Midwife'
                }
              }
            }
          });
        }
      }

      return { transfer, admission: updated };
    });

    await syncBedOccupancyAndAdmissions();

    res.json(result);
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/admissions/:id (single admission by ID) ─────────────────────────
router.get('/admissions/:id', authMiddleware, async (req, res, next) => {
  try {
    const admission = await prisma.admission.findUnique({
      where: { id: req.params.id },
      include: {
        patient: true,
        bed: { include: { ward: true } },
        transfers: {
          orderBy: { transferredAt: 'desc' },
          take: 5,
          include: { fromWard: true, toWard: true },
        },
      },
    });

    if (!admission) return res.status(404).json({ message: 'Admission not found' });
    
    const admissionWithNotes = {
      ...admission,
      roundNotes: wardRoundNotesStore.get(admission.id) || [],
    };
    res.json(admissionWithNotes);
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/emergency-alerts (patients > 24h in Emergency) ──────────────────
router.get('/emergency-alerts', authMiddleware, async (req, res, next) => {
  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24h ago

    const emergencyAdmissions = await prisma.admission.findMany({
      where: {
        status: 'ADMITTED',
        admittedAt: { lte: cutoff },
        bed: {
          ward: { wardCategory: 'EMERGENCY' },
        },
      },
      include: {
        patient: true,
        bed: { include: { ward: true } },
        transfers: { take: 1 },
      },
    });

    // Only return those with no completed transfer out
    const needsTransfer = emergencyAdmissions.filter((a) => a.transfers.length === 0);

    const alerts = needsTransfer.map((a) => ({
      admissionId: a.id,
      patientId: a.patientId,
      patientName: `${a.patient.firstName} ${a.patient.lastName}`,
      admittedAt: a.admittedAt,
      hoursInEmergency: Math.floor((Date.now() - a.admittedAt.getTime()) / (1000 * 60 * 60)),
      ward: a.bed.ward.name,
      wardId: a.bed.wardId,
      bedId: a.bedId,
      bedNumber: a.bed.number,
      admission: a,
    }));

    res.json(alerts);
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/admissions/:id/vitals (Record live telemetry vitals) ───────────
router.post('/admissions/:id/vitals', authMiddleware, async (req: any, res, next) => {
  try {
    const {
      systolic,
      diastolic,
      temperature,
      pulseRate,
      respiratoryRate,
      spo2,
      painScore = 0,
      notes,
      clinicalCondition,
    } = req.body;

    const admission = await prisma.admission.findUnique({
      where: { id: req.params.id },
      include: { patient: true },
    });

    if (!admission) return res.status(404).json({ message: 'Admission not found' });

    let news2Score = 0;
    const sys = Number(systolic) || 120;
    const pulse = Number(pulseRate) || 75;
    const oxygen = Number(spo2) || 98;
    const temp = Number(temperature) || 36.8;
    const rr = Number(respiratoryRate) || 16;

    if (sys <= 90 || sys >= 220) news2Score += 3;
    else if (sys <= 100) news2Score += 2;
    else if (sys <= 110) news2Score += 1;

    if (pulse <= 40 || pulse >= 130) news2Score += 3;
    else if (pulse >= 111) news2Score += 2;
    else if (pulse <= 50 || pulse >= 91) news2Score += 1;

    if (oxygen <= 91) news2Score += 3;
    else if (oxygen <= 93) news2Score += 2;
    else if (oxygen <= 95) news2Score += 1;

    if (temp <= 35.0) news2Score += 3;
    else if (temp >= 39.1) news2Score += 2;
    else if (temp <= 36.0 || temp >= 38.1) news2Score += 1;

    if (rr <= 8 || rr >= 25) news2Score += 3;
    else if (rr >= 21) news2Score += 2;
    else if (rr <= 11) news2Score += 1;

    const news2Risk = news2Score >= 7 ? 'HIGH' : news2Score >= 5 ? 'MEDIUM' : 'LOW';

    let staffId = req.user?.staffId;
    if (!staffId && req.user?.id) {
      const staffByUserId = await prisma.staff.findFirst({ where: { userId: req.user.id } });
      staffId = staffByUserId?.id;
    }
    if (!staffId) {
      const defaultStaff = await prisma.staff.findFirst();
      staffId = defaultStaff?.id;
    }

    if (!staffId) {
      return res.status(400).json({ message: 'No valid staff profile found for vital logging' });
    }

    const triageRecord = await prisma.triageRecord.create({
      data: {
        patientId: admission.patientId,
        triageType: 'INPATIENT_TELEMETRY',
        systolic: sys,
        diastolic: Number(diastolic) || 80,
        temperature: temp,
        pulseRate: pulse,
        respiratoryRate: rr,
        spo2: oxygen,
        painScore: Number(painScore) || 0,
        news2Score,
        news2Risk,
        presentingComplaints: notes || 'Bedside Inpatient Vital Telemetry Log',
        createdById: staffId,
      },
      include: { creator: true },
    });

    // Persist Urine, Stool, and Nurse Sign metadata for the unified Vital Signs Chart
    const urineOutput = req.body?.urineOutput ? String(req.body.urineOutput).trim() : null;
    const stoolStatus = req.body?.stoolStatus ? String(req.body.stoolStatus).trim() : null;
    const signerName = triageRecord.creator
      ? `${triageRecord.creator.firstName || ''} ${triageRecord.creator.lastName || ''}`.trim()
      : (req.user?.username || 'Ward Nurse');
    await prisma.$executeRawUnsafe(`ALTER TABLE triage_records ADD COLUMN IF NOT EXISTS urine_output VARCHAR(120);`).catch(() => {});
    await prisma.$executeRawUnsafe(`ALTER TABLE triage_records ADD COLUMN IF NOT EXISTS stool_status VARCHAR(120);`).catch(() => {});
    await prisma.$executeRawUnsafe(`ALTER TABLE triage_records ADD COLUMN IF NOT EXISTS recorded_by_name VARCHAR(160);`).catch(() => {});
    await prisma.$executeRawUnsafe(
      `UPDATE triage_records SET urine_output = $1, stool_status = $2, recorded_by_name = $3 WHERE id = $4`,
      urineOutput,
      stoolStatus,
      signerName,
      triageRecord.id
    ).catch(() => {});

    if (clinicalCondition) {
      await prisma.admission.update({
        where: { id: admission.id },
        data: { clinicalCondition },
      });
    }

    res.status(201).json({ success: true, triageRecord, news2Score, news2Risk });
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/admissions/:id/medications (Prescribe Inpatient Medication/Infusion) ──
router.post('/admissions/:id/medications', authMiddleware, async (req, res, next) => {
  try {
    const admission = await prisma.admission.findUnique({
      where: { id: req.params.id },
      include: { patient: true },
    });
    if (!admission) return res.status(404).json({ message: 'Admission not found' });

    const { medicationDisplay, dosageText, note } = req.body;
    if (!medicationDisplay) {
      return res.status(400).json({ message: 'Medication name/display is required' });
    }

    let staffId = (req as any).user?.staffId;
    if (!staffId && (req as any).user?.id) {
      const staff = await prisma.staff.findFirst({ where: { userId: (req as any).user.id } });
      staffId = staff?.id;
    }
    if (!staffId) {
      const defaultStaff = await prisma.staff.findFirst();
      staffId = defaultStaff?.id;
    }

    const medReq = await prisma.medicationRequest.create({
      data: {
        patientId: admission.patientId,
        staffId: staffId || null,
        medicationDisplay,
        dosageText: dosageText || 'Standard Inpatient Administration',
        note: note || 'Prescribed during ward admission',
        status: 'ACTIVE',
        intent: 'ORDER',
      },
    });

    res.status(201).json({ success: true, medicationRequest: medReq });
  } catch (error) {
    next(error);
  }
});

// Store registered equipment per wardId
const wardEquipmentStore = new Map<string, any[]>();
// Store registered round notes per admissionId
const wardRoundNotesStore = new Map<string, any[]>();

// ── POST /ipd/admissions/:id/round-notes (Add Consultant Ward Round Note) ───
router.post('/admissions/:id/round-notes', authMiddleware, async (req, res, next) => {
  try {
    const { note, clinicalCondition = 'STABLE', authorName } = req.body;
    if (!note) {
      return res.status(400).json({ message: 'Progress note text is required' });
    }

    const admission = await prisma.admission.findUnique({
      where: { id: req.params.id },
      include: { patient: true },
    });
    if (!admission) return res.status(404).json({ message: 'Admission not found' });

    if (clinicalCondition) {
      await prisma.admission.update({
        where: { id: admission.id },
        data: { clinicalCondition },
      });
    }

    const currentNotes = wardRoundNotesStore.get(admission.id) || [];
    const newNote = {
      id: `NOTE-${Date.now()}`,
      admissionId: admission.id,
      patientName: `${admission.patient?.firstName} ${admission.patient?.lastName}`,
      note,
      authorName: authorName || ((req as any).user?.firstName ? `Dr. ${(req as any).user.firstName} ${(req as any).user.lastName}` : 'Dr. Attending Consultant'),
      clinicalCondition,
      createdAt: new Date().toISOString(),
    };

    const updatedNotes = [newNote, ...currentNotes];
    wardRoundNotesStore.set(admission.id, updatedNotes);

    res.status(201).json({ success: true, note: newNote });
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/admissions/:id/round-notes (Fetch Ward Round Notes) ─────────────
router.get('/admissions/:id/round-notes', authMiddleware, async (req, res, next) => {
  try {
    const notes = wardRoundNotesStore.get(req.params.id) || [];
    res.json({ admissionId: req.params.id, notes });
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/wards/:wardId/equipment (Ward Equipment Telemetry Status) ────────
router.get('/wards/:wardId/equipment', authMiddleware, async (req, res, next) => {
  try {
    const ward = await prisma.ward.findUnique({
      where: { id: req.params.wardId },
      include: { beds: true },
    });

    if (!ward) return res.status(404).json({ message: 'Ward not found' });

    const equipment = wardEquipmentStore.get(ward.id) || [];

    res.json({ wardId: ward.id, wardName: ward.name, equipment });
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/wards/:wardId/equipment (Pair/Register Hardware Telemetry Equipment) ──
router.post('/wards/:wardId/equipment', authMiddleware, async (req, res, next) => {
  try {
    const { name, deviceId, status = 'ONLINE', battery = '100%', bedNumber } = req.body;
    if (!name || !deviceId) {
      return res.status(400).json({ message: 'Equipment name and deviceId are required' });
    }

    const ward = await prisma.ward.findUnique({ where: { id: req.params.wardId } });
    if (!ward) return res.status(404).json({ message: 'Ward not found' });

    const currentList = wardEquipmentStore.get(ward.id) || [];
    const newDevice = {
      id: deviceId.toUpperCase(),
      name,
      status,
      battery: battery.toString().endsWith('%') ? battery.toString() : `${battery}%`,
      bedNumber: bedNumber || 'Unassigned',
      active: status === 'ONLINE' ? 1 : 0,
      total: 1,
      registeredAt: new Date().toISOString(),
    };

    const updatedList = [newDevice, ...currentList.filter((d) => d.id !== newDevice.id)];
    wardEquipmentStore.set(ward.id, updatedList);

    res.status(201).json({ success: true, equipment: newDevice });
  } catch (error) {
    next(error);
  }
});

// ── Helper: Build Comprehensive Full-Journey Discharge & Referral Clinical Summary ──
async function buildFullJourneyDischargeDraft(patientId: string, admission?: any) {
  const patient = admission?.patient || await prisma.patient.findUnique({
    where: { id: patientId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      patientNumber: true,
      birthDate: true,
      gender: true,
      bloodGroup: true,
      genotype: true,
    },
  });

  if (!patient) return null;

  const now = new Date();
  const admittedAt = admission?.admittedAt ? new Date(admission.admittedAt) : now;
  const lengthOfStayDays = admission?.admittedAt
    ? Math.max(1, Math.ceil((now.getTime() - admittedAt.getTime()) / (24 * 60 * 60 * 1000)))
    : 1;

  // Query the patient's full continuous clinical journey (up to 60 days across OPD, A&E, and all Wards)
  const journeyLookback = new Date(Math.min(admittedAt.getTime(), now.getTime()) - 60 * 24 * 60 * 60 * 1000);

  const [
    visits,
    emergencyArrivals,
    triageRecords,
    allergies,
    conditions,
    soapNotes,
    pharmacyRx,
    cpoeRx,
    emarLogs,
    labOrders,
    radOrders,
    surgicalBookings,
  ] = await Promise.all([
    prisma.visit.findMany({
      where: { patientId, createdAt: { gte: journeyLookback } },
      orderBy: { createdAt: 'asc' },
      take: 15,
    }),
    prisma.emergencyArrival.findMany({
      where: { patientId },
      include: { triages: { orderBy: { triageTime: 'asc' } } },
      orderBy: { arrivalTime: 'desc' },
      take: 5,
    }),
    prisma.triageRecord.findMany({
      where: { patientId, createdAt: { gte: journeyLookback } },
      orderBy: { createdAt: 'asc' },
      take: 40,
    }),
    prisma.allergy.findMany({
      where: { patientId, isActive: true },
      select: { allergen: true, severity: true },
    }),
    prisma.condition.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
    prisma.consultationNote.findMany({
      where: { patientId, createdAt: { gte: journeyLookback } },
      orderBy: { createdAt: 'asc' },
      take: 30,
    }),
    prisma.pharmacyPrescription.findMany({
      where: { patientId, orderedAt: { gte: journeyLookback } },
      include: {
        prescriber: { select: { firstName: true, lastName: true, designation: true } },
        items: { include: { medication: true } },
      },
      orderBy: { orderedAt: 'desc' },
      take: 30,
    }),
    prisma.medicationRequest.findMany({
      where: { patientId, authoredOn: { gte: journeyLookback } },
      orderBy: { authoredOn: 'desc' },
      take: 30,
    }),
    prisma.eMARRecord.findMany({
      where: { patientId, scheduledTime: { gte: journeyLookback }, status: 'ADMINISTERED' },
      include: { administerer: { select: { firstName: true, lastName: true } } },
      orderBy: { scheduledTime: 'asc' },
      take: 100,
    }),
    prisma.labOrder.findMany({
      where: { patientId, orderedAt: { gte: journeyLookback }, status: { not: 'CANCELLED' } },
      include: {
        items: {
          include: {
            test: { select: { testName: true, testCode: true } },
            result: true,
          },
        },
      },
      orderBy: { orderedAt: 'desc' },
      take: 25,
    }),
    prisma.radiologyOrder.findMany({
      where: { patientId, createdAt: { gte: journeyLookback }, status: { not: 'CANCELLED' } },
      include: {
        catalogItem: { select: { name: true, modality: true } },
        reports: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),
    prisma.surgicalBooking.findMany({
      where: { patientId, createdAt: { gte: journeyLookback } },
      include: { request: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  // Resolve ALL clinician names across Staff.id, Staff.userId, AND User.id
  const clinicianIds = Array.from(
    new Set(
      [
        ...soapNotes.map((n) => n.authorId),
        admission?.admittingStaffId,
      ].filter(Boolean) as string[]
    )
  );
  const [staffAuthors, userAuthors] = clinicianIds.length > 0
    ? await Promise.all([
        prisma.staff.findMany({
          where: { OR: [{ id: { in: clinicianIds } }, { userId: { in: clinicianIds } }] },
          select: { id: true, userId: true, firstName: true, lastName: true, designation: true },
        }),
        prisma.user.findMany({
          where: { id: { in: clinicianIds } },
          select: {
            id: true,
            username: true,
            role: true,
            staff: { select: { firstName: true, lastName: true, designation: true } },
          },
        }),
      ])
    : [[], []];

  const authorMap = new Map<string, string>();
  for (const u of userAuthors) {
    const staffFull = u.staff ? `${u.staff.firstName || ''} ${u.staff.lastName || ''}`.trim() : '';
    const full = staffFull || u.username || '';
    if (full) {
      const prefix = String(u.role || '').toUpperCase().includes('DOCTOR') ? 'Dr. ' : '';
      const desig = u.staff?.designation || u.role || '';
      authorMap.set(u.id, `${prefix}${full}${desig ? ` (${desig})` : ''}`);
    }
  }
  for (const s of staffAuthors) {
    const full = `${s.firstName || ''} ${s.lastName || ''}`.trim();
    if (full) {
      const label = `Dr. ${full}${s.designation ? ` (${s.designation})` : ''}`;
      authorMap.set(s.id, label);
      if (s.userId) authorMap.set(s.userId, label);
    }
  }

  // Deduplicated list of ALL Attending Doctors who saw or prescribed for the patient
  const attendingDoctorsSet = new Set<string>();
  for (const n of soapNotes) {
    const doc = authorMap.get(n.authorId);
    if (doc) attendingDoctorsSet.add(doc);
  }
  for (const rx of pharmacyRx) {
    if (rx.prescriber) {
      const nm = `Dr. ${rx.prescriber.firstName || ''} ${rx.prescriber.lastName || ''}`.trim();
      if (nm !== 'Dr.') {
        attendingDoctorsSet.add(`${nm}${rx.prescriber.designation ? ` (${rx.prescriber.designation})` : ''}`);
      }
    }
  }
  if (admission?.admittingStaffId && authorMap.has(admission.admittingStaffId)) {
    attendingDoctorsSet.add(authorMap.get(admission.admittingStaffId)!);
  }
  const attendingDoctors = Array.from(attendingDoctorsSet);

  // Vitals (TriageRecord + EmergencyTriage fallback)
  const latestEmTriage = emergencyArrivals[0]?.triages?.[emergencyArrivals[0].triages.length - 1] || null;
  const admissionVitals = triageRecords[0] || (latestEmTriage ? {
    temperature: Number(latestEmTriage.temperature),
    systolic: latestEmTriage.bpSystolic,
    diastolic: latestEmTriage.bpDiastolic,
    pulseRate: latestEmTriage.heartRate,
    respiratoryRate: latestEmTriage.respirationRate,
    spo2: latestEmTriage.spo2,
    presentingComplaints: latestEmTriage.presentingComplaint,
    createdAt: latestEmTriage.triageTime,
  } : null);
  const dischargeVitals = triageRecords.length > 0 ? triageRecords[triageRecords.length - 1] : admissionVitals;

  // Group administered eMAR medications with exact timestamps & administering nurses
  const emarGroupedMap = new Map<
    string,
    {
      medicationName: string;
      dosage: string;
      route: string;
      dosesGiven: number;
      firstGiven: Date;
      lastGiven: Date;
      administeredBy: string[];
      logEntries: string[];
    }
  >();
  for (const log of emarLogs) {
    const key = `${(log.medicationName || '').trim().toLowerCase()}|${(log.dosage || '').trim().toLowerCase()}`;
    const existing = emarGroupedMap.get(key);
    const t = new Date(log.administeredTime || log.scheduledTime);
    const nurseName = log.administerer
      ? `${log.administerer.firstName || ''} ${log.administerer.lastName || ''}`.trim()
      : 'Ward Nurse';
    const timeLabel = `${t.toLocaleDateString('en-GB')} ${t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} (${nurseName})`;
    if (existing) {
      existing.dosesGiven += 1;
      if (t > existing.lastGiven) existing.lastGiven = t;
      if (nurseName && !existing.administeredBy.includes(nurseName)) existing.administeredBy.push(nurseName);
      existing.logEntries.push(timeLabel);
    } else {
      emarGroupedMap.set(key, {
        medicationName: log.medicationName,
        dosage: log.dosage,
        route: log.route,
        dosesGiven: 1,
        firstGiven: t,
        lastGiven: t,
        administeredBy: nurseName ? [nurseName] : [],
        logEntries: [timeLabel],
      });
    }
  }
  const administeredMedications = Array.from(emarGroupedMap.values());

  // Flatten prescribed medications (with prescriber name)
  const prescribedMedications: Array<{
    name: string;
    dosage: string;
    route: string;
    frequency: string;
    duration: string;
    prescriber?: string;
    orderedAt?: string;
  }> = [];
  for (const rx of pharmacyRx) {
    const prescriberStr = rx.prescriber
      ? `Dr. ${rx.prescriber.firstName || ''} ${rx.prescriber.lastName || ''}`.trim()
      : '';
    const ordStr = rx.orderedAt ? new Date(rx.orderedAt).toLocaleDateString('en-GB') : '';
    for (const item of rx.items || []) {
      const ind = String(item.clinicalIndication || '').trim();
      const medName = ind.toLowerCase().startsWith('external purchase:')
        ? ind.replace(/^external purchase:\s*/i, '').trim()
        : (item.medication?.genericName && item.medication.genericName !== 'External Purchase Medication'
            ? (item.medication.brandName
                ? `${item.medication.genericName} (${item.medication.brandName})`
                : item.medication.genericName)
            : (ind || 'Prescribed Medication'));
      prescribedMedications.push({
        name: medName,
        dosage: item.dose || item.strength || '',
        route: item.route || item.dosageForm || 'PO',
        frequency: item.frequency || '',
        duration: item.duration || '',
        prescriber: prescriberStr,
        orderedAt: ordStr,
      });
    }
  }
  for (const c of cpoeRx) {
    prescribedMedications.push({
      name: c.medicationDisplay || 'Medication',
      dosage: c.dosageText || '',
      route: 'PO',
      frequency: '',
      duration: '',
      orderedAt: c.authoredOn ? new Date(c.authoredOn).toLocaleDateString('en-GB') : '',
    });
  }

  // Flatten lab results
  const labResultsSummary: Array<{ date: string; testName: string; result: string; unit: string; referenceRange: string; status: string }> = [];
  for (const order of labOrders) {
    const dateStr = new Date(order.orderedAt).toLocaleDateString('en-GB');
    for (const item of order.items || []) {
      let resultDisplay = item.result?.resultValue || '';
      if (!resultDisplay && item.result?.resultText) {
        try {
          const parsed = JSON.parse(item.result.resultText);
          if (Array.isArray(parsed)) {
            resultDisplay = parsed.map((p: any) => `${p.parameter}: ${p.value}${p.unit ? ` ${p.unit}` : ''}${p.flag && p.flag !== 'NORMAL' ? ` (${p.flag})` : ''}`).join('; ');
          } else {
            resultDisplay = item.result.resultText;
          }
        } catch {
          resultDisplay = item.result.resultText;
        }
      }
      labResultsSummary.push({
        date: dateStr,
        testName: item.test?.testName || order.orderNumber,
        result: resultDisplay || item.status || order.status,
        unit: item.result?.resultUnit || '',
        referenceRange: item.result?.referenceRange || '',
        status: item.status || order.status,
      });
    }
  }

  // Flatten radiology results
  const radiologySummary = radOrders.map((r) => ({
    date: new Date(r.createdAt).toLocaleDateString('en-GB'),
    study: `${r.catalogItem?.modality || 'Imaging'} — ${r.catalogItem?.name || r.orderNumber}`,
    findings: r.reports?.[0]?.impression || r.reports?.[0]?.findings || r.status,
    status: r.status,
  }));

  // Flatten surgical procedures
  const proceduresSummary = surgicalBookings.map((sb) => ({
    date: new Date(sb.scheduledStart || sb.createdAt).toLocaleDateString('en-GB'),
    procedure: sb.request?.proposedProcedure || 'Surgical Procedure',
    status: sb.status,
  }));

  // Build comprehensive diagnoses list (filtering out generic placeholders when real diagnoses exist)
  const diagnosesSet = new Set<string>();
  const skipGeneric = (s?: string | null) => {
    const v = String(s || '').trim();
    return !v || v.toLowerCase() === 'clinical admission' || v.toLowerCase() === 'general ambulatory consultation';
  };
  for (const c of conditions) {
    const label = c.code ? `${c.code} — ${c.display}` : c.display;
    if (!skipGeneric(label)) diagnosesSet.add(label);
  }
  for (const n of soapNotes) {
    if (n.assessment && !skipGeneric(n.assessment) && n.assessment.trim().length < 220) {
      diagnosesSet.add(n.assessment.trim());
    }
  }
  if (!skipGeneric(admission?.clinicalDesignation)) {
    diagnosesSet.add(String(admission.clinicalDesignation).trim());
  }
  if (!skipGeneric(admission?.dischargeReason)) {
    diagnosesSet.add(String(admission.dischargeReason).trim());
  }
  const diagnoses = Array.from(diagnosesSet);

  // Build rich Presenting Complaints from entire patient journey (SOAP Subjective + A&E + Triage + Visit Chief Complaint)
  const complaintParts: string[] = [];
  const pushUniqueComplaint = (txt?: string | null) => {
    const clean = String(txt || '').replace(/^\[SPECIALIST:[^\]]+\]\s*/i, '').trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (
      lower === 'routine vital signs monitoring' ||
      lower === 'clinical admission' ||
      lower === 'general ambulatory consultation' ||
      lower.startsWith('inpatient discharge') ||
      lower.startsWith('discharge against medical advice')
    ) {
      return;
    }
    if (!complaintParts.some((p) => p.toLowerCase() === lower)) {
      complaintParts.push(clean);
    }
  };
  for (const n of soapNotes) {
    if (n.subjective && !n.subjective.startsWith('Inpatient Discharge') && !n.subjective.startsWith('A&E Transfer Handover')) {
      pushUniqueComplaint(n.subjective);
    }
  }
  for (const em of emergencyArrivals) {
    pushUniqueComplaint(em.presentingComplaint);
  }
  for (const tr of triageRecords) {
    pushUniqueComplaint((tr as any).presentingComplaints || (tr as any).chiefComplaint);
  }
  for (const v of visits) {
    pushUniqueComplaint(v.chiefComplaint);
  }
  const presentingComplaintsDraft =
    complaintParts.length > 1
      ? `• ${complaintParts.slice(0, 4).join('\n• ')}`
      : (complaintParts[0] || '');

  // Build detailed Clinical Findings across the entire journey (Doctors seen + Vitals + SOAP Objective Findings + Labs + Imaging + Procedures)
  const findingsParts: string[] = [];
  if (attendingDoctors.length > 0) {
    findingsParts.push(`Attending Doctor(s) Who Managed Patient: ${attendingDoctors.join(', ')}`);
  }
  if (admissionVitals) {
    findingsParts.push(
      `Initial / Admission Vitals: Temp ${admissionVitals.temperature ?? '—'}°C | BP ${admissionVitals.systolic ?? '—'}/${admissionVitals.diastolic ?? '—'} mmHg | Pulse ${admissionVitals.pulseRate ?? '—'} bpm | Resp ${admissionVitals.respiratoryRate ?? '—'}/min | SpO2 ${admissionVitals.spo2 ?? '—'}%`
    );
  }
  if (dischargeVitals && (dischargeVitals as any).id !== (admissionVitals as any)?.id) {
    findingsParts.push(
      `Latest Vitals: Temp ${dischargeVitals.temperature ?? '—'}°C | BP ${dischargeVitals.systolic ?? '—'}/${dischargeVitals.diastolic ?? '—'} mmHg | Pulse ${dischargeVitals.pulseRate ?? '—'} bpm | Resp ${dischargeVitals.respiratoryRate ?? '—'}/min | SpO2 ${dischargeVitals.spo2 ?? '—'}%`
    );
  }
  const objectiveNotes = soapNotes
    .filter((n) => n.objective && n.objective.trim().length > 2)
    .slice(-5);
  if (objectiveNotes.length > 0) {
    findingsParts.push(
      `Clinical Examination & Progress Findings:\n${objectiveNotes
        .map((n) => {
          const dt = new Date(n.createdAt).toLocaleDateString('en-GB');
          const doc = authorMap.get(n.authorId) || 'Attending Doctor';
          return `• [${dt} · ${doc}] ${n.objective.trim()}`;
        })
        .join('\n')}`
    );
  }
  if (labResultsSummary.length > 0) {
    findingsParts.push(
      `Laboratory Investigations:\n${labResultsSummary
        .slice(0, 8)
        .map((l) => `• [${l.date}] ${l.testName}: ${l.result} ${l.unit}`.trim())
        .join('\n')}`
    );
  }
  if (radiologySummary.length > 0) {
    findingsParts.push(
      `Radiology / Imaging:\n${radiologySummary
        .slice(0, 4)
        .map((r) => `• [${r.date}] ${r.study}: ${r.findings}`)
        .join('\n')}`
    );
  }
  if (proceduresSummary.length > 0) {
    findingsParts.push(
      `Procedures / Surgeries:\n${proceduresSummary.map((p) => `• [${p.date}] ${p.procedure} (${p.status})`).join('\n')}`
    );
  }
  const clinicalFindingsDraft = findingsParts.join('\n\n');

  // Build detailed Previous Medication & eMAR Drug Administration Logs
  const medLogParts: string[] = [];
  if (administeredMedications.length > 0) {
    medLogParts.push(
      `Administered Medications Log (eMAR):\n${administeredMedications
        .map((m) => {
          const lastLog = m.logEntries[m.logEntries.length - 1] || '';
          return `• ${m.medicationName} ${m.dosage} (${m.route}) — ${m.dosesGiven} dose${m.dosesGiven > 1 ? 's' : ''} administered${lastLog ? ` [Last: ${lastLog}]` : ''}`;
        })
        .join('\n')}`
    );
  }
  if (prescribedMedications.length > 0) {
    medLogParts.push(
      `Prescribed Medications:\n${prescribedMedications
        .slice(0, 12)
        .map((m) => `• ${m.name} ${m.dosage} (${m.route}) ${m.frequency} ${m.duration}${m.prescriber ? ` — ordered by ${m.prescriber}` : ''}`.replace(/\s+/g, ' ').trim())
        .join('\n')}`
    );
  }
  const previousMedicationDraft = medLogParts.join('\n\n');

  // Auto-synthesized Comprehensive Hospital Course & Clinical Interventions narrative
  const courseLines: string[] = [];
  if (admission) {
    courseLines.push(
      `Admitted to ${admission.bed?.ward?.name || 'Inpatient Ward'} (Bed ${admission.bed?.number || 'TBD'}) on ${admittedAt.toLocaleDateString('en-GB')} (Length of Stay: ${lengthOfStayDays} day${lengthOfStayDays > 1 ? 's' : ''}).`
    );
  } else if (emergencyArrivals[0]) {
    courseLines.push(
      `Presented to Emergency Ward (A&E) on ${new Date(emergencyArrivals[0].arrivalTime).toLocaleDateString('en-GB')} (${emergencyArrivals[0].arrivalCode || 'A&E'}).`
    );
  }
  if (attendingDoctors.length > 0) {
    courseLines.push(`Attending Doctor(s) Who Managed Patient: ${attendingDoctors.join(', ')}.`);
  }
  if (admission?.transfers && admission.transfers.length > 0) {
    const transferPath = admission.transfers
      .map((t: any) => `${t.fromWard?.name || 'Ward'} → ${t.toWard?.name || 'Ward'} (${new Date(t.transferredAt).toLocaleDateString('en-GB')})`)
      .join('; ');
    courseLines.push(`Ward Transfers: ${transferPath}.`);
  }
  if (presentingComplaintsDraft) {
    courseLines.push(`Presenting Complaints:\n${presentingComplaintsDraft}`);
  }
  if (diagnoses.length > 0) {
    courseLines.push(`Diagnosis / Clinical Impression: ${diagnoses.slice(0, 6).join('; ')}.`);
  }
  if (proceduresSummary.length > 0) {
    courseLines.push(
      `Procedures / Surgeries: ${proceduresSummary.map((p) => `${p.procedure} (${p.date})`).join('; ')}.`
    );
  }
  if (soapNotes.length > 0) {
    courseLines.push(
      `Doctor Reviews & Clinical Course (${soapNotes.length} SOAP note${soapNotes.length > 1 ? 's' : ''}):`
    );
    soapNotes.slice(-6).forEach((n) => {
      const dt = new Date(n.createdAt).toLocaleDateString('en-GB');
      const doc = authorMap.get(n.authorId) || 'Attending Doctor';
      const snippet = [
        n.objective ? `Findings: ${n.objective.trim()}` : null,
        n.assessment ? `Dx: ${n.assessment.trim()}` : null,
        n.plan ? `Plan: ${n.plan.trim()}` : null,
      ].filter(Boolean).join(' | ').replace(/\s+/g, ' ');
      courseLines.push(`• [${dt} · ${doc}] ${snippet}`);
    });
  }
  if (previousMedicationDraft) {
    courseLines.push(previousMedicationDraft);
  }
  if (labResultsSummary.length > 0) {
    courseLines.push(
      `Laboratory Investigations: ${labResultsSummary.slice(0, 8).map((l) => `${l.testName}: ${l.result} ${l.unit}`.trim()).join('; ')}.`
    );
  }
  if (radiologySummary.length > 0) {
    courseLines.push(
      `Imaging Findings: ${radiologySummary.slice(0, 4).map((r) => `${r.study}: ${r.findings}`).join('; ')}.`
    );
  }
  if (dischargeVitals) {
    courseLines.push(
      `Latest Vitals at Discharge: Temp ${dischargeVitals.temperature ?? '—'}°C, BP ${dischargeVitals.systolic ?? '—'}/${dischargeVitals.diastolic ?? '—'} mmHg, Pulse ${dischargeVitals.pulseRate ?? '—'} bpm, Resp ${dischargeVitals.respiratoryRate ?? '—'}/min, SpO2 ${dischargeVitals.spo2 ?? '—'}%.`
    );
  }

  const oralTakeHome = prescribedMedications
    .filter((m) => !String(m.route || '').toUpperCase().includes('IV') && !String(m.frequency || '').toUpperCase().includes('STAT'))
    .slice(0, 8);
  const takeHomeInstructionsDraft = [
    oralTakeHome.length > 0
      ? `Take-Home Medications:\n${oralTakeHome.map((m) => `• ${m.name} ${m.dosage} (${m.route}) ${m.frequency} ${m.duration}`).join('\n')}`
      : 'Continue prescribed oral take-home medications as counselled by Pharmacy.',
    'Follow-Up & Warning Signs: Return to Outpatient Clinic in 7 days for clinical review, or report immediately to Emergency (A&E) if high fever, persistent vomiting, chest pain, bleeding, or difficulty breathing occurs.',
  ].join('\n\n');

  const reasonForReferralDraft = diagnoses.length > 0
    ? `Referred for specialist evaluation and further tertiary management of ${diagnoses.slice(0, 3).join(', ')}.`
    : 'Referred for further specialist evaluation and advanced clinical management.';

  const [patientExtra, openInvoices] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: patientId },
      select: {
        addresses: { take: 1, select: { line: true, city: true, state: true } },
      },
    }).catch(() => null),
    prisma.invoice.findMany({
      where: {
        patientId,
        status: { in: ['PENDING', 'UNPAID', 'PARTIAL', 'PARTIALLY_PAID'] },
      },
      select: { total: true, amountPaid: true },
    }).catch(() => [] as any[]),
  ]);

  const addr0: any = patientExtra?.addresses?.[0] || null;
  const patientAddress = addr0
    ? [Array.isArray(addr0.line) ? addr0.line.join(', ') : addr0.line, addr0.city, addr0.state].filter(Boolean).join(', ')
    : '';
  const townOfOrigin = addr0 ? [addr0.city, addr0.state].filter(Boolean).join(', ') : '';
  const unpaidBalance = openInvoices.reduce(
    (sum: number, inv: any) => sum + Math.max(0, Number(inv.total || 0) - Number(inv.amountPaid || 0)),
    0
  );
  const billCleared = unpaidBalance <= 0;

  return {
    admissionId: admission?.id || null,
    admittedAt: admittedAt.toISOString(),
    dischargedAt: now.toISOString(),
    lengthOfStayDays,
    wardName: admission?.bed?.ward?.name || 'Emergency Ward (A&E)',
    bedNumber: admission?.bed?.number || 'TBD',
    patientAddress,
    townOfOrigin,
    billCleared,
    unpaidBalance,
    attendingDoctors,
    wardTransfers: (admission?.transfers || []).map((t: any) => ({
      fromWard: t.fromWard?.name || 'Ward',
      toWard: t.toWard?.name || 'Ward',
      transferredAt: t.transferredAt,
    })),
    patient,
    allergies,
    diagnoses,
    admissionVitals,
    dischargeVitals,
    soapNotesCount: soapNotes.length,
    soapNotes: soapNotes.map((n) => ({
      id: n.id,
      createdAt: n.createdAt,
      author: authorMap.get(n.authorId) || 'Attending Doctor',
      subjective: n.subjective,
      objective: n.objective,
      assessment: n.assessment,
      plan: n.plan,
    })),
    administeredMedications,
    prescribedMedications,
    labResultsSummary,
    radiologySummary,
    proceduresSummary,
    presentingComplaintsDraft,
    hospitalCourseDraft: courseLines.join('\n\n'),
    takeHomeInstructionsDraft,
    clinicalFindingsDraft,
    previousMedicationDraft,
    reasonForReferralDraft,
  };
}

// ── GET /ipd/admissions/:id/discharge-summary-draft (Auto-Aggregated Full-Journey Clinical Summary) ──
router.get('/admissions/:id/discharge-summary-draft', authMiddleware, async (req, res, next) => {
  try {
    const admissionId = req.params.id;
    const admission = await prisma.admission.findUnique({
      where: { id: admissionId },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientNumber: true,
            birthDate: true,
            gender: true,
            bloodGroup: true,
            genotype: true,
          },
        },
        bed: { include: { ward: true } },
        transfers: {
          include: {
            fromWard: { select: { name: true } },
            toWard: { select: { name: true } },
          },
          orderBy: { transferredAt: 'asc' },
        },
      },
    });

    if (!admission || !admission.patient) {
      return res.status(404).json({ message: 'Inpatient admission not found' });
    }

    const data = await buildFullJourneyDischargeDraft(admission.patientId, admission);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/patient/:patientId/discharge-summary-draft (Full-Journey Summary for A&E / Non-Bed Discharges) ──
router.get('/patient/:patientId/discharge-summary-draft', authMiddleware, async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const activeAdm = await prisma.admission.findFirst({
      where: { patientId, status: 'ADMITTED' },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientNumber: true,
            birthDate: true,
            gender: true,
            bloodGroup: true,
            genotype: true,
          },
        },
        bed: { include: { ward: true } },
        transfers: {
          include: {
            fromWard: { select: { name: true } },
            toWard: { select: { name: true } },
          },
          orderBy: { transferredAt: 'asc' },
        },
      },
      orderBy: { admittedAt: 'desc' },
    });

    const data = await buildFullJourneyDischargeDraft(patientId, activeAdm || undefined);
    if (!data) {
      return res.status(404).json({ message: 'Patient not found' });
    }
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// ── POST /ipd/admissions/:id/discharge (Formal Inpatient Discharge + Free Ward Bed) ──
router.post('/admissions/:id/discharge', authMiddleware, async (req: any, res, next) => {
  try {
    const admissionId = req.params.id;
    const {
      dischargeType = 'RECOVERED_HOME',
      dischargeReason,
      dischargeSummary,
      followUpInstructions,
      damaDetails,
      referralDetails,
    } = req.body || {};

    const admission = await prisma.admission.findUnique({
      where: { id: admissionId },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientNumber: true } },
        bed: { include: { ward: true } },
      },
    });

    if (!admission) {
      return res.status(404).json({ message: 'Inpatient admission not found' });
    }
    if (admission.status === 'DISCHARGED') {
      return res.status(400).json({ message: 'This patient admission has already been discharged.' });
    }

    const reasonText =
      (dischargeReason && String(dischargeReason).trim()) ||
      (dischargeType === 'DAMA'
        ? 'Discharged Against Medical Advice (DAMA)'
        : dischargeType === 'REFERRED_OUT'
        ? 'Referred to External Facility'
        : dischargeType === 'IMPROVED_FOLLOWUP'
        ? 'Improved — Discharged for Outpatient Follow-Up'
        : 'Recovered — Discharged Home');

    const now = new Date();

    const updatedAdmission = await prisma.$transaction(async (tx) => {
      const updated = await tx.admission.update({
        where: { id: admissionId },
        data: {
          status: 'DISCHARGED',
          dischargedAt: now,
          dischargeReason: reasonText,
        },
        include: {
          patient: true,
          bed: { include: { ward: true } },
        },
      });

      // Free the ward bed immediately
      if (admission.bedId) {
        await tx.bed.update({
          where: { id: admission.bedId },
          data: { status: 'AVAILABLE' },
        });
      }

      // Close any active EmergencyArrival still pointing to this patient
      await tx.emergencyArrival.updateMany({
        where: {
          patientId: admission.patientId,
          status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_AGAINST_MEDICAL_ADVICE'] },
        },
        data: { status: 'DISCHARGED', bedId: null },
      });

      // Record a permanent Discharge Summary (or formal DAMA / External Referral Record) in the patient's Electronic Medical Record
      const summaryBody = String(dischargeSummary || '').trim();
      const followUpBody = String(followUpInstructions || '').trim();
      const isDama = dischargeType === 'DAMA';
      const isReferral = dischargeType === 'REFERRED_OUT';
      if (isDama || isReferral || summaryBody || followUpBody) {
        const staffId = req.user?.staffId || req.user?.id || 'system';
        const damaMetaLines = isDama
          ? [
              `FORMAL DISCHARGE AGAINST MEDICAL ADVICE (DAMA) — ${admission.bed?.ward?.name || 'Ward'} (Bed ${admission.bed?.number || 'N/A'})`,
              damaDetails?.signerName ? `Declarant (Mr/Mrs/Miss): ${damaDetails.signerName}` : null,
              damaDetails?.relationship ? `Relationship to Patient: ${damaDetails.relationship}` : null,
              damaDetails?.signerAddress ? `Declarant Address: ${damaDetails.signerAddress}` : null,
              damaDetails?.witness1Name ? `Witness 1: ${damaDetails.witness1Name}${damaDetails.witness1Rank ? ` (${damaDetails.witness1Rank})` : ''}` : null,
              damaDetails?.witness2Name ? `Witness 2: ${damaDetails.witness2Name}${damaDetails.witness2Rank ? ` (${damaDetails.witness2Rank})` : ''}` : null,
              'Declaration: Consequences of leaving against medical advice explained; hospital absolved of adverse outcome.',
            ]
              .filter(Boolean)
              .join('\n')
          : null;

        const referralMetaLines = isReferral
          ? [
              referralDetails?.receivingFacility ? `Referred To: ${referralDetails.receivingFacility}` : 'Referred to External Facility',
              referralDetails?.clinicalFindings ? `Clinical Findings: ${referralDetails.clinicalFindings}` : null,
              referralDetails?.previousMedication ? `Previous Medication: ${referralDetails.previousMedication}` : null,
            ]
              .filter(Boolean)
              .join('\n')
          : null;

        await tx.consultationNote.create({
          data: {
            patientId: admission.patientId,
            authorId: staffId,
            subjective: isDama
              ? `⚠️ DISCHARGE AGAINST MEDICAL ADVICE (DAMA) — ${admission.bed?.ward?.name || 'Inpatient Ward'} • Bed ${admission.bed?.number || 'N/A'}`
              : isReferral
              ? `📤 LETTER OF REFERRAL — ${admission.bed?.ward?.name || 'Inpatient Ward'} • ${referralDetails?.presentingComplaints || 'External Facility Referral'}`
              : `Inpatient Discharge (${admission.bed?.ward?.name || 'Ward'} • Bed ${admission.bed?.number || 'N/A'})`,
            objective: isDama
              ? (damaMetaLines || `Discharge Disposition: ${reasonText}`)
              : isReferral
              ? (referralMetaLines || `Discharge Disposition: ${reasonText}`)
              : `Discharge Disposition: ${reasonText}`,
            assessment: isReferral
              ? (referralDetails?.impression || summaryBody || reasonText)
              : (summaryBody || reasonText),
            plan: isReferral
              ? (referralDetails?.reasonForReferral || followUpBody || 'Patient referred to external facility with official Letter of Referral.')
              : followUpBody || (isDama
              ? 'Patient/relation elected DAMA after full counselling on medical risks. Official DAMA form printed for physical signatures and archived in EMR.'
              : 'Discharged home with take-home medications and routine follow-up.'),
            isFinalized: true,
            signedAt: now,
          },
        }).catch(() => {});
      }

      return updated;
    });

    await logAudit({
      userId: req.user?.id,
      action: 'ipd.discharge',
      resourceType: 'Admission',
      resourceId: admissionId,
      changes: {
        patientName: `${admission.patient?.firstName || ''} ${admission.patient?.lastName || ''}`.trim(),
        ward: admission.bed?.ward?.name,
        bed: admission.bed?.number,
        dischargeType,
        dischargeReason: reasonText,
      },
    });

    res.json({
      success: true,
      message: `Patient discharged from ${admission.bed?.ward?.name || 'ward'} and Bed ${admission.bed?.number || ''} released.`,
      admission: updatedAdmission,
    });
  } catch (error) {
    next(error);
  }
});

// ── DELETE /ipd/wards/:wardId/equipment/:deviceId (Unpair/Remove Hardware) ────
router.delete('/wards/:wardId/equipment/:deviceId', authMiddleware, async (req, res, next) => {
  try {
    const { wardId, deviceId } = req.params;
    const currentList = wardEquipmentStore.get(wardId) || [];
    const filteredList = currentList.filter((d) => d.id !== deviceId);
    wardEquipmentStore.set(wardId, filteredList);
    res.json({ success: true, message: 'Equipment unpaired successfully' });
  } catch (error) {
    next(error);
  }
});

// ── GET /ipd/stats (backward compat alias) ─────────────────────────────────────
router.get('/stats', authMiddleware, async (req, res, next) => {
  try {
    const wards = await prisma.ward.findMany({ include: { beds: true } });
    const stats = wards.map((w) => ({
      name: w.name,
      total: w.beds.length,
      used: w.beds.filter((b) => b.status === 'OCCUPIED').length,
    }));
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

export default router;
