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
  Checkbox,
} from '@mui/material';
import {
  Search,
  Close,
  Refresh,
  Print,
  Verified,
  MedicalServices,
  Gavel,
  HourglassEmpty,
} from '@mui/icons-material';
import { api } from '../services/api';
import { useSnackbar } from 'notistack';
import { useAuth } from '../contexts/AuthContext';
import { printOfficialDeathCertificate } from '../utils/deathCertificatePrint';

interface DeathCertRow {
  id: string;
  patientId: string;
  certificateNumber: string | null;
  status: 'PENDING_DOCTOR_CERTIFICATION' | 'CERTIFIED_READY' | 'ISSUED';
  deceasedName: string;
  mrn: string;
  sex: string;
  ageLabel: string;
  occupation: string;
  residentialAddress: string;
  nokName: string;
  nokRelationship: string;
  dateOfAdmission: string;
  dateOfDeath: string;
  timeOfDeath: string;
  placeOfDeath: string;
  immediateCause: string;
  immediateInterval: string;
  antecedentCause: string;
  antecedentInterval: string;
  underlyingCause: string;
  underlyingInterval: string;
  otherConditions: string;
  mannerOfDeath: string;
  certifiedByDoctorName: string | null;
  certifiedByDesignation: string | null;
  certifiedByMdcn: string | null;
  certifiedAt: string | null;
  feeAmount: number;
  feeStatus: string;
  issuingOfficerName: string | null;
  dateIssued: string | null;
  printCount: number;
}

const DeathCertificatesRegistry: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const { user } = useAuth();

  const [rows, setRows] = useState<DeathCertRow[]>([]);
  const [configuredFeeNgn, setConfiguredFeeNgn] = useState<number>(0);
  const [summary, setSummary] = useState({
    totalDeceased: 0,
    pendingDoctorCertification: 0,
    certifiedReady: 0,
    issuedCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_DOCTOR_CERTIFICATION' | 'CERTIFIED_READY' | 'ISSUED'>('ALL');

  // Step 1: Doctor Certification Dialog
  const [certDialogOpen, setCertDialogOpen] = useState(false);
  const [submittingCert, setSubmittingCert] = useState(false);
  const [certForm, setCertForm] = useState<any>({});

  // Step 2: Issue & Print Dialog
  const [issueDialogOpen, setIssueDialogOpen] = useState(false);
  const [submittingIssue, setSubmittingIssue] = useState(false);
  const [issueTarget, setIssueTarget] = useState<DeathCertRow | null>(null);
  const [issuingOfficerName, setIssuingOfficerName] = useState('');
  const [feeWaived, setFeeWaived] = useState(false);

  const roleStr = `${user?.role || ''} ${(user as any)?.designation || ''}`.toLowerCase();
  const canCertifyAsDoctor =
    roleStr.includes('doctor') ||
    roleStr.includes('physician') ||
    roleStr.includes('surgeon') ||
    roleStr.includes('consultant') ||
    roleStr.includes('medical') ||
    roleStr.includes('super') ||
    roleStr.includes('admin');
  const isAdminRole = roleStr.includes('super') || roleStr.includes('admin') || roleStr.includes('director');

  const defaultOfficerName = user?.firstName
    ? `${user.firstName} ${user.lastName || ''}`.trim()
    : user?.username || 'Records Officer';

  const fetchRegistry = async () => {
    setLoading(true);
    try {
      const res = await api.get('/mortuary/death-certificates');
      setRows(res.data?.data || []);
      setConfiguredFeeNgn(Number(res.data?.configuredFeeNgn || 0));
      setSummary(
        res.data?.summary || {
          totalDeceased: 0,
          pendingDoctorCertification: 0,
          certifiedReady: 0,
          issuedCount: 0,
        }
      );
    } catch {
      enqueueSnackbar('Failed to load Death Certificates Registry', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegistry();
  }, []);

  const handleOpenCertify = (row: DeathCertRow) => {
    setCertForm({
      patientId: row.patientId,
      deceasedName: row.deceasedName,
      mrn: row.mrn,
      sex: row.sex,
      ageLabel: row.ageLabel,
      occupation: row.occupation,
      residentialAddress: row.residentialAddress,
      nokName: row.nokName,
      nokRelationship: row.nokRelationship,
      dateOfAdmission: row.dateOfAdmission,
      dateOfDeath: row.dateOfDeath,
      timeOfDeath: row.timeOfDeath,
      placeOfDeath: row.placeOfDeath,
      immediateCause: row.immediateCause || '',
      immediateInterval: row.immediateInterval || '',
      antecedentCause: row.antecedentCause || '',
      antecedentInterval: row.antecedentInterval || '',
      underlyingCause: row.underlyingCause || '',
      underlyingInterval: row.underlyingInterval || '',
      otherConditions: row.otherConditions || '',
      mannerOfDeath: row.mannerOfDeath || 'NATURAL',
      certifiedByMdcn: row.certifiedByMdcn || '',
    });
    setCertDialogOpen(true);
  };

  const handleSubmitCertification = async () => {
    if (!certForm.immediateCause?.trim() || !certForm.dateOfDeath?.trim() || !certForm.timeOfDeath?.trim()) {
      enqueueSnackbar('Date of Death, Time of Death, and Immediate Cause (Part Ia) are required.', { variant: 'warning' });
      return;
    }
    setSubmittingCert(true);
    try {
      const res = await api.post('/mortuary/death-certificates/certify', certForm);
      enqueueSnackbar(res.data?.message || 'Cause of death certified by physician.', { variant: 'success' });
      setCertDialogOpen(false);
      await fetchRegistry();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to certify cause of death', { variant: 'error' });
    } finally {
      setSubmittingCert(false);
    }
  };

  const handleOpenIssue = (row: DeathCertRow) => {
    setIssueTarget(row);
    setIssuingOfficerName(row.issuingOfficerName || defaultOfficerName);
    setFeeWaived(false);
    setIssueDialogOpen(true);
  };

  const handleConfirmIssueAndPrint = async () => {
    if (!issueTarget) return;
    setSubmittingIssue(true);
    try {
      const res = await api.post('/mortuary/death-certificates/issue', {
        patientId: issueTarget.patientId,
        issuingOfficerName: issuingOfficerName.trim() || defaultOfficerName,
        feeWaived,
      });
      const issued = res.data?.data;
      enqueueSnackbar(
        issued?.printCount > 1
          ? `📜 Death Certificate ${issued.certificateNumber} reprinted (Copy #${issued.printCount}) & audit logged.`
          : `✅ Official Death Certificate ${issued?.certificateNumber} issued!`,
        { variant: 'success' }
      );
      setIssueDialogOpen(false);
      await fetchRegistry();

      const ok = printOfficialDeathCertificate({
        certificateNumber: issued?.certificateNumber,
        deceasedName: issueTarget.deceasedName,
        mrn: issueTarget.mrn,
        sex: issueTarget.sex,
        ageLabel: issueTarget.ageLabel,
        occupation: issueTarget.occupation,
        residentialAddress: issueTarget.residentialAddress,
        nokName: issueTarget.nokName,
        nokRelationship: issueTarget.nokRelationship,
        dateOfAdmission: issueTarget.dateOfAdmission,
        dateOfDeath: issueTarget.dateOfDeath,
        timeOfDeath: issueTarget.timeOfDeath,
        placeOfDeath: issueTarget.placeOfDeath,
        immediateCause: issueTarget.immediateCause,
        immediateInterval: issueTarget.immediateInterval,
        antecedentCause: issueTarget.antecedentCause,
        antecedentInterval: issueTarget.antecedentInterval,
        underlyingCause: issueTarget.underlyingCause,
        underlyingInterval: issueTarget.underlyingInterval,
        otherConditions: issueTarget.otherConditions,
        mannerOfDeath: issueTarget.mannerOfDeath,
        certifiedByDoctorName: issueTarget.certifiedByDoctorName || 'Medical Officer',
        certifiedByDesignation: issueTarget.certifiedByDesignation || 'Medical Officer',
        certifiedByMdcn: issueTarget.certifiedByMdcn || undefined,
        issuingOfficerName: issued?.issuingOfficerName || issuingOfficerName || defaultOfficerName,
        dateIssued: issued?.dateIssued,
      });
      if (!ok) {
        enqueueSnackbar('Pop-up blocked — please allow pop-ups to print the Death Certificate.', { variant: 'warning' });
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Could not issue Death Certificate', { variant: 'error' });
    } finally {
      setSubmittingIssue(false);
    }
  };

  const filteredRows = useMemo(() => {
    return rows.filter(r => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const hay = `${r.deceasedName} ${r.mrn} ${r.certificateNumber || ''} ${r.immediateCause || ''} ${r.placeOfDeath || ''}`.toLowerCase();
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
          background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
          color: '#fff',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
          <Box>
            <Typography variant="h5" fontWeight={900} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Gavel /> Official Death Certificates Registry (WHO MCCD)
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.88, mt: 0.35 }}>
              Two-Step Medico-Legal Governance: Step 1 (Doctor-Only Cause of Death Certification) → Step 2 (Records / Admin Issuance, Optional Fee &amp; Print Audit)
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip
              label={configuredFeeNgn > 0 ? `Charge Master Fee: ₦${configuredFeeNgn.toLocaleString()}` : 'Charge Master Fee: ₦0 (Free)'}
              sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#fff', fontWeight: 800 }}
            />
            <IconButton onClick={fetchRegistry} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)' }}>
              <Refresh />
            </IconButton>
          </Stack>
        </Stack>
      </Paper>

      {/* KPI Strip */}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
            <Typography variant="caption" fontWeight={800} color="text.secondary">DECEASED RECORDS</Typography>
            <Typography variant="h4" fontWeight={900}>{summary.totalDeceased}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #fde68a', bgcolor: '#fffbeb' }}>
            <Typography variant="caption" fontWeight={800} color="warning.dark">PENDING DOCTOR CERT.</Typography>
            <Typography variant="h4" fontWeight={900} color="warning.dark">{summary.pendingDoctorCertification}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #bfdbfe', bgcolor: '#eff6ff' }}>
            <Typography variant="caption" fontWeight={800} color="primary.dark">CERTIFIED &amp; READY</Typography>
            <Typography variant="h4" fontWeight={900} color="primary.dark">{summary.certifiedReady}</Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #bbf7d0', bgcolor: '#f0fdf4' }}>
            <Typography variant="caption" fontWeight={800} color="success.dark">CERTIFICATES ISSUED</Typography>
            <Typography variant="h4" fontWeight={900} color="success.dark">{summary.issuedCount}</Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Filter Bar */}
      <Paper elevation={0} sx={{ p: 2, mb: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            placeholder="Search by Deceased Name, MRN, Certificate No, Place of Death, or Cause..."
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
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap>
            {[
              { id: 'ALL', label: `All (${rows.length})` },
              { id: 'PENDING_DOCTOR_CERTIFICATION', label: `Pending Doctor (${summary.pendingDoctorCertification})` },
              { id: 'CERTIFIED_READY', label: `Certified Ready (${summary.certifiedReady})` },
              { id: 'ISSUED', label: `Issued (${summary.issuedCount})` },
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

      {/* Registry Table */}
      <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0' }}>
        {loading ? (
          <Box sx={{ p: 6, textAlign: 'center' }}><CircularProgress /></Box>
        ) : filteredRows.length === 0 ? (
          <Box sx={{ p: 5, textAlign: 'center' }}>
            <Gavel sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
            <Typography variant="subtitle1" fontWeight={700}>No deceased patient records match this filter</Typography>
            <Typography variant="caption" color="text.secondary">
              Patients declared deceased in Inpatient Wards, Emergency, or Records automatically appear here for Doctor Certification &amp; MCCD issuance.
            </Typography>
          </Box>
        ) : (
          <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 800, width: '20%' }}>Deceased &amp; MRN</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '18%' }}>Date, Time &amp; Place</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '24%' }}>Medical Cause &amp; Certifying Doctor</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '18%' }}>Certificate Status</TableCell>
                <TableCell sx={{ fontWeight: 800, width: '20%' }} align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.map(r => (
                <TableRow key={r.id} hover>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={800}>{r.deceasedName}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      MRN: {r.mrn} · {r.sex} · {r.ageLabel}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    <Typography variant="body2" fontWeight={700}>{r.dateOfDeath} · {r.timeOfDeath}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block">{r.placeOfDeath}</Typography>
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    {r.certifiedByDoctorName ? (
                      <>
                        <Typography variant="caption" fontWeight={800} display="block">{r.immediateCause}</Typography>
                        <Typography variant="caption" color="success.dark">
                          Certified by {r.certifiedByDoctorName}
                        </Typography>
                      </>
                    ) : (
                      <Typography variant="caption" color="warning.dark" fontWeight={700}>
                        Awaiting licensed physician to certify cause of death
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell sx={{ wordBreak: 'break-word' }}>
                    {r.status === 'ISSUED' ? (
                      <>
                        <Chip
                          size="small"
                          icon={<Verified sx={{ fontSize: '14px !important' }} />}
                          label={r.certificateNumber || 'ISSUED'}
                          color="success"
                          sx={{ fontWeight: 800, fontSize: '0.68rem', mb: 0.3 }}
                        />
                        <Typography variant="caption" color="text.secondary" display="block">
                          Prints: {r.printCount}
                        </Typography>
                      </>
                    ) : r.status === 'CERTIFIED_READY' ? (
                      <Chip size="small" label="Doctor Certified — Ready" color="primary" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                    ) : (
                      <Chip
                        size="small"
                        icon={<HourglassEmpty sx={{ fontSize: '14px !important' }} />}
                        label="Pending Doctor Cert."
                        color="warning"
                        variant="outlined"
                        sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                      />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.75} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                      {canCertifyAsDoctor && (
                        <Button
                          size="small"
                          variant={r.status === 'PENDING_DOCTOR_CERTIFICATION' ? 'contained' : 'outlined'}
                          color="warning"
                          startIcon={<MedicalServices fontSize="small" />}
                          onClick={() => handleOpenCertify(r)}
                          sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.72rem' }}
                        >
                          {r.certifiedByDoctorName ? 'Edit Cert.' : 'Certify (Doctor)'}
                        </Button>
                      )}
                      {r.status !== 'PENDING_DOCTOR_CERTIFICATION' && (
                        <Button
                          size="small"
                          variant="contained"
                          color="primary"
                          startIcon={<Print fontSize="small" />}
                          onClick={() => handleOpenIssue(r)}
                          sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, fontSize: '0.72rem' }}
                        >
                          {r.status === 'ISSUED' ? 'Reprint' : 'Issue & Print'}
                        </Button>
                      )}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableContainer>

      {/* Step 1: Doctor-ONLY Cause of Death Certification Dialog (WHO MCCD) */}
      <Dialog open={certDialogOpen} onClose={() => !submittingCert && setCertDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#1e293b', color: '#fff' }}>
          🩺 Medical Certification of Cause of Death (WHO MCCD — Doctor Only)
        </DialogTitle>
        <DialogContent dividers sx={{ pt: 2 }}>
          <Stack spacing={1.75}>
            <Alert severity="warning" sx={{ borderRadius: 2, py: 0.5 }}>
              <Typography variant="caption">
                <strong>Deceased:</strong> {certForm.deceasedName} (MRN: {certForm.mrn}) · Only a licensed Medical Doctor can certify the medical cause of death.
              </Typography>
            </Alert>

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" required label="Date of Death *" value={certForm.dateOfDeath || ''} onChange={e => setCertForm((p: any) => ({ ...p, dateOfDeath: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" required label="Exact Time of Death *" placeholder="e.g. 14:35" value={certForm.timeOfDeath || ''} onChange={e => setCertForm((p: any) => ({ ...p, timeOfDeath: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" label="Place / Ward of Death" value={certForm.placeOfDeath || ''} onChange={e => setCertForm((p: any) => ({ ...p, placeOfDeath: e.target.value }))} />
              </Grid>
            </Grid>

            <Typography variant="subtitle2" fontWeight={800} sx={{ pt: 0.5 }}>
              WHO Part I — Disease or Condition Directly Leading to Death
            </Typography>
            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={8}>
                <TextField fullWidth size="small" required label="(a) Immediate Cause of Death *" placeholder="e.g. Septic Shock" value={certForm.immediateCause || ''} onChange={e => setCertForm((p: any) => ({ ...p, immediateCause: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" label="Approx. Interval (a)" placeholder="e.g. 6 hours" value={certForm.immediateInterval || ''} onChange={e => setCertForm((p: any) => ({ ...p, immediateInterval: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={8}>
                <TextField fullWidth size="small" label="(b) Antecedent Cause (Due to / as a consequence of)" placeholder="e.g. Severe Community-Acquired Pneumonia" value={certForm.antecedentCause || ''} onChange={e => setCertForm((p: any) => ({ ...p, antecedentCause: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" label="Approx. Interval (b)" placeholder="e.g. 5 days" value={certForm.antecedentInterval || ''} onChange={e => setCertForm((p: any) => ({ ...p, antecedentInterval: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={8}>
                <TextField fullWidth size="small" label="(c) Underlying Cause (if applicable)" value={certForm.underlyingCause || ''} onChange={e => setCertForm((p: any) => ({ ...p, underlyingCause: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" label="Approx. Interval (c)" value={certForm.underlyingInterval || ''} onChange={e => setCertForm((p: any) => ({ ...p, underlyingInterval: e.target.value }))} />
              </Grid>
            </Grid>

            <TextField fullWidth size="small" multiline rows={2} label="WHO Part II — Other Significant Contributing Conditions" placeholder="e.g. Type 2 Diabetes Mellitus, Essential Hypertension" value={certForm.otherConditions || ''} onChange={e => setCertForm((p: any) => ({ ...p, otherConditions: e.target.value }))} />

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={6}>
                <TextField select fullWidth size="small" label="Manner of Death" value={certForm.mannerOfDeath || 'NATURAL'} onChange={e => setCertForm((p: any) => ({ ...p, mannerOfDeath: e.target.value }))}>
                  <MenuItem value="NATURAL">Natural Causes</MenuItem>
                  <MenuItem value="ACCIDENT">Accident / Trauma (RTA, Fall, etc.)</MenuItem>
                  <MenuItem value="PENDING_CORONER">Pending Investigation / Coroner</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth size="small" label="Certifying Doctor MDCN Folio / Staff ID (Optional)" value={certForm.certifiedByMdcn || ''} onChange={e => setCertForm((p: any) => ({ ...p, certifiedByMdcn: e.target.value }))} />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setCertDialogOpen(false)} disabled={submittingCert}>Cancel</Button>
          <Button
            variant="contained"
            color="warning"
            disabled={submittingCert}
            startIcon={submittingCert ? <CircularProgress size={16} color="inherit" /> : <Verified />}
            onClick={handleSubmitCertification}
            sx={{ fontWeight: 800 }}
          >
            {submittingCert ? 'Certifying...' : 'Sign & Certify Cause of Death'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Step 2: Official Issuance & Print/PDF Dialog */}
      <Dialog open={issueDialogOpen} onClose={() => !submittingIssue && setIssueDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          {issueTarget?.status === 'ISSUED' ? `Reprint Death Certificate (${issueTarget.certificateNumber})` : 'Issue & Print Official Death Certificate'}
        </DialogTitle>
        <DialogContent dividers>
          {issueTarget && (
            <Stack spacing={1.75}>
              <Alert severity="success" sx={{ py: 0.75, borderRadius: 2 }}>
                <Typography variant="body2" fontWeight={800}>{issueTarget.deceasedName}</Typography>
                <Typography variant="caption" display="block">
                  Certified by <strong>{issueTarget.certifiedByDoctorName}</strong> · Cause: {issueTarget.immediateCause}
                </Typography>
              </Alert>

              {configuredFeeNgn > 0 && (
                <Alert severity="info" sx={{ py: 0.5, borderRadius: 2 }}>
                  <Typography variant="caption">
                    Configured Charge Master fee: <strong>₦{configuredFeeNgn.toLocaleString()}</strong> (<code>DEATH-CERT-FEE</code>).
                  </Typography>
                </Alert>
              )}

              <TextField
                fullWidth
                size="small"
                label="Issuing Officer Name (Records / Admin)"
                value={issuingOfficerName}
                onChange={e => setIssuingOfficerName(e.target.value)}
              />

              {configuredFeeNgn > 0 && isAdminRole && (
                <FormControlLabel
                  control={<Checkbox checked={feeWaived} onChange={e => setFeeWaived(e.target.checked)} />}
                  label={<Typography variant="caption" fontWeight={700}>Admin Waiver: Issue certificate without Cashier fee</Typography>}
                />
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setIssueDialogOpen(false)} disabled={submittingIssue}>Cancel</Button>
          <Button
            variant="contained"
            disabled={submittingIssue}
            startIcon={submittingIssue ? <CircularProgress size={16} color="inherit" /> : <Print />}
            onClick={handleConfirmIssueAndPrint}
            sx={{ fontWeight: 800 }}
          >
            {submittingIssue ? 'Issuing...' : 'Issue & Open Print/PDF'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DeathCertificatesRegistry;
