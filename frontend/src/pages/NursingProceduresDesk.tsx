import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Paper,
  Typography,
  Stack,
  Grid,
  Button,
  TextField,
  InputAdornment,
  IconButton,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  Alert,
  MenuItem,
  Autocomplete,
} from '@mui/material';
import {
  Search,
  Close,
  Refresh,
  Air,
  PlayArrow,
  Stop,
  CheckCircle,
  Add,
  Healing,
  NotificationsActive,
  ReceiptLong,
} from '@mui/icons-material';
import { api } from '../services/api';
import { useSnackbar } from 'notistack';
import { useLiveDataRefresh } from '../utils/liveDataEvents';

export interface NursingProcedureCatalogItem {
  id: string;
  code: string;
  name: string;
  category: string;
  price: number;
  description: string;
  isOxygen: boolean;
  isRespiratory: boolean;
}

interface ProcedureOrderRow {
  id: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  wardName: string;
  serviceCode: string;
  procedureName: string;
  procedureType: 'OXYGEN' | 'NEBULIZER' | 'SUCTION' | 'PROCEDURE';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  orderedByName: string;
  orderedByRole: string;
  performedByName: string | null;
  flowRateLpm: string | null;
  deliveryDevice: string | null;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  invoiceNo: string | null;
  billingStatus: string;
  clinicalNotes: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

function formatElapsed(startedAt?: string | null, tick?: number): string {
  void tick;
  if (!startedAt) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${hrs}h ${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
}

/**
 * Reusable Doctor / Nurse Quick-Order Dialog for Oxygen, Nebulizer, Suction, Wound Dressing, Circumcision, etc.
 * Can be mounted inside IPD, Emergency, OPD, or Nursing Procedures Desk.
 */
export const OrderNursingProcedureDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  patient?: { id: string; name: string; mrn?: string; wardName?: string } | null;
  mode?: 'DOCTOR_ORDER' | 'NURSE_DIRECT';
  onSuccess?: () => void;
}> = ({ open, onClose, patient, mode = 'DOCTOR_ORDER', onSuccess }) => {
  const { enqueueSnackbar } = useSnackbar();
  const [catalog, setCatalog] = useState<NursingProcedureCatalogItem[]>([]);
  const [patientsList, setPatientsList] = useState<any[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<any | null>(null);
  const [serviceCode, setServiceCode] = useState<string>('OXY-HOURLY');
  const [flowRateLpm, setFlowRateLpm] = useState<string>('4');
  const [deliveryDevice, setDeliveryDevice] = useState<string>('Nasal Prongs');
  const [quantity, setQuantity] = useState<number>(1);
  const [clinicalNotes, setClinicalNotes] = useState<string>('');
  const [executionMode, setExecutionMode] = useState<'DISPATCH' | 'START_TIMER' | 'COMPLETE_NOW'>(
    mode === 'NURSE_DIRECT' ? 'COMPLETE_NOW' : 'DISPATCH'
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setExecutionMode(mode === 'NURSE_DIRECT' ? 'COMPLETE_NOW' : 'DISPATCH');
    setQuantity(1);
    setClinicalNotes('');
    api
      .get('/nursing/procedures/catalog')
      .then(res => {
        const items: NursingProcedureCatalogItem[] = res.data?.data || [];
        setCatalog(items);
        if (items.length > 0 && !items.some(i => i.code === serviceCode)) {
          setServiceCode(items[0].code);
        }
      })
      .catch(() => {});

    if (!patient) {
      api
        .get('/patients?limit=120')
        .then(res => {
          const list = Array.isArray(res.data) ? res.data : res.data?.data || res.data?.patients || [];
          setPatientsList(list);
        })
        .catch(() => {});
    }
  }, [open, patient, mode]);

  const selectedService = useMemo(() => catalog.find(c => c.code === serviceCode) || null, [catalog, serviceCode]);
  const estimatedCost = (selectedService?.price || 0) * (Number(quantity) || 1);

  const handleSubmit = async () => {
    const targetPatientId = patient?.id || selectedPatient?.id;
    if (!targetPatientId) {
      enqueueSnackbar('Please select a patient.', { variant: 'warning' });
      return;
    }
    if (!serviceCode) {
      enqueueSnackbar('Please select a procedure or equipment service.', { variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/nursing/procedures/order', {
        patientId: targetPatientId,
        serviceCode,
        procedureName: selectedService?.name,
        wardName: patient?.wardName || 'Nursing Procedures Desk',
        flowRateLpm: selectedService?.isOxygen ? flowRateLpm : undefined,
        deliveryDevice: selectedService?.isOxygen ? deliveryDevice : undefined,
        quantity: Number(quantity) || 1,
        clinicalNotes: clinicalNotes.trim() || undefined,
        completeImmediately: executionMode === 'COMPLETE_NOW',
        startImmediately: executionMode === 'START_TIMER',
      });
      enqueueSnackbar(res.data?.message || 'Procedure order submitted successfully.', { variant: 'success' });
      onSuccess?.();
      onClose();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to submit procedure order', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !submitting && onClose()} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 800, bgcolor: '#0f766e', color: '#fff' }}>
        {mode === 'DOCTOR_ORDER'
          ? '🫁 Order Oxygen, Nebulizer, Suction or Nursing Procedure'
          : '🩹 Log Nursing Procedure / Equipment Therapy & Bill Patient'}
      </DialogTitle>
      <DialogContent dividers sx={{ pt: 2 }}>
        <Stack spacing={2}>
          {patient ? (
            <Alert severity="info" sx={{ borderRadius: 2, py: 0.5 }}>
              <Typography variant="body2" fontWeight={800}>
                {patient.name} {patient.mrn ? `(${patient.mrn})` : ''}
              </Typography>
              {patient.wardName && (
                <Typography variant="caption" display="block">Location: {patient.wardName}</Typography>
              )}
            </Alert>
          ) : (
            <Autocomplete
              options={patientsList}
              getOptionLabel={(o: any) =>
                `${o.firstName || ''} ${o.lastName || ''} (${o.patientNumber || o.id?.slice(0, 6)})`.trim()
              }
              value={selectedPatient}
              onChange={(_, val) => setSelectedPatient(val)}
              renderInput={params => (
                <TextField {...params} size="small" required label="Select Patient *" placeholder="Search by name or MRN..." />
              )}
            />
          )}

          <TextField
            select
            fullWidth
            size="small"
            required
            label="Procedure / Respiratory Equipment (Charge Master) *"
            value={serviceCode}
            onChange={e => setServiceCode(e.target.value)}
          >
            {catalog.map(item => (
              <MenuItem key={item.code} value={item.code}>
                <Stack direction="row" justifyContent="space-between" sx={{ width: '100%' }} gap={2}>
                  <span>{item.name}</span>
                  <strong>₦{item.price.toLocaleString()}</strong>
                </Stack>
              </MenuItem>
            ))}
          </TextField>

          {selectedService?.isOxygen && (
            <Grid container spacing={1.5}>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="Oxygen Flow Rate (L/min)"
                  placeholder="e.g. 4"
                  value={flowRateLpm}
                  onChange={e => setFlowRateLpm(e.target.value)}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Delivery Device"
                  value={deliveryDevice}
                  onChange={e => setDeliveryDevice(e.target.value)}
                >
                  <MenuItem value="Nasal Prongs">Nasal Prongs</MenuItem>
                  <MenuItem value="Simple Face Mask">Simple Face Mask</MenuItem>
                  <MenuItem value="Non-Rebreather Mask">Non-Rebreather Mask</MenuItem>
                  <MenuItem value="Venturi Mask">Venturi Mask</MenuItem>
                  <MenuItem value="Oxygen Tent / Hood">Oxygen Tent / Hood</MenuItem>
                </TextField>
              </Grid>
            </Grid>
          )}

          <Grid container spacing={1.5} alignItems="center">
            <Grid item xs={6}>
              <TextField
                fullWidth
                size="small"
                type="number"
                inputProps={{ min: 1, step: 1 }}
                label={selectedService?.code === 'OXY-HOURLY' ? 'Estimated Hours / Units' : 'Quantity / Sessions'}
                value={quantity}
                onChange={e => setQuantity(Math.max(1, Number(e.target.value) || 1))}
              />
            </Grid>
            <Grid item xs={6}>
              <Paper variant="outlined" sx={{ p: 1, borderRadius: 1.5, bgcolor: '#f0fdf4', borderColor: '#bbf7d0', textAlign: 'center' }}>
                <Typography variant="caption" color="text.secondary" display="block">Charge Master Total</Typography>
                <Typography variant="subtitle1" fontWeight={900} color="success.dark">
                  ₦{estimatedCost.toLocaleString()}
                </Typography>
              </Paper>
            </Grid>
          </Grid>

          {mode === 'NURSE_DIRECT' && (
            <TextField
              select
              fullWidth
              size="small"
              label="Action"
              value={executionMode}
              onChange={e => setExecutionMode(e.target.value as any)}
            >
              <MenuItem value="COMPLETE_NOW">✅ Log Procedure Done &amp; Bill Cashier Now</MenuItem>
              <MenuItem value="START_TIMER">⏱ Start Live Oxygen / Therapy Timer (Bill on Stop)</MenuItem>
              <MenuItem value="DISPATCH">📋 Queue as Pending Order</MenuItem>
            </TextField>
          )}

          <TextField
            fullWidth
            size="small"
            multiline
            rows={2}
            label="Clinical / Nursing Instructions & Notes"
            placeholder="e.g. Target SpO2 > 94%, nebulize with Salbutamol 2.5mg, or sterile post-op wound dressing..."
            value={clinicalNotes}
            onChange={e => setClinicalNotes(e.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 2.5, py: 1.5 }}>
        <Button onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button
          variant="contained"
          disabled={submitting}
          onClick={handleSubmit}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
          sx={{ fontWeight: 800, bgcolor: '#0f766e', '&:hover': { bgcolor: '#0d9488' } }}
        >
          {submitting
            ? 'Submitting...'
            : executionMode === 'COMPLETE_NOW'
            ? 'Log Procedure & Bill Cashier'
            : executionMode === 'START_TIMER'
            ? 'Start Therapy Timer'
            : 'Send Order to Nursing Desk'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const NursingProceduresDesk: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const [orders, setOrders] = useState<ProcedureOrderRow[]>([]);
  const [summary, setSummary] = useState({
    pendingOrders: 0,
    activeTimers: 0,
    completedToday: 0,
    totalBilledToday: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>('ALL');
  const [tick, setTick] = useState(0);

  // Modals
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<ProcedureOrderRow | null>(null);
  const [billableUnits, setBillableUnits] = useState<number>(1);
  const [completionNotes, setCompletionNotes] = useState<string>('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const fetchOrders = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/nursing/procedures');
      setOrders(res.data?.data || []);
      setSummary(
        res.data?.summary || { pendingOrders: 0, activeTimers: 0, completedToday: 0, totalBilledToday: 0 }
      );
    } catch {
      if (!silent) enqueueSnackbar('Failed to load Nursing Procedures & Oxygen Desk', { variant: 'error' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  // Live 1-second timer tick for running Oxygen therapies
  useEffect(() => {
    const id = window.setInterval(() => setTick(t => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  useLiveDataRefresh(() => fetchOrders(true), ['nursing', 'ipd', 'emergency', 'billing']);

  const handleStartOrder = async (order: ProcedureOrderRow) => {
    setSubmittingAction(true);
    try {
      const res = await api.post(`/nursing/procedures/${order.id}/start`, {
        flowRateLpm: order.flowRateLpm,
        deliveryDevice: order.deliveryDevice,
      });
      enqueueSnackbar(res.data?.message || 'Therapy started!', { variant: 'success' });
      await fetchOrders(true);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to start procedure', { variant: 'error' });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleOpenCompleteModal = (order: ProcedureOrderRow) => {
    let suggestedUnits = order.quantity || 1;
    if (order.serviceCode === 'OXY-HOURLY' && order.startedAt) {
      const hrs = (Date.now() - new Date(order.startedAt).getTime()) / (1000 * 60 * 60);
      suggestedUnits = Math.max(1, Math.ceil(hrs));
    }
    setCompleteTarget(order);
    setBillableUnits(suggestedUnits);
    setCompletionNotes('');
  };

  const handleConfirmComplete = async () => {
    if (!completeTarget) return;
    setSubmittingAction(true);
    try {
      const res = await api.post(`/nursing/procedures/${completeTarget.id}/complete`, {
        billableUnits: Math.max(1, Number(billableUnits) || 1),
        completionNotes: completionNotes.trim() || undefined,
      });
      enqueueSnackbar(res.data?.message || 'Procedure completed & billed to Cashier!', { variant: 'success' });
      setCompleteTarget(null);
      await fetchOrders(true);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to complete procedure', { variant: 'error' });
    } finally {
      setSubmittingAction(false);
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const hay = `${o.patientName} ${o.patientMrn} ${o.procedureName} ${o.wardName} ${o.orderedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2.5 } }}>
      {/* Header Banner */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          mb: 2.5,
          borderRadius: 3,
          background: 'linear-gradient(135deg, #0f766e 0%, #0369a1 100%)',
          color: '#fff',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
          <Box>
            <Typography variant="h5" fontWeight={900} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Air /> Nursing Procedures &amp; Oxygen / Respiratory Equipment Desk
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.9, mt: 0.35 }}>
              Doctor Oxygen, Nebulizer &amp; Suction Orders · Live Oxygen Timers · Wound Dressing, Circumcision &amp; Automated Cashier Billing
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => setNewOrderOpen(true)}
              sx={{ bgcolor: '#ffffff !important', backgroundImage: 'none !important', color: '#0f766e !important', fontWeight: 800, textTransform: 'none', borderRadius: 2, '&:hover': { bgcolor: '#f1f5f9 !important' } }}
            >
              Log Procedure / Oxygen
            </Button>
            <IconButton onClick={() => fetchOrders()} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)' }}>
              <Refresh />
            </IconButton>
          </Stack>
        </Stack>
      </Paper>

      {/* KPI Strip */}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #fca5a5', bgcolor: '#fef2f2' }}>
            <Typography variant="caption" fontWeight={800} color="error.main">PENDING DOCTOR ORDERS</Typography>
            <Typography variant="h4" fontWeight={900} color="error.main">{summary.pendingOrders}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #bae6fd', bgcolor: '#f0f9ff' }}>
            <Typography variant="caption" fontWeight={800} color="primary.dark">ACTIVE OXYGEN / TIMERS</Typography>
            <Typography variant="h4" fontWeight={900} color="primary.dark">{summary.activeTimers}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #bbf7d0', bgcolor: '#f0fdf4' }}>
            <Typography variant="caption" fontWeight={800} color="success.dark">COMPLETED TODAY</Typography>
            <Typography variant="h4" fontWeight={900} color="success.dark">{summary.completedToday}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
            <Typography variant="caption" fontWeight={800} color="text.secondary">BILLED TODAY</Typography>
            <Typography variant="h4" fontWeight={900} color="text.primary">₦{summary.totalBilledToday.toLocaleString()}</Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Filter Bar */}
      <Paper elevation={0} sx={{ p: 2, mb: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            placeholder="Search patient, MRN, Oxygen, Nebulizer, Wound Dressing, Circumcision, or ward..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            sx={{ flexGrow: 1 }}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Search fontSize="small" color="action" /></InputAdornment>,
              endAdornment: search ? (
                <InputAdornment position="end"><IconButton size="small" onClick={() => setSearch('')}><Close fontSize="small" /></IconButton></InputAdornment>
              ) : null,
            }}
          />
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
            {[
              { id: 'ALL', label: `All (${orders.length})` },
              { id: 'PENDING', label: `Pending (${summary.pendingOrders})` },
              { id: 'IN_PROGRESS', label: `Running (${summary.activeTimers})` },
              { id: 'COMPLETED', label: 'Completed' },
            ].map(f => (
              <Chip
                key={f.id}
                label={f.label}
                color={statusFilter === f.id ? 'primary' : 'default'}
                variant={statusFilter === f.id ? 'filled' : 'outlined'}
                onClick={() => setStatusFilter(f.id as any)}
                sx={{ fontWeight: 700, cursor: 'pointer' }}
              />
            ))}
          </Stack>
        </Stack>
      </Paper>

      {/* Orders & Procedures Table */}
      <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0' }}>
        {loading ? (
          <Box sx={{ p: 6, textAlign: 'center' }}><CircularProgress /></Box>
        ) : filteredOrders.length === 0 ? (
          <Box sx={{ p: 5, textAlign: 'center' }}>
            <Healing sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
            <Typography variant="subtitle1" fontWeight={700}>No nursing procedures or oxygen orders yet</Typography>
            <Typography variant="caption" color="text.secondary">
              Doctor orders from IPD/Emergency appear here automatically, or click &ldquo;Log Procedure / Oxygen&rdquo; above.
            </Typography>
          </Box>
        ) : (
          <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 800, width: '20%' }}>Patient &amp; Ward</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '24%' }}>Procedure / Equipment</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '18%' }}>Status &amp; Timer</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '18%' }}>Billing &amp; Invoice</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '20%' }} align="right">Nursing Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredOrders.map(o => (
                <TableRow
                  key={o.id}
                  hover
                  sx={{
                    bgcolor:
                      o.status === 'PENDING'
                        ? 'rgba(254, 242, 242, 0.55)'
                        : o.status === 'IN_PROGRESS'
                        ? 'rgba(240, 249, 255, 0.7)'
                        : '#fff',
                  }}
                >
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={800}>{o.patientName}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {o.patientMrn} · {o.wardName}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={800}>{o.procedureName}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      Ordered by <strong>{o.orderedByName}</strong>{o.orderedByRole ? ` (${o.orderedByRole})` : ''}
                      {o.flowRateLpm ? ` · ${o.flowRateLpm} L/min (${o.deliveryDevice || 'Nasal Prongs'})` : ''}
                    </Typography>
                    {o.clinicalNotes && (
                      <Typography variant="caption" sx={{ color: '#475569', fontStyle: 'italic' }} display="block">
                        {o.clinicalNotes}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    {o.status === 'PENDING' ? (
                      <Chip
                        size="small"
                        icon={<NotificationsActive sx={{ fontSize: '14px !important' }} />}
                        label="PENDING ORDER"
                        color="error"
                        sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                      />
                    ) : o.status === 'IN_PROGRESS' ? (
                      <>
                        <Chip
                          size="small"
                          icon={<Air sx={{ fontSize: '14px !important' }} />}
                          label={`RUNNING · ${formatElapsed(o.startedAt, tick)}`}
                          color="primary"
                          sx={{ fontWeight: 800, fontSize: '0.68rem', mb: 0.35 }}
                        />
                        <Typography variant="caption" color="text.secondary" display="block">
                          By {o.performedByName || 'Nurse'}
                        </Typography>
                      </>
                    ) : (
                      <>
                        <Chip
                          size="small"
                          icon={<CheckCircle sx={{ fontSize: '14px !important' }} />}
                          label={`COMPLETED (×${o.quantity})`}
                          color="success"
                          sx={{ fontWeight: 800, fontSize: '0.68rem', mb: 0.35 }}
                        />
                        <Typography variant="caption" color="text.secondary" display="block">
                          By {o.performedByName || 'Nurse'}
                        </Typography>
                      </>
                    )}
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={800}>
                      ₦{o.totalAmount.toLocaleString()}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {o.invoiceNo ? `Inv: ${o.invoiceNo}` : o.billingStatus.replace(/_/g, ' ')}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    {o.status === 'PENDING' && (
                      <Stack direction="row" spacing={0.75} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                        <Button
                          size="small"
                          variant="contained"
                          color="primary"
                          disabled={submittingAction}
                          startIcon={<PlayArrow />}
                          onClick={() => handleStartOrder(o)}
                          sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.72rem' }}
                        >
                          Accept &amp; Start
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="success"
                          disabled={submittingAction}
                          onClick={() => handleOpenCompleteModal(o)}
                          sx={{ fontWeight: 700, textTransform: 'none', borderRadius: 2, fontSize: '0.72rem' }}
                        >
                          Done &amp; Bill
                        </Button>
                      </Stack>
                    )}
                    {o.status === 'IN_PROGRESS' && (
                      <Button
                        size="small"
                        variant="contained"
                        color="error"
                        disabled={submittingAction}
                        startIcon={<Stop />}
                        onClick={() => handleOpenCompleteModal(o)}
                        sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.73rem' }}
                      >
                        Stop &amp; Bill Patient
                      </Button>
                    )}
                    {o.status === 'COMPLETED' && (
                      <Chip
                        size="small"
                        icon={<ReceiptLong sx={{ fontSize: '14px !important' }} />}
                        label="Billed"
                        variant="outlined"
                        color="success"
                        sx={{ fontWeight: 700, fontSize: '0.7rem' }}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableContainer>

      {/* Nurse Direct Procedure / Order Dialog */}
      <OrderNursingProcedureDialog
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        mode="NURSE_DIRECT"
        onSuccess={() => fetchOrders(true)}
      />

      {/* Complete / Stop Oxygen & Bill Confirmation Dialog */}
      <Dialog open={Boolean(completeTarget)} onClose={() => !submittingAction && setCompleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          {completeTarget?.status === 'IN_PROGRESS' ? 'Stop Therapy & Bill Patient' : 'Complete Procedure & Bill Patient'}
        </DialogTitle>
        <DialogContent dividers>
          {completeTarget && (
            <Stack spacing={2}>
              <Alert severity="info" sx={{ py: 0.75, borderRadius: 2 }}>
                <Typography variant="body2" fontWeight={800}>
                  {completeTarget.patientName} — {completeTarget.procedureName}
                </Typography>
                {completeTarget.startedAt && (
                  <Typography variant="caption" display="block">
                    Running Time: <strong>{formatElapsed(completeTarget.startedAt, tick)}</strong> · Rate: ₦{completeTarget.unitPrice.toLocaleString()}/unit
                  </Typography>
                )}
              </Alert>

              <TextField
                fullWidth
                size="small"
                type="number"
                inputProps={{ min: 1, step: 1 }}
                label={completeTarget.serviceCode === 'OXY-HOURLY' ? 'Billable Hours (Auto-Calculated)' : 'Billable Units / Sessions'}
                value={billableUnits}
                onChange={e => setBillableUnits(Math.max(1, Number(e.target.value) || 1))}
                helperText={`Total to bill Cashier: ₦${Math.round(completeTarget.unitPrice * (Number(billableUnits) || 1)).toLocaleString()}`}
              />

              <TextField
                fullWidth
                size="small"
                multiline
                rows={2}
                label="Nursing Completion Remarks"
                placeholder="e.g. Patient SpO2 stabilized at 98% on room air; oxygen discontinued."
                value={completionNotes}
                onChange={e => setCompletionNotes(e.target.value)}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setCompleteTarget(null)} disabled={submittingAction}>Cancel</Button>
          <Button
            variant="contained"
            color="success"
            disabled={submittingAction}
            startIcon={submittingAction ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
            onClick={handleConfirmComplete}
            sx={{ fontWeight: 800 }}
          >
            {submittingAction ? 'Billing...' : 'Confirm, Sync Chart & Bill'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default NursingProceduresDesk;
