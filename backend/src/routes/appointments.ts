import { Router } from 'express';
import { z } from 'zod';
import { AppointmentStatus } from '@prisma/client';
import { authMiddleware } from '../middleware/auth.js';
import { logAudit } from '../utils/auditHelper.js';
import {
  getSpecialistClinics,
  saveSpecialistClinics,
  getNextClinicDates,
  SpecialistClinicConfig,
} from '../services/specialistClinics.js';

const router = Router();
import { prisma } from '../prisma.js';

const appointmentCreateSchema = z.object({
  patientId: z.string(),
  staffId: z.string().optional().nullable(),
  serviceType: z.string().optional().nullable(),
  start: z.string(), // ISO String
  duration: z.number().default(15), // in minutes
  appointmentType: z.enum(['NEW', 'RETURNING', 'SPECIALIST', 'ANC', 'TELEMEDICINE', 'ANC_FOLLOW_UP', 'FAMILY_PLANNING']).default('NEW'),
  visitType: z.enum(['WALK_IN', 'SCHEDULED']).default('SCHEDULED'),
  reasonText: z.string().optional().nullable(),
  comment: z.string().optional().nullable(),
  bypassConflict: z.boolean().default(false),
});

const rescheduleSchema = z.object({
  start: z.string(),
  duration: z.number().default(15),
  statusReason: z.string().min(3),
});

// 1. Get appointments (Hospital bookings + Specialty Clinic documented Next Appointment dates)
router.get('/', authMiddleware, async (req, res, next) => {
  try {
    const { patientId, staffId, serviceType, startDate, endDate, includeSpecialty } = req.query;

    const where: any = {};
    if (patientId) where.patientId = patientId as string;
    if (staffId) where.staffId = staffId as string;
    if (serviceType) where.serviceType = serviceType as string;

    if (startDate || endDate) {
      where.start = {};
      if (startDate) where.start.gte = new Date(startDate as string);
      if (endDate) where.start.lte = new Date(endDate as string);
    }

    // Fetch raw appointments first so orphaned patientId rows NEVER cause Prisma to throw a 500 error
    const rawAppointments = await prisma.appointment.findMany({
      where,
      orderBy: { start: 'desc' },
    });

    const patientIds = Array.from(new Set(rawAppointments.map((a) => a.patientId).filter(Boolean)));
    const staffIds = Array.from(new Set(rawAppointments.map((a) => a.staffId).filter(Boolean) as string[]));

    const [patientsList, staffList] = await Promise.all([
      patientIds.length > 0
        ? prisma.patient.findMany({
            where: { id: { in: patientIds } },
            include: {
              admissions: {
                where: { status: 'ADMITTED' },
                include: { bed: { include: { ward: true } } },
              },
            },
          })
        : Promise.resolve([]),
      staffIds.length > 0
        ? prisma.staff.findMany({ where: { id: { in: staffIds } } })
        : Promise.resolve([]),
    ]);

    const patientMap = new Map(patientsList.map((p) => [p.id, p]));
    const staffMap = new Map(staffList.map((s) => [s.id, s]));

    const hospitalList = rawAppointments
      .filter((a) => patientMap.has(a.patientId))
      .map((a) => ({
        ...a,
        source: 'HOSPITAL',
        clinicName: a.serviceType || 'Hospital Clinic / OPD',
        patient: patientMap.get(a.patientId)!,
        staff: a.staffId ? (staffMap.get(a.staffId) || null) : null,
      }));

    // Merge documented Next Appointment dates from Specialty Clinics (ART, TB/DOTS, Malaria, MCH, etc.)
    let specialtyList: any[] = [];
    if (includeSpecialty !== 'false' && !staffId) {
      try {
        const spRows = await prisma.$queryRaw<Array<{
          id: string;
          patient_id: string;
          encounter_date: Date;
          encounter_type: string;
          clinician_name: string | null;
          category: string;
          form_name: string;
          next_appt_str: string;
          first_name: string;
          last_name: string;
          patient_number: string;
        }>>`
          WITH extracted AS (
            SELECT
              e.id,
              e.patient_id,
              e.encounter_date,
              e.encounter_type,
              e.clinician_name,
              s.category,
              s.form_name,
              CASE
                WHEN s.category IN ('HIV_PROGRAM', 'PHARMACY', 'CARE_SUPPORT', 'HTS_TESTING', 'PREP_PEP', 'LAB') THEN 'ART_CLINIC'
                WHEN s.category IN ('MCH_CHILD_HEALTH', 'PMTCT_ANC') THEN 'MCH'
                WHEN s.category = 'TB_PROGRAM' THEN 'TB_DOTS'
                WHEN s.category = 'MALARIA_PROGRAM' THEN 'MALARIA'
                WHEN s.category = 'IMMUNIZATION_EPI' THEN 'EPI'
                WHEN s.category = 'POLIO_AFP' THEN 'POLIO_AFP'
                ELSE s.category
              END AS clinic_group,
              CASE
                WHEN s.form_name ILIKE '%care card%' OR e.encounter_type ILIKE '%care%' THEN 1
                WHEN s.form_name ILIKE '%pharmacy%' OR e.encounter_type ILIKE '%pharmacy%' OR s.category = 'PHARMACY' THEN 2
                ELSE 3
              END AS form_priority,
              COALESCE(
                e.form_data->>'RETURN VISIT DATE',
                e.form_data->>'Next Appointment Date',
                e.form_data->>'nextAppointmentDate',
                e.form_data->>'nextVisitDate',
                e.form_data->>'nextRefillDate'
              ) AS next_appt_raw
            FROM nmrs_encounter_records e
            JOIN nmrs_form_schemas s ON s.id = e.form_schema_id
            WHERE (${patientId ? String(patientId) : ''} = '' OR e.patient_id = ${patientId ? String(patientId) : ''})
              AND COALESCE(
                e.form_data->>'RETURN VISIT DATE',
                e.form_data->>'Next Appointment Date',
                e.form_data->>'nextAppointmentDate',
                e.form_data->>'nextVisitDate',
                e.form_data->>'nextRefillDate'
              ) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
          ),
          latest_per_patient_clinic AS (
            SELECT DISTINCT ON (patient_id, clinic_group)
              id,
              patient_id,
              encounter_date,
              encounter_type,
              clinician_name,
              category,
              form_name,
              substring(next_appt_raw from '^[0-9]{4}-[0-9]{2}-[0-9]{2}') AS next_appt_str
            FROM extracted
            ORDER BY patient_id, clinic_group, form_priority ASC, encounter_date DESC
          )
          SELECT
            l.id,
            l.patient_id,
            l.encounter_date,
            l.encounter_type,
            l.clinician_name,
            l.category,
            l.form_name,
            l.next_appt_str,
            p."firstName" AS first_name,
            p."lastName" AS last_name,
            p."patientNumber" AS patient_number
          FROM latest_per_patient_clinic l
          JOIN patients p ON p.id = l.patient_id
          WHERE l.next_appt_str >= '2025-01-01'
          ORDER BY l.next_appt_str DESC
          LIMIT 250
        `;

        const CLINIC_LABELS: Record<string, string> = {
          HIV_PROGRAM: 'ART Clinic',
          PHARMACY: 'ART Clinic',
          CARE_SUPPORT: 'ART Clinic',
          HTS_TESTING: 'ART Clinic',
          PREP_PEP: 'ART Clinic',
          LAB: 'ART Clinic',
          TB_PROGRAM: 'TB & Chest Clinic (DOTS)',
          MALARIA_PROGRAM: 'Malaria Clinic (NMEP)',
          IMMUNIZATION_EPI: 'Immunization (EPI)',
          POLIO_AFP: 'Polio / AFP Surveillance',
          MCH_CHILD_HEALTH: 'Maternal & Child Health',
          PMTCT_ANC: 'Maternal & Child Health',
        };

        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        specialtyList = spRows.map((r) => {
          const apptDate = new Date(`${r.next_appt_str}T09:00:00.000Z`);
          const clinicLabel = CLINIC_LABELS[String(r.category || '').toUpperCase()] || 'Specialty Clinic';
          const isPast = apptDate.getTime() < todayStart.getTime();
          return {
            id: `sp-appt-${r.id}`,
            appointmentNumber: `SC-${r.id.slice(0, 6).toUpperCase()}`,
            patientId: r.patient_id,
            staffId: null,
            serviceType: clinicLabel,
            clinicName: clinicLabel,
            source: 'SPECIALTY_CLINIC',
            status: isPast ? 'MISSED' : 'BOOKED',
            start: apptDate.toISOString(),
            end: new Date(apptDate.getTime() + 30 * 60 * 1000).toISOString(),
            duration: 30,
            appointmentType: 'SPECIALIST',
            visitType: 'SCHEDULED',
            reasonText: `${clinicLabel} — ${r.form_name}`,
            comment: r.clinician_name ? `Clinician: ${r.clinician_name}` : null,
            patient: {
              id: r.patient_id,
              firstName: r.first_name,
              lastName: r.last_name,
              patientNumber: r.patient_number,
            },
            staff: r.clinician_name
              ? { firstName: r.clinician_name, lastName: '' }
              : null,
          };
        });
      } catch (spErr: any) {
        console.warn('[Appointments] Specialty clinic appointment merge warning:', spErr?.message || spErr);
      }
    }

    // Put direct hospital bookings first (sorted newest/upcoming), followed by specialty clinic appointments
    const combined = [...hospitalList, ...specialtyList].sort((a, b) => {
      if (a.source !== b.source) return a.source === 'HOSPITAL' ? -1 : 1;
      return new Date(b.start).getTime() - new Date(a.start).getTime();
    });

    res.json(combined);
  } catch (error) {
    next(error);
  }
});

// 2. Create Appointment (Validates double bookings & leave blocks)
router.post('/', authMiddleware, async (req: any, res, next) => {
  try {
    const data = appointmentCreateSchema.parse(req.body);
    const startVal = new Date(data.start);
    const endVal = new Date(startVal.getTime() + data.duration * 60 * 1000);

    if (endVal <= startVal) {
      return res.status(400).json({ message: 'Appointment end time must exceed start time.' });
    }

    // A. Validate Leave / Calendar Blocks
    if (data.staffId) {
      const block = await prisma.providerCalendarBlock.findFirst({
        where: {
          staffId: data.staffId,
          startTime: { lte: startVal },
          endTime: { gte: endVal },
        },
      });

      if (block) {
        return res.status(400).json({
          message: `Booking failed: Healthcare provider is unavailable due to documented leave or clinic closure: ${block.reason}`,
        });
      }
    }

    // B. Check Double Bookings
    if (data.staffId && !data.bypassConflict) {
      const doubleBooking = await prisma.appointment.findFirst({
        where: {
          staffId: data.staffId,
          status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.PENDING] },
          OR: [
            { start: { lte: startVal }, end: { gt: startVal } },
            { start: { lt: endVal }, end: { gte: endVal } },
          ],
        },
      });

      if (doubleBooking) {
        return res.status(409).json({
          conflict: true,
          message: 'Conflict alert: The selected provider already has a scheduled appointment during this time block. Bypassing requires supervisor override authorization.',
        });
      }
    }

    // C. Generate automatic appointment number
    const randDigits = Math.floor(100000 + Math.random() * 900000);
    const appointmentNumber = `APT-${randDigits}`;

    const appointment = await prisma.appointment.create({
      data: {
        appointmentNumber,
        patientId: data.patientId,
        staffId: data.staffId || null,
        serviceType: data.serviceType || null,
        status: AppointmentStatus.BOOKED,
        start: startVal,
        end: endVal,
        duration: data.duration,
        appointmentType: data.appointmentType,
        visitType: data.visitType,
        reasonText: data.reasonText || null,
        comment: data.comment || null,
      },
    });

    await logAudit({
      userId: req.user.userId,
      action: 'appointment.create',
      resourceType: 'Appointment',
      resourceId: appointment.id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.status(201).json({ success: true, appointment });
  } catch (error) {
    next(error);
  }
});

// 3. Reschedule Appointment
router.post('/reschedule/:id', authMiddleware, async (req: any, res, next) => {
  try {
    const id = req.params.id;
    const data = rescheduleSchema.parse(req.body);

    const appointment = await prisma.appointment.findUnique({ where: { id } });
    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    const startVal = new Date(data.start);
    const endVal = new Date(startVal.getTime() + data.duration * 60 * 1000);

    const updated = await prisma.appointment.update({
      where: { id },
      data: {
        start: startVal,
        end: endVal,
        duration: data.duration,
        statusReason: data.statusReason,
        status: AppointmentStatus.BOOKED, // Rescheduled resets status
      },
    });

    await logAudit({
      userId: req.user.userId,
      action: 'appointment.reschedule',
      resourceType: 'Appointment',
      resourceId: updated.id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      changes: { prevStart: appointment.start, prevEnd: appointment.end, reason: data.statusReason },
    });

    res.json({ success: true, appointment: updated });
  } catch (error) {
    next(error);
  }
});

// 4. Cancel Appointment
router.post('/cancel/:id', authMiddleware, async (req: any, res, next) => {
  try {
    const id = req.params.id;
    const { statusReason } = z.object({ statusReason: z.string().min(3) }).parse(req.body);

    const updated = await prisma.appointment.update({
      where: { id },
      data: {
        status: AppointmentStatus.CANCELLED,
        statusReason,
      },
    });

    await logAudit({
      userId: req.user.userId,
      action: 'appointment.cancel',
      resourceType: 'Appointment',
      resourceId: updated.id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      changes: { reason: statusReason },
    });

    res.json({ success: true, appointment: updated });
  } catch (error) {
    next(error);
  }
});

// 5. Create Calendar Blocks
router.post('/blocks', authMiddleware, async (req: any, res, next) => {
  try {
    const { staffId, startTime, endTime, reason } = z.object({
      staffId: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      reason: z.string().min(3),
    }).parse(req.body);

    const block = await prisma.providerCalendarBlock.create({
      data: {
        staffId,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        reason,
      },
    });

    await logAudit({
      userId: req.user.userId,
      action: 'calendar.create_block',
      resourceType: 'ProviderCalendarBlock',
      resourceId: block.id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.status(201).json({ success: true, block });
  } catch (error) {
    next(error);
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// 6. SPECIALIST CLINICS DIRECTORY & GP-TO-SPECIALIST REFERRAL WORKFLOW
// ══════════════════════════════════════════════════════════════════════════════

// GET /api/appointments/specialist-clinics — returns configured specialist clinics + next clinic days + specialist doctors
router.get('/specialist-clinics', authMiddleware, async (req: any, res, next) => {
  try {
    const clinics = await getSpecialistClinics();
    const doctors = await prisma.staff.findMany({
      where: {
        OR: [
          { designation: { contains: 'Consultant', mode: 'insensitive' } },
          { designation: { contains: 'Surgeon', mode: 'insensitive' } },
          { designation: { contains: 'Specialist', mode: 'insensitive' } },
          { designation: { contains: 'Doctor', mode: 'insensitive' } },
          { designation: { contains: 'Physician', mode: 'insensitive' } },
          { designation: { contains: 'Medical Officer', mode: 'insensitive' } },
          { specialization: { not: null } },
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        designation: true,
        specialization: true,
        department: true,
      },
      orderBy: { firstName: 'asc' },
    });

    const enriched = clinics.map((c) => ({
      ...c,
      nextClinicDates: getNextClinicDates(c.clinicDays, 6),
    }));

    res.json({
      success: true,
      clinics: enriched,
      doctors: doctors.map((d) => ({
        id: d.id,
        fullName: `Dr. ${d.firstName} ${d.lastName}`.trim(),
        designation: d.designation || 'Specialist',
        specialization: d.specialization || '',
        department: d.department || '',
      })),
    });
  } catch (error) {
    next(error);
  }
});

// PUT /api/appointments/specialist-clinics — Admin updates Specialist Clinics & Clinic Days
router.put('/specialist-clinics', authMiddleware, async (req: any, res, next) => {
  try {
    const role = String(req.user?.role || '').toUpperCase();
    const allowed = ['SUPER_ADMIN', 'ADMIN', 'HOSPITAL_ADMIN', 'MEDICAL_DIRECTOR', 'DOCTOR', 'CONSULTANT'];
    if (!allowed.some((r) => role.includes(r))) {
      return res.status(403).json({ message: 'Only Admin or Medical Leadership can edit Specialist Clinic schedules.' });
    }
    const { clinics } = req.body as { clinics: SpecialistClinicConfig[] };
    if (!Array.isArray(clinics) || clinics.length === 0) {
      return res.status(400).json({ message: 'Please provide at least one specialist clinic.' });
    }
    const saved = await saveSpecialistClinics(clinics);
    await logAudit({
      userId: req.user?.userId || req.user?.id || 'system',
      action: 'specialist_clinics.update',
      resourceType: 'SystemConfig',
      resourceId: 'specialist_clinics_directory',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      changes: { count: saved.length },
    });
    res.json({
      success: true,
      clinics: saved.map((c) => ({ ...c, nextClinicDates: getNextClinicDates(c.clinicDays, 6) })),
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/appointments/specialist-referral — GP / Doctor books patient into a Specialist Clinic Day
router.post('/specialist-referral', authMiddleware, async (req: any, res, next) => {
  try {
    const {
      patientId,
      clinicId,
      clinicName,
      departmentLabel,
      staffId,
      specialistDoctorName,
      appointmentDate, // YYYY-MM-DD
      appointmentTime = '09:00',
      diagnosis,
      clinicalNotes,
      urgency = 'ROUTINE',
      referringDoctorName,
    } = req.body || {};

    if (!patientId || !appointmentDate || (!clinicId && !clinicName)) {
      return res.status(400).json({ message: 'patientId, specialist clinic, and appointmentDate are required.' });
    }

    const clinics = await getSpecialistClinics();
    const matchedClinic = clinics.find((c) => c.id === clinicId || c.name.toLowerCase() === String(clinicName || '').toLowerCase());
    const finalClinicName = matchedClinic?.name || clinicName;
    const finalDeptLabel = matchedClinic?.departmentLabel || departmentLabel || 'Specialist Clinic';

    let finalSpecialistName = specialistDoctorName || matchedClinic?.defaultDoctorName || 'Specialist Consultant';
    if (staffId) {
      const doc = await prisma.staff.findUnique({ where: { id: staffId } });
      if (doc) {
        finalSpecialistName = `Dr. ${doc.firstName} ${doc.lastName}${doc.designation ? ` (${doc.designation})` : ''}`;
      }
    }

    const startDt = new Date(`${appointmentDate}T${appointmentTime.length === 5 ? appointmentTime : '09:00'}:00`);
    const endDt = new Date(startDt.getTime() + 30 * 60000);
    const apptNum = `SPEC-${Date.now().toString().slice(-6)}`;

    let refDocName = referringDoctorName;
    if (!refDocName && (req.user?.staffId || req.user?.userId || req.user?.id)) {
      const refStaff = await prisma.staff.findFirst({
        where: { OR: [{ id: req.user?.staffId || '' }, { userId: req.user?.userId || req.user?.id || '' }] },
      });
      if (refStaff) refDocName = `Dr. ${refStaff.firstName} ${refStaff.lastName}`;
    }
    refDocName = refDocName || req.user?.name || 'Referring Doctor (GP)';

    const metadata = {
      type: 'SPECIALIST_REFERRAL',
      clinicId: matchedClinic?.id || null,
      clinicName: finalClinicName,
      department: matchedClinic?.department || 'GENERAL',
      departmentLabel: finalDeptLabel,
      specialistDoctorName: finalSpecialistName,
      referringDoctorName: refDocName,
      diagnosis: diagnosis || '',
      clinicalNotes: clinicalNotes || '',
      urgency,
      clinicDays: matchedClinic?.clinicDays || [],
      consultationFeeNgn: matchedClinic?.consultationFeeNgn || 5000,
      location: matchedClinic?.location || 'Specialist Outpatient Suite',
    };

    const appointment = await prisma.appointment.create({
      data: {
        patientId,
        staffId: staffId || null,
        serviceType: finalClinicName,
        appointmentType: 'SPECIALIST',
        visitType: 'SCHEDULED',
        status: AppointmentStatus.BOOKED,
        start: startDt,
        end: endDt,
        duration: 30,
        appointmentNumber: apptNum,
        reasonText: diagnosis || clinicalNotes || `Referred to ${finalClinicName}`,
        comment: JSON.stringify(metadata),
      },
      include: {
        patient: true,
        staff: true,
      },
    });

    // Archive finalized referral note in EMR so specialist & future doctors see the GP's handoff
    try {
      let authorId = req.user?.staffId || req.user?.userId || req.user?.id || 'system-referral';
      const staffRec = await prisma.staff.findFirst({
        where: { OR: [{ id: authorId }, { userId: authorId }] },
        select: { id: true },
      });
      if (staffRec) authorId = staffRec.id;

      await prisma.consultationNote.create({
        data: {
          patientId,
          authorId,
          subjective: `Internal Specialist Clinic Referral → ${finalClinicName} (${finalDeptLabel})`,
          objective: `Booked Date: ${startDt.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })} at ${appointmentTime} | Specialist: ${finalSpecialistName} | Urgency: ${urgency} | Ref #: ${apptNum}`,
          assessment: diagnosis || `Specialist evaluation at ${finalClinicName}`,
          plan: `Referred by ${refDocName}.\n${clinicalNotes || 'Please review patient on scheduled specialist clinic day.'}`,
          isFinalized: true,
        },
      });
    } catch (noteErr) {
      console.warn('[SpecialistReferral] Non-fatal EMR archive error:', noteErr);
    }

    await logAudit({
      userId: req.user?.userId || req.user?.id || 'system',
      action: 'appointment.specialist_referral',
      resourceType: 'Appointment',
      resourceId: appointment.id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      changes: { clinic: finalClinicName, date: appointmentDate, specialist: finalSpecialistName },
    });

    res.status(201).json({
      success: true,
      appointment: {
        ...appointment,
        referralMeta: metadata,
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/appointments/patient/:patientId/upcoming-specialist — Called by Medical Records during Check-In!
router.get('/patient/:patientId/upcoming-specialist', authMiddleware, async (req: any, res, next) => {
  try {
    const { patientId } = req.params;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const windowStart = new Date(startOfToday.getTime() - 2 * 24 * 60 * 60 * 1000);
    const windowEnd = new Date(startOfToday.getTime() + 45 * 24 * 60 * 60 * 1000);

    const appts = await prisma.appointment.findMany({
      where: {
        patientId,
        status: { in: [AppointmentStatus.BOOKED, AppointmentStatus.PENDING] },
        start: { gte: windowStart, lte: windowEnd },
      },
      include: { staff: true },
      orderBy: { start: 'asc' },
    });

    const clinics = await getSpecialistClinics();

    const formatted = appts.map((a) => {
      let meta: any = {};
      try {
        if (a.comment && a.comment.trim().startsWith('{')) {
          meta = JSON.parse(a.comment);
        }
      } catch {
        meta = {};
      }

      const apptDayStart = new Date(a.start.getFullYear(), a.start.getMonth(), a.start.getDate(), 0, 0, 0, 0);
      const daysDiff = Math.round((apptDayStart.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000));
      const matchedClinic = clinics.find(
        (c) => c.id === meta.clinicId || c.name.toLowerCase() === String(a.serviceType || '').toLowerCase()
      );
      const isSpecialist = a.appointmentType === 'SPECIALIST' || meta.type === 'SPECIALIST_REFERRAL' || !!matchedClinic;

      return {
        id: a.id,
        appointmentNumber: a.appointmentNumber,
        status: a.status,
        start: a.start,
        isSpecialist,
        isToday: daysDiff === 0,
        isWrongDay: daysDiff !== 0,
        daysDiff,
        clinicId: meta.clinicId || matchedClinic?.id || null,
        clinicName: meta.clinicName || a.serviceType || 'Specialist Clinic',
        departmentLabel: meta.departmentLabel || matchedClinic?.departmentLabel || 'Specialist Outpatient Clinic',
        clinicDays: meta.clinicDays || matchedClinic?.clinicDays || [],
        location: meta.location || matchedClinic?.location || 'Specialist Outpatient Suite',
        specialistDoctorId: a.staffId || null,
        specialistDoctorName: a.staff
          ? `Dr. ${a.staff.firstName} ${a.staff.lastName}${a.staff.designation ? ` (${a.staff.designation})` : ''}`
          : meta.specialistDoctorName || matchedClinic?.defaultDoctorName || 'Assigned Specialist',
        referringDoctorName: meta.referringDoctorName || 'Referring Clinician',
        diagnosis: meta.diagnosis || a.reasonText || '',
        clinicalNotes: meta.clinicalNotes || '',
        urgency: meta.urgency || 'ROUTINE',
        consultationFeeNgn: meta.consultationFeeNgn || matchedClinic?.consultationFeeNgn || 5000,
      };
    });

    // Prioritize specialist referrals & today's appointments first
    formatted.sort((x, y) => {
      if (x.isSpecialist !== y.isSpecialist) return x.isSpecialist ? -1 : 1;
      if (x.isToday !== y.isToday) return x.isToday ? -1 : 1;
      return Math.abs(x.daysDiff) - Math.abs(y.daysDiff);
    });

    res.json({ success: true, appointments: formatted });
  } catch (error) {
    next(error);
  }
});

// POST /api/appointments/:id/specialist-checkin — Marks specialist appointment as FULFILLED when Records checks in
router.post('/:id/specialist-checkin', authMiddleware, async (req: any, res, next) => {
  try {
    const updated = await prisma.appointment.update({
      where: { id: req.params.id },
      data: { status: AppointmentStatus.FULFILLED },
    });
    res.json({ success: true, appointment: updated });
  } catch (error) {
    next(error);
  }
});

export default router;
