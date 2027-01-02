import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  AccountBalance,
  CheckCircle,
  Download,
  Payments,
  Print,
  Refresh,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { openHospitalPrintPreview } from '../utils/printPreviewHelper';
import { useLiveDataRefresh } from '../utils/liveDataEvents';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const fmtNaira = (v: number) => `₦${Math.round(v || 0).toLocaleString('en-NG')}`;

interface ApprovedRow {
  timesheetId: string;
  empId: string;
  name: string;
  department: string;
  designation: string;
  month: string;
  year: number;
  hoursWorked: number;
  expectedHours: number;
  compliancePercentage: number;
  bankName: string;
  accountNo: string;
  salaryGrade: string;
  baseSalary: number;
  allowances: number;
  deductions: number;
  netPay: number;
  excludeFromPayroll?: boolean;
  adminApprovedBy: string;
  adminApprovedDate?: string | null;
}

export const FinancePaymentSchedules: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => MONTHS[new Date().getMonth()]);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<ApprovedRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pendingTimesheetsCount, setPendingTimesheetsCount] = useState(0);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [creating, setCreating] = useState(false);

  const yearOptions = useMemo(() => {
    const maxY = Math.max(new Date().getFullYear(), selectedYear) + 1;
    const minY = 2023;
    return Array.from({ length: maxY - minY + 1 }, (_, i) => maxY - i);
  }, [selectedYear]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tsRes, schRes] = await Promise.all([
        api.get('/hr/finance/payment-schedules/approved-timesheets', {
          params: { month: selectedMonth, year: selectedYear, _t: Date.now() },
        }),
        api.get('/hr/finance/payment-schedules', { params: { _t: Date.now() } }),
      ]);
      const approvedData: ApprovedRow[] = tsRes.data?.data || [];
      setRows(approvedData);
      // Only auto-select unscheduled, payroll-eligible staff (prevents duplicate payment)
      setSelectedIds(approvedData.filter((r: any) => !r.excludeFromPayroll && !r.alreadyScheduled).map((r) => r.timesheetId));
      setPendingTimesheetsCount(Number(tsRes.data?.pendingCount || 0));
      setSchedules(schRes.data?.data || []);
    } catch {
      enqueueSnackbar('Failed to load approved timesheets & payment schedules', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear, enqueueSnackbar]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useLiveDataRefresh(() => {
    loadAll();
  }, ['hr', 'billing', 'general'], 300);

  const updateRowField = (timesheetId: string, field: 'baseSalary' | 'allowances' | 'deductions', rawVal: string) => {
    const num = Math.max(0, Number(rawVal || 0));
    setRows((prev) =>
      prev.map((r) => {
        if (r.timesheetId !== timesheetId) return r;
        const next = { ...r, [field]: num };
        next.netPay = Math.max(0, next.baseSalary + next.allowances - next.deductions);
        return next;
      })
    );
  };

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.includes(r.timesheetId)),
    [rows, selectedIds]
  );

  const totals = useMemo(() => {
    // Show totals for selected rows when preparing a batch; if all approved rows are already scheduled,
    // show the full period's approved totals instead of ₦0 so KPI cards always reflect live period figures!
    const sourceRows = selectedRows.length > 0 ? selectedRows : rows;
    const gross = sourceRows.reduce((s: number, r: any) => s + Number(r.baseSalary || 0) + Number(r.allowances || 0), 0);
    const ded = sourceRows.reduce(
      (s: number, r: any) => s + Number(r.totalDeductions ?? (Number(r.shortfallDeduction || 0) + Number(r.deductions || 0))),
      0
    );
    const net = sourceRows.reduce((s: number, r: any) => s + Number(r.netPay || 0), 0);
    return {
      gross,
      ded,
      net,
      staffCount: sourceRows.length,
      isShowingPeriodAll: selectedRows.length === 0 && rows.length > 0,
    };
  }, [selectedRows, rows]);

  const handlePrepareSchedule = async () => {
    if (selectedRows.length === 0) {
      enqueueSnackbar('Select at least one Admin-approved timesheet row to prepare the payment schedule.', { variant: 'warning' });
      return;
    }
    setCreating(true);
    try {
      const res = await api.post('/hr/finance/payment-schedules', {
        month: selectedMonth,
        year: selectedYear,
        items: selectedRows,
        notes: scheduleNotes,
      });
      enqueueSnackbar(res.data?.message || 'Payment Schedule prepared!', { variant: 'success' });
      setScheduleNotes('');
      await loadAll();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to prepare payment schedule', { variant: 'error' });
    } finally {
      setCreating(false);
    }
  };

  const handleMarkPaid = async (scheduleId: string) => {
    try {
      const res = await api.post(`/hr/finance/payment-schedules/${scheduleId}/mark-paid`);
      enqueueSnackbar(res.data?.message || 'Marked as PAID!', { variant: 'success' });
      await loadAll();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to update schedule status', { variant: 'error' });
    }
  };

  const handleDeleteDraftSchedule = async (scheduleId: string, scheduleRef: string) => {
    if (!window.confirm(`Delete unpaid draft schedule ${scheduleRef}? Staff will become selectable again to re-prepare.`)) return;
    try {
      const res = await api.delete(`/hr/finance/payment-schedules/${scheduleId}`);
      enqueueSnackbar(res.data?.message || 'Draft schedule deleted.', { variant: 'info' });
      await loadAll();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to delete draft schedule', { variant: 'error' });
    }
  };

  const handleExportCsv = (sch: any) => {
    const headers = ['S/N', 'Staff ID', 'Staff Name', 'Department', 'Designation', 'Bank Name', 'Account Number', 'Base Salary (NGN)', 'Allowances (NGN)', 'Deductions (NGN)', 'Net Pay (NGN)', 'Admin Approved By'];
    const lines = [headers.join(',')];
    (sch.items || []).forEach((it: any, idx: number) => {
      const cols = [
        idx + 1,
        `"${it.empId || ''}"`,
        `"${it.name || ''}"`,
        `"${it.department || ''}"`,
        `"${it.designation || ''}"`,
        `"${it.bankName || ''}"`,
        `"${it.accountNo || ''}"`,
        it.baseSalary || 0,
        it.allowances || 0,
        it.deductions || 0,
        it.netPay || 0,
        `"${it.adminApprovedBy || ''}"`,
      ];
      lines.push(cols.join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sch.scheduleRef || 'Payment_Schedule'}_${sch.month}_${sch.year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintSchedule = (sch: any) => {
    const tableRows = (sch.items || [])
      .map(
        (it: any, idx: number) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${it.name}</strong><br/><span style="font-size:10px;color:#475569;">${it.empId} · ${it.designation || ''}</span></td>
            <td>${it.department || '—'}</td>
            <td>${it.bankName || '—'}</td>
            <td style="font-family:monospace;">${it.accountNo || '—'}</td>
            <td style="text-align:right;">${fmtNaira(it.baseSalary)}</td>
            <td style="text-align:right;">${fmtNaira(it.allowances)}</td>
            <td style="text-align:right;">${fmtNaira(it.deductions)}</td>
            <td style="text-align:right;font-weight:800;">${fmtNaira(it.netPay)}</td>
          </tr>`
      )
      .join('');

    const styles = `
      body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px 26px; }
      .header { text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
      .header h1 { margin: 0; font-size: 18px; color: #1e3a8a; letter-spacing: 0.4px; }
      .header p { margin: 3px 0; font-size: 12px; color: #475569; }
      .meta { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 14px; background: #f8fafc; padding: 10px 14px; border: 1px solid #cbd5e1; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
      th { background: #1e3a8a; color: #fff; padding: 7px 6px; text-align: left; border: 1px solid #1e3a8a; }
      td { padding: 7px 6px; border: 1px solid #cbd5e1; }
      .totals td { background: #eff6ff; font-weight: 800; font-size: 12px; }
      .sigs { display: flex; justify-content: space-between; margin-top: 40px; gap: 24px; }
      .sig-box { flex: 1; text-align: center; border-top: 1px solid #334155; padding-top: 6px; font-size: 11px; }
    `;
    const bodyHtml = `
      <div class="header">
        <h1>FAITH FOUNDATION MISSION HOSPITAL, NSUKKA</h1>
        <p>OFFICIAL MONTHLY STAFF SALARY PAYMENT SCHEDULE (FROM ADMIN-APPROVED TIMESHEETS)</p>
      </div>
      <div class="meta">
        <div><strong>Schedule Ref:</strong> ${sch.scheduleRef}<br/><strong>Period:</strong> ${sch.month} ${sch.year}</div>
        <div><strong>Total Staff:</strong> ${sch.totalStaff}<br/><strong>Status:</strong> ${sch.status}</div>
        <div><strong>Prepared By:</strong> ${sch.preparedBy}<br/><strong>Total Net Payable:</strong> ${fmtNaira(sch.totalNet)}</div>
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th><th>Staff Name &amp; ID</th><th>Department</th><th>Bank</th><th>Account No.</th>
            <th style="text-align:right;">Base Salary</th><th style="text-align:right;">Allowances</th>
            <th style="text-align:right;">Deductions</th><th style="text-align:right;">Net Pay</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows}
          <tr class="totals">
            <td colspan="5" style="text-align:right;">GRAND TOTAL (${sch.totalStaff} STAFF)</td>
            <td style="text-align:right;">${fmtNaira((sch.items || []).reduce((s: number, x: any) => s + Number(x.baseSalary || 0), 0))}</td>
            <td style="text-align:right;">${fmtNaira((sch.items || []).reduce((s: number, x: any) => s + Number(x.allowances || 0), 0))}</td>
            <td style="text-align:right;">${fmtNaira(sch.totalDeductions)}</td>
            <td style="text-align:right;">${fmtNaira(sch.totalNet)}</td>
          </tr>
        </tbody>
      </table>
      <div class="sigs">
        <div class="sig-box">Prepared By (Accounts / Finance)<br/><strong>${sch.preparedBy || ''}</strong></div>
        <div class="sig-box">Verified By (Internal Audit)<br/>Date / Signature</div>
        <div class="sig-box">Approved For Disbursement (Hospital Administrator / Bishop)<br/>Date / Signature</div>
      </div>
    `;
    openHospitalPrintPreview({
      title: `Salary Payment Schedule — ${sch.scheduleRef}`,
      pdfFileName: `${sch.scheduleRef}_${sch.month}_${sch.year}`,
      landscape: true,
      styles,
      bodyHtml,
    });
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      {/* Header */}
      <Paper
        elevation={0}
        sx={{
          p: 3,
          borderRadius: 4,
          mb: 3,
          background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
          color: '#fff',
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <AccountBalance />
              <Typography variant="h5" fontWeight={900}>
                Finance Salary Payment Schedule (From Admin-Approved Timesheets)
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ opacity: 0.9, mt: 0.5 }}>
              Once the Hospital Administrator approves staff timesheets, they flow automatically here so Finance can review bank details, adjust allowances/deductions, prepare the official Bank Payment Schedule, and mark disbursement as Paid.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField
              select
              size="small"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              sx={{ minWidth: 140, bgcolor: '#fff', borderRadius: 1.5 }}
            >
              {MONTHS.map((m) => (
                <MenuItem key={m} value={m}>{m}</MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              sx={{ minWidth: 100, bgcolor: '#fff', borderRadius: 1.5 }}
            >
              {yearOptions.map((y) => (
                <MenuItem key={y} value={y}>{y}</MenuItem>
              ))}
            </TextField>
            <Button
              variant="contained"
              color="inherit"
              startIcon={<Refresh />}
              onClick={loadAll}
              sx={{ color: '#1e3a8a', fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
            >
              Refresh
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {/* KPI Cards */}
      <Grid container spacing={2} mb={3}>
        <Grid item xs={6} md={3}>
          <Card sx={{ borderRadius: 3, borderLeft: '4px solid #2563eb' }}>
            <CardContent>
              <Typography variant="caption" fontWeight={700} color="text.secondary">ADMIN-APPROVED TIMESHEETS</Typography>
              <Typography variant="h4" fontWeight={900} color="#1e3a8a">{rows.length}</Typography>
              <Typography variant="caption" color="text.secondary">{pendingTimesheetsCount} still awaiting approval</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={6} md={3}>
          <Card sx={{ borderRadius: 3, borderLeft: '4px solid #0f766e' }}>
            <CardContent>
              <Typography variant="caption" fontWeight={700} color="text.secondary">
                {totals.isShowingPeriodAll ? 'PERIOD GROSS PAY' : 'SELECTED GROSS PAY'}
              </Typography>
              <Typography variant="h5" fontWeight={900} color="#0f766e">{fmtNaira(totals.gross)}</Typography>
              <Typography variant="caption" color="text.secondary">
                {totals.isShowingPeriodAll ? `${totals.staffCount} approved staff (all scheduled)` : `${selectedRows.length} staff selected`}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={6} md={3}>
          <Card sx={{ borderRadius: 3, borderLeft: '4px solid #d97706' }}>
            <CardContent>
              <Typography variant="caption" fontWeight={700} color="text.secondary">TOTAL DEDUCTIONS</Typography>
              <Typography variant="h5" fontWeight={900} color="#b45309">{fmtNaira(totals.ded)}</Typography>
              <Typography variant="caption" color="text.secondary">Short-Hours Proration &amp; Admin Deductions</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={6} md={3}>
          <Card sx={{ borderRadius: 3, borderLeft: '4px solid #16a34a' }}>
            <CardContent>
              <Typography variant="caption" fontWeight={700} color="text.secondary">TOTAL NET PAYABLE</Typography>
              <Typography variant="h5" fontWeight={900} color="#15803d">{fmtNaira(totals.net)}</Typography>
              <Typography variant="caption" color="text.secondary">
                {totals.isShowingPeriodAll ? 'Live prorated net for approved staff' : 'Ready for bank disbursement'}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Admin-Approved Timesheets Ready for Payment Schedule */}
      <Paper sx={{ p: 2.5, borderRadius: 3, mb: 3, border: '1px solid #e2e8f0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} mb={2}>
          <Box>
            <Typography variant="h6" fontWeight={800} color="#0f172a">
              Admin-Approved Timesheets — {selectedMonth} {selectedYear}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Review approved staff hours, bank details, and adjust allowances/deductions before generating the payment schedule.
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="center">
            <TextField
              size="small"
              placeholder="Schedule notes / bank batch ref..."
              value={scheduleNotes}
              onChange={(e) => setScheduleNotes(e.target.value)}
              sx={{ minWidth: 220 }}
            />
            <Button
              variant="contained"
              startIcon={creating ? <CircularProgress size={16} color="inherit" /> : <Payments />}
              disabled={creating || selectedRows.length === 0}
              onClick={handlePrepareSchedule}
              sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 2, px: 2.5, bgcolor: '#16a34a', '&:hover': { bgcolor: '#15803d' } }}
            >
              {creating ? 'Preparing…' : `Prepare Payment Schedule (${selectedRows.length})`}
            </Button>
          </Stack>
        </Stack>

        {loading ? (
          <Box sx={{ py: 4, textAlign: 'center' }}><CircularProgress size={28} /></Box>
        ) : rows.length === 0 ? (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            No <strong>Admin-Approved</strong> timesheets found for <strong>{selectedMonth} {selectedYear}</strong> yet. Once the Hospital Administrator approves timesheets on <code>/timesheets</code>, they will appear here automatically.
          </Alert>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#1e3a8a' }}>
                  <TableCell padding="checkbox" sx={{ color: '#fff !important' }}>
                    {(() => {
                      const selectableRows = rows.filter((r: any) => !r.excludeFromPayroll && !r.alreadyScheduled);
                      return (
                        <Checkbox
                          size="small"
                          sx={{ color: '#fff', '&.Mui-checked': { color: '#fff' } }}
                          disabled={selectableRows.length === 0}
                          checked={selectableRows.length > 0 && selectedIds.length === selectableRows.length}
                          onChange={(e) => setSelectedIds(e.target.checked ? selectableRows.map((r) => r.timesheetId) : [])}
                        />
                      );
                    })()}
                  </TableCell>
                  {['Staff & Dept', 'Hours / Compliance', 'Bank & Account', 'Base Salary (₦)', 'Admin Additions (+)', 'Admin Deductions (−)', 'Net Pay (₦)', 'Approved By'].map((h) => (
                    <TableCell key={h} sx={{ color: '#fff !important', fontWeight: 700, fontSize: '0.74rem' }}>{h}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((r: any) => {
                  const isLocked = Boolean(r.alreadyScheduled || r.excludeFromPayroll);
                  const checked = !isLocked && selectedIds.includes(r.timesheetId);
                  const addList = (r.adminAdjustments || []).filter((a: any) => a.type === 'ADDITION');
                  const dedList = (r.adminAdjustments || []).filter((a: any) => a.type === 'DEDUCTION');
                  const addTooltip = addList.length > 0
                    ? addList.map((a: any) => `${a.label}: +${fmtNaira(a.amount)}${a.reason ? ` (${a.reason})` : ''}`).join(' • ')
                    : 'Configured by Hospital Administrator on /timesheets';
                  const dedTooltip = dedList.length > 0
                    ? dedList.map((a: any) => `${a.label}: -${fmtNaira(a.amount)}${a.reason ? ` (${a.reason})` : ''}`).join(' • ')
                    : 'Configured by Hospital Administrator on /timesheets';

                  return (
                    <TableRow key={r.timesheetId} hover selected={checked} sx={isLocked ? { opacity: 0.7, bgcolor: '#f8fafc' } : undefined}>
                      <TableCell padding="checkbox">
                        <Checkbox
                          size="small"
                          disabled={isLocked}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, r.timesheetId] : prev.filter((id) => id !== r.timesheetId)
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                          <Typography variant="body2" fontWeight={700}>{r.name}</Typography>
                          {r.alreadyScheduled && (
                            <Chip
                              size="small"
                              label={r.paidLocked ? 'PAID' : `Scheduled (${r.scheduleRef || 'Batch'})`}
                              color={r.paidLocked ? 'success' : 'info'}
                              sx={{ height: 18, fontSize: '0.62rem', fontWeight: 800 }}
                            />
                          )}
                        </Stack>
                        <Typography variant="caption" color="text.secondary">{r.empId} · {r.department}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {Number(r.hoursWorked || 0).toFixed(1)}h / {Number(r.expectedHours || 0).toFixed(1)}h
                        </Typography>
                        <Chip
                          label={`${r.compliancePercentage}%`}
                          size="small"
                          color={r.compliancePercentage >= 95 ? 'success' : r.compliancePercentage >= 70 ? 'warning' : 'error'}
                          variant="outlined"
                          sx={{ height: 18, fontSize: '0.64rem', fontWeight: 700 }}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" fontWeight={700} sx={{ display: 'block' }}>{r.bankName}</Typography>
                        <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary' }}>{r.accountNo}</Typography>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                        <Tooltip title="Read-only: Sourced directly from Staff Management">
                          <span>{fmtNaira(r.baseSalary)}</span>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: r.allowances > 0 ? '#15803d' : '#64748b', whiteSpace: 'nowrap' }}>
                        <Tooltip title={addTooltip}>
                          <span>{r.allowances > 0 ? `+${fmtNaira(r.allowances)}` : '₦0'}</span>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: (r.totalDeductions ?? (Number(r.shortfallDeduction || 0) + Number(r.deductions || 0))) > 0 ? '#b91c1c' : '#64748b', whiteSpace: 'nowrap' }}>
                        <Tooltip
                          title={[
                            Number(r.shortfallDeduction || 0) > 0
                              ? `Short-Hours Proration (${r.compliancePercentage}% worked): -${fmtNaira(r.shortfallDeduction)}`
                              : '',
                            dedList.length > 0 ? dedTooltip : '',
                          ].filter(Boolean).join(' • ') || 'No deductions'}
                        >
                          <span>
                            {(r.totalDeductions ?? (Number(r.shortfallDeduction || 0) + Number(r.deductions || 0))) > 0
                              ? `-${fmtNaira(r.totalDeductions ?? (Number(r.shortfallDeduction || 0) + Number(r.deductions || 0)))}`
                              : '₦0'}
                          </span>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 900, color: '#15803d', whiteSpace: 'nowrap' }}>
                        {fmtNaira(r.netPay)}
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" fontWeight={700}>{r.adminApprovedBy}</Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Prepared & Disbursed Payment Schedules History */}
      <Paper sx={{ p: 2.5, borderRadius: 3, border: '1px solid #e2e8f0' }}>
        <Typography variant="h6" fontWeight={800} color="#0f172a" mb={1.5}>
          Prepared Salary Payment Schedules ({schedules.length})
        </Typography>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: '#0f172a' }}>
                {['Schedule Ref', 'Period', 'Staff Count', 'Total Net Payable', 'Prepared By', 'Status', 'Actions'].map((h) => (
                  <TableCell key={h} sx={{ color: '#fff !important', fontWeight: 700, fontSize: '0.74rem' }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {schedules.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                    No payment schedules prepared yet.
                  </TableCell>
                </TableRow>
              ) : (
                schedules.map((sch) => (
                  <TableRow key={sch.id} hover>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 800, color: '#1e3a8a' }}>{sch.scheduleRef}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{sch.month} {sch.year}</TableCell>
                    <TableCell>{sch.totalStaff} Staff</TableCell>
                    <TableCell sx={{ fontWeight: 900, color: '#15803d' }}>{fmtNaira(sch.totalNet)}</TableCell>
                    <TableCell>{sch.preparedBy}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={sch.status === 'PAID' ? 'PAID' : 'READY FOR PAYMENT'}
                        color={sch.status === 'PAID' ? 'success' : 'warning'}
                        sx={{ fontWeight: 800, fontSize: '0.68rem' }}
                      />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        <Button size="small" variant="outlined" startIcon={<Print sx={{ fontSize: 15 }} />} onClick={() => handlePrintSchedule(sch)} sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem' }}>
                          Print / PDF
                        </Button>
                        <Button size="small" variant="outlined" startIcon={<Download sx={{ fontSize: 15 }} />} onClick={() => handleExportCsv(sch)} sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem' }}>
                          Bank CSV
                        </Button>
                        {sch.status !== 'PAID' && (
                          <>
                            <Button size="small" variant="contained" color="success" startIcon={<CheckCircle sx={{ fontSize: 15 }} />} onClick={() => handleMarkPaid(sch.id)} sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem' }}>
                              Mark Paid
                            </Button>
                            <Button size="small" variant="outlined" color="error" onClick={() => handleDeleteDraftSchedule(sch.id, sch.scheduleRef)} sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem' }}>
                              Delete Draft
                            </Button>
                          </>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>
  );
};

export default FinancePaymentSchedules;
