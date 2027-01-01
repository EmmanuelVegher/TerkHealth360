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
  FormControlLabel,
  Switch,
} from '@mui/material';
import {
  Search,
  Close,
  Refresh,
  Print,
  ChildCare,
  Verified,
  Add,
  PendingActions,
  Edit,
  Save,
  Lock,
  LockOpen,
} from '@mui/icons-material';
import { api } from '../services/api';
import { useSnackbar } from 'notistack';
import { useAuth } from '../contexts/AuthContext';
import { printOfficialBirthCertificate } from '../utils/birthCertificatePrint';

interface BirthCertRow {
  id: string;
  neonatalRecordId: string | null;
  source: string;
  isIssued: boolean;
  certificateNumber: string | null;
  childName: string;
  dateOfBirth: string;
  timeOfBirth: string;
  birthWeight: string;
  sex: string;
  fatherName: string;
  motherName: string;
  motherMrn: string;
  placeOfBirth: string;
  presentAddress: string;
  dateIssued: string;
  issuingOfficerName: string;
  printCount: number;
  lastPrintedAt: string | null;
  lastPrintedBy: string | null;
  deliveryType: string;
  birthAttendant: string;
}

const BirthCertificatesRegistry: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const { user } = useAuth();

  const [rows, setRows] = useState<BirthCertRow[]>([]);
  const [summary, setSummary] = useState({ totalBirths: 0, issuedCount: 0, pendingCount: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ISSUED'>('ALL');

  // Issue / Edit / Reprint Dialog State
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<'EDIT' | 'ISSUE'>('ISSUE');
  const [submitting, setSubmitting] = useState(false);
  const [activeRow, setActiveRow] = useState<BirthCertRow | null>(null);
  const [unlockClinicalFacts, setUnlockClinicalFacts] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [form, setForm] = useState({
    neonatalRecordId: '' as string | null,
    childName: '',
    dateOfBirth: '',
    timeOfBirth: '',
    birthWeight: '',
    sex: 'MALE',
    fatherName: '',
    motherName: '',
    motherMrn: '',
    placeOfBirth: 'Faith Foundation Mission Hospital, Nsukka',
    presentAddress: '',
    dateIssued: '',
    issuingOfficerName: '',
  });

  const defaultOfficerName = user?.firstName
    ? `${user.firstName} ${user.lastName || ''}`.trim()
    : user?.username || 'Records Officer';

  const fetchRegistry = async () => {
    setLoading(true);
    try {
      const res = await api.get('/maternity/birth-certificates');
      setRows(res.data?.data || []);
      setSummary(res.data?.summary || { totalBirths: 0, issuedCount: 0, pendingCount: 0 });
    } catch {
      enqueueSnackbar('Failed to load Birth Certificates Registry', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegistry();
  }, []);

  const isPlaceholderChildName = (name?: string) => {
    const n = String(name || '').trim();
    return !n || /^baby\s+of\b/i.test(n) || /^unnamed\b/i.test(n) || /\((PAT|FFH)-\d{4}-\d+\)/i.test(n);
  };

  const handleOpenIssueDialog = (row?: BirthCertRow, mode: 'EDIT' | 'ISSUE' = 'ISSUE') => {
    const todayStr = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    setDialogMode(mode);
    setUnlockClinicalFacts(!row?.neonatalRecordId);
    setCorrectionReason('');
    if (row) {
      setActiveRow(row);
      setForm({
        neonatalRecordId: row.neonatalRecordId,
        childName: row.childName || '',
        dateOfBirth: row.dateOfBirth || '',
        timeOfBirth: row.timeOfBirth || '',
        birthWeight: row.birthWeight || '',
        sex: row.sex || 'MALE',
        fatherName: row.fatherName || '',
        motherName: row.motherName || '',
        motherMrn: row.motherMrn || '',
        placeOfBirth: row.placeOfBirth || 'Faith Foundation Mission Hospital, Nsukka',
        presentAddress: row.presentAddress || '',
        dateIssued: row.dateIssued || todayStr,
        issuingOfficerName: row.issuingOfficerName || defaultOfficerName,
      });
    } else {
      setActiveRow(null);
      setForm({
        neonatalRecordId: null,
        childName: '',
        dateOfBirth: todayStr,
        timeOfBirth: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        birthWeight: '',
        sex: 'MALE',
        fatherName: '',
        motherName: '',
        motherMrn: '',
        placeOfBirth: 'Faith Foundation Mission Hospital, Nsukka',
        presentAddress: '',
        dateIssued: todayStr,
        issuingOfficerName: defaultOfficerName,
      });
    }
    setDialogOpen(true);
  };

  const hasClinicalFactsChanged = useMemo(() => {
    if (!activeRow?.neonatalRecordId) return false;
    return (
      form.dateOfBirth !== (activeRow.dateOfBirth || '') ||
      form.timeOfBirth !== (activeRow.timeOfBirth || '') ||
      form.birthWeight !== (activeRow.birthWeight || '') ||
      form.sex !== (activeRow.sex || 'MALE')
    );
  }, [activeRow, form.dateOfBirth, form.timeOfBirth, form.birthWeight, form.sex]);

  const handleSaveDetailsOnly = async () => {
    if (!form.childName.trim() || !form.motherName.trim()) {
      enqueueSnackbar('Please enter both Name of Child and Name of Mother.', { variant: 'warning' });
      return;
    }
    if (hasClinicalFactsChanged && !correctionReason.trim()) {
      enqueueSnackbar('Please enter a Correction Reason for modifying clinical delivery facts.', { variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/maternity/birth-certificates/issue', {
        ...form,
        saveOnly: true,
        clinicalFactsModified: hasClinicalFactsChanged,
        correctionReason: correctionReason.trim(),
      });
      const mpiNum = res.data?.mpiSyncedPatientNumber;
      enqueueSnackbar(
        mpiNum
          ? `✅ Child details saved & synced to MPI Patient Record (${mpiNum})!`
          : '✅ Birth Certificate details saved & audit logged!',
        { variant: 'success' }
      );
      setDialogOpen(false);
      await fetchRegistry();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save Birth Certificate details', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmIssueAndPrint = async () => {
    if (!form.childName.trim() || !form.motherName.trim()) {
      enqueueSnackbar('Please enter both Name of Child and Name of Mother.', { variant: 'warning' });
      return;
    }
    if (isPlaceholderChildName(form.childName)) {
      enqueueSnackbar('Please replace the temporary delivery placeholder ("Baby of ...") with the child\'s official full name before printing.', { variant: 'warning' });
      return;
    }
    if (hasClinicalFactsChanged && !correctionReason.trim()) {
      enqueueSnackbar('Please enter a Correction Reason for modifying clinical delivery facts.', { variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/maternity/birth-certificates/issue', {
        ...form,
        saveOnly: false,
        clinicalFactsModified: hasClinicalFactsChanged,
        correctionReason: correctionReason.trim(),
      });
      const issued = res.data?.data;
      enqueueSnackbar(
        issued?.printCount > 1
          ? `📜 Birth Certificate ${issued.certificateNumber} reprinted (Copy #${issued.printCount}) & audit logged.`
          : `✅ Birth Certificate ${issued?.certificateNumber} issued & synced to hospital records!`,
        { variant: 'success' }
      );
      setDialogOpen(false);
      await fetchRegistry();

      const ok = printOfficialBirthCertificate({
        certificateNumber: issued?.certificateNumber,
        childName: issued?.childName || form.childName,
        dateOfBirth: issued?.dateOfBirth || form.dateOfBirth,
        birthWeight: issued?.birthWeight || form.birthWeight,
        timeOfBirth: issued?.timeOfBirth || form.timeOfBirth,
        sex: issued?.sex || form.sex,
        fatherName: issued?.fatherName || form.fatherName,
        motherName: issued?.motherName || form.motherName,
        placeOfBirth: issued?.placeOfBirth || form.placeOfBirth,
        presentAddress: issued?.presentAddress || form.presentAddress,
        dateIssued: issued?.dateIssued || form.dateIssued,
        issuingOfficerName: issued?.issuingOfficerName || form.issuingOfficerName,
      });
      if (!ok) {
        enqueueSnackbar('Pop-up blocked — please allow pop-ups to print the Birth Certificate.', { variant: 'warning' });
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to issue Birth Certificate', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRows = useMemo(() => {
    return rows.filter(r => {
      if (statusFilter === 'PENDING' && r.isIssued) return false;
      if (statusFilter === 'ISSUED' && !r.isIssued) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const hay = `${r.childName} ${r.motherName} ${r.motherMrn} ${r.fatherName} ${r.certificateNumber || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, statusFilter, search]);

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2.5 } }}>
      {/* Header Banner */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          mb: 2.5,
          borderRadius: 3,
          background: 'linear-gradient(135deg, #5b21b6 0%, #3b5998 100%)',
          color: '#fff',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
          <Box>
            <Typography variant="h5" fontWeight={900} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <ChildCare /> Official Birth Certificates Registry
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.9, mt: 0.35 }}>
              Synced live with Labour &amp; Delivery Ward · Separation of Duties (Midwife Clinical Record → Records/Admin Issuance &amp; Print Audit)
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => handleOpenIssueDialog(undefined, 'ISSUE')}
              sx={{ bgcolor: '#ffffff !important', backgroundImage: 'none !important', color: '#4c1d95 !important', fontWeight: 800, textTransform: 'none', borderRadius: 2, '&:hover': { bgcolor: '#f1f5f9 !important' } }}
            >
              Issue Manual Certificate
            </Button>
            <IconButton onClick={fetchRegistry} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)' }}>
              <Refresh />
            </IconButton>
          </Stack>
        </Stack>
      </Paper>

      {/* KPI Strip */}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid item xs={12} sm={4}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
            <Typography variant="caption" fontWeight={800} color="text.secondary">TOTAL RECORDED BIRTHS</Typography>
            <Typography variant="h4" fontWeight={900} color="primary.main">{summary.totalBirths}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #fde68a', bgcolor: '#fffbeb' }}>
            <Typography variant="caption" fontWeight={800} color="warning.dark">PENDING ISSUANCE</Typography>
            <Typography variant="h4" fontWeight={900} color="warning.dark">{summary.pendingCount}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={4}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #bbf7d0', bgcolor: '#f0fdf4' }}>
            <Typography variant="caption" fontWeight={800} color="success.dark">CERTIFICATES ISSUED</Typography>
            <Typography variant="h4" fontWeight={900} color="success.dark">{summary.issuedCount}</Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Filter Toolbar */}
      <Paper elevation={0} sx={{ p: 2, mb: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            placeholder="Search by Child Name, Mother Name, MRN, Father Name, or Certificate No..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            sx={{ flexGrow: 1 }}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Search fontSize="small" color="action" /></InputAdornment>,
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearch('')}><Close fontSize="small" /></IconButton>
                </InputAdornment>
              ) : null,
            }}
          />
          <Stack direction="row" spacing={1}>
            {(['ALL', 'PENDING', 'ISSUED'] as const).map(st => (
              <Chip
                key={st}
                label={st === 'ALL' ? `All (${rows.length})` : st === 'PENDING' ? `Pending (${summary.pendingCount})` : `Issued (${summary.issuedCount})`}
                color={statusFilter === st ? 'primary' : 'default'}
                variant={statusFilter === st ? 'filled' : 'outlined'}
                onClick={() => setStatusFilter(st)}
                sx={{ fontWeight: 700, cursor: 'pointer' }}
              />
            ))}
          </Stack>
        </Stack>
      </Paper>

      {/* Registry Table */}
      <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0' }}>
        {loading ? (
          <Box sx={{ p: 6, textAlign: 'center' }}><CircularProgress /></Box>
        ) : filteredRows.length === 0 ? (
          <Box sx={{ p: 5, textAlign: 'center' }}>
            <ChildCare sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
            <Typography variant="subtitle1" fontWeight={700}>No birth records found</Typography>
            <Typography variant="caption" color="text.secondary">
              Deliveries recorded in Labour &amp; Delivery Ward automatically appear here for Birth Certificate issuance.
            </Typography>
          </Box>
        ) : (
          <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 800, width: '20%' }}>Child &amp; Sex / Weight</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '20%' }}>Mother &amp; Father</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '16%' }}>Date &amp; Time of Birth</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '24%' }}>Certificate Status &amp; Audit</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '20%' }} align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.map(r => (
                <TableRow key={r.id} hover>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={800}>{r.childName || 'Unnamed Newborn'}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {r.sex} · {r.birthWeight || 'Wt N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={700}>{r.motherName}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {r.motherMrn ? `MRN: ${r.motherMrn}` : ''}{r.fatherName ? ` · Father: ${r.fatherName}` : ''}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={700}>{r.dateOfBirth}</Typography>
                    <Typography variant="caption" color="text.secondary">{r.timeOfBirth}</Typography>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    {r.isIssued ? (
                      <>
                        <Chip
                          size="small"
                          icon={<Verified sx={{ fontSize: '14px !important' }} />}
                          label={r.certificateNumber || 'ISSUED'}
                          color="success"
                          sx={{ fontWeight: 800, fontSize: '0.7rem', mb: 0.35 }}
                        />
                        <Typography variant="caption" color="text.secondary" display="block">
                          Issued by {r.issuingOfficerName || 'Officer'} · Prints: {r.printCount || 1}
                        </Typography>
                      </>
                    ) : (
                      <Chip
                        size="small"
                        icon={<PendingActions sx={{ fontSize: '14px !important' }} />}
                        label="Pending Issuance"
                        color="warning"
                        variant="outlined"
                        sx={{ fontWeight: 800, fontSize: '0.7rem' }}
                      />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.75} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                      <Button
                        size="small"
                        variant="outlined"
                        color="primary"
                        startIcon={<Edit fontSize="small" />}
                        onClick={() => handleOpenIssueDialog(r, 'EDIT')}
                        sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.74rem' }}
                      >
                        Edit Details
                      </Button>
                      <Button
                        size="small"
                        variant={r.isIssued ? 'outlined' : 'contained'}
                        color={r.isIssued ? 'secondary' : 'success'}
                        startIcon={<Print fontSize="small" />}
                        onClick={() => handleOpenIssueDialog(r, 'ISSUE')}
                        sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.74rem' }}
                      >
                        {r.isIssued ? 'Reprint' : 'Issue & Print'}
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableContainer>

      {/* Edit / Verify & Issue Official Birth Certificate Dialog */}
      <Dialog open={dialogOpen} onClose={() => !submitting && setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#5b21b6', color: '#fff' }}>
          {dialogMode === 'EDIT'
            ? 'Edit Birth Certificate & Newborn Details'
            : activeRow?.isIssued
            ? `Reprint / Update Birth Certificate (${activeRow.certificateNumber})`
            : 'Verify & Issue Official Birth Certificate'}
        </DialogTitle>
        <DialogContent dividers sx={{ pt: 2 }}>
          <Stack spacing={1.75}>
            {isPlaceholderChildName(form.childName) && (
              <Alert
                severity="warning"
                sx={{ borderRadius: 2 }}
                action={
                  <Button
                    size="small"
                    color="inherit"
                    sx={{ fontWeight: 800, textTransform: 'none' }}
                    onClick={() => setForm(p => ({ ...p, childName: '' }))}
                  >
                    Clear
                  </Button>
                }
              >
                <Typography variant="caption" fontWeight={700}>
                  Temporary delivery placeholder detected (<strong>{form.childName || 'Unnamed'}</strong>). Enter the child&apos;s official full name below — saving automatically syncs it to the baby&apos;s MPI hospital record.
                </Typography>
              </Alert>
            )}

            <TextField
              fullWidth
              size="small"
              required
              label="NAME OF CHILD (OFFICIAL FULL NAME) *"
              placeholder="e.g. Chinedu Samuel Bello"
              value={form.childName}
              onChange={e => setForm(p => ({ ...p, childName: e.target.value }))}
              helperText="Updating the child's name also updates the newborn's MPI Patient Profile automatically."
            />

            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }} flexWrap="wrap">
                <Stack direction="row" spacing={0.5} alignItems="center">
                  {unlockClinicalFacts ? <LockOpen sx={{ fontSize: 16, color: '#d97706' }} /> : <Lock sx={{ fontSize: 16, color: '#475569' }} />}
                  <Typography variant="caption" fontWeight={800} color="#334155">
                    Clinical Delivery Facts (From Labour Ward)
                  </Typography>
                </Stack>
                {activeRow?.neonatalRecordId && (
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={unlockClinicalFacts}
                        onChange={(e) => setUnlockClinicalFacts(e.target.checked)}
                      />
                    }
                    label={<Typography variant="caption" fontWeight={700}>Unlock to Correct</Typography>}
                    sx={{ mr: 0 }}
                  />
                )}
              </Stack>

              <Grid container spacing={1.5}>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    size="small"
                    label="DATE OF BIRTH"
                    value={form.dateOfBirth}
                    disabled={!unlockClinicalFacts}
                    onChange={e => setForm(p => ({ ...p, dateOfBirth: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    size="small"
                    label="BIRTH WEIGHT"
                    placeholder="e.g. 3.4 kg"
                    value={form.birthWeight}
                    disabled={!unlockClinicalFacts}
                    onChange={e => setForm(p => ({ ...p, birthWeight: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    fullWidth
                    size="small"
                    label="TIME OF BIRTH"
                    placeholder="e.g. 09:45"
                    value={form.timeOfBirth}
                    disabled={!unlockClinicalFacts}
                    onChange={e => setForm(p => ({ ...p, timeOfBirth: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="SEX"
                    value={form.sex}
                    disabled={!unlockClinicalFacts}
                    onChange={e => setForm(p => ({ ...p, sex: e.target.value }))}
                  >
                    <MenuItem value="MALE">MALE</MenuItem>
                    <MenuItem value="FEMALE">FEMALE</MenuItem>
                  </TextField>
                </Grid>
              </Grid>

              {hasClinicalFactsChanged && (
                <TextField
                  fullWidth
                  size="small"
                  required
                  sx={{ mt: 1.5 }}
                  label="Clinical Correction / Override Reason (Audit Logged) *"
                  placeholder="e.g. Midwife typo confirmed in delivery register: weight was 3.4 kg, not 3.2 kg"
                  value={correctionReason}
                  onChange={e => setCorrectionReason(e.target.value)}
                />
              )}
            </Box>

            <TextField
              fullWidth
              size="small"
              label="NAME OF FATHER"
              placeholder="Enter father's full name"
              value={form.fatherName}
              onChange={e => setForm(p => ({ ...p, fatherName: e.target.value }))}
            />

            <TextField
              fullWidth
              size="small"
              required
              label="NAME OF MOTHER *"
              value={form.motherName}
              onChange={e => setForm(p => ({ ...p, motherName: e.target.value }))}
            />

            <TextField
              fullWidth
              size="small"
              label="PLACE OF BIRTH"
              value={form.placeOfBirth}
              onChange={e => setForm(p => ({ ...p, placeOfBirth: e.target.value }))}
            />

            <TextField
              fullWidth
              size="small"
              label="PRESENT ADDRESS"
              placeholder="Residential address of parents"
              value={form.presentAddress}
              onChange={e => setForm(p => ({ ...p, presentAddress: e.target.value }))}
            />

            <Grid container spacing={1.5}>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="DATE ISSUED"
                  value={form.dateIssued}
                  onChange={e => setForm(p => ({ ...p, dateIssued: e.target.value }))}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  fullWidth
                  size="small"
                  label="NAME OF OFFICER"
                  value={form.issuingOfficerName}
                  onChange={e => setForm(p => ({ ...p, issuingOfficerName: e.target.value }))}
                />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setDialogOpen(false)} disabled={submitting}>Cancel</Button>
          <Button
            variant="outlined"
            color="primary"
            disabled={submitting}
            startIcon={<Save />}
            onClick={handleSaveDetailsOnly}
            sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
          >
            Save Details Only
          </Button>
          <Button
            variant="contained"
            color="secondary"
            disabled={submitting || isPlaceholderChildName(form.childName)}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <Print />}
            onClick={handleConfirmIssueAndPrint}
            sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, bgcolor: '#5b21b6', '&:hover': { bgcolor: '#4c1d95' } }}
          >
            {submitting ? 'Issuing...' : activeRow?.isIssued ? 'Log Reprint & Print/PDF' : 'Issue Certificate & Print/PDF'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BirthCertificatesRegistry;
