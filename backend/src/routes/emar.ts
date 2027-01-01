import { Router } from 'express';
import { z } from 'zod';

import { authMiddleware } from '../middleware/auth.js';
import { logAudit } from '../utils/auditHelper.js';
import { evaluateEmergencyCreditStatus } from '../services/emergencyCreditPolicy.js';

const router = Router();
import { prisma } from '../prisma.js';

function calcAgeYears(birthDate?: Date | string | null): number | null {
  if (!birthDate) return null;
  const dob = new Date(birthDate);
  if (isNaN(dob.getTime())) return null;
  const diffMs = Date.now() - dob.getTime();
  return Math.max(0, Math.floor(diffMs / (365.25 * 24 * 60 * 60 * 1000)));
}

function resolvePrescriptionItemDetails(rx: any, item: any, idx: number, emergencyShieldActive = false) {
  const prescriberName = rx.prescriber
    ? `Dr. ${rx.prescriber.firstName} ${rx.prescriber.lastName}`
    : 'Ward Doctor';
  const isPaid =
    rx.paymentStatus === 'PAID' ||
    rx.paymentStatus === 'COMPLETED' ||
    rx.paymentStatus === 'DISPENSED' ||
    rx.paymentStatus === 'WAIVED' ||
    rx.paymentStatus === 'EXEMPT' ||
    Number(rx.totalAmount || 0) === 0;

  const isExternalItem = Boolean(
    item.isExternalPurchase === true ||
    item.isExternal === true ||
    item.status === 'OUT_OF_STOCK_EXTERNAL' ||
    item.medication?.itemCode === 'EXT-PURCHASE-MED' ||
    item.medication?.genericName === 'External Purchase Medication' ||
    item.clinicalIndication?.toLowerCase().startsWith('external purchase:')
  );
  const itemCleared = isPaid || isExternalItem || emergencyShieldActive;
  const isItemDispensed =
    isExternalItem ||
    item.status === 'DISPENSED' ||
    item.status === 'PARTIAL_DISPENSED' ||
    (item.dispensedRecords && item.dispensedRecords.length > 0);

  const dispenserRecord = item.dispensedRecords?.[0];
  const dispensedByName = dispenserRecord?.dispenser
    ? `${dispenserRecord.dispenser.firstName} ${dispenserRecord.dispenser.lastName}`
    : null;

  const rawName = (() => {
    if (item.clinicalIndication?.toLowerCase().startsWith('external purchase:')) {
      return item.clinicalIndication.replace(/^external purchase:\s*/i, '').trim();
    }
    if (item.medication && item.medication.genericName !== 'External Purchase Medication') {
      return item.medication.brandName
        ? `${item.medication.genericName} (${item.medication.brandName})`
        : item.medication.genericName;
    }
    if (item.name) return item.name;
    return 'Prescribed Medication';
  })();

  const medicationName = isExternalItem ? `${rawName} (External Purchase)` : rawName;
  const dosage = item.dose || item.strength || '1 Dose';
  const route = item.route || item.dosageForm || 'Oral';
  const frequency = item.frequency || 'TID (8-hourly)';
  const pharmacistDispensingNote = dispenserRecord?.counsellingNotes || null;
  const pharmacistPrecautions = dispenserRecord?.counsellingPrecautions || null;
  const dispensedQty = dispenserRecord?.quantityDispensed || item.quantityDispensed || item.quantityPrescribed || 1;
  const packSummary = `${dispensedQty} × ${item.dosageForm || 'Unit'}${item.strength ? ` (${item.strength})` : ''}`;
  const lowerDoseRoute = `${dosage} ${route} ${item.dosageForm || ''} ${item.strength || ''} ${pharmacistDispensingNote || ''}`.toLowerCase();
  const hasPartialContainerAlert = Boolean(
    pharmacistDispensingNote ||
    pharmacistPrecautions ||
    lowerDoseRoute.includes('ml') ||
    lowerDoseRoute.includes('vial') ||
    lowerDoseRoute.includes('ampoule') ||
    lowerDoseRoute.includes('syrup') ||
    lowerDoseRoute.includes('susp') ||
    lowerDoseRoute.includes('drop') ||
    lowerDoseRoute.includes('injection') ||
    lowerDoseRoute.includes('iv') ||
    lowerDoseRoute.includes('im')
  );

  return {
    id: `${rx.id}-${idx}`,
    prescriptionId: rx.id,
    prescriptionNumber: rx.prescriptionNumber,
    medicationName,
    rawName,
    dosage,
    strength: item.strength || null,
    dosageForm: item.dosageForm || null,
    route,
    frequency,
    duration: item.duration || null,
    durationDays: item.durationDays || null,
    quantity: item.quantityPrescribed || item.quantity || null,
    quantityDispensed: dispensedQty,
    packSummary,
    clinicalIndication: item.clinicalIndication || null,
    pharmacistDispensingNote,
    pharmacistPrecautions,
    hasPartialContainerAlert,
    doctorName: prescriberName,
    department: rx.department || 'Inpatient Ward',
    paymentStatus: itemCleared
      ? (isExternalItem ? 'EXEMPT (EXTERNAL)' : (!isPaid && emergencyShieldActive ? 'EMERGENCY SHIELD (DEFERRED)' : 'PAID'))
      : 'UNPAID',
    isPaid: itemCleared,
    isDispensed: isItemDispensed,
    isExternal: isExternalItem,
    readyToGive: itemCleared && isItemDispensed,
    dispensedBy: dispensedByName,
    dispensedAt: dispenserRecord?.dispensedAt || null,
    invoiceNo: `RX-INV-${rx.prescriptionNumber}`,
    authoredOn: rx.orderedAt,
    notes: rx.clinicalNotes || item.clinicalIndication || 'Bedside dose per doctor order',
  };
}

function computeDoseSchedule(
  frequency?: string | null,
  duration?: string | null,
  durationDays?: number | null,
  quantityPrescribed?: number | null,
  administeredCount = 0,
  lastAdministeredAt: Date | null = null
) {
  const freqStr = String(frequency || '').toUpperCase().trim();
  const durStr = String(duration || '').toLowerCase().trim();

  let isStat = false;
  let isPrn = false;
  let dosesPerDay: number | null = 1;
  let intervalHours: number | null = 24;

  if (/\b(STAT|IMMEDIATE|SINGLE|ONCE ONLY|ONE[- ]?TIME)\b/.test(freqStr)) {
    isStat = true;
    dosesPerDay = 1;
    intervalHours = null;
  } else if (/\b(PRN|SOS|AS NEEDED|WHEN REQUIRED)\b/.test(freqStr)) {
    isPrn = true;
    dosesPerDay = null;
    intervalHours = 4;
  } else if (/\b(Q4H|6X|SIX TIMES)\b/.test(freqStr)) {
    dosesPerDay = 6;
    intervalHours = 4;
  } else if (/\b(QDS|QID|Q6H|4X|FOUR TIMES|6[- ]?HOURLY)\b/.test(freqStr)) {
    dosesPerDay = 4;
    intervalHours = 6;
  } else if (/\b(TDS|TID|Q8H|3X|THREE TIMES|8[- ]?HOURLY)\b/.test(freqStr)) {
    dosesPerDay = 3;
    intervalHours = 8;
  } else if (/\b(BD|BID|Q12H|2X|TWICE|12[- ]?HOURLY)\b/.test(freqStr)) {
    dosesPerDay = 2;
    intervalHours = 12;
  } else if (/\b(OD|ONCE|DAILY|NOCTE|MANE|Q24H|1X|24[- ]?HOURLY)\b/.test(freqStr)) {
    dosesPerDay = 1;
    intervalHours = 24;
  }

  let resolvedDays: number | null = null;
  if (typeof durationDays === 'number' && durationDays > 0) {
    resolvedDays = durationDays;
  } else if (durStr && !durStr.includes('until discharged') && !durStr.includes('ongoing') && !durStr.includes('continuous')) {
    const numMatch = durStr.match(/(\d+)/);
    if (numMatch) {
      const n = parseInt(numMatch[1], 10);
      if (n > 0) {
        if (durStr.includes('week')) resolvedDays = n * 7;
        else if (durStr.includes('month')) resolvedDays = n * 30;
        else resolvedDays = n;
      }
    }
  }

  let totalPrescribedDoses: number | null = null;
  if (isStat) {
    totalPrescribedDoses = 1;
  } else if (isPrn) {
    totalPrescribedDoses = quantityPrescribed && quantityPrescribed > 0 ? quantityPrescribed : null;
  } else if (dosesPerDay && resolvedDays) {
    totalPrescribedDoses = dosesPerDay * resolvedDays;
  } else if (quantityPrescribed && quantityPrescribed > 0 && dosesPerDay) {
    // Fallback if duration was omitted: cap at prescribed quantity when sensible
    totalPrescribedDoses = quantityPrescribed;
  }

  const remainingDoses =
    totalPrescribedDoses !== null ? Math.max(0, totalPrescribedDoses - administeredCount) : null;
  const isCourseCompleted =
    totalPrescribedDoses !== null && administeredCount >= totalPrescribedDoses;

  const nextDueAt =
    !isCourseCompleted && lastAdministeredAt && intervalHours
      ? new Date(lastAdministeredAt.getTime() + intervalHours * 60 * 60 * 1000)
      : null;
  const isDueNow = nextDueAt ? Date.now() >= nextDueAt.getTime() : !isCourseCompleted;

  return {
    isStat,
    isPrn,
    dosesPerDay,
    intervalHours,
    durationDaysResolved: resolvedDays,
    totalPrescribedDoses,
    remainingDoses,
    isCourseCompleted,
    nextDueAt: nextDueAt ? nextDueAt.toISOString() : null,
    isDueNow,
  };
}

function isMedAdministeredSince(medName: string, authoredOn: Date | string, logs: any[]): { administeredSinceOrder: boolean; lastAdministeredAt: Date | null; administeredCount: number } {
  const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const target = norm(medName).slice(0, 14);
  const orderTime = new Date(authoredOn).getTime() - 2 * 60 * 1000; // 2 min grace
  const matching = logs.filter((l: any) => {
    if (l.status !== 'ADMINISTERED') return false;
    const logMed = norm(l.medicationName);
    if (!target || !logMed) return false;
    return logMed.includes(target) || target.includes(logMed.slice(0, 14));
  });
  const matchingAfter = matching.filter((l: any) => {
    const t = new Date(l.administeredTime || l.scheduledTime).getTime();
    return !isNaN(t) && t >= orderTime;
  });
  const sorted = [...matching].sort(
    (a, b) => new Date(b.administeredTime || b.scheduledTime).getTime() - new Date(a.administeredTime || a.scheduledTime).getTime()
  );
  return {
    administeredSinceOrder: matchingAfter.length > 0,
    lastAdministeredAt: sorted[0] ? new Date(sorted[0].administeredTime || sorted[0].scheduledTime) : null,
    administeredCount: matchingAfter.length,
  };
}

// 0A. Active Inpatient eMAR Roster (All currently admitted IPD & active Emergency patients with New Doctor Order priority flags)
router.get('/inpatient-roster', authMiddleware, async (_req, res, next) => {
  try {
    const [activeAdmissions, activeEmergencies, activeMaternityVisits] = await Promise.all([
      prisma.admission.findMany({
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
            select: {
              id: true,
              firstName: true,
              lastName: true,
              patientNumber: true,
              birthDate: true,
              gender: true,
              status: true,
            },
          },
          bed: {
            include: {
              ward: {
                select: { id: true, name: true, type: true, wardCategory: true },
              },
            },
          },
        },
        orderBy: { admittedAt: 'desc' },
      }),
      prisma.emergencyArrival.findMany({
        where: {
          patientId: { not: null },
          status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_AGAINST_MEDICAL_ADVICE', 'REFERRED', 'REFERRED_OUT'] },
          patient: {
            status: { notIn: ['DECEASED', 'DISCHARGED', 'REFERRED', 'REFERRED_OUT', 'INACTIVE'] },
          },
        },
        include: {
          patient: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              patientNumber: true,
              birthDate: true,
              gender: true,
              status: true,
            },
          },
          bed: true,
        },
        orderBy: { arrivalTime: 'desc' },
      }),
      prisma.visit.findMany({
        where: {
          OR: [
            { status: { in: ['IN_LABOUR', 'IN_MATERNITY', 'POSTNATAL'] } },
            { visitType: { in: ['LABOUR_DELIVERY', 'MATERNITY'] }, status: { notIn: ['CLOSED', 'DISCHARGED', 'CANCELLED', 'COMPLETED'] } },
          ],
          patient: {
            status: { notIn: ['DECEASED', 'DISCHARGED', 'REFERRED', 'REFERRED_OUT', 'INACTIVE'] },
          },
        },
        include: {
          patient: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              patientNumber: true,
              birthDate: true,
              gender: true,
              status: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }).catch(() => [] as any[]),
    ]);

    // Deduplicate by patientId (prefer IPD admission if present, else Emergency)
    const patientMap = new Map<string, any>();
    for (const adm of activeAdmissions) {
      if (!adm.patient) continue;
      if (patientMap.has(adm.patientId)) continue;
      patientMap.set(adm.patientId, {
        patientId: adm.patientId,
        patientName: `${adm.patient.firstName} ${adm.patient.lastName}`.trim(),
        patientNumber: adm.patient.patientNumber,
        gender: adm.patient.gender,
        ageYears: calcAgeYears(adm.patient.birthDate),
        wardId: adm.bed?.ward?.id || 'ipd',
        wardName: adm.bed?.ward?.name || 'Inpatient Ward',
        wardType: adm.bed?.ward?.type || adm.bed?.ward?.wardCategory || 'GENERAL',
        bedNumber: adm.bed?.number || 'Assigned',
        admissionId: adm.id,
        admittedAt: adm.admittedAt,
        clinicalCondition: adm.clinicalCondition || 'STABLE',
        source: 'IPD',
      });
    }

    for (const arr of activeEmergencies) {
      if (!arr.patientId || !arr.patient) continue;
      if (patientMap.has(arr.patientId)) continue;
      patientMap.set(arr.patientId, {
        patientId: arr.patientId,
        patientName: `${arr.patient.firstName} ${arr.patient.lastName}`.trim(),
        patientNumber: arr.patient.patientNumber,
        gender: arr.patient.gender,
        ageYears: calcAgeYears(arr.patient.birthDate),
        wardId: 'emergency',
        wardName: 'Emergency Ward (A&E)',
        wardType: 'EMERGENCY',
        bedNumber: arr.bed?.bedCode || arr.arrivalCode,
        admissionId: arr.id,
        admittedAt: arr.arrivalTime,
        clinicalCondition: 'EMERGENCY',
        source: 'EMERGENCY',
      });
    }

    for (const mv of activeMaternityVisits) {
      if (!mv.patientId || !mv.patient) continue;
      if (patientMap.has(mv.patientId)) continue;
      patientMap.set(mv.patientId, {
        patientId: mv.patientId,
        patientName: `${mv.patient.firstName} ${mv.patient.lastName}`.trim(),
        patientNumber: mv.patient.patientNumber,
        gender: mv.patient.gender,
        ageYears: calcAgeYears(mv.patient.birthDate),
        wardId: 'maternity',
        wardName: mv.status === 'IN_LABOUR' ? 'Labour & Delivery Ward' : 'Maternity & Postnatal Ward',
        wardType: 'MATERNITY',
        bedNumber: mv.visitNumber || 'Maternity',
        admissionId: mv.id,
        admittedAt: mv.createdAt,
        clinicalCondition: 'STABLE',
        source: 'IPD',
      });
    }

    const patientIds = Array.from(patientMap.keys());
    if (patientIds.length === 0) {
      return res.json({
        roster: [],
        summary: {
          totalInpatients: 0,
          readyToGivePatients: 0,
          pendingPharmacyPatients: 0,
          pendingLabsPatients: 0,
          wards: [],
        },
      });
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      triageRecords,
      allergies,
      soapNotes,
      pharmacyRx,
      cpoeRx,
      emarLogs,
      labOrders,
    ] = await Promise.all([
      prisma.triageRecord.findMany({
        where: { patientId: { in: patientIds } },
        orderBy: { createdAt: 'desc' },
        select: { patientId: true, weight: true, news2Score: true, news2Risk: true, createdAt: true },
      }),
      prisma.allergy.findMany({
        where: { patientId: { in: patientIds }, isActive: true },
        select: { patientId: true, allergen: true, severity: true },
      }),
      prisma.consultationNote.findMany({
        where: { patientId: { in: patientIds } },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          patientId: true,
          authorId: true,
          assessment: true,
          plan: true,
          createdAt: true,
        },
      }),
      prisma.pharmacyPrescription.findMany({
        where: { patientId: { in: patientIds }, orderedAt: { gte: thirtyDaysAgo } },
        include: {
          prescriber: { select: { id: true, firstName: true, lastName: true, designation: true } },
          items: {
            include: {
              medication: true,
              dispensedRecords: {
                include: { dispenser: { select: { id: true, firstName: true, lastName: true, designation: true } } },
                orderBy: { dispensedAt: 'desc' },
                take: 1,
              },
            },
          },
        },
        orderBy: { orderedAt: 'desc' },
      }),
      prisma.medicationRequest.findMany({
        where: { patientId: { in: patientIds }, authoredOn: { gte: thirtyDaysAgo } },
        include: { staff: { select: { id: true, firstName: true, lastName: true, designation: true } } },
        orderBy: { authoredOn: 'desc' },
      }),
      prisma.eMARRecord.findMany({
        where: { patientId: { in: patientIds } },
        orderBy: { scheduledTime: 'desc' },
        select: {
          id: true,
          patientId: true,
          medicationName: true,
          status: true,
          scheduledTime: true,
          administeredTime: true,
        },
      }),
      prisma.labOrder.findMany({
        where: { patientId: { in: patientIds }, status: { notIn: ['CANCELLED'] } },
        orderBy: { orderedAt: 'desc' },
        select: { id: true, patientId: true, status: true, orderedAt: true, priority: true },
      }),
    ]);

    // Resolve SOAP note author names & designations (matching Staff.id, Staff.userId, and User.id)
    const soapAuthorIds = Array.from(new Set(soapNotes.map(n => n.authorId).filter(Boolean)));
    const [authorStaff, authorUsers] = soapAuthorIds.length > 0
      ? await Promise.all([
          prisma.staff.findMany({
            where: { OR: [{ id: { in: soapAuthorIds } }, { userId: { in: soapAuthorIds } }] },
            select: { id: true, userId: true, firstName: true, lastName: true, designation: true },
          }),
          prisma.user.findMany({
            where: { id: { in: soapAuthorIds } },
            select: { id: true, username: true, roles: { include: { role: { select: { name: true } } } } },
          }),
        ])
      : [[], []];
    const authorMap = new Map<string, { firstName: string; lastName: string; designation: string }>();
    for (const s of authorStaff) {
      const entry = { firstName: s.firstName, lastName: s.lastName, designation: s.designation || 'Medical Officer' };
      authorMap.set(s.id, entry);
      if (s.userId) authorMap.set(s.userId, entry);
    }
    for (const u of authorUsers) {
      if (!authorMap.has(u.id)) {
        const roleName = u.roles?.[0]?.role?.name || 'Clinician';
        authorMap.set(u.id, { firstName: u.username || 'Clinician', lastName: '', designation: roleName });
      }
    }

    // Group helper maps
    const latestWeightByPatient = new Map<string, number | null>();
    for (const t of triageRecords) {
      if (!latestWeightByPatient.has(t.patientId) && t.weight != null) {
        latestWeightByPatient.set(t.patientId, t.weight);
      }
    }

    const allergiesByPatient = new Map<string, any[]>();
    for (const a of allergies) {
      const list = allergiesByPatient.get(a.patientId) || [];
      list.push(a);
      allergiesByPatient.set(a.patientId, list);
    }

    const soapByPatient = new Map<string, any[]>();
    for (const n of soapNotes) {
      const list = soapByPatient.get(n.patientId) || [];
      list.push(n);
      soapByPatient.set(n.patientId, list);
    }

    const emarByPatient = new Map<string, any[]>();
    for (const e of emarLogs) {
      const list = emarByPatient.get(e.patientId) || [];
      list.push(e);
      emarByPatient.set(e.patientId, list);
    }

    const labsByPatient = new Map<string, any[]>();
    for (const l of labOrders) {
      const list = labsByPatient.get(l.patientId) || [];
      list.push(l);
      labsByPatient.set(l.patientId, list);
    }

    const rxItemsByPatient = new Map<string, any[]>();
    for (const rx of pharmacyRx) {
      const list = rxItemsByPatient.get(rx.patientId) || [];
      if (rx.items && rx.items.length > 0) {
        rx.items.forEach((item: any, idx: number) => {
          list.push(resolvePrescriptionItemDetails(rx, item, idx));
        });
      }
      rxItemsByPatient.set(rx.patientId, list);
    }
    for (const cpoe of cpoeRx) {
      const list = rxItemsByPatient.get(cpoe.patientId) || [];
      const docName = cpoe.staff ? `Dr. ${cpoe.staff.firstName} ${cpoe.staff.lastName}` : 'Attending Physician';
      list.push({
        id: cpoe.id,
        medicationName: cpoe.medicationDisplay || 'Prescribed Medication',
        rawName: cpoe.medicationDisplay || 'Prescribed Medication',
        isPaid: true,
        isDispensed: true,
        readyToGive: true,
        doctorName: docName,
        authoredOn: cpoe.authoredOn,
      });
      rxItemsByPatient.set(cpoe.patientId, list);
    }

    const roster: any[] = [];
    const wardSet = new Set<string>();

    for (const base of patientMap.values()) {
      wardSet.add(base.wardName);
      const pSoap = soapByPatient.get(base.patientId) || [];
      const pRx = rxItemsByPatient.get(base.patientId) || [];
      const pEmar = emarByPatient.get(base.patientId) || [];
      const pLabs = labsByPatient.get(base.patientId) || [];
      const pAllergies = allergiesByPatient.get(base.patientId) || [];

      let readyToGiveCount = 0;
      let ongoingCoursesCount = 0;
      let pendingPharmacyCount = 0;
      let totalActiveRxCount = pRx.length;
      let latestRxAt: Date | null = null;
      let latestDoctorName: string | null = null;

      for (const item of pRx) {
        const ordDate = new Date(item.authoredOn);
        if (!latestRxAt || ordDate > latestRxAt) {
          latestRxAt = ordDate;
          latestDoctorName = item.doctorName || latestDoctorName;
        }
        if (item.readyToGive) {
          const check = isMedAdministeredSince(item.rawName || item.medicationName, item.authoredOn, pEmar);
          const sched = computeDoseSchedule(
            item.frequency,
            item.duration,
            item.durationDays,
            item.quantityPrescribed,
            check.administeredCount,
            check.lastAdministeredAt
          );
          if (!check.administeredSinceOrder && !sched.isCourseCompleted) {
            readyToGiveCount += 1;
          } else if (check.administeredSinceOrder && !sched.isCourseCompleted) {
            ongoingCoursesCount += 1;
          }
        } else {
          pendingPharmacyCount += 1;
        }
      }

      const pendingLabsCount = pLabs.filter(
        l => !['COMPLETED', 'VERIFIED', 'VALIDATED', 'RESULTED'].includes(String(l.status || '').toUpperCase())
      ).length;
      const completedLabsCount = pLabs.length - pendingLabsCount;

      const latestSoap = pSoap[0] || null;
      const soapAuthor = latestSoap ? authorMap.get(latestSoap.authorId) : null;
      const latestSoapAuthorName = soapAuthor
        ? `Dr. ${soapAuthor.firstName} ${soapAuthor.lastName}`
        : latestDoctorName;

      const lastAdminLog = pEmar.find(e => e.status === 'ADMINISTERED') || null;
      const lastAdministeredAt = lastAdminLog
        ? new Date(lastAdminLog.administeredTime || lastAdminLog.scheduledTime)
        : null;

      const latestDoctorActivityAt = (() => {
        const times = [
          latestSoap ? new Date(latestSoap.createdAt).getTime() : 0,
          latestRxAt ? latestRxAt.getTime() : 0,
          pLabs[0] ? new Date(pLabs[0].orderedAt).getTime() : 0,
        ].filter(t => t > 0);
        return times.length > 0 ? new Date(Math.max(...times)) : null;
      })();

      // Determine Priority Tier for automatic top-sorting (Ongoing multi-day courses stay near the top!)
      let priorityTier = 5;
      let attentionStatus: 'READY_TO_GIVE' | 'ONGOING_COURSE' | 'PENDING_PHARMACY' | 'PENDING_LABS' | 'UP_TO_DATE' = 'UP_TO_DATE';
      if (readyToGiveCount > 0) {
        priorityTier = 1;
        attentionStatus = 'READY_TO_GIVE';
      } else if (ongoingCoursesCount > 0) {
        priorityTier = 2;
        attentionStatus = 'ONGOING_COURSE';
      } else if (pendingPharmacyCount > 0) {
        priorityTier = 3;
        attentionStatus = 'PENDING_PHARMACY';
      } else if (pendingLabsCount > 0) {
        priorityTier = 4;
        attentionStatus = 'PENDING_LABS';
      }

      roster.push({
        ...base,
        weightKg: latestWeightByPatient.get(base.patientId) ?? null,
        allergiesCount: pAllergies.length,
        allergies: pAllergies.map(a => a.allergen),
        soapCount: pSoap.length,
        latestSoapAt: latestSoap?.createdAt || null,
        latestSoapAuthor: latestSoapAuthorName || null,
        latestSoapAssessment: latestSoap?.assessment || null,
        latestDoctorActivityAt,
        totalActiveRxCount,
        readyToGiveCount,
        ongoingCoursesCount,
        pendingPharmacyCount,
        pendingLabsCount,
        completedLabsCount,
        totalAdministeredCount: pEmar.filter(e => e.status === 'ADMINISTERED').length,
        lastAdministeredAt,
        priorityTier,
        attentionStatus,
      });
    }

    roster.sort((a, b) => {
      if (a.priorityTier !== b.priorityTier) return a.priorityTier - b.priorityTier;
      const tA = a.latestDoctorActivityAt ? new Date(a.latestDoctorActivityAt).getTime() : 0;
      const tB = b.latestDoctorActivityAt ? new Date(b.latestDoctorActivityAt).getTime() : 0;
      if (tA !== tB) return tB - tA;
      return new Date(b.admittedAt).getTime() - new Date(a.admittedAt).getTime();
    });

    res.json({
      roster,
      summary: {
        totalInpatients: roster.length,
        readyToGivePatients: roster.filter(r => r.attentionStatus === 'READY_TO_GIVE').length,
        ongoingCoursePatients: roster.filter(r => r.ongoingCoursesCount > 0).length,
        pendingPharmacyPatients: roster.filter(r => r.attentionStatus === 'PENDING_PHARMACY').length,
        pendingLabsPatients: roster.filter(r => r.pendingLabsCount > 0).length,
        wards: Array.from(wardSet).sort(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// 0B. Unified Patient Clinical Overview for Bedside eMAR (Chronological SOAP Notes + Prescriptions + Lab Requests + eMAR Logs)
router.get('/patient/:patientId/clinical-overview', authMiddleware, async (req, res, next) => {
  try {
    const { patientId } = req.params;

    const [
      patient,
      activeAdmission,
      activeEmergency,
      latestTriage,
      allergies,
      soapNotes,
      conditions,
      pharmacyPrescriptions,
      cpoePrescriptions,
      labOrders,
      emarLogs,
    ] = await Promise.all([
      prisma.patient.findUnique({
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
      }),
      prisma.admission.findFirst({
        where: { patientId, status: 'ADMITTED' },
        include: { bed: { include: { ward: true } } },
        orderBy: { admittedAt: 'desc' },
      }),
      prisma.emergencyArrival.findFirst({
        where: {
          patientId,
          status: { notIn: ['DISCHARGED', 'TRANSFERRED', 'DECEASED', 'LEFT_AGAINST_MEDICAL_ADVICE'] },
        },
        include: { bed: true },
        orderBy: { arrivalTime: 'desc' },
      }),
      prisma.triageRecord.findFirst({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.allergy.findMany({
        where: { patientId, isActive: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.consultationNote.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      prisma.condition.findMany({
        where: { patientId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.pharmacyPrescription.findMany({
        where: { patientId },
        include: {
          prescriber: { select: { id: true, firstName: true, lastName: true, designation: true } },
          items: {
            include: {
              medication: true,
              dispensedRecords: {
                include: { dispenser: { select: { id: true, firstName: true, lastName: true, designation: true } } },
                orderBy: { dispensedAt: 'desc' },
                take: 1,
              },
            },
          },
        },
        orderBy: { orderedAt: 'desc' },
        take: 40,
      }),
      prisma.medicationRequest.findMany({
        where: { patientId },
        include: { staff: { select: { id: true, firstName: true, lastName: true, designation: true } } },
        orderBy: { authoredOn: 'desc' },
        take: 30,
      }),
      prisma.labOrder.findMany({
        where: { patientId, status: { notIn: ['CANCELLED'] } },
        include: {
          requestedBy: { select: { id: true, firstName: true, lastName: true, designation: true } },
          items: {
            include: {
              test: { select: { id: true, testName: true, testCode: true, category: true, specimenType: true } },
              result: true,
            },
          },
        },
        orderBy: { orderedAt: 'desc' },
        take: 30,
      }),
      prisma.eMARRecord.findMany({
        where: { patientId },
        include: {
          administerer: { select: { id: true, firstName: true, lastName: true, designation: true } },
        },
        orderBy: { scheduledTime: 'desc' },
        take: 80,
      }),
    ]);

    if (!patient) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    // Resolve SOAP note authors (matching Staff.id, Staff.userId, and User.id)
    const soapAuthorIds = Array.from(new Set(soapNotes.map(n => n.authorId).filter(Boolean)));
    const [staffAuthors, userAuthors] = soapAuthorIds.length > 0
      ? await Promise.all([
          prisma.staff.findMany({
            where: { OR: [{ id: { in: soapAuthorIds } }, { userId: { in: soapAuthorIds } }] },
            select: { id: true, userId: true, firstName: true, lastName: true, designation: true },
          }),
          prisma.user.findMany({
            where: { id: { in: soapAuthorIds } },
            select: { id: true, username: true, roles: { include: { role: { select: { name: true } } } } },
          }),
        ])
      : [[], []];
    const staffMap = new Map<string, { firstName: string; lastName: string; designation: string }>();
    for (const s of staffAuthors) {
      const entry = { firstName: s.firstName, lastName: s.lastName, designation: s.designation || 'Medical Officer' };
      staffMap.set(s.id, entry);
      if (s.userId) staffMap.set(s.userId, entry);
    }
    for (const u of userAuthors) {
      if (!staffMap.has(u.id)) {
        const roleName = u.roles?.[0]?.role?.name || 'Clinician';
        staffMap.set(u.id, { firstName: u.username || 'Clinician', lastName: '', designation: roleName });
      }
    }

    // Build unified prescriptions with administration status (honoring 24h / ₦50,000 Emergency Credit Shield)
    const emCreditStatus = await evaluateEmergencyCreditStatus(patientId);
    const shieldActive = Boolean(emCreditStatus.shieldActive);

    const allPrescriptions: any[] = [];
    for (const rx of pharmacyPrescriptions) {
      if (rx.items && rx.items.length > 0) {
        rx.items.forEach((item: any, idx: number) => {
          const entry = resolvePrescriptionItemDetails(rx, item, idx, shieldActive);
          const adminStatus = isMedAdministeredSince(entry.rawName || entry.medicationName, entry.authoredOn, emarLogs);
          const schedule = computeDoseSchedule(
            entry.frequency,
            entry.duration,
            entry.durationDays,
            entry.quantity,
            adminStatus.administeredCount,
            adminStatus.lastAdministeredAt
          );
          allPrescriptions.push({
            ...entry,
            ...adminStatus,
            ...schedule,
          });
        });
      }
    }
    for (const cpoe of cpoePrescriptions) {
      const docName = cpoe.staff ? `Dr. ${cpoe.staff.firstName} ${cpoe.staff.lastName}` : 'Attending Physician';
      const medName = cpoe.medicationDisplay || 'Prescribed Medication Order';
      const adminStatus = isMedAdministeredSince(medName, cpoe.authoredOn, emarLogs);
      const cpoeFreq = cpoe.dosageText?.toUpperCase().includes('STAT') ? 'STAT' : 'Daily';
      const schedule = computeDoseSchedule(cpoeFreq, null, null, null, adminStatus.administeredCount, adminStatus.lastAdministeredAt);
      allPrescriptions.push({
        id: cpoe.id,
        prescriptionNumber: cpoe.fhirId || `CPOE-${cpoe.id.slice(0, 6)}`,
        medicationName: medName,
        rawName: medName,
        dosage: cpoe.dosageText?.split('·')[0]?.trim() || '1 Dose',
        route: cpoe.dosageText?.includes('IV') ? 'Intravenous (IV)' : 'Oral',
        frequency: cpoeFreq,
        doctorName: docName,
        department: 'Inpatient Ward',
        paymentStatus: 'PAID',
        isPaid: true,
        isDispensed: true,
        isExternal: false,
        readyToGive: true,
        invoiceNo: `CPOE-INV-${cpoe.id.slice(0, 6).toUpperCase()}`,
        authoredOn: cpoe.authoredOn,
        notes: cpoe.note || 'CPOE Doctor Direct Order',
        ...adminStatus,
        ...schedule,
      });
    }

    // Sort prescriptions: ready & NOT YET GIVEN first, then pending pharmacy, then already given
    allPrescriptions.sort((a, b) => {
      const score = (x: any) => {
        if (x.readyToGive && !x.administeredSinceOrder) return 1;
        if (!x.readyToGive) return 2;
        return 3;
      };
      if (score(a) !== score(b)) return score(a) - score(b);
      return new Date(b.authoredOn).getTime() - new Date(a.authoredOn).getTime();
    });

    // Enrich each SOAP note with linked prescriptions & lab orders placed within ±3 hours of that SOAP round
    const enrichedSoapNotes = soapNotes.map(note => {
      const author = staffMap.get(note.authorId);
      const noteTime = new Date(note.createdAt).getTime();
      const windowMs = 3 * 60 * 60 * 1000;
      const linkedRx = allPrescriptions.filter(rx => Math.abs(new Date(rx.authoredOn).getTime() - noteTime) <= windowMs);
      const linkedLabs = labOrders.filter(l => Math.abs(new Date(l.orderedAt).getTime() - noteTime) <= windowMs);
      const sigName = note.signature
        ? String(note.signature).replace(/^Signed by\s*/i, '').replace(/^Amended by\s*@?/i, '').trim()
        : '';
      const resolvedAuthorName = author
        ? `${author.firstName.toLowerCase().startsWith('dr') ? '' : 'Dr. '}${author.firstName} ${author.lastName}`.trim()
        : sigName || 'Medical Officer';
      return {
        id: note.id,
        createdAt: note.createdAt,
        signedAt: note.signedAt,
        isFinalized: note.isFinalized,
        authorName: resolvedAuthorName,
        authorDesignation: author?.designation || 'Medical Officer',
        subjective: note.subjective,
        objective: note.objective,
        assessment: note.assessment,
        plan: note.plan,
        linkedPrescriptionsCount: linkedRx.length,
        linkedLabsCount: linkedLabs.length,
        linkedPrescriptionNames: linkedRx.slice(0, 4).map(r => r.medicationName),
      };
    });

    // Enrich each prescription with the closest Doctor SOAP Note Plan (3-Way Doctor ↔ Pharmacy ↔ Nurse Handshake)
    const enrichedPrescriptions = allPrescriptions.map((rx: any) => {
      const rxTime = new Date(rx.authoredOn).getTime();
      const matchingSoap =
        soapNotes.find(n => Math.abs(new Date(n.createdAt).getTime() - rxTime) <= 6 * 60 * 60 * 1000) ||
        soapNotes[0] ||
        null;
      const soapAuthor = matchingSoap ? staffMap.get(matchingSoap.authorId) : null;
      return {
        ...rx,
        linkedSoapPlan: matchingSoap?.plan || null,
        linkedSoapAt: matchingSoap?.createdAt || null,
        linkedSoapAuthor: soapAuthor ? `Dr. ${soapAuthor.firstName} ${soapAuthor.lastName}` : rx.doctorName,
      };
    });

    // Enrich eMAR logs with orderedDate for the Official Hospital Treatment Chart (Date Ordered | Drug | Drug Dosage | Date Given | Time | Sign)
    const enrichedEmarLogs = emarLogs.map((log: any) => {
      const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const logKey = norm(log.medicationName).slice(0, 14);
      const matchedRx = enrichedPrescriptions.find(rx => {
        const rxKey = norm(rx.rawName || rx.medicationName).slice(0, 14);
        return rxKey && logKey && (logKey.includes(rxKey) || rxKey.includes(logKey));
      });
      return {
        ...log,
        orderedDate: matchedRx?.authoredOn || log.scheduledTime,
      };
    });

    res.json({
      patient: {
        ...patient,
        ageYears: calcAgeYears(patient.birthDate),
        weightKg: latestTriage?.weight ?? null,
        wardName: activeAdmission?.bed?.ward?.name || (activeEmergency ? 'Emergency Ward (A&E)' : 'Outpatient / Discharged'),
        bedNumber: activeAdmission?.bed?.number || activeEmergency?.bed?.bedCode || null,
        admittedAt: activeAdmission?.admittedAt || activeEmergency?.arrivalTime || null,
      },
      allergies: allergies.map(a => ({
        id: a.id,
        allergen: a.allergen,
        severity: a.severity,
        category: a.category,
        reaction: a.reaction,
      })),
      conditions: conditions.map(c => ({
        id: c.id,
        code: c.code,
        display: c.display,
        recordedDate: c.createdAt,
      })),
      soapNotes: enrichedSoapNotes,
      prescriptions: enrichedPrescriptions,
      labOrders: labOrders.map(order => ({
        id: order.id,
        orderNumber: order.orderNumber,
        orderedAt: order.orderedAt,
        completedAt: order.completedAt,
        status: order.status,
        paymentStatus: order.paymentStatus,
        priority: order.priority,
        department: order.department,
        clinicalNotes: order.clinicalNotes,
        diagnosis: order.diagnosis,
        requestedByName: order.requestedBy
          ? `Dr. ${order.requestedBy.firstName} ${order.requestedBy.lastName}`
          : 'Attending Doctor',
        items: order.items.map(it => ({
          id: it.id,
          testName: it.test?.testName || 'Lab Test',
          testCode: it.test?.testCode || '',
          category: it.test?.category || '',
          sampleType: it.test?.specimenType || '',
          status: it.status,
          result: it.result
            ? {
                value: it.result.resultValue,
                unit: it.result.resultUnit,
                referenceRange: it.result.referenceRange,
                interpretation: it.result.interpretation,
                resultText: it.result.resultText,
                isCritical: it.result.isCritical,
                resultedAt: it.result.resultedAt,
              }
            : null,
        })),
      })),
      emarLogs: enrichedEmarLogs,
    });
  } catch (error) {
    next(error);
  }
});

// 1. Get medicationRequests prescriptions from CPOE and active eMAR records for patient
router.get('/patient/:patientId', authMiddleware, async (req, res, next) => {
  try {
    const { patientId } = req.params;

    // 1. Fetch ALL Pharmacy Prescriptions for this patient (ordered by most recent first)
    const pharmacyPrescriptions = await prisma.pharmacyPrescription.findMany({
      where: { patientId },
      include: {
        prescriber: {
          select: { id: true, firstName: true, lastName: true, designation: true }
        },
        items: {
          include: {
            medication: true,
            dispensedRecords: {
              include: { dispenser: { select: { id: true, firstName: true, lastName: true, designation: true } } },
              orderBy: { dispensedAt: 'desc' },
              take: 1
            }
          }
        },
        dispensedRecords: { include: { dispenser: true }, take: 1, orderBy: { dispensedAt: 'desc' } }
      },
      orderBy: { orderedAt: 'desc' }
    });

    // 2. Fetch CPOE MedicationRequests
    const cpoePrescriptions = await prisma.medicationRequest.findMany({
      where: { patientId },
      include: {
        staff: { select: { id: true, firstName: true, lastName: true, designation: true } }
      },
      orderBy: { authoredOn: 'desc' }
    });

    const emCreditStatusLegacy = await evaluateEmergencyCreditStatus(patientId);
    const emergencyShieldActive = Boolean(emCreditStatusLegacy.shieldActive);

    const allPrescriptions: any[] = [];
    const paidPrescriptions: any[] = [];
    let hasUnpaid = false;
    let hasUndispensed = false;

    // Map pharmacy prescriptions — PAID/WAIVED ones go to nurses, UNPAID ones tracked separately
    pharmacyPrescriptions.forEach(rx => {
      const prescriberName = rx.prescriber
        ? `Dr. ${rx.prescriber.firstName} ${rx.prescriber.lastName}`
        : 'Ward Doctor';
      const dept = rx.department || 'Inpatient Ward';
      const isPaid =
        rx.paymentStatus === 'PAID' ||
        rx.paymentStatus === 'COMPLETED' ||
        rx.paymentStatus === 'DISPENSED' ||
        rx.paymentStatus === 'WAIVED' ||
        rx.paymentStatus === 'EXEMPT' ||
        Number(rx.totalAmount || 0) === 0;

      if (rx.items && rx.items.length > 0) {
        rx.items.forEach((item: any, idx) => {
          const isExternalItem = Boolean(
            item.isExternalPurchase === true ||
            item.isExternal === true ||
            item.status === 'OUT_OF_STOCK_EXTERNAL' ||
            item.medication?.itemCode === 'EXT-PURCHASE-MED' ||
            item.medication?.genericName === 'External Purchase Medication' ||
            item.clinicalIndication?.toLowerCase().startsWith('external purchase:')
          );
          const itemCleared = isPaid || isExternalItem || emergencyShieldActive;
          if (!itemCleared) {
            hasUnpaid = true;
          }

          // ── Dispensing Gate (FR-PHARM-301): Item must be dispensed by pharmacist before nurse can administer ──
          // External purchases bypass dispensing requirement (patient sourced externally)
          const isItemDispensed = isExternalItem ||
            item.status === 'DISPENSED' ||
            item.status === 'PARTIAL_DISPENSED' ||
            (item.dispensedRecords && item.dispensedRecords.length > 0);

          if (itemCleared && !isItemDispensed) {
            hasUndispensed = true;
          }

          // Resolve dispensing pharmacist name if available
          const dispenserRecord = item.dispensedRecords?.[0];
          const dispensedByName = dispenserRecord?.dispenser
            ? `${dispenserRecord.dispenser.firstName} ${dispenserRecord.dispenser.lastName}`
            : null;

          // Resolve the real medication name (even for external/out-of-stock items)
          const rawName = (() => {
            // 1. clinicalIndication stores "External purchase: [Drug Name]" — extract the drug name
            if (item.clinicalIndication?.toLowerCase().startsWith('external purchase:')) {
              return item.clinicalIndication.replace(/^external purchase:\s*/i, '').trim();
            }
            // 2. If medication record exists and is not the generic placeholder, use it
            if (item.medication && item.medication.genericName !== 'External Purchase Medication') {
              return item.medication.brandName
                ? `${item.medication.genericName} (${item.medication.brandName})`
                : item.medication.genericName;
            }
            // 3. Fall back to item.name (the name typed by the doctor when prescribing)
            if (item.name) return item.name;
            // 4. Last resort — readable fallback
            return 'Prescribed Medication';
          })();

          const medName = isExternalItem
            ? `${rawName} (External Purchase - Out of Stock)`
            : rawName;
          const dosage = item.dose || item.strength || '500mg';
          const route = item.route || item.dosageForm || 'Oral';
          const freq = item.frequency || 'TID (8-hourly)';
          const prescriptionEntry = {
            id: `${rx.id}-${idx}`,
            prescriptionNumber: rx.prescriptionNumber,
            medicationName: medName,
            dosage,
            route,
            frequency: freq,
            doctorName: prescriberName,
            department: dept,
            paymentStatus: itemCleared
      ? (isExternalItem ? 'EXEMPT (EXTERNAL)' : (!isPaid && emergencyShieldActive ? 'EMERGENCY SHIELD (DEFERRED)' : 'PAID'))
      : 'UNPAID',
            isPaid: itemCleared,
            isDispensed: isItemDispensed,
            isExternal: isExternalItem,
            dispensedBy: dispensedByName,
            invoiceNo: `RX-INV-${rx.prescriptionNumber}`,
            authoredOn: rx.orderedAt,
            notes: rx.clinicalNotes || item.clinicalIndication || 'Bedside dose per doctor order'
          };
          allPrescriptions.push(prescriptionEntry);
          // Nurses can only administer medications that are PAID and DISPENSED by pharmacist
          if (itemCleared && isItemDispensed) {
            paidPrescriptions.push(prescriptionEntry);
          }
        });
      } else {
        const prescriptionEntry = {
          id: rx.id,
          prescriptionNumber: rx.prescriptionNumber,
          medicationName: 'IV Normal Saline 0.9% 500ml',
          dosage: '500ml',
          route: 'Intravenous (IV)',
          frequency: 'Continuous',
          doctorName: prescriberName,
          department: dept,
          paymentStatus: isPaid ? 'PAID' : 'UNPAID',
          isPaid,
          isExternal: false,
          invoiceNo: `RX-INV-${rx.prescriptionNumber}`,
          authoredOn: rx.orderedAt,
          notes: rx.clinicalNotes || 'Bedside fluid administration'
        };
        allPrescriptions.push(prescriptionEntry);
        if (isPaid) {
          paidPrescriptions.push(prescriptionEntry);
        }
      }
    });

    // Map CPOE MedicationRequests (already paid — doctor direct orders)
    cpoePrescriptions.forEach(cpoe => {
      const docName = cpoe.staff
        ? `Dr. ${cpoe.staff.firstName} ${cpoe.staff.lastName}`
        : 'Attending Physician';
      const entry = {
        id: cpoe.id,
        prescriptionNumber: cpoe.fhirId || `CPOE-${cpoe.id.slice(0, 6)}`,
        medicationName: cpoe.medicationDisplay || 'Prescribed Medication Order',
        dosage: cpoe.dosageText?.split('·')[0]?.trim() || '1 Dose',
        route: cpoe.dosageText?.includes('IV') ? 'Intravenous (IV)' : 'Oral',
        frequency: 'Daily',
        doctorName: docName,
        department: 'Inpatient Ward',
        paymentStatus: 'PAID',
        isPaid: true,
        isExternal: false,
        invoiceNo: `CPOE-INV-${cpoe.id.slice(0, 6).toUpperCase()}`,
        authoredOn: cpoe.authoredOn,
        notes: cpoe.note || 'CPOE Doctor Direct Order'
      };
      allPrescriptions.push(entry);
      paidPrescriptions.push(entry);
    });

    // Fetch eMAR logs
    const emarLogs = await prisma.eMARRecord.findMany({
      where: { patientId },
      include: { administerer: true },
      orderBy: { scheduledTime: 'desc' }
    });

    // Fetch patient allergies for alert validations (FR-NUR-125)
    const allergies = await prisma.allergy.findMany({
      where: { patientId, isActive: true }
    });

    res.json({
      // Nurses only see PAID + DISPENSED prescriptions to administer (dispensing gate FR-PHARM-301)
      prescriptions: paidPrescriptions,
      // Full list for reference (includes unpaid and undispensed)
      allPrescriptions,
      // Flag: patient has prescriptions pending payment at cashier
      hasUnpaidPrescriptions: hasUnpaid,
      // Flag: patient has paid prescriptions not yet dispensed by pharmacist
      hasUndispensedPrescriptions: hasUndispensed,
      // prescriptionStatus helps the frontend show contextual messages
      prescriptionStatus: paidPrescriptions.length === 0
        ? (hasUnpaid ? 'PENDING_PAYMENT' : (hasUndispensed ? 'PENDING_DISPENSING' : 'NO_PRESCRIPTIONS'))
        : 'HAS_PRESCRIPTIONS',
      emarLogs,
      allergies: allergies.map(a => ({
        allergen: a.allergen,
        severity: a.severity,
        category: a.category,
      }))
    });
  } catch (error) {
    next(error);
  }
});

// 2. Administer medication or log omission/delay
router.post('/administer', authMiddleware, async (req: any, res, next) => {
  try {
    const {
      patientId,
      medicationName,
      dosage,
      route,
      site,
      status, // ADMINISTERED, OMITTED, DELAYED
      omittedReason,
      notes,
      scheduledTime,
      administeredById,
      maxPrescribedDoses,
      prescriptionAuthoredOn,
    } = z.object({
      patientId: z.string(),
      medicationName: z.string(),
      dosage: z.string(),
      route: z.string(),
      site: z.string().optional().nullable(),
      status: z.enum(['ADMINISTERED', 'OMITTED', 'DELAYED']),
      omittedReason: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      scheduledTime: z.string().transform(val => new Date(val)),
      administeredById: z.string(),
      maxPrescribedDoses: z.number().int().positive().optional().nullable(),
      prescriptionAuthoredOn: z.string().optional().nullable(),
    }).parse(req.body);

    // Business Rule: Hard-Lock completed courses (e.g. STAT 1/1 or 3-day TDS 9/9) so nurses cannot over-administer
    if (status === 'ADMINISTERED' && maxPrescribedDoses && prescriptionAuthoredOn) {
      const existingLogs = await prisma.eMARRecord.findMany({
        where: { patientId, status: 'ADMINISTERED' },
        select: { medicationName: true, status: true, scheduledTime: true, administeredTime: true },
      });
      const check = isMedAdministeredSince(medicationName, prescriptionAuthoredOn, existingLogs);
      if (check.administeredCount >= maxPrescribedDoses) {
        return res.status(400).json({
          message: `Course already completed (${check.administeredCount}/${maxPrescribedDoses} doses given). A new doctor prescription is required before administering additional doses.`,
          code: 'COURSE_COMPLETED',
        });
      }
    }

    // Business Rule: Check drug allergy conflicts before registering
    const activeAllergies = await prisma.allergy.findMany({
      where: { patientId, isActive: true }
    });

    const allergyConflict = activeAllergies.find(a =>
      medicationName.toLowerCase().includes(a.allergen.toLowerCase()) ||
      a.allergen.toLowerCase().includes(medicationName.toLowerCase())
    );

    // Create eMAR administration record
    const emar = await prisma.eMARRecord.create({
      data: {
        patientId,
        medicationName,
        dosage,
        route,
        site,
        status,
        scheduledTime,
        administeredTime: status === 'ADMINISTERED' ? new Date() : null,
        administeredById: status === 'ADMINISTERED' ? administeredById : null,
        omittedReason: status !== 'ADMINISTERED' ? omittedReason : null,
        notes: notes || (allergyConflict ? `[ALLERGY ALERT WARNING IN EFFECT: ${allergyConflict.allergen}]` : null),
      },
      include: { patient: true }
    });

    // Update matching PharmacyPrescriptionItem status to DISPENSED_EXTERNAL
    if (status === 'ADMINISTERED') {
      try {
        const matchingItems = await prisma.pharmacyPrescriptionItem.findMany({
          where: {
            prescription: { patientId },
            status: { in: ['PENDING', 'OUT_OF_STOCK_EXTERNAL', 'ORDERED'] },
          },
          include: { medication: true }
        });
        const cleanTarget = medicationName.replace(/\s*\[.*\]/, '').replace(/\s*\(External Purchase.*\)/i, '').trim().toLowerCase();
        const matched = matchingItems.find(it => {
          const name1 = (it.medication?.genericName || '').toLowerCase();
          const name2 = (it.medication?.brandName || '').toLowerCase();
          const indication = (it.clinicalIndication || '').toLowerCase();
          return name1.includes(cleanTarget) || cleanTarget.includes(name1) ||
                 name2.includes(cleanTarget) || cleanTarget.includes(name2) ||
                 indication.includes(cleanTarget) || cleanTarget.includes(indication);
        });
        if (matched) {
          // Only mark DISPENSED_EXTERNAL for genuinely external/out-of-stock items
          const isGenuinelyExternal =
            matched.status === 'OUT_OF_STOCK_EXTERNAL' ||
            matched.medication?.itemCode === 'EXT-PURCHASE-MED' ||
            matched.medication?.genericName === 'External Purchase Medication' ||
            matched.clinicalIndication?.toLowerCase().startsWith('external purchase:');
          const newItemStatus = isGenuinelyExternal ? 'DISPENSED_EXTERNAL' : 'DISPENSED';
          await prisma.pharmacyPrescriptionItem.update({
            where: { id: matched.id },
            data: { status: newItemStatus, quantityDispensed: matched.quantityPrescribed || 1 }
          });
        }
      } catch (err) {
        console.warn('Non-fatal: Failed to update pharmacy prescription item status on eMAR administer:', err);
      }
    }

    await logAudit({
      userId: req.user.id,
      action: 'emar.administer',
      resourceType: 'eMARRecord',
      resourceId: emar.id,
      changes: { status, details: `Medication ${medicationName} marked as ${status} for patient ${emar.patient.firstName}. Scheduled slot: ${scheduledTime.toISOString()}` }
    });

    res.status(201).json({
      emar,
      allergyWarning: allergyConflict ? `Patient is allergic to ${allergyConflict.allergen} (${allergyConflict.severity})!` : null
    });
  } catch (error) {
    next(error);
  }
});

// 3. IV Infusion fluid administrations
router.post('/infusions', authMiddleware, async (req: any, res, next) => {
  try {
    const { patientId, fluidName, rateMlHr, siteChecks, action } = z.object({
      patientId: z.string(),
      fluidName: z.string(),
      rateMlHr: z.number(),
      siteChecks: z.string().optional().nullable(),
      action: z.enum(['START', 'ADJUST', 'COMPLETE']),
    }).parse(req.body);

    // We can save this inside the eMAR logs with custom notes
    const emar = await prisma.eMARRecord.create({
      data: {
        patientId,
        medicationName: `IV Infusion: ${fluidName}`,
        dosage: `${rateMlHr} ml/hr`,
        route: 'Intravenous',
        site: siteChecks || 'IV Line',
        scheduledTime: new Date(),
        administeredTime: new Date(),
        status: 'ADMINISTERED',
        notes: `IV Infusion event: ${action}. Site checks: ${siteChecks || 'Normal'}`,
      },
      include: { patient: true }
    });

    await logAudit({
      userId: req.user.id,
      action: 'emar.infusion',
      resourceType: 'eMARRecord',
      resourceId: emar.id,
      changes: { action, details: `IV fluid infusion ${fluidName} (${action}) registered for patient ${emar.patient.firstName}` }
    });

    res.status(201).json(emar);
  } catch (error) {
    next(error);
  }
});

// 4. Update an existing eMAR record (edit dose, time, status, notes)
router.put('/:id', authMiddleware, async (req: any, res, next) => {
  try {
    const { id } = req.params;
    const {
      medicationName,
      dosage,
      route,
      site,
      status,
      omittedReason,
      notes,
      scheduledTime,
      administeredTime,
      administeredById
    } = z.object({
      medicationName: z.string().optional(),
      dosage: z.string().optional(),
      route: z.string().optional(),
      site: z.string().optional().nullable(),
      status: z.enum(['SCHEDULED', 'ADMINISTERED', 'OMITTED', 'DELAYED', 'CANCELLED']).optional(),
      omittedReason: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      scheduledTime: z.string().transform(val => new Date(val)).optional(),
      administeredTime: z.string().transform(val => val ? new Date(val) : null).optional().nullable(),
      administeredById: z.string().optional().nullable(),
    }).parse(req.body);

    const existing = await prisma.eMARRecord.findUnique({ where: { id }, include: { patient: true } });
    if (!existing) {
      return res.status(404).json({ message: 'eMAR record not found' });
    }

    const updated = await prisma.eMARRecord.update({
      where: { id },
      data: {
        ...(medicationName !== undefined && { medicationName }),
        ...(dosage !== undefined && { dosage }),
        ...(route !== undefined && { route }),
        ...(site !== undefined && { site }),
        ...(status !== undefined && { status }),
        ...(omittedReason !== undefined && { omittedReason }),
        ...(notes !== undefined && { notes }),
        ...(scheduledTime !== undefined && { scheduledTime }),
        ...(administeredTime !== undefined && { administeredTime }),
        ...(administeredById !== undefined && { administeredById }),
      },
      include: { patient: true, administerer: true }
    });

    await logAudit({
      userId: req.user.id,
      action: 'emar.update',
      resourceType: 'eMARRecord',
      resourceId: id,
      changes: { details: `Updated eMAR record ${id} (${updated.medicationName}) for patient ${existing.patient?.firstName} ${existing.patient?.lastName}` }
    });

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// 5. Delete an erroneous / duplicate eMAR record
router.delete('/:id', authMiddleware, async (req: any, res, next) => {
  try {
    const { id } = req.params;
    const existing = await prisma.eMARRecord.findUnique({ where: { id }, include: { patient: true } });
    if (!existing) {
      return res.status(404).json({ message: 'eMAR record not found' });
    }

    await prisma.eMARRecord.delete({ where: { id } });

    await logAudit({
      userId: req.user.id,
      action: 'emar.delete',
      resourceType: 'eMARRecord',
      resourceId: id,
      changes: { details: `Deleted eMAR record ${id} (${existing.medicationName}) for patient ${existing.patient?.firstName} ${existing.patient?.lastName}` }
    });

    res.json({ message: 'eMAR record deleted successfully', id });
  } catch (error) {
    next(error);
  }
});

export default router;
