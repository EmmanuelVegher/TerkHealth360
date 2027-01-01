import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { AssignmentReturn, CheckCircle, Inventory2 } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';

interface PharmacyDrugReturnModalProps {
  open: boolean;
  onClose: () => void;
  prescription: any | null;
  onSubmitted?: () => void;
}

interface ReturnDraftItem {
  itemId: string;
  medicationId: string | null;
  drugName: string;
  baseQtyDispensed: number; // raw qty saved on prescription
  baseUnitPrice: number; // price per base unit
  unitLabel: string; // e.g. 'Tablet', 'Capsule', 'Vial', 'Bottle', 'Pack'
  unitsPerPack: number; // e.g. 10 tabs per card/pack
  supportsCountedSplit: boolean;
  returnMode: 'PACK' | 'COUNTED';
  qtyReturned: number;
}

const inferUnitLabel = (it: any): string => {
  const dispUnit = String(it.medication?.dispensingUnit || '').trim();
  if (dispUnit) return dispUnit;
  const form = `${it.dosageForm || ''} ${it.medication?.dosageForm || ''} ${it.dose || ''} ${it.medication?.genericName || ''}`.toLowerCase();
  if (form.includes('tab')) return 'Tablet';
  if (form.includes('cap')) return 'Capsule';
  if (form.includes('vial')) return 'Vial';
  if (form.includes('amp')) return 'Ampoule';
  if (form.includes('syrup') || form.includes('susp') || form.includes('bottle') || form.includes('ml')) return 'Bottle';
  if (form.includes('sachet')) return 'Sachet';
  if (form.includes('infusion') || form.includes('bag')) return 'Bag';
  return 'Unit';
};

export const PharmacyDrugReturnModal: React.FC<PharmacyDrugReturnModalProps> = ({
  open,
  onClose,
  prescription,
  onSubmitted,
}) => {
  const { enqueueSnackbar } = useSnackbar();
  const [items, setItems] = useState<ReturnDraftItem[]>([]);
  const [returnCondition, setReturnCondition] = useState<'INTACT_RESALABLE' | 'OPENED_QUARANTINE'>('INTACT_RESALABLE');
  const [returnReason, setReturnReason] = useState('');
  const [returnedByName, setReturnedByName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !prescription) return;
    const rawItems = prescription.items || [];
    const totalDispAll = rawItems.reduce(
      (s: number, x: any) => s + Math.max(1, Number(x.quantityDispensed || x.quantityPrescribed || x.quantity || 1)),
      0
    );
    const rxTotal = Number(prescription.totalCost || prescription.totalAmount || prescription.total || 0);

    const mapped: ReturnDraftItem[] = rawItems.map((it: any) => {
      const qty = Math.max(1, Number(it.quantityDispensed || it.quantityPrescribed || it.quantity || 1));
      const unitLabel = inferUnitLabel(it);
      const allowSplit = Boolean(it.medication?.allowSplitDispensing);
      const unitsPerPack = Math.max(1, Number(it.medication?.unitsPerPack || (unitLabel === 'Tablet' || unitLabel === 'Capsule' ? 10 : 1)));
      const splitUnitPrice = Number(it.medication?.unitSellingPrice || 0);

      const directUnit = Number(
        (allowSplit && splitUnitPrice > 0 ? splitUnitPrice : 0) ||
        it.unitPrice ||
        it.medication?.sellingPrice ||
        it.medication?.unitPrice ||
        it.medication?.unitCost ||
        (it.totalPrice && qty > 0 ? Number(it.totalPrice) / qty : 0) ||
        0
      );
      const baseUnitPrice = directUnit > 0 ? directUnit : (rxTotal > 0 && totalDispAll > 0 ? Math.round(rxTotal / totalDispAll) : 0);

      // If dispensed as 1 whole pack/card for a countable drug (Tablet/Capsule/Vial/Sachet), offer Pack vs Counted toggle!
      const isCountableForm = ['Tablet', 'Capsule', 'Vial', 'Ampoule', 'Sachet'].includes(unitLabel);
      const supportsCountedSplit = qty === 1 && !allowSplit && (unitsPerPack > 1 || isCountableForm);

      const name =
        it.medication?.brandName
          ? `${it.medication.genericName} (${it.medication.brandName})`
          : (it.medication?.genericName || it.drugName || it.name || 'Medication');

      return {
        itemId: it.id,
        medicationId: it.medicationId || it.medication?.id || null,
        drugName: name,
        baseQtyDispensed: qty,
        baseUnitPrice,
        unitLabel,
        unitsPerPack: unitsPerPack > 1 ? unitsPerPack : 10,
        supportsCountedSplit,
        returnMode: 'PACK',
        qtyReturned: 0,
      };
    });
    setItems(mapped);
    setReturnCondition('INTACT_RESALABLE');
    setReturnReason('');
    setReturnedByName('');
  }, [open, prescription]);

  const getEffectiveMetrics = (it: ReturnDraftItem) => {
    if (it.supportsCountedSplit && it.returnMode === 'COUNTED') {
      const maxQty = it.baseQtyDispensed * it.unitsPerPack;
      const effUnitPrice = it.unitsPerPack > 0 ? Number((it.baseUnitPrice / it.unitsPerPack).toFixed(2)) : it.baseUnitPrice;
      return {
        maxQty,
        effUnitPrice,
        displayUnit: `${it.unitLabel}(s)`,
        refund: Math.round(it.qtyReturned * effUnitPrice),
      };
    }
    return {
      maxQty: it.baseQtyDispensed,
      effUnitPrice: it.baseUnitPrice,
      displayUnit: it.supportsCountedSplit ? 'Pack(s)' : `${it.unitLabel}(s)`,
      refund: Math.round(it.qtyReturned * it.baseUnitPrice),
    };
  };

  const totalRefund = useMemo(
    () => items.reduce((sum, it) => sum + getEffectiveMetrics(it).refund, 0),
    [items]
  );

  const anyReturned = useMemo(() => items.some((it) => it.qtyReturned > 0), [items]);

  const handleQtyChange = (idx: number, raw: string) => {
    const val = Math.max(0, Math.round(Number(raw || 0)));
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const { maxQty } = getEffectiveMetrics(it);
        return { ...it, qtyReturned: Math.min(maxQty, val) };
      })
    );
  };

  const handleModeChange = (idx: number, nextMode: 'PACK' | 'COUNTED') => {
    if (!nextMode) return;
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, returnMode: nextMode, qtyReturned: 0 } : it))
    );
  };

  const handleUnitsPerPackChange = (idx: number, raw: string) => {
    const val = Math.max(2, Math.min(500, Math.round(Number(raw || 10))));
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, unitsPerPack: val, qtyReturned: Math.min(it.qtyReturned, it.baseQtyDispensed * val) } : it))
    );
  };

  const handleSubmit = async () => {
    if (!prescription || !anyReturned) {
      enqueueSnackbar('Enter a returned quantity greater than 0 for at least one drug.', { variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const patName = prescription.patient
        ? `${prescription.patient.firstName || ''} ${prescription.patient.lastName || ''}`.trim()
        : (prescription.patientName || 'Patient');

      const payloadItems = items
        .filter((it) => it.qtyReturned > 0)
        .map((it) => {
          const m = getEffectiveMetrics(it);
          return {
            itemId: it.itemId,
            medicationId: it.medicationId,
            drugName: it.drugName,
            qtyDispensed: m.maxQty,
            qtyReturned: it.qtyReturned,
            unitPrice: m.effUnitPrice,
            unitLabel: m.displayUnit,
            returnMode: it.returnMode,
          };
        });

      const res = await api.post('/pharmacy/returns', {
        prescriptionId: prescription.id,
        prescriptionNumber: prescription.prescriptionNumber || '',
        patientId: prescription.patientId || prescription.patient?.id,
        patientName: patName,
        patientMrn: prescription.patient?.patientNumber || '',
        items: payloadItems,
        returnCondition,
        returnReason: returnReason.trim() || 'Unused ward / patient medication returned',
        returnedByName: returnedByName.trim() || 'Ward Nurse / Patient',
      });
      enqueueSnackbar(res.data?.message || 'Unused drug return logged & Credit Note sent to Cashier!', { variant: 'success' });
      onClose();
      if (onSubmitted) onSubmitted();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to log unused drug return', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !submitting && onClose()} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 900, bgcolor: '#b45309', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
        <AssignmentReturn /> Return Unused Drugs &amp; Generate Cashier Credit Note
      </DialogTitle>
      <DialogContent sx={{ mt: 2 }}>
        <Stack spacing={2}>
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            Enter the exact unused quantity returned (by <strong>Counted Tablets/Units</strong> or <strong>Whole Pack</strong>). Intact/sealed items are automatically <strong>restocked into Pharmacy Inventory</strong>, and the locked Master Catalog Credit Note is sent to Cashier (<strong>/billing/billing/refunds</strong>) for Unit Lead approval.
          </Alert>

          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <Typography variant="body2" fontWeight={800}>
              Prescription: {prescription?.prescriptionNumber || '—'} · Patient:{' '}
              {prescription?.patient
                ? `${prescription.patient.firstName || ''} ${prescription.patient.lastName || ''}`.trim()
                : 'Patient'}
            </Typography>
          </Box>

          <TableContainer sx={{ border: '1px solid #e2e8f0', borderRadius: 2, overflowX: 'auto' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#1e293b', '& .MuiTableCell-head': { color: '#ffffff !important', fontWeight: 800 } }}>
                <TableRow>
                  <TableCell>Medication &amp; Unit Mode</TableCell>
                  <TableCell align="center">Dispensed</TableCell>
                  <TableCell align="right">Unit Price</TableCell>
                  <TableCell align="center">Qty Returned</TableCell>
                  <TableCell align="right">Refund (₦)</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((it, idx) => {
                  const m = getEffectiveMetrics(it);
                  return (
                    <TableRow key={it.itemId || idx}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{it.drugName}</Typography>
                        {it.supportsCountedSplit && (
                          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.75 }}>
                            <ToggleButtonGroup
                              size="small"
                              exclusive
                              value={it.returnMode}
                              onChange={(_e, val) => handleModeChange(idx, val)}
                              sx={{ '& .MuiToggleButton-root': { py: 0.2, px: 1, fontSize: '0.68rem', fontWeight: 800, textTransform: 'none' } }}
                            >
                              <ToggleButton value="PACK">Whole Pack</ToggleButton>
                              <ToggleButton value="COUNTED">Counted {it.unitLabel}s</ToggleButton>
                            </ToggleButtonGroup>
                            {it.returnMode === 'COUNTED' && (
                              <TextField
                                label={`${it.unitLabel}s/Pack`}
                                type="number"
                                size="small"
                                inputProps={{ min: 2, max: 500 }}
                                value={it.unitsPerPack}
                                onChange={(e) => handleUnitsPerPackChange(idx, e.target.value)}
                                sx={{ width: 95, '& input': { py: 0.4, fontSize: '0.75rem' } }}
                              />
                            )}
                          </Stack>
                        )}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          label={`${m.maxQty} ${m.displayUnit}`}
                          size="small"
                          sx={{ fontWeight: 800, fontSize: '0.72rem' }}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" fontWeight={700}>₦{m.effUnitPrice.toLocaleString()}</Typography>
                        <Typography variant="caption" color="text.secondary">per {m.displayUnit.replace('(s)', '')}</Typography>
                      </TableCell>
                      <TableCell align="center" sx={{ width: 140 }}>
                        <TextField
                          type="number"
                          size="small"
                          inputProps={{ min: 0, max: m.maxQty, step: 1 }}
                          value={it.qtyReturned}
                          onChange={(e) => handleQtyChange(idx, e.target.value)}
                          helperText={`max ${m.maxQty}`}
                          sx={{ width: 96 }}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: it.qtyReturned > 0 ? '#059669' : 'text.secondary', whiteSpace: 'nowrap' }}>
                        ₦{m.refund.toLocaleString()}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <FormControl fullWidth size="small">
              <InputLabel>Physical Return Condition *</InputLabel>
              <Select
                label="Physical Return Condition *"
                value={returnCondition}
                onChange={(e) => setReturnCondition(e.target.value as any)}
              >
                <MenuItem value="INTACT_RESALABLE">
                  ✅ Intact / Sealed &amp; Valid Expiry (Auto-Restock to Dispensary Inventory)
                </MenuItem>
                <MenuItem value="OPENED_QUARANTINE">
                  ⚠️ Opened / Loose / Damaged (Quarantine Write-Off — Do Not Restock)
                </MenuItem>
              </Select>
            </FormControl>

            <TextField
              label="Returned By (Nurse / Relative Name)"
              size="small"
              fullWidth
              value={returnedByName}
              onChange={(e) => setReturnedByName(e.target.value)}
              placeholder="e.g. Nurse Nneka Jane / Patient Relative"
            />
          </Stack>

          <TextField
            label="Reason for Return"
            size="small"
            fullWidth
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            placeholder="e.g. Patient discharged early; doctor changed regimen; excess tablets unused"
          />

          <Box sx={{ p: 2, borderRadius: 2, bgcolor: '#ecfdf5', border: '1.5px solid #10b981', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Inventory2 sx={{ color: '#059669' }} />
              <Typography variant="body2" fontWeight={800} color="#065f46">
                Recalculated Refund / Credit Note Value (Locked for Cashier):
              </Typography>
            </Stack>
            <Typography variant="h6" fontWeight={900} color="#065f46">
              ₦{totalRefund.toLocaleString()}
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button
          variant="contained"
          color="warning"
          startIcon={<CheckCircle />}
          onClick={handleSubmit}
          disabled={submitting || !anyReturned}
          sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
        >
          {submitting ? 'Processing...' : `Confirm Return & Send ₦${totalRefund.toLocaleString()} Credit Note to Cashier`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
