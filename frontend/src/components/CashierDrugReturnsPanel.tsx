import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  AssignmentReturn,
  CheckCircle,
  Edit,
  HourglassTop,
  Lock,
  Print,
  Refresh,
  VerifiedUser,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useLiveDataRefresh } from '../utils/liveDataEvents';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';

const NIGERIAN_BANKS = [
  'Access Bank',
  'First Bank of Nigeria',
  'GTBank (Guaranty Trust Bank)',
  'United Bank for Africa (UBA)',
  'Zenith Bank',
  'Fidelity Bank',
  'FCMB',
  'Union Bank',
  'Sterling Bank',
  'Wema Bank',
  'Polaris Bank',
  'Stanbic IBTC Bank',
  'Ecobank',
  'Keystone Bank',
  'Moniepoint MFB',
  'OPay',
  'PalmPay',
  'Kuda Bank',
  'Other Bank',
];

export const CashierDrugReturnsPanel: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    awaitingApprovalCount: 0,
    pendingAmount: 0,
    settledTodayCount: 0,
    settledTodayAmount: 0,
  });

  // Refund Form Modal State
  const [formModalRet, setFormModalRet] = useState<any | null>(null);
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [returnReason, setReturnReason] = useState('');

  const isUnitLead = /SUPER_ADMIN|SUPERADMIN|ADMIN|UNIT_LEAD|UNIT LEAD|HEAD|SUPERVISOR|ACCOUNTANT|BURSAR|FINANCE_LEAD|HOD|DIRECTOR|MANAGER/i.test(
    `${user?.role || ''} ${(user as any)?.designation || ''}`
  );

  const fetchReturns = async () => {
    try {
      const res = await api.get('/pharmacy/returns');
      setReturnsList(res.data?.data || []);
      setSummary(
        res.data?.summary || {
          pendingCount: 0,
          awaitingApprovalCount: 0,
          pendingAmount: 0,
          settledTodayCount: 0,
          settledTodayAmount: 0,
        }
      );
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, []);

  useLiveDataRefresh(() => {
    fetchReturns();
  }, ['pharmacy', 'billing', 'general'], 400);

  const handleOpenRefundForm = (ret: any) => {
    setFormModalRet(ret);
    setAccountName(ret.accountName || ret.patientName || '');
    setAccountNumber(ret.accountNumber || '');
    setBankName(ret.bankName || '');
    setReturnReason(ret.returnReason || 'Unused medication returned to Pharmacy');
  };

  const handleSubmitRefundForm = async () => {
    if (!formModalRet) return;
    if (!accountName.trim() || !accountNumber.trim() || !bankName.trim()) {
      enqueueSnackbar('Please enter Account Name, Account Number, and Bank.', { variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/pharmacy/returns/${formModalRet.id}/submit-refund-form`, {
        accountName: accountName.trim(),
        accountNumber: accountNumber.trim(),
        bankName: bankName.trim(),
        returnReason: returnReason.trim(),
      });
      enqueueSnackbar(res.data?.message || 'Refund form submitted!', { variant: 'success' });
      setFormModalRet(null);
      await fetchReturns();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to submit refund form', { variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveRefund = async (ret: any) => {
    setApprovingId(ret.id);
    try {
      const res = await api.post(`/pharmacy/returns/${ret.id}/approve-refund`);
      enqueueSnackbar(res.data?.message || 'Refund approved & deducted from Master Payment!', { variant: 'success' });
      await fetchReturns();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to approve refund', { variant: 'error' });
    } finally {
      setApprovingId(null);
    }
  };

  // Exact-replica Faith Foundation Mission Hospital Nsukka "FORM FOR REFUND"
  const handlePrintOfficialRefundForm = (ret: any) => {
    const origin = window.location.origin;
    const esc = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const submittedDate = ret.cashierSubmittedAt
      ? new Date(ret.cashierSubmittedAt).toLocaleDateString('en-GB')
      : new Date(ret.createdAt).toLocaleDateString('en-GB');
    const approvedDate = ret.approvedAt
      ? new Date(ret.approvedAt).toLocaleDateString('en-GB')
      : '';
    const drugSummary = (ret.items || [])
      .map((it: any) => `${it.drugName} (${it.qtyReturned} ${it.unitLabel || 'unit(s)'})`)
      .join(', ');
    const fullReason = [ret.returnReason, drugSummary ? `Returned Drugs: ${drugSummary}` : '']
      .filter(Boolean)
      .join(' — ');

    const html = `
      <div style="font-family: 'Times New Roman', Georgia, serif; color: #0f172a; max-width: 720px; margin: 0 auto; padding: 28px 34px; border: 1.5px solid #cbd5e1; border-radius: 6px; background: #fff;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <img src="${origin}/faith-logo-left.png" style="height:64px;" onerror="this.style.display='none'" />
          <div style="text-align:center; flex:1; padding:0 12px;">
            <div style="font-size:19px; font-weight:900; letter-spacing:0.6px; color:#0f172a;">FAITH FOUNDATION MISSION HOSPITAL NSUKKA</div>
            <div style="font-size:15px; font-weight:800; text-decoration:underline; margin-top:6px; letter-spacing:0.5px;">FORM FOR REFUND</div>
            <div style="font-size:11px; color:#475569; margin-top:4px; font-family:Arial,sans-serif;">
              Ref: <strong>${esc(ret.creditNoteNo)}</strong> &nbsp;|&nbsp; Patient: <strong>${esc(ret.patientName)}</strong> (${esc(ret.patientMrn || 'N/A')})
            </div>
          </div>
          <img src="${origin}/faith-logo-right.png" style="height:64px;" onerror="this.style.display='none'" />
        </div>

        <div style="margin-top:26px; font-size:15px; line-height:2.35;">
          <div style="display:flex; align-items:baseline; margin-bottom:8px;">
            <span style="white-space:nowrap; margin-right:8px;">Account Name</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:700;">${esc(ret.accountName || ret.patientName || '')}</span>
          </div>
          <div style="display:flex; align-items:baseline; margin-bottom:8px;">
            <span style="white-space:nowrap; margin-right:8px;">Account Number</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:700; font-family:'Courier New',monospace;">${esc(ret.accountNumber || '')}</span>
          </div>
          <div style="display:flex; align-items:baseline; margin-bottom:8px;">
            <span style="white-space:nowrap; margin-right:8px;">Bank</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:700;">${esc(ret.bankName || '')}</span>
          </div>
          <div style="display:flex; align-items:baseline; margin-bottom:8px;">
            <span style="white-space:nowrap; margin-right:8px;">Amount to be refunded</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:900; font-size:16px;">₦${Number(ret.totalRefundAmount || 0).toLocaleString()}</span>
          </div>
          <div style="display:flex; align-items:baseline; margin-bottom:8px;">
            <span style="white-space:nowrap; margin-right:8px;">Reason for Refund</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:600;">${esc(fullReason)}</span>
          </div>
          <div style="display:flex; align-items:baseline; margin-top:16px; margin-bottom:16px;">
            <span style="white-space:nowrap; margin-right:8px;">Signature / Date</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px;">${esc(ret.patientName)} &nbsp; / &nbsp; ${esc(submittedDate)}</span>
          </div>
        </div>

        <div style="margin:22px 0 28px; font-size:14px; line-height:1.6;">
          <strong>Note:</strong> All over payments takes Time to rectify and after which the money will be refunded to the source account. Check well before you make any payment.
        </div>

        <div style="font-size:15px; font-weight:800; text-decoration:underline; margin-bottom:16px;">Approval</div>
        <div style="font-size:14.5px; line-height:2.4;">
          <div style="display:flex; align-items:baseline; margin-bottom:10px;">
            <span style="white-space:nowrap; margin-right:8px;">Cashier&rsquo;s name &amp; Signature/Date</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:700;">
              ${ret.cashierName ? `${esc(ret.cashierName)} &nbsp; (${esc(submittedDate)})` : ''}
            </span>
          </div>
          <div style="display:flex; align-items:baseline; margin-bottom:10px;">
            <span style="white-space:nowrap; margin-right:8px;">Accountant&rsquo;s / Unit Lead&rsquo;s name &amp; Signature/Date</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px; font-weight:700;">
              ${ret.approvedByName ? `${esc(ret.approvedByName)}${ret.approvedByRole ? ` (${esc(ret.approvedByRole)})` : ''} &nbsp; — APPROVED ${esc(approvedDate)}` : ''}
            </span>
          </div>
          <div style="display:flex; align-items:baseline; margin-bottom:6px;">
            <span style="white-space:nowrap; margin-right:8px;">Admin&rsquo;s name &amp; Signature/Date</span>
            <span style="flex:1; border-bottom:1px solid #1e293b; padding:0 8px;"></span>
          </div>
        </div>
      </div>
    `;

    openHospitalPrintPreview({
      title: `Form for Refund — ${ret.creditNoteNo}`,
      pdfFileName: `Form_For_Refund_${ret.creditNoteNo}`,
      styles: '',
      bodyHtml: html,
    });
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, mb: 3, borderRadius: 3, borderColor: '#f59e0b', bgcolor: '#fffbeb' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} sx={{ mb: 2 }}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <AssignmentReturn sx={{ color: '#b45309' }} />
            <Typography variant="subtitle1" fontWeight={900} color="#78350f">
              Pharmacy Drug Return Refund Requests &amp; Unit Lead Approvals
            </Typography>
            {summary.pendingCount > 0 && (
              <Chip label={`${summary.pendingCount} Active (₦${summary.pendingAmount.toLocaleString()})`} size="small" color="warning" sx={{ fontWeight: 800 }} />
            )}
            {summary.awaitingApprovalCount > 0 && (
              <Chip label={`${summary.awaitingApprovalCount} Awaiting Unit Lead`} size="small" color="error" sx={{ fontWeight: 800 }} />
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            1) Cashier fills Account Name, Account Number, Bank &amp; Reason (Amount locked from Master Catalog) → 2) Unit Lead approves (auto-approved if Unit Lead is logged in) → 3) Automatically deducts from Master Payment &amp; prints official Form for Refund.
          </Typography>
        </Box>
        <Button size="small" variant="outlined" startIcon={<Refresh />} onClick={fetchReturns} sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}>
          Refresh
        </Button>
      </Stack>

      {loading ? (
        <Box sx={{ py: 3, textAlign: 'center' }}><CircularProgress size={24} /></Box>
      ) : returnsList.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          No Pharmacy drug return refund requests yet.
        </Alert>
      ) : (
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, overflowX: 'auto' }}>
          <Table size="small">
            <TableHead sx={{ bgcolor: '#1e293b', '& .MuiTableCell-head': { color: '#ffffff !important', fontWeight: 800 } }}>
              <TableRow>
                <TableCell>Ref #</TableCell>
                <TableCell>Patient &amp; Bank Details</TableCell>
                <TableCell>Returned Drugs</TableCell>
                <TableCell align="right">Locked Amount (₦)</TableCell>
                <TableCell>Cashier &amp; Approver</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {returnsList.map((ret) => {
                const isPendingCashier = ret.status === 'PENDING_CASHIER_REFUND';
                const isPendingLead = ret.status === 'PENDING_UNIT_LEAD_APPROVAL';
                const isApproved = !isPendingCashier && !isPendingLead;

                return (
                  <TableRow key={ret.id} hover>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 800, color: '#b45309' }}>
                      {ret.creditNoteNo}
                      <Typography variant="caption" display="block" color="text.secondary">
                        Pharm: {ret.verifiedByName || 'Pharmacist'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={800}>{ret.patientName}</Typography>
                      <Typography variant="caption" color="text.secondary" display="block">{ret.patientMrn}</Typography>
                      {ret.accountNumber && (
                        <Typography variant="caption" sx={{ color: '#1e3a8a', fontWeight: 700 }} display="block">
                          🏦 {ret.bankName} · {ret.accountNumber} ({ret.accountName})
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      {(ret.items || []).map((it: any, idx: number) => (
                        <Typography key={idx} variant="caption" display="block" fontWeight={600}>
                          • {it.drugName} × {it.qtyReturned} {it.unitLabel || ''}
                        </Typography>
                      ))}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 900, color: '#065f46' }}>
                      ₦{Number(ret.totalRefundAmount || 0).toLocaleString()}
                      <Typography variant="caption" display="block" color="text.secondary" sx={{ fontSize: '0.62rem' }}>
                        🔒 Master Catalog
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" display="block" fontWeight={700}>
                        Cashier: {ret.cashierName || '—'}
                      </Typography>
                      <Typography variant="caption" display="block" color={ret.approvedByName ? 'success.dark' : 'text.secondary'} fontWeight={700}>
                        Unit Lead: {ret.approvedByName || 'Pending'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {isPendingCashier ? (
                        <Chip size="small" label="Needs Refund Form" color="warning" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                      ) : isPendingLead ? (
                        <Chip size="small" icon={<HourglassTop sx={{ fontSize: 13 }} />} label="Awaiting Unit Lead" color="error" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                      ) : (
                        <Chip size="small" icon={<CheckCircle sx={{ fontSize: 13 }} />} label="Approved & Deducted" color="success" sx={{ fontWeight: 800, fontSize: '0.68rem' }} />
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                        {isPendingCashier && (
                          <Button
                            size="small"
                            variant="contained"
                            color="warning"
                            startIcon={<Edit fontSize="small" />}
                            onClick={() => handleOpenRefundForm(ret)}
                            sx={{ textTransform: 'none', fontWeight: 800, fontSize: '0.7rem', borderRadius: 1.5 }}
                          >
                            {isUnitLead ? 'Fill & Auto-Approve' : 'Fill Refund Form'}
                          </Button>
                        )}
                        {isPendingLead && (
                          <>
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => handleOpenRefundForm(ret)}
                              sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.7rem', borderRadius: 1.5 }}
                            >
                              Edit
                            </Button>
                            {isUnitLead && (
                              <Button
                                size="small"
                                variant="contained"
                                color="success"
                                startIcon={<VerifiedUser fontSize="small" />}
                                disabled={approvingId === ret.id}
                                onClick={() => handleApproveRefund(ret)}
                                sx={{ textTransform: 'none', fontWeight: 800, fontSize: '0.7rem', borderRadius: 1.5 }}
                              >
                                {approvingId === ret.id ? 'Approving...' : 'Approve & Deduct'}
                              </Button>
                            )}
                          </>
                        )}
                        {(isPendingLead || isApproved) && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<Print fontSize="small" />}
                            onClick={() => handlePrintOfficialRefundForm(ret)}
                            sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.7rem', borderRadius: 1.5 }}
                          >
                            Refund Form
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Cashier Official Refund Form Modal */}
      <Dialog open={!!formModalRet} onClose={() => !submitting && setFormModalRet(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 900, bgcolor: '#0f172a', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <AssignmentReturn /> Official Form for Refund ({formModalRet?.creditNoteNo})
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={2}>
            <Alert severity={isUnitLead ? 'success' : 'info'} sx={{ borderRadius: 2 }}>
              {isUnitLead
                ? 'You are logged in as Unit Lead / Admin — submitting this form will automatically approve the refund, append your name, and deduct the amount from Master Payment.'
                : 'Fill the patient\'s bank details below and submit to your Unit Lead for approval. Once approved, the amount will automatically deduct from Master Payment.'}
            </Alert>

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Patient Name (Locked)"
                  size="small"
                  fullWidth
                  value={formModalRet?.patientName || ''}
                  InputProps={{ readOnly: true, startAdornment: <Lock sx={{ fontSize: 15, mr: 0.75, color: 'text.secondary' }} /> }}
                  sx={{ bgcolor: '#f8fafc' }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Amount to be Refunded — Master Catalog (Locked)"
                  size="small"
                  fullWidth
                  value={`₦${Number(formModalRet?.totalRefundAmount || 0).toLocaleString()}`}
                  InputProps={{ readOnly: true, startAdornment: <Lock sx={{ fontSize: 15, mr: 0.75, color: '#059669' }} /> }}
                  sx={{ bgcolor: '#ecfdf5', '& input': { fontWeight: 900, color: '#065f46' } }}
                />
              </Grid>
            </Grid>

            <TextField
              label="Account Name *"
              size="small"
              fullWidth
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Enter recipient bank account name"
            />

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Account Number *"
                  size="small"
                  fullWidth
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="10-digit NUBAN account number"
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Bank *"
                  size="small"
                  fullWidth
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                >
                  {NIGERIAN_BANKS.map((b) => (
                    <MenuItem key={b} value={b}>{b}</MenuItem>
                  ))}
                </TextField>
              </Grid>
            </Grid>

            <TextField
              label="Reason for Refund *"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setFormModalRet(null)} disabled={submitting}>Cancel</Button>
          <Button
            variant="contained"
            color={isUnitLead ? 'success' : 'primary'}
            onClick={handleSubmitRefundForm}
            disabled={submitting}
            sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
          >
            {submitting
              ? 'Submitting...'
              : isUnitLead
              ? 'Approve & Deduct from Master Payment'
              : 'Send to Unit Lead for Approval'}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};
