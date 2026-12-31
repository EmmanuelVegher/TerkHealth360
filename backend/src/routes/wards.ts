import { Router } from 'express';
import { prisma } from '../prisma.js';
import { authMiddleware } from '../middleware/auth.js';
import { isHardResetActive } from '../utils/resetState.js';

const router = Router();

function isWardConfigAdmin(user: any): boolean {
  if (!user) return false;
  const roleStr = String(user.role || '').toUpperCase();
  const rolesArr = Array.isArray(user.roles) ? user.roles.map((r: any) => String(r || '').toUpperCase()) : [];
  const desig = String(user.designation || '').toLowerCase();
  return (
    roleStr === 'SUPER_ADMIN' ||
    roleStr === 'ADMIN' ||
    roleStr === 'HOSPITAL_ADMIN' ||
    roleStr === 'HOSPITAL_ADMINISTRATOR' ||
    rolesArr.some((r: string) => ['SUPER_ADMIN', 'ADMIN', 'HOSPITAL_ADMIN', 'HOSPITAL_ADMINISTRATOR'].includes(r)) ||
    desig.includes('hospital administrator') ||
    desig.includes('hospital admin') ||
    desig === 'admin' ||
    desig.includes('super admin')
  );
}

// ── GET /wards — list all wards ────────────────────────────────────────────────
router.get('/', authMiddleware, async (req, res, next) => {
  try {
    let wards = await prisma.ward.findMany({
      include: { beds: true },
      orderBy: { name: 'asc' },
    });

    // Auto-seed default wards if empty
    if (wards.length === 0 && !isHardResetActive()) {
      const defaultWards = [
        { name: 'General Ward', wardCategory: 'GENERAL', type: 'GENERAL', capacity: 10, description: 'General Medical & Surgical Inpatient Ward', color: '#3f51b5' },
        { name: 'ICU (Intensive Care Unit)', wardCategory: 'ICU', type: 'ICU', capacity: 6, description: 'Intensive Critical Care Monitoring Unit', color: '#f44336' },
        { name: 'Maternity Ward', wardCategory: 'MATERNITY', type: 'MATERNITY', capacity: 8, description: 'Antenatal, Labor & Postnatal Mother Care', color: '#e91e63' },
        { name: 'Paediatric Ward', wardCategory: 'PAEDIATRIC', type: 'PAEDIATRIC', capacity: 8, description: 'Pediatric Inpatient & Children Care', color: '#9c27b0' },
        { name: 'Emergency Ward', wardCategory: 'EMERGENCY', type: 'EMERGENCY', capacity: 6, description: 'Accident & Emergency Acute Stabilization Ward', color: '#ff9800' },
        { name: 'Main Operating Theatre & Surgical Suites', wardCategory: 'THEATRE', type: 'THEATRE', capacity: 6, description: 'Major surgical suites, operating room tables & PACU recovery bays', color: '#0f766e' },
        { name: 'Surgical Ward', wardCategory: 'SURGICAL', type: 'SURGICAL', capacity: 8, description: 'Post-Operative Surgical Recovery Ward', color: '#00bcd4' },
        { name: 'Private Ward', wardCategory: 'PRIVATE', type: 'PRIVATE', capacity: 5, description: 'Private & Executive VIP Rooms', color: '#4caf50' },
      ];

      for (const dw of defaultWards) {
        const createdWard = await prisma.ward.create({ data: dw });
        const prefix = dw.wardCategory.substring(0, 3).toUpperCase();
        const beds = Array.from({ length: dw.capacity }, (_, i) => ({
          number: `${prefix}-${String(i + 1).padStart(2, '0')}`,
          wardId: createdWard.id,
          status: 'AVAILABLE',
        }));
        await prisma.bed.createMany({ data: beds });
      }

      wards = await prisma.ward.findMany({
        include: { beds: true },
        orderBy: { name: 'asc' },
      });
    }

    const result = wards.map((w) => ({
      ...w,
      capacity: w.beds.length > 0 ? w.beds.length : w.capacity,
      totalBeds: w.beds.length,
      occupiedBeds: w.beds.filter((b) => b.status === 'OCCUPIED').length,
    }));

    res.json(result);
  } catch (error) {
    next(error);
  }
});

// ── POST /wards — create a ward (Admin / Hospital Administrator / Super Admin only) ──
router.post('/', authMiddleware, async (req: any, res, next) => {
  try {
    if (!isWardConfigAdmin(req.user)) {
      return res.status(403).json({ message: 'Only Hospital Administrator, Admin, or Super Admin can configure wards.' });
    }
    const { name, type, wardCategory, gender, capacity, description, color } = req.body;

    if (!name || !wardCategory) {
      return res.status(400).json({ message: 'name and wardCategory are required' });
    }

    const ward = await prisma.$transaction(async (tx) => {
      const w = await tx.ward.create({
        data: {
          name: name.trim(),
          type: type || wardCategory,
          wardCategory,
          gender: gender || null,
          capacity: parseInt(capacity) || 0,
          description: description || null,
          color: color || null,
        },
      });

      // Auto-create beds up to capacity
      const bedCount = parseInt(capacity) || 0;
      if (bedCount > 0) {
        const prefix = wardCategory.substring(0, 3).toUpperCase();
        const beds = Array.from({ length: bedCount }, (_, i) => ({
          number: `${prefix}-${String(i + 1).padStart(2, '0')}`,
          wardId: w.id,
          status: 'AVAILABLE',
        }));
        await tx.bed.createMany({ data: beds });
      }

      return w;
    });

    const result = await prisma.ward.findUnique({ where: { id: ward.id }, include: { beds: true } });
    res.status(201).json(result);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'A ward with that name already exists' });
    }
    next(error);
  }
});

// Helper: Ensure a ward's Bed records stay synchronized with its configured capacity
async function syncWardBedsToCapacity(tx: any, ward: { id: string; name: string; wardCategory?: string | null; capacity: number }) {
  const targetCap = Math.max(0, Number(ward.capacity) || 0);
  const existingBeds = await tx.bed.findMany({
    where: { wardId: ward.id },
    orderBy: { number: 'asc' },
  });

  if (existingBeds.length < targetCap) {
    const rawPrefix = (ward.wardCategory || ward.name || 'BED').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const prefix = (rawPrefix.substring(0, 3) || 'BED');
    const existingNums = new Set(existingBeds.map((b: any) => String(b.number).toUpperCase()));
    const toCreate: Array<{ number: string; wardId: string; status: string }> = [];
    let seq = 1;
    while (existingBeds.length + toCreate.length < targetCap) {
      const candidate = `${prefix}-${String(seq).padStart(2, '0')}`;
      seq++;
      if (!existingNums.has(candidate.toUpperCase())) {
        existingNums.add(candidate.toUpperCase());
        toCreate.push({ number: candidate, wardId: ward.id, status: 'AVAILABLE' });
      }
      if (seq > targetCap + 500) break;
    }
    if (toCreate.length > 0) {
      await tx.bed.createMany({ data: toCreate, skipDuplicates: true });
    }
  } else if (existingBeds.length > targetCap) {
    // Only trim unoccupied excess beds (never delete occupied beds)
    const excessCount = existingBeds.length - targetCap;
    const removable = existingBeds
      .filter((b: any) => b.status !== 'OCCUPIED')
      .reverse()
      .slice(0, excessCount);
    if (removable.length > 0) {
      await tx.bed.deleteMany({
        where: { id: { in: removable.map((b: any) => b.id) } },
      });
    }
  }
}

// ── PUT /wards/:id — update a ward (Admin / Hospital Administrator / Super Admin only) ──
router.put('/:id', authMiddleware, async (req: any, res, next) => {
  try {
    if (!isWardConfigAdmin(req.user)) {
      return res.status(403).json({ message: 'Only Hospital Administrator, Admin, or Super Admin can configure wards.' });
    }
    const { name, type, wardCategory, gender, capacity, description, color, isActive } = req.body;
    const parsedCapacity = capacity !== undefined && capacity !== '' ? Math.max(0, Number(capacity) || 0) : undefined;

    const ward = await prisma.$transaction(async (tx) => {
      const updated = await tx.ward.update({
        where: { id: req.params.id },
        data: {
          ...(name !== undefined ? { name: String(name).trim() } : {}),
          ...(type !== undefined || wardCategory !== undefined ? { type: type || wardCategory } : {}),
          ...(wardCategory !== undefined ? { wardCategory } : {}),
          ...(gender !== undefined ? { gender: gender || null } : {}),
          ...(parsedCapacity !== undefined ? { capacity: parsedCapacity } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(color !== undefined ? { color } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
        },
      });

      if (parsedCapacity !== undefined) {
        await syncWardBedsToCapacity(tx, updated);
      }

      const fresh = await tx.ward.findUnique({
        where: { id: updated.id },
        include: { beds: { orderBy: { number: 'asc' } } },
      });
      if (fresh && fresh.beds.length !== fresh.capacity) {
        await tx.ward.update({ where: { id: fresh.id }, data: { capacity: fresh.beds.length } });
      }
      return fresh ? { ...fresh, totalBeds: fresh.beds.length, capacity: fresh.beds.length } : fresh;
    });

    res.json(ward);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'A ward with that name already exists' });
    }
    next(error);
  }
});

// ── DELETE /wards/:id — delete or deactivate a ward (Admin / Hospital Administrator / Super Admin only) ──
router.delete('/:id', authMiddleware, async (req: any, res, next) => {
  try {
    if (!isWardConfigAdmin(req.user)) {
      return res.status(403).json({ message: 'Only Hospital Administrator, Admin, or Super Admin can delete wards.' });
    }
    const wardId = req.params.id;

    // Check if ward has occupied beds
    const occupiedBeds = await prisma.bed.count({
      where: { wardId, status: 'OCCUPIED' }
    });

    if (occupiedBeds > 0) {
      return res.status(400).json({ message: `Cannot delete ward containing ${occupiedBeds} occupied beds.` });
    }

    // Delete associated beds and remove ward
    await prisma.$transaction([
      prisma.bed.deleteMany({ where: { wardId } }),
      prisma.wardNurseRoster.deleteMany({ where: { wardId } }),
      prisma.ward.delete({ where: { id: wardId } })
    ]);

    res.json({ message: 'Ward deleted successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
