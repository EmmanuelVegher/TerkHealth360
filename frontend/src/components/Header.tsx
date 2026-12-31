import { useState, useEffect } from 'react';
import {
  AppBar, Toolbar, Typography, IconButton, Avatar, Box,
  Badge, Menu, MenuItem, Divider, InputBase, Tooltip, Chip, Button,
  CircularProgress, Snackbar, Alert,
} from '@mui/material';
import {
  Notifications, Search, Logout, Person, Settings,
  HealthAndSafety, Menu as MenuIcon, GraphicEq, SwapHoriz, KeyboardArrowDown, CheckCircle,
} from '@mui/icons-material';
import { useAuth } from '../contexts/AuthContext';
import { alpha } from '@mui/material/styles';
import { SIDEBAR_W } from './Sidebar';
import SystemStatusBadge from './SystemStatusBadge';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { VoiceboxStudioModal } from './VoiceboxStudioModal';

interface HeaderProps {
  onMobileToggle?: () => void;
  onToggleCollapse?: () => void;
  sidebarCollapsed?: boolean;
}

const Header = ({ onMobileToggle, onToggleCollapse, sidebarCollapsed = false }: HeaderProps) => {
  const { user, switchUserSession } = useAuth();
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [notifAnchor, setNotifAnchor] = useState<null | HTMLElement>(null);
  const [voiceboxOpen, setVoiceboxOpen] = useState(false);

  // ── Shared-Workstation 1-Click User Switcher State ──
  const [switchAnchor, setSwitchAnchor] = useState<null | HTMLElement>(null);
  const [shiftColleagues, setShiftColleagues] = useState<any[]>([]);
  const [loadingColleagues, setLoadingColleagues] = useState(false);
  const [switchingToId, setSwitchingToId] = useState<string | null>(null);
  const [switchUnitLabel, setSwitchUnitLabel] = useState<string>('');
  const [switchToast, setSwitchToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const handleOpenSwitchMenu = async (e: React.MouseEvent<HTMLElement>) => {
    setSwitchAnchor(e.currentTarget);
    setLoadingColleagues(true);
    try {
      const res = await api.get('/auth/shift-colleagues');
      if (res.data?.success) {
        setShiftColleagues(res.data.data || []);
        setSwitchUnitLabel(res.data.currentDepartment || '');
      }
    } catch {
      setShiftColleagues([]);
    } finally {
      setLoadingColleagues(false);
    }
  };

  const handleQuickSwitch = async (colleague: any) => {
    setSwitchingToId(colleague.userId);
    try {
      const res = await api.post('/auth/quick-switch', { targetUserId: colleague.userId });
      if (res.data?.token && res.data?.user) {
        switchUserSession(res.data.token, res.data.user);
        setSwitchAnchor(null);
        setSwitchToast({
          open: true,
          message: `Switched active profile to ${colleague.name} (${colleague.designation}).`,
          severity: 'success',
        });
      }
    } catch (err: any) {
      setSwitchToast({
        open: true,
        message: err?.response?.data?.message || 'Unable to switch user profile.',
        severity: 'error',
      });
    } finally {
      setSwitchingToId(null);
    }
  };
  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : 'A';
  const [notifications, setNotifications] = useState<any[]>([]);
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('read_notification_ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const markAsRead = (id: string) => {
    setReadIds(prev => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      localStorage.setItem('read_notification_ids', JSON.stringify(next));
      return next;
    });
  };

  const unreadNotifications = notifications.filter(n => !readIds.includes(n.id));

  const formatTimeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 60) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  const fetchLiveNotifications = async () => {
    try {
      const res = await api.get('/notifications/live');
      if (res.data?.success) {
        const formatted = res.data.data.map((n: any) => ({
          ...n,
          time: formatTimeAgo(n.createdAt),
        }));
        setNotifications(formatted);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    }
  };

  useEffect(() => {
    fetchLiveNotifications();
    const interval = setInterval(fetchLiveNotifications, 20000);
    return () => clearInterval(interval);
  }, []);

  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={{
        left: { xs: 0, md: sidebarCollapsed ? 0 : `${SIDEBAR_W}px` },
        width: { xs: '100%', md: sidebarCollapsed ? '100%' : `calc(100% - ${SIDEBAR_W}px)` },
        transition: 'left 0.25s cubic-bezier(0.4, 0, 0.2, 1), width 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        background: 'rgba(240,242,248,0.85)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(0,0,0,0.06)',
        zIndex: 1100,
      }}
    >
      <Toolbar sx={{ gap: { xs: 1, sm: 1.5 }, minHeight: '48px !important', height: 48, px: { xs: 1.5, sm: 2 } }}>
        {/* Sidebar Hamburger Toggle (Mobile & Desktop Full Screen Toggle) */}
        <Tooltip title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}>
          <IconButton
            color="inherit"
            aria-label="toggle sidebar"
            edge="start"
            onClick={() => {
              if (onToggleCollapse) onToggleCollapse();
              if (onMobileToggle) onMobileToggle();
            }}
            sx={{
              mr: 0.5,
              display: 'inline-flex',
              color: '#0d2560',
              bgcolor: '#fff',
              border: '1.2px solid rgba(0,0,0,0.08)',
              width: 32,
              height: 32,
              borderRadius: '8px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              '&:hover': {
                bgcolor: 'rgba(59, 91, 219, 0.08)',
                color: '#3b5bdb',
              },
            }}
          >
            <MenuIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>

        {/* System Status Badge — always visible */}
        <SystemStatusBadge />
        {/* Search */}
        <Box
          sx={{
            flex: 1,
            maxWidth: 380,
            display: { xs: 'none', sm: 'flex' },
            alignItems: 'center',
            gap: 0.8,
            bgcolor: '#fff',
            border: '1.2px solid rgba(0,0,0,0.08)',
            borderRadius: '8px',
            px: 1.2,
            py: 0.25,
            boxShadow: '0 1px 4px rgba(0,0,0,0.03)',
            transition: 'all 0.2s',
            '&:focus-within': {
              borderColor: '#3b5bdb',
              boxShadow: '0 0 0 2px rgba(59,91,219,0.1)',
            },
          }}
        >
          <Search sx={{ color: 'text.secondary', fontSize: 18 }} />
          <InputBase
            placeholder="Search patients, appointments…"
            sx={{ flex: 1, fontSize: '0.84rem', fontWeight: 500, color: 'text.primary', py: 0 }}
          />
        </Box>
        <Box sx={{ flex: 1 }} />
        {/* Voicebox AI Studio Pill */}
        <Tooltip title="Open Voicebox AI Clinical Voice Bridge (Local TTS, Whisper Dictation & PA Announcements)">
          <Chip
            icon={<GraphicEq sx={{ fontSize: '15px !important' }} />}
            label="Voicebox AI"
            size="small"
            clickable
            onClick={() => setVoiceboxOpen(true)}
            sx={{
              bgcolor: alpha('#1e2a78', 0.1),
              color: '#1e2a78',
              border: '1px solid rgba(30, 42, 120, 0.22)',
              fontWeight: 800,
              fontSize: '0.72rem',
              height: 26,
              '& .MuiChip-icon': { color: '#1e2a78' },
              '&:hover': { bgcolor: alpha('#1e2a78', 0.18) },
            }}
          />
        </Tooltip>
        {/* Status pill */}
        <Chip
          icon={<HealthAndSafety sx={{ fontSize: '14px !important' }} />}
          label="System Online"
          size="small"
          sx={{
            display: { xs: 'none', md: 'inline-flex' },
            bgcolor: alpha('#2f9e44', 0.12),
            color: '#2b8a3e',
            fontWeight: 700,
            fontSize: '0.72rem',
            height: 24,
            '& .MuiChip-icon': { color: '#2b8a3e' },
          }}
        />
        {/* Notifications */}
        <Tooltip title="Notifications">
          <IconButton
            onClick={e => setNotifAnchor(e.currentTarget)}
            sx={{
              bgcolor: '#fff',
              border: '1px solid rgba(0,0,0,0.08)',
              width: 30, height: 30,
              '&:hover': { bgcolor: alpha('#3b5bdb', 0.06) },
            }}
          >
            <Badge badgeContent={unreadNotifications.length} color="error">
              <Notifications sx={{ fontSize: 16, color: 'text.secondary' }} />
            </Badge>
          </IconButton>
        </Tooltip>
        {/* Notifications Menu */}
        <Menu
          anchorEl={notifAnchor}
          open={Boolean(notifAnchor)}
          onClose={() => setNotifAnchor(null)}
          PaperProps={{
            sx: { width: 390, maxWidth: '92vw', mt: 1.0, borderRadius: 2, boxShadow: '0 8px 32px rgba(0,0,0,0.12)' },
          }}
          transformOrigin={{ horizontal: 'right', vertical: 'top' }}
          anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        >
          <Box sx={{ px: 2, py: 1.2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="subtitle2" fontWeight={700}>Notifications</Typography>
            {unreadNotifications.length > 0 && (
              <Typography 
                variant="caption" 
                color="primary" 
                sx={{ cursor: 'pointer', fontWeight: 600, '&:hover': { textDecoration: 'underline' } }}
                onClick={() => {
                  const allIds = notifications.map(n => n.id);
                  setReadIds(allIds);
                  localStorage.setItem('read_notification_ids', JSON.stringify(allIds));
                }}
              >
                Mark all as read
              </Typography>
            )}
          </Box>
          <Divider />
          {notifications.map((n: any) => (
            <MenuItem 
              key={n.id} 
              sx={{ py: 1.0, px: 2, display: 'block', whiteSpace: 'normal', alignItems: 'flex-start' }}
              onClick={() => markAsRead(n.id)}
            >
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.2 }}>
                <Box
                  sx={{
                    width: 7, height: 7, borderRadius: '50%',
                    bgcolor: readIds.includes(n.id) ? 'transparent' : n.color, mt: 0.7, flexShrink: 0,
                  }}
                />
                <Box sx={{ opacity: readIds.includes(n.id) ? 0.6 : 1, minWidth: 0, flex: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: readIds.includes(n.id) ? 400 : 600, lineHeight: 1.35, fontSize: '0.78rem', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                    {n.text}
                  </Typography>
                  {(n.patientName || n.hospitalNumber) && (
                    <Typography variant="caption" sx={{ display: 'block', fontSize: '0.69rem', color: '#1e40af', fontWeight: 600, mt: 0.2 }}>
                      Patient: {n.patientName || 'Unknown'}{n.hospitalNumber ? ` · Hosp No: ${n.hospitalNumber}` : ''}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem' }}>{n.time}</Typography>
                </Box>
              </Box>
            </MenuItem>
          ))}
          <Divider />
          <MenuItem sx={{ justifyContent: 'center', color: 'primary.main', fontWeight: 600, fontSize: '0.76rem' }}>
            View all notifications
          </MenuItem>
        </Menu>
        {/* 1-Click Shared-Workstation Switch User Button (Clocked-In Same-Unit Staff) */}
        <Tooltip title="Switch to another clocked-in staff member in your unit">
          <Button
            variant="outlined"
            size="small"
            onClick={handleOpenSwitchMenu}
            startIcon={<SwapHoriz sx={{ fontSize: 16 }} />}
            endIcon={<KeyboardArrowDown sx={{ fontSize: 15 }} />}
            sx={{
              mr: 1,
              borderRadius: '10px',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.76rem',
              px: { xs: 1, sm: 1.3 },
              py: 0.45,
              minWidth: 'auto',
              borderColor: alpha('#0f766e', 0.35),
              backgroundColor: alpha('#0f766e', 0.06),
              color: '#0f766e',
              '&:hover': {
                borderColor: '#0f766e',
                backgroundColor: alpha('#0f766e', 0.14),
              },
            }}
          >
            <Box component="span" sx={{ display: { xs: 'none', md: 'inline' } }}>
              Switch User ({user?.firstName || user?.username})
            </Box>
            <Box component="span" sx={{ display: { xs: 'inline', md: 'none' } }}>
              Switch
            </Box>
          </Button>
        </Tooltip>
        <Menu
          anchorEl={switchAnchor}
          open={Boolean(switchAnchor)}
          onClose={() => setSwitchAnchor(null)}
          PaperProps={{
            sx: { width: 310, mt: 1.5, borderRadius: 2.5, boxShadow: '0 10px 36px rgba(0,0,0,0.14)' },
          }}
          transformOrigin={{ horizontal: 'right', vertical: 'top' }}
          anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        >
          <Box sx={{ px: 2, py: 1.25, bgcolor: '#f0fdfa', borderBottom: '1px solid #ccfbf1' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Typography variant="caption" fontWeight={800} sx={{ color: '#0f766e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Clocked-In Unit Staff
              </Typography>
              {switchUnitLabel && (
                <Chip
                  size="small"
                  label={switchUnitLabel}
                  sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#ccfbf1', color: '#115e59', textTransform: 'capitalize' }}
                />
              )}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.6 }}>
              <CheckCircle sx={{ fontSize: 15, color: '#16a34a' }} />
              <Typography variant="body2" fontWeight={700} color="#0f172a">
                Active: {user?.firstName} {user?.lastName}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.68rem', mt: 0.2 }}>
              Tap a colleague below to switch immediately without clocking anyone out.
            </Typography>
          </Box>

          {loadingColleagues ? (
            <Box sx={{ py: 3, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 1 }}>
              <CircularProgress size={18} />
              <Typography variant="caption" color="text.secondary">Loading clocked-in staff…</Typography>
            </Box>
          ) : shiftColleagues.length === 0 ? (
            <Box sx={{ px: 2, py: 2.5, textAlign: 'center' }}>
              <Typography variant="body2" fontWeight={600} color="text.secondary" sx={{ fontSize: '0.8rem' }}>
                No other clocked-in staff in your unit
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4, fontSize: '0.7rem' }}>
                Only colleagues who have clocked in on this shift appear here.
              </Typography>
            </Box>
          ) : (
            shiftColleagues.map((col) => {
              const colInitials = (col.name || 'S')
                .split(' ')
                .map((p: string) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              const isSwitching = switchingToId === col.userId;
              return (
                <MenuItem
                  key={col.userId}
                  disabled={Boolean(switchingToId)}
                  onClick={() => handleQuickSwitch(col)}
                  sx={{ py: 1.1, px: 1.75, gap: 1.25, borderBottom: '1px solid #f1f5f9' }}
                >
                  <Avatar
                    src={col.profilePicture || undefined}
                    sx={{ width: 32, height: 32, fontSize: '0.75rem', fontWeight: 700, bgcolor: '#0f766e' }}
                  >
                    {colInitials}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={700} noWrap sx={{ color: '#0f172a', lineHeight: 1.25 }}>
                      {col.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontSize: '0.68rem' }}>
                      {col.designation} · {col.department}
                    </Typography>
                  </Box>
                  {isSwitching ? (
                    <CircularProgress size={16} />
                  ) : (
                    <Chip
                      size="small"
                      label={col.clockIn ? `In ${col.clockIn}` : 'On Duty'}
                      color="success"
                      variant="outlined"
                      sx={{ height: 20, fontSize: '0.62rem', fontWeight: 700 }}
                    />
                  )}
                </MenuItem>
              );
            })
          )}
        </Menu>
        <Snackbar
          open={switchToast.open}
          autoHideDuration={4000}
          onClose={() => setSwitchToast((prev) => ({ ...prev, open: false }))}
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        >
          <Alert
            severity={switchToast.severity}
            variant="filled"
            onClose={() => setSwitchToast((prev) => ({ ...prev, open: false }))}
            sx={{ fontWeight: 700, borderRadius: 2 }}
          >
            {switchToast.message}
          </Alert>
        </Snackbar>

        {/* User Avatar */}
        <Tooltip title="Account">
          <IconButton
            onClick={e => setAnchorEl(e.currentTarget)}
            sx={{ p: 0 }}
          >
            <Avatar
              src={user?.profilePicture || undefined}
              sx={{
                width: 30, height: 30,
                background: 'linear-gradient(135deg, #3b5bdb, #4c6ef5)',
                fontSize: '0.75rem', fontWeight: 700,
                border: '1.5px solid #fff',
                boxShadow: '0 2px 6px rgba(59,91,219,0.25)',
              }}
            >
              {initials}
            </Avatar>
          </IconButton>
        </Tooltip>
        {/* Always-Visible Sign Out Button */}
        <Tooltip title="Sign Out">
          <Button
            variant="outlined"
            color="error"
            size="small"
            onClick={() => window.dispatchEvent(new CustomEvent('hospital_request_logout'))}
            startIcon={<Logout sx={{ fontSize: 16 }} />}
            sx={{
              ml: 0.75,
              borderRadius: '10px',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.78rem',
              px: { xs: 1, sm: 1.4 },
              py: 0.45,
              minWidth: 'auto',
              borderColor: alpha('#dc2626', 0.35),
              backgroundColor: alpha('#dc2626', 0.05),
              color: '#dc2626',
              '& .MuiButton-startIcon': { mr: { xs: 0, sm: 0.6 } },
              '&:hover': {
                borderColor: '#dc2626',
                backgroundColor: alpha('#dc2626', 0.12),
              },
            }}
          >
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
              Sign Out
            </Box>
          </Button>
        </Tooltip>
        {/* User Menu */}
        <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={() => setAnchorEl(null)}
          PaperProps={{
            sx: { width: 220, mt: 1.5, borderRadius: 2, boxShadow: '0 8px 32px rgba(0,0,0,0.12)' },
          }}
          transformOrigin={{ horizontal: 'right', vertical: 'top' }}
          anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        >
          <Box sx={{ px: 2, py: 1.5 }}>
            <Typography variant="subtitle2" fontWeight={700}>
              {user?.firstName} {user?.lastName}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', fontWeight: 600, fontSize: '0.7rem', letterSpacing: '0.05em' }}>
              {user?.designation || user?.role || 'Administrator'}
            </Typography>
          </Box>
          <Divider />
          <MenuItem sx={{ gap: 1.5, py: 1.2 }} onClick={() => { setAnchorEl(null); navigate('/my-profile'); }}>
            <Person fontSize="small" sx={{ color: 'text.secondary' }} />
            <Typography variant="body2">My Profile</Typography>
          </MenuItem>
          {user && (
            user.role === 'SUPER_ADMIN' ||
            user.roles?.includes('SUPER_ADMIN') ||
            user.role === 'ADMIN' ||
            user.roles?.includes('ADMIN')
          ) && (
            <MenuItem sx={{ gap: 1.5, py: 1.2 }} onClick={() => { setAnchorEl(null); navigate('/settings'); }}>
              <Settings fontSize="small" sx={{ color: 'text.secondary' }} />
              <Typography variant="body2">Settings</Typography>
            </MenuItem>
          )}
          <Divider />
          <MenuItem onClick={() => { setAnchorEl(null); window.dispatchEvent(new CustomEvent('hospital_request_logout')); }} sx={{ gap: 1.5, py: 1.2, color: 'error.main' }}>
            <Logout fontSize="small" />
            <Typography variant="body2" fontWeight={600}>Sign Out</Typography>
          </MenuItem>
        </Menu>
        <VoiceboxStudioModal open={voiceboxOpen} onClose={() => setVoiceboxOpen(false)} />
      </Toolbar>
    </AppBar>
  );
};

export default Header;
