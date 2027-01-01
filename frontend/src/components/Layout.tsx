import { useState, useEffect, useCallback, useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from 'react-query';
import { startLiveDataBridge } from '../utils/liveDataEvents';
import {
  Box, Paper, Typography, Button, Stack, Dialog, DialogTitle,
  DialogContent, DialogActions, CircularProgress, Alert,
} from '@mui/material';
import {
  WifiOff, OfflinePin, GppBad, ArrowBack, Dashboard as DashboardIcon,
  Fingerprint, ExitToApp, AccessTime,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import Sidebar from './Sidebar';
import Header from './Header';
import { SIDEBAR_W } from './Sidebar';
import ActiveDutySessionCard from './ActiveDutySessionCard';
import DirectMessageAlertListener from './DirectMessageAlertListener';
import TerkAgeFooter from './TerkAgeFooter';
import { api, runBackgroundSync, clearOfflineSyncQueue } from '../services/api';
import { OpenMedFloatingChatWidget } from './OpenMedFloatingChatWidget';
import { GlobalUrgentMessageAlert } from './GlobalUrgentMessageAlert';
import { useAuth } from '../contexts/AuthContext';
import { useAttendanceStatus, ATTENDANCE_EVENT } from '../hooks/useAttendanceStatus';
import {
  isUserPharmacyStaff, isUserMorticianStaff, isUserRadiologyStaff,
  isUserPhysioStaff, isClockInExemptRole,
} from '../utils/roleUtils';

const Layout = () => {
  const { user, logout } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const attendance = useAttendanceStatus();

  // Global real-time SSE + cross-tab live data bridge: automatically refreshes all React Query caches & dispatches hms:data-updated
  useEffect(() => {
    let invalidateTimer: ReturnType<typeof setTimeout> | null = null;
    const stop = startLiveDataBridge(() => {
      if (invalidateTimer) clearTimeout(invalidateTimer);
      invalidateTimer = setTimeout(() => {
        queryClient.invalidateQueries();
      }, 350);
    });
    return () => {
      if (invalidateTimer) clearTimeout(invalidateTimer);
      stop();
    };
  }, [queryClient]);

  const [logoutClockOutOpen, setLogoutClockOutOpen] = useState(false);
  const [clockingOutOnLogout, setClockingOutOnLogout] = useState(false);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN' || user?.roles?.includes('SUPER_ADMIN');
  const isClockInExempt = isClockInExemptRole(user);
  const isAdmin = isSuperAdmin || user?.role === 'ADMIN' || user?.roles?.includes('ADMIN') || (user?.designation || '').toLowerCase().includes('admin');
  const isPharmacyStaff = !isAdmin && isUserPharmacyStaff(user);
  const isMorticianStaff = !isAdmin && isUserMorticianStaff(user);
  const isRadiologyStaff = !isAdmin && isUserRadiologyStaff(user);
  const isPhysioStaff = !isAdmin && isUserPhysioStaff(user);

  useEffect(() => {
    const p = location.pathname.toLowerCase().replace(/\/$/, '');
    // Common global pages accessible to all authenticated staff
    const isGlobalPage =
      p === '' ||
      p === '/' ||
      p.startsWith('/messages') ||
      p.startsWith('/timesheets') ||
      p.startsWith('/timesheet') ||
      p.startsWith('/attendance') ||
      p.startsWith('/staff/attendance-roster') ||
      p.startsWith('/leave') ||
      p.startsWith('/my-profile');

    if (isPharmacyStaff) {
      const isAllowed =
        isGlobalPage ||
        p.startsWith('/pharmacy') ||
        p.startsWith('/inventory') ||
        p.startsWith('/reports');

      if (!isAllowed) {
        navigate('/pharmacy', { replace: true });
      }
    } else if (isMorticianStaff) {
      const isAllowed =
        isGlobalPage ||
        p.startsWith('/mortuary');

      if (!isAllowed) {
        navigate('/mortuary', { replace: true });
      }
    } else if (isRadiologyStaff) {
      const isAllowed =
        isGlobalPage ||
        p.startsWith('/radiology');

      if (!isAllowed) {
        navigate('/radiology/orders', { replace: true });
      }
    } else if (isPhysioStaff) {
      const isAllowed =
        isGlobalPage ||
        p.startsWith('/rehabilitation') ||
        p.startsWith('/physiotherapy');

      if (!isAllowed) {
        navigate('/rehabilitation', { replace: true });
      }
    }
  }, [isPharmacyStaff, isMorticianStaff, isRadiologyStaff, isPhysioStaff, location.pathname, navigate]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [allowedSidebarPaths, setAllowedSidebarPaths] = useState<string[] | null>(null);

  const handleAllowedPathsChange = useCallback((paths: string[]) => {
    setAllowedSidebarPaths(paths);
  }, []);

  const isRoutePermitted = useMemo(() => {
    if (isSuperAdmin || !user || allowedSidebarPaths === null) return true;
    const currentPath = location.pathname.toLowerCase().replace(/\/$/, '') || '/';

    // Universal authenticated utility routes available to every role
    const universalAllowed = [
      '/',
      '/my-profile',
      '/profile',
      '/change-password',
      '/manual',
      '/messages',
    ];
    if (universalAllowed.some(u => currentPath === u || (u !== '/' && currentPath.startsWith(`${u}/`)))) {
      return true;
    }

    // Detail sub-routes tied to Patients / EMR if the user has Patients or EMR in their sidebar
    if (
      (currentPath === '/register-patient' || currentPath.startsWith('/register-patient/')) &&
      allowedSidebarPaths.some(p => p === '/patients' || p.startsWith('/patients/'))
    ) {
      return true;
    }
    if (
      currentPath.startsWith('/patient-emr/') &&
      allowedSidebarPaths.some(p => p === '/emr-workspace' || p === '/patients')
    ) {
      return true;
    }

    // Match against the exact paths visible in this role's sidebar
    return allowedSidebarPaths.some((allowedPath) => {
      if (allowedPath === '/') return currentPath === '/';
      return currentPath === allowedPath || currentPath.startsWith(`${allowedPath}/`);
    });
  }, [isSuperAdmin, user, allowedSidebarPaths, location.pathname]);
  const [offlineCount, setOfflineCount] = useState(() => {
    try {
      const queue = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]');
      return queue.length;
    } catch (_) {
      return 0;
    }
  });

  const isClockInUtilityPath = useMemo(() => {
    const p = location.pathname.toLowerCase().replace(/\/$/, '') || '/';
    const allowedBeforeClockIn = [
      '/staff/attendance-roster/biometric',
      '/staff/attendance-roster/leave',
      '/attendance',
      '/leave',
      '/my-profile',
      '/profile',
      '/change-password',
      '/manual',
    ];
    return allowedBeforeClockIn.some(u => p === u || p.startsWith(`${u}/`));
  }, [location.pathname]);

  const requiresClockInGate = Boolean(
    user &&
    !isClockInExempt &&
    !attendance.loading &&
    !attendance.isClockedIn &&
    !isClockInUtilityPath
  );

  // Intercept Sign Out clicks from Header & Sidebar so clocked-in staff are prompted to clock out first
  useEffect(() => {
    const handleLogoutRequest = () => {
      if (attendance.isClockedIn) {
        setLogoutClockOutOpen(true);
      } else {
        logout();
      }
    };
    window.addEventListener('hospital_request_logout', handleLogoutRequest);
    return () => window.removeEventListener('hospital_request_logout', handleLogoutRequest);
  }, [attendance.isClockedIn, logout]);

  const handleClockOutAndSignOut = async () => {
    setClockingOutOnLogout(true);
    try {
      const empId = user?.id || user?.staffId || (user as any)?.empId || user?.username || 'staff';
      const staffName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.username || 'Staff Officer';
      await api.post('/hr/attendance/clock-out', {
        empId,
        staffName,
        role: user?.role || user?.designation || 'Hospital Staff',
        notes: 'Clocked out upon Sign Out',
        autoCloseShift: true,
      });
      const userKey = user?.id || user?.staffId || (user as any)?.empId || user?.username || 'user';
      localStorage.removeItem(`hospital_clockin_${userKey}`);
      localStorage.removeItem('hospital_active_clockin_fallback');
      window.dispatchEvent(new CustomEvent(ATTENDANCE_EVENT, { detail: { isClockedIn: false } }));
      enqueueSnackbar('Clocked out successfully. Signing out...', { variant: 'success' });
      setLogoutClockOutOpen(false);
      logout();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Clock-out failed. Please try again.', { variant: 'error' });
    } finally {
      setClockingOutOnLogout(false);
    }
  };

  const handleDrawerToggle = () => {
    setMobileOpen(prev => !prev);
  };

  const handleDesktopToggle = () => {
    setSidebarCollapsed(prev => !prev);
  };

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const count = (e as any).detail?.count ?? 0;
      setOfflineCount(count);
    };

    window.addEventListener('offline-sync-updated', handleUpdate);
    return () => {
      window.removeEventListener('offline-sync-updated', handleUpdate);
    };
  }, []);

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default', pb: offlineCount > 0 ? 8 : 0 }}>
      <Sidebar
        key={`sidebar-${user?.id || 'guest'}`}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        collapsed={sidebarCollapsed}
        onAllowedPathsChange={handleAllowedPathsChange}
      />
      <Box
        sx={{
          flex: 1,
          ml: { xs: 0, md: sidebarCollapsed ? 0 : `${SIDEBAR_W}px` },
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          width: { xs: '100%', md: sidebarCollapsed ? '100%' : `calc(100% - ${SIDEBAR_W}px)` },
          maxWidth: { xs: '100%', md: sidebarCollapsed ? '100%' : `calc(100% - ${SIDEBAR_W}px)` },
          transition: 'margin-left 0.25s cubic-bezier(0.4, 0, 0.2, 1), width 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        <Header onMobileToggle={handleDrawerToggle} onToggleCollapse={handleDesktopToggle} sidebarCollapsed={sidebarCollapsed} />
        <Box
          component="main"
          sx={{
            flex: 1,
            p: { xs: 1, sm: 1.25, md: 1.5 },
            mt: '48px',
            minHeight: 'calc(100vh - 48px)',
            minWidth: 0,
            width: '100%',
            overflowX: 'hidden',
          }}
        >
          {!isRoutePermitted ? (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '70vh', p: 2 }}>
              <Paper
                elevation={0}
                sx={{
                  maxWidth: 520,
                  width: '100%',
                  p: 4,
                  textAlign: 'center',
                  borderRadius: 4,
                  border: '1.5px solid #fecaca',
                  bgcolor: '#fff5f5',
                }}
              >
                <Box
                  sx={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    bgcolor: '#fee2e2',
                    color: '#dc2626',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    mx: 'auto',
                    mb: 2,
                  }}
                >
                  <GppBad sx={{ fontSize: 36 }} />
                </Box>
                <Typography variant="h5" fontWeight={800} color="#991b1b" gutterBottom>
                  Access Restricted
                </Typography>
                <Typography variant="body1" color="text.primary" sx={{ mb: 1, fontWeight: 600 }}>
                  Your role ({user?.designation || user?.role || 'Current Staff'}) is not permitted to view this page.
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3, fontFamily: 'monospace' }}>
                  Blocked URL: {location.pathname}
                </Typography>
                <Stack direction="row" spacing={1.5} justifyContent="center">
                  <Button
                    variant="outlined"
                    startIcon={<ArrowBack />}
                    onClick={() => navigate(-1)}
                    sx={{ fontWeight: 700, borderRadius: 2 }}
                  >
                    Go Back
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<DashboardIcon />}
                    onClick={() => navigate('/', { replace: true })}
                    sx={{ fontWeight: 700, borderRadius: 2, bgcolor: '#1e3a8a', '&:hover': { bgcolor: '#1d4ed8' } }}
                  >
                    Return to Dashboard
                  </Button>
                </Stack>
              </Paper>
            </Box>
          ) : requiresClockInGate ? (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '75vh', p: 2 }}>
              <Paper
                elevation={0}
                sx={{
                  maxWidth: 620,
                  width: '100%',
                  p: { xs: 3, sm: 4 },
                  borderRadius: 4,
                  border: attendance.shiftAccess && !attendance.shiftAccess.allowedToClockIn
                    ? '1.5px solid #fed7aa'
                    : '1.5px solid #bfdbfe',
                  bgcolor: '#ffffff',
                  boxShadow: '0 16px 40px rgba(30, 58, 138, 0.08)',
                }}
              >
                {attendance.shiftAccess && !attendance.shiftAccess.allowedToClockIn ? (
                  <Box>
                    <Box sx={{ textAlign: 'center', mb: 3 }}>
                      <Box
                        sx={{
                          width: 64,
                          height: 64,
                          borderRadius: '50%',
                          bgcolor: '#ffedd5',
                          color: '#c2410c',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          mx: 'auto',
                          mb: 2,
                        }}
                      >
                        <AccessTime sx={{ fontSize: 36 }} />
                      </Box>
                      <Typography variant="h5" fontWeight={850} color="#9a3412" gutterBottom>
                        {attendance.shiftAccess.reason === 'PENDING_MATRON_APPROVAL'
                          ? 'Shift Awaiting Unit Lead / Matron Approval'
                          : attendance.shiftAccess.reason === 'SHIFT_REASSIGNED'
                          ? 'Your Shift Has Been Reassigned'
                          : attendance.shiftAccess.reason === 'NO_ASSIGNED_SHIFT'
                          ? 'No Active Shift Assigned'
                          : 'You Are Not Yet On Your Shift'}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 520, mx: 'auto', lineHeight: 1.6 }}>
                        {attendance.shiftAccess.reason === 'PENDING_MATRON_APPROVAL' ? (
                          <>
                            Your duty shift (<strong>{attendance.shiftAccess.assignedShift?.label || 'Scheduled Nursing/Midwifery Shift'}</strong>) has been configured by your Deputy Unit Lead / Ward Head and is <strong>awaiting final approval from the Nursing Unit Lead (Matron / Director of Nursing)</strong>. Biometric clock-in and workspace access will unlock automatically once approved.
                          </>
                        ) : attendance.shiftAccess.reason === 'SHIFT_REASSIGNED' ? (
                          <>
                            Your scheduled shift (<strong>{attendance.shiftAccess.assignedShift?.label}</strong>) has been reassigned to{' '}
                            <strong>{attendance.shiftAccess.reassignedTo}</strong>. You cannot access the application during a reassigned shift.
                          </>
                        ) : attendance.shiftAccess.reason === 'NO_ASSIGNED_SHIFT' ? (
                          <>
                            No duty shift has been assigned to you for today yet. Please contact your <strong>Unit / Department Lead</strong> or <strong>Hospital Administrator</strong> to assign your shift in <strong>Duty Roster Schedules</strong> before you can clock in and access your workspace.
                          </>
                        ) : (
                          <>
                            Your assigned shift is <strong>{attendance.shiftAccess.assignedShift?.label}</strong>. You are not yet on your shift and cannot access the application until your shift begins.
                          </>
                        )}
                      </Typography>
                    </Box>

                    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f8fafc', borderColor: '#e2e8f0', mb: 2 }}>
                      <Typography variant="subtitle2" fontWeight={800} color="#1e3a8a" gutterBottom>
                        Staff Currently On Shift
                      </Typography>
                      {attendance.shiftAccess.currentShiftColleagues && attendance.shiftAccess.currentShiftColleagues.length > 0 ? (
                        <Stack spacing={1} sx={{ mt: 1 }}>
                          {attendance.shiftAccess.currentShiftColleagues.map((col, idx) => (
                            <Box
                              key={`${col.name}-${idx}`}
                              sx={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                p: 1,
                                borderRadius: 1.5,
                                bgcolor: '#ffffff',
                                border: '1px solid #e2e8f0',
                                flexWrap: 'wrap',
                                gap: 1,
                              }}
                            >
                              <Box>
                                <Typography variant="body2" fontWeight={750} color="#0f172a">
                                  {col.name}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {col.role} · {col.department}
                                </Typography>
                              </Box>
                              <Typography variant="caption" fontWeight={700} color="#15803d">
                                {col.clockIn ? `On Duty (In ${col.clockIn})` : col.shift}
                              </Typography>
                            </Box>
                          ))}
                        </Stack>
                      ) : (
                        <Typography variant="body2" color="text.secondary">
                          No staff member is currently clocked in for this shift.
                        </Typography>
                      )}
                    </Paper>

                    <Stack direction="row" spacing={1.5} justifyContent="center">
                      <Button variant="outlined" onClick={() => attendance.refreshStatus()} sx={{ fontWeight: 700, borderRadius: 2 }}>
                        Refresh Shift Status
                      </Button>
                      <Button variant="contained" color="error" onClick={() => logout()} sx={{ fontWeight: 700, borderRadius: 2 }}>
                        Sign Out
                      </Button>
                    </Stack>
                  </Box>
                ) : (
                  <Box>
                    <Box sx={{ textAlign: 'center', mb: 3 }}>
                      <Box
                        sx={{
                          width: 64,
                          height: 64,
                          borderRadius: '50%',
                          bgcolor: '#dbeafe',
                          color: '#1d4ed8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          mx: 'auto',
                          mb: 2,
                        }}
                      >
                        <Fingerprint sx={{ fontSize: 36 }} />
                      </Box>
                      <Typography variant="h5" fontWeight={850} color="#1e3a8a" gutterBottom>
                        Clock In Required to Begin Duty
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 480, mx: 'auto', lineHeight: 1.6 }}>
                        Welcome, <strong>{`${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.username}</strong> ({user?.designation || user?.role}). Please complete your Biometric Clock-In below to unlock your workspace pages and mark yourself <strong>On Duty</strong>.
                      </Typography>
                    </Box>
                    <ActiveDutySessionCard />
                  </Box>
                )}
              </Paper>
            </Box>
          ) : (
            <Box key={`page-${user?.id || 'guest'}`} sx={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 110px)' }}>
              <Box sx={{ flex: 1 }}>
                <Outlet />
              </Box>
              <TerkAgeFooter variant="page" />
            </Box>
          )}
        </Box>
      </Box>

      {/* Clock-Out Reminder Modal before Signing Out */}
      <Dialog
        open={logoutClockOutOpen}
        onClose={() => !clockingOutOnLogout && setLogoutClockOutOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1.2, color: '#9a3412' }}>
          <AccessTime color="warning" /> Clock Out Before Signing Out
        </DialogTitle>
        <DialogContent dividers>
          <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
            You are still <strong>Clocked In On Duty</strong>
            {attendance.clockInTime ? ` (since ${attendance.clockInTime})` : ''}.
          </Alert>
          <Typography variant="body2" color="text.secondary">
            If you have completed your shift or handed over to the incoming officer, please <strong>Clock Out & Sign Out</strong> now so your attendance and duty hours are recorded accurately.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2, flexDirection: 'column', gap: 1.25, alignItems: 'stretch' }}>
          <Button
            variant="contained"
            fullWidth
            startIcon={<ExitToApp />}
            disabled={clockingOutOnLogout}
            onClick={() => {
              setLogoutClockOutOpen(false);
              logout();
            }}
            sx={{
              bgcolor: '#1e40af',
              '&:hover': { bgcolor: '#1e3a8a' },
              fontWeight: 800,
              py: 1.15,
              borderRadius: 2,
              textTransform: 'none',
            }}
          >
            Sign Out Without Clocking Out (Stay On Duty)
          </Button>
          <Button
            variant="contained"
            color="error"
            fullWidth
            startIcon={clockingOutOnLogout ? <CircularProgress size={16} color="inherit" /> : <ExitToApp />}
            disabled={clockingOutOnLogout}
            onClick={handleClockOutAndSignOut}
            sx={{ fontWeight: 800, py: 1.1, borderRadius: 2, textTransform: 'none' }}
          >
            {clockingOutOnLogout ? 'Clocking Out...' : 'Clock Out & Sign Out (End Shift)'}
          </Button>
          <Button
            variant="outlined"
            fullWidth
            disabled={clockingOutOnLogout}
            onClick={() => setLogoutClockOutOpen(false)}
            sx={{ fontWeight: 700, borderRadius: 2, textTransform: 'none' }}
          >
            Stay Logged In
          </Button>
        </DialogActions>
      </Dialog>

      {/* Floating Offline Sync Queue Alert Banner */}
      {offlineCount > 0 && (
        <Paper
          elevation={12}
          sx={{
            position: 'fixed',
            bottom: 24,
            left: { xs: 16, md: `${(sidebarCollapsed ? 0 : SIDEBAR_W) + 24}px` },
            right: { xs: 16, md: 24 },
            p: '14px 24px',
            background: 'linear-gradient(135deg, #fd7e14 0%, #e8590c 100%)',
            color: '#fff',
            borderRadius: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 10px 30px rgba(232, 89, 12, 0.3)',
            zIndex: 1400,
            animation: 'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
            transition: 'left 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            '@keyframes slideUp': {
              from: { transform: 'translateY(100px) scale(0.95)', opacity: 0 },
              to: { transform: 'translateY(0) scale(1)', opacity: 1 },
            },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <WifiOff sx={{ fontSize: 24, animation: 'pulse 1.8s infinite' }} />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.95rem', fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
                🔌 Offline Record Capture Active
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>
                {offlineCount} clinical transaction{offlineCount > 1 ? 's' : ''} queued locally — will sync automatically when server connection is restored.
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant="contained"
              onClick={() => runBackgroundSync()}
              startIcon={<OfflinePin sx={{ fontSize: 16 }} />}
              sx={{
                bgcolor: 'rgba(255,255,255,0.2)',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.75rem',
                borderRadius: '8px',
                px: 2,
                textTransform: 'none',
                '&:hover': {
                  bgcolor: 'rgba(255,255,255,0.3)',
                },
              }}
            >
              Retry Sync
            </Button>
            <Button
              size="small"
              variant="text"
              onClick={() => {
                clearOfflineSyncQueue();
                setOfflineCount(0);
              }}
              sx={{
                color: 'rgba(255,255,255,0.85)',
                fontWeight: 600,
                fontSize: '0.75rem',
                borderRadius: '8px',
                px: 1.5,
                textTransform: 'none',
                '&:hover': {
                  color: '#fff',
                  bgcolor: 'rgba(255,255,255,0.15)',
                },
              }}
            >
              Dismiss
            </Button>
          </Box>
        </Paper>
      )}

      {/* Global Urgent Message Clinical Audio & Dialog Alert */}
      <GlobalUrgentMessageAlert key={`urgent-${user?.id || 'guest'}`} />

      {/* Global Incoming Direct Message Alert Dialog + Soft Chime */}
      <DirectMessageAlertListener key={`dm-${user?.id || 'guest'}`} />

      {/* Global OpenMed Agentic RAG Floating Chat Widget (Commented out per user request) */}
      {/* <OpenMedFloatingChatWidget /> */}
    </Box>
  );
};

export default Layout;
export { SIDEBAR_W };
