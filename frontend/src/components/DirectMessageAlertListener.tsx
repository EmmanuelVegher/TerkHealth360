import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Box,
  Stack,
  Avatar,
  Chip,
  IconButton,
} from '@mui/material';
import { MarkChatUnread, Close, Reply, VolumeUp } from '@mui/icons-material';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useLiveDataRefresh } from '../utils/liveDataEvents';

interface IncomingDirectMsg {
  id: string;
  senderId: string;
  senderName?: string;
  senderRole?: string;
  recipientId: string;
  content?: string;
  message?: string;
  text?: string;
  timestamp?: string;
  createdAt?: string;
  read?: boolean;
  priority?: string;
}

/**
 * Plays a gentle, pleasant two-note Web Audio chime (E5 -> G5 soft sine envelope).
 * 100% offline, zero external files, gracefully no-ops if browser autoplay is locked.
 */
function playSoftMessageChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.11, now + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(659.25, 0, 0.24);    // E5
    playTone(783.99, 0.14, 0.32); // G5

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore autoplay restrictions silently
  }
}

export const DirectMessageAlertListener: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [alertOpen, setAlertOpen] = useState(false);
  const [unreadMsgs, setUnreadMsgs] = useState<IncomingDirectMsg[]>([]);
  const alertedIdsRef = useRef<Set<string>>(new Set());

  const storageKey = user?.id ? `hms_dm_alerted_${user.id}` : '';

  // Load session-acknowledged IDs when user changes (cleared on new browser login session)
  useEffect(() => {
    alertedIdsRef.current = new Set();
    if (!storageKey) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
      if (Array.isArray(saved)) {
        saved.forEach((id) => alertedIdsRef.current.add(String(id)));
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  const markAlerted = useCallback((ids: string[]) => {
    ids.forEach((id) => alertedIdsRef.current.add(String(id)));
    if (storageKey) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(Array.from(alertedIdsRef.current).slice(-200)));
      } catch {
        // ignore
      }
    }
  }, [storageKey]);

  const checkDirectMessages = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await api.get('/notifications/direct-messages/summary');
      const all: IncomingDirectMsg[] = Array.isArray(res.data?.data) ? res.data.data : [];
      const unreadForMe = all
        .filter((m) =>
          m &&
          m.recipientId === user.id &&
          m.senderId !== user.id &&
          !m.read
        )
        .sort((a, b) =>
          new Date(b.timestamp || b.createdAt || 0).getTime() -
          new Date(a.timestamp || a.createdAt || 0).getTime()
        );

      if (unreadForMe.length === 0) return;

      const freshUnread = unreadForMe.filter((m) => !alertedIdsRef.current.has(String(m.id)));
      if (freshUnread.length === 0) return;

      const isAlreadyOnMessagesPage = location.pathname.startsWith('/messages');
      playSoftMessageChime();

      if (isAlreadyOnMessagesPage) {
        // Already viewing Messages — chime softly without blocking the chat composer
        markAlerted(freshUnread.map((m) => String(m.id)));
        return;
      }

      setUnreadMsgs(unreadForMe);
      setAlertOpen(true);
      markAlerted(freshUnread.map((m) => String(m.id)));
    } catch {
      // silent background check
    }
  }, [user?.id, location.pathname, markAlerted]);

  // Immediate check on login / mount + gentle 8s polling
  useEffect(() => {
    if (!user?.id) return;
    checkDirectMessages();
    const timer = setInterval(checkDirectMessages, 8000);
    return () => clearInterval(timer);
  }, [user?.id, checkDirectMessages]);

  // Instant wakeup when SSE broadcasts a new message event
  useLiveDataRefresh(() => {
    checkDirectMessages();
  });

  const latest = unreadMsgs[0];
  if (!latest) return null;

  const msgBody = latest.content || latest.message || latest.text || 'Sent you a direct message.';
  const senderDisplay = latest.senderName || 'Hospital Colleague';
  const timeDisplay = latest.timestamp || latest.createdAt
    ? new Date(latest.timestamp || latest.createdAt || '').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Just now';

  return (
    <Dialog
      open={alertOpen}
      onClose={() => setAlertOpen(false)}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)',
        },
      }}
    >
      <DialogTitle
        sx={{
          bgcolor: '#0f766e',
          color: '#ffffff',
          py: 1.8,
          px: 2.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Stack direction="row" spacing={1.2} alignItems="center">
          <MarkChatUnread sx={{ fontSize: 22 }} />
          <Box>
            <Typography variant="subtitle1" fontWeight={850} sx={{ lineHeight: 1.2 }}>
              New Direct Message
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)' }}>
              {unreadMsgs.length === 1 ? '1 unread personal message' : `${unreadMsgs.length} unread personal messages`}
            </Typography>
          </Box>
        </Stack>
        <IconButton size="small" onClick={() => setAlertOpen(false)} sx={{ color: '#ffffff' }}>
          <Close fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ p: 2.5, bgcolor: '#f8fafc' }}>
        <Stack direction="row" spacing={1.5} alignItems="center" mb={1.75} mt={0.5}>
          <Avatar sx={{ bgcolor: '#0284c7', fontWeight: 800, width: 42, height: 42 }}>
            {senderDisplay.charAt(0).toUpperCase()}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" fontWeight={800} color="#0f172a" noWrap>
              {senderDisplay}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {latest.senderRole ? `${latest.senderRole} · ` : ''}{timeDisplay}
            </Typography>
          </Box>
          {latest.priority === 'URGENT' && (
            <Chip label="URGENT" size="small" color="error" sx={{ fontWeight: 800, height: 20, fontSize: '0.65rem' }} />
          )}
        </Stack>

        <Box
          sx={{
            p: 1.75,
            borderRadius: 2,
            bgcolor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderLeft: '4px solid #0f766e',
          }}
        >
          <Typography variant="body2" color="#1e293b" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {msgBody.length > 240 ? `${msgBody.slice(0, 240)}…` : msgBody}
          </Typography>
        </Box>

        {unreadMsgs.length > 1 && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.25, fontWeight: 600 }}>
            + {unreadMsgs.length - 1} more unread message{unreadMsgs.length - 1 > 1 ? 's' : ''} waiting in your inbox.
          </Typography>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.75, bgcolor: '#ffffff', borderTop: '1px solid #e2e8f0', justifyContent: 'space-between' }}>
        <Button
          size="small"
          startIcon={<VolumeUp />}
          onClick={playSoftMessageChime}
          sx={{ textTransform: 'none', color: '#64748b', fontWeight: 600 }}
        >
          Chime
        </Button>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            size="small"
            onClick={() => setAlertOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            Dismiss
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<Reply />}
            onClick={() => {
              setAlertOpen(false);
              navigate('/messages');
            }}
            sx={{ bgcolor: '#0f766e', '&:hover': { bgcolor: '#115e59' }, textTransform: 'none', fontWeight: 800, borderRadius: 2 }}
          >
            Open & Reply
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
};

export default DirectMessageAlertListener;
