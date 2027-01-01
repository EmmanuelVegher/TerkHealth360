import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Card,
  Box,
  Typography,
  Chip,
  Button,
  LinearProgress,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  CircularProgress,
  Tooltip,
  IconButton,
  Alert,
} from '@mui/material';
import {
  Timer,
  CheckCircle,
  Schedule,
  ExitToApp,
  Fingerprint,
  Launch,
  Refresh,
  Lock,
  BeachAccess,
  Mic,
  MicOff,
  AutoAwesome,
  VolumeUp,
  Stop,
  Assignment,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import { useAttendanceStatus, ATTENDANCE_EVENT } from '../hooks/useAttendanceStatus';
import {
  startOfflineVoiceSession,
  OfflineVoiceSession,
  blobToDataUrl,
  playNigerianHandoverVoice,
  stopHandoverAudioPlayback,
} from '../utils/offlineVoiceDictation';

function rewriteHandoverProfessionally(rawText: string, mode: 'IN' | 'OUT'): string {
  if (!rawText || !rawText.trim()) return '';

  const wordNumMap: Record<string, string> = {
    one: '1', two: '2', three: '3', four: '4', five: '5',
    six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
    eleven: '11', twelve: '12', fifteen: '15', twenty: '20',
  };

  let text = rawText
    // Strip leading conversational filler phrases
    .replace(/^(okay\s+|alright\s+|well\s+|now\s+|so\s+)+/gi, '')
    .replace(/\b(as i (came|got|arrived) here( now)?|when i (came|got|arrived)( here)?|i (just )?want to (say|report|note)( that)?)\b,?\s*/gi, '')
    .replace(/\b(um+|uh+|erm+|you know,?|basically|actually|like,)\b/gi, '')
    // Fix common speech-to-text mishearings of hospital "ward"
    .replace(/\b(surgical|medical|maternity|paediatric|pediatric|general|private|emergency|labour|labor|male|female|antenatal|postnatal|recovery)\s+(worlds?|words?|whats?|work|wall)\b/gi, '$1 ward')
    .replace(/\b(is|are)\s+an?\s+(emergency|surgical|medical|maternity|paediatric|pediatric|general|private)\s+ward\b/gi, '$1 in the $2 ward')
    .replace(/\bthat\s+in\s+(the\s+)?(surgical|medical|maternity|paediatric|pediatric|general|private|emergency|labour|labor)\s+ward\b/gi, 'in the $2 ward')
    // Clinical spelling & standard abbreviations
    .replace(/\brecieved\b/gi, 'received')
    .replace(/\bpt\b/gi, 'patient')
    .replace(/\bpts\b/gi, 'patients')
    .replace(/\bmeds\b/gi, 'medications')
    .replace(/\bbp\b/gi, 'blood pressure')
    .replace(/\bhr\b/gi, 'heart rate')
    .replace(/\btemp\b/gi, 'temperature')
    .replace(/\bopd\b/gi, 'OPD')
    .replace(/\bipd\b/gi, 'IPD')
    .replace(/\bicu\b/gi, 'ICU')
    .replace(/\biv\b/gi, 'IV')
    .replace(/\bhmo\b/gi, 'HMO')
    .replace(/\bnhis\b/gi, 'NHIS')
    // Title-case ward names cleanly
    .replace(/\b(surgical|medical|maternity|paediatric|pediatric|general|private|emergency|labour|labor|male|female|antenatal|postnatal)\s+ward\b/gi, (_, w) => `${w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()} Ward`)
    // Convert spoken small numbers before patients/beds/cases to crisp clinical numerals
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b(?=\s+(patients?|beds?|cases?|admissions?|is\s+in|are\s+in))/gi, (m) => wordNumMap[m.toLowerCase()] || m)
    // Smooth awkward spoken connectors
    .replace(/\bthere (are|is)\s+(\d+)\s+patients?\s+in\s+the\s+/gi, '$2 patients currently admitted in the ')
    .replace(/\b(\d+)\s+is\s+in\s+the\s+/gi, '; $1 patient in the ')
    .replace(/\band\s+(\d+)\s+(?:patient\s+)?(?:is\s+)?in\s+the\s+/gi, '; $1 patient in the ')
    .replace(/\bwas brought\b(?!\s+in)/gi, 'was brought in for clinical management')
    .replace(/\s*;\s*;/g, ';')
    .replace(/^\s*;\s*/, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

  if (!text) return '';

  // Preserve structured multi-line / bullet-point handover reports without flattening them into one paragraph
  if (text.includes('\n')) {
    return text
      .split('\n')
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return '';
        if (/^(SHIFT HANDOVER REPORT|Staff Name:|Designation:|Shift:|Clock-In Time:|Activities Completed|Pending \/ Remarks)/i.test(trimmed)) {
          return trimmed;
        }
        if (/^[•\-*]/.test(trimmed)) {
          const content = trimmed.replace(/^[•\-*]\s*/, '');
          const cap = content ? content.charAt(0).toUpperCase() + content.slice(1) : '';
          return cap ? `• ${/[.!?]$/.test(cap) ? cap : `${cap}.`}` : '';
        }
        const cap = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
        return /[.!?:]$/.test(cap) ? cap : `${cap}.`;
      })
      .join('\n');
  }

  // Single-line dictated text: split into clean clinical sentences
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const cap = s.charAt(0).toUpperCase() + s.slice(1);
      return /[.!?]$/.test(cap) ? cap : `${cap}.`;
    });

  return sentences.join(' ');
}

const PRIMARY = '#1e3a8a';
const SUCCESS = '#16a34a';
const WARNING = '#ea580c';

interface ActiveDutySessionCardProps {
  compact?: boolean;
  variant?: 'default' | 'sidebar';
  onStatusChange?: () => void;
  className?: string;
  sx?: any;
}

export const ActiveDutySessionCard: React.FC<ActiveDutySessionCardProps> = ({
  compact = false,
  variant = 'default',
  onStatusChange,
  sx = {},
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const attendance = useAttendanceStatus();
  const isPendingMatronApproval =
    !attendance.isClockedIn &&
    !attendance.isOnApprovedLeave &&
    (attendance.shiftAccess?.reason === 'PENDING_MATRON_APPROVAL' ||
      attendance.scheduledShift?.status === 'PENDING_MATRON_APPROVAL');
  const isClockInLockedByShift =
    !attendance.isClockedIn &&
    !attendance.isOnApprovedLeave &&
    !isPendingMatronApproval &&
    (attendance.shiftAccess?.allowedToClockIn === false ||
      (!attendance.scheduledShift && attendance.shiftName === 'No Shift Scheduled Today'));
  const shiftLockReason = attendance.shiftAccess?.reason || (attendance.shiftName === 'No Shift Scheduled Today' ? 'NO_ASSIGNED_SHIFT' : '');
  const shiftLockLabel =
    shiftLockReason === 'SHIFT_REASSIGNED'
      ? 'Shift Reassigned'
      : shiftLockReason === 'NO_ASSIGNED_SHIFT'
      ? 'No Shift Assigned'
      : 'Shift Not Active';
  const shiftLockTooltip =
    shiftLockReason === 'SHIFT_REASSIGNED'
      ? `Your shift has been reassigned${attendance.shiftAccess?.reassignedTo ? ` to ${attendance.shiftAccess.reassignedTo}` : ''}.`
      : shiftLockReason === 'NO_ASSIGNED_SHIFT'
      ? 'No duty shift has been assigned to you for today. Contact your Unit Lead or Hospital Administrator to assign your shift in Duty Roster Schedules.'
      : 'Clock-in is locked outside your assigned duty shift window.';

  const [actionLoading, setActionLoading] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    type: 'IN' | 'OUT' | 'HANDOVER';
  }>({ open: false, type: 'IN' });
  const [clockNote, setClockNote] = useState('');
  const [handoverAudioData, setHandoverAudioData] = useState<string | null>(null);
  const [savedHandoverId, setSavedHandoverId] = useState<string | null>(null);
  const [savingHandover, setSavingHandover] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isRewriting, setIsRewriting] = useState(false);
  const [incomingHandovers, setIncomingHandovers] = useState<any[]>([]);
  const [loadingHandovers, setLoadingHandovers] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [speakingNoteId, setSpeakingNoteId] = useState<string | null>(null);
  const voiceSessionRef = useRef<OfflineVoiceSession | null>(null);
  const latestSpokenRef = useRef<string>('');
  const baseNoteBeforeMicRef = useRef<string>('');
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopReadingAloud = () => {
    stopHandoverAudioPlayback();
    setSpeakingNoteId(null);
  };

  const handleToggleReadAloud = async (noteId: string, text: string, audioUrl?: string | null) => {
    if (speakingNoteId === noteId) {
      stopReadingAloud();
      return;
    }
    setSpeakingNoteId(noteId);
    try {
      await playNigerianHandoverVoice({
        audioUrl,
        text,
        onEnd: () => setSpeakingNoteId(null),
      });
    } catch {
      setSpeakingNoteId(null);
      enqueueSnackbar('Audio playback is unavailable on this browser.', { variant: 'warning' });
    }
  };

  const QUICK_HANDOVER_CHIPS = [
    'All shift tasks completed smoothly with no pending issues.',
    'Pending items handed over clearly to the incoming shift.',
    'Equipment / supply replenishment needed at duty station.',
    'Urgent patient / unit follow-up required by incoming staff.',
  ];

  const handleAppendQuickChip = (snippet: string) => {
    setClockNote((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(snippet)) return prev;
      return trimmed ? `${trimmed}\n• ${snippet}` : `• ${snippet}`;
    });
  };

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  const handleRewriteHandover = async (textOverride?: string) => {
    const raw = (textOverride ?? clockNote).trim();
    if (!raw) return;
    setIsRewriting(true);
    try {
      const res = await api.post('/openmed/voice-summarize', {
        rawTranscript: raw,
        patientName: `${loggedInRole} Shift Handover (${loggedInDept})`,
      }).catch(() => null);
      const aiSummary = res?.data?.data?.clinicalSummary || res?.data?.data?.refinedText || res?.data?.data?.summary;
      if (aiSummary && typeof aiSummary === 'string' && aiSummary.trim().length > 5) {
        setClockNote(aiSummary.trim());
      } else {
        setClockNote(rewriteHandoverProfessionally(raw, confirmModal.type === 'IN' ? 'IN' : 'OUT'));
      }
      enqueueSnackbar('Handover note polished cleanly.', { variant: 'success' });
    } catch {
      setClockNote(rewriteHandoverProfessionally(raw, confirmModal.type === 'IN' ? 'IN' : 'OUT'));
    } finally {
      setIsRewriting(false);
    }
  };

  const appendSpokenToBase = (spokenText: string) => {
    const cleaned = spokenText.trim();
    const base = baseNoteBeforeMicRef.current.trim();
    if (!cleaned) return base;
    return base ? `${base}\n• ${cleaned}` : cleaned;
  };

  const finishDictationAndAutoRewrite = async () => {
    clearSilenceTimer();
    const activeSession = voiceSessionRef.current;
    voiceSessionRef.current = null;
    setIsDictating(false);
    if (!activeSession) return;
    setIsTranscribing(true);
    try {
      const transcribed = (await activeSession.stop())?.trim() || latestSpokenRef.current.trim();
      if (transcribed) {
        latestSpokenRef.current = transcribed;
        setClockNote(appendSpokenToBase(transcribed));
        enqueueSnackbar('Voice dictation added to your handover note.', { variant: 'success' });
      } else {
        enqueueSnackbar('No speech detected. Please speak clearly near the microphone and try again.', { variant: 'warning' });
      }
    } catch (err: any) {
      enqueueSnackbar(err?.message || 'Could not transcribe voice note.', { variant: 'warning' });
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleToggleHandoverMic = async () => {
    if (isDictating) {
      await finishDictationAndAutoRewrite();
      return;
    }

    try {
      latestSpokenRef.current = '';
      baseNoteBeforeMicRef.current = clockNote;
      clearSilenceTimer();
      setIsDictating(true);
      const session = await startOfflineVoiceSession({
        onInterimText: (text) => {
          if (text?.trim()) {
            latestSpokenRef.current = text.trim();
            setClockNote(appendSpokenToBase(text.trim()));
          }
        },
        onFinalText: (text) => {
          const finalRaw = (text || latestSpokenRef.current || '').trim();
          if (finalRaw) {
            latestSpokenRef.current = finalRaw;
            setClockNote(appendSpokenToBase(finalRaw));
          }
        },
        onAudioRecorded: (blob) => {
          blobToDataUrl(blob).then((dataUrl) => {
            if (dataUrl) setHandoverAudioData(dataUrl);
          }).catch(() => {});
        },
        onError: (errMsg) => {
          enqueueSnackbar(typeof errMsg === 'string' ? errMsg : 'Voice dictation unavailable on this browser.', { variant: 'warning' });
          setIsDictating(false);
          voiceSessionRef.current = null;
        },
      });
      voiceSessionRef.current = session;
      enqueueSnackbar('🎙️ Listening now... Speak freely, then tap the red Stop button when finished.', { variant: 'info' });
    } catch (err: any) {
      setIsDictating(false);
      enqueueSnackbar(err?.message || 'Could not start microphone dictation.', { variant: 'error' });
    }
  };

  const safeStr = (val: any, fallback = ''): string => {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'string') return val;
    if (typeof val === 'number') return String(val);
    if (typeof val === 'object') {
      return val.name || val.label || val.title || val.code || val.shiftName || fallback;
    }
    return String(val);
  };

  const loggedInEmpId = useMemo(() => {
    return safeStr(user?.id || user?.staffId || (user as any)?.empId, 'EMP-001');
  }, [user]);

  const loggedInName = useMemo(() => {
    if (!user) return 'Staff Officer';
    const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
    return fullName || safeStr((user as any).name, user.username || 'Staff Officer');
  }, [user]);

  const loggedInRole = useMemo(() => {
    return safeStr(user?.role || user?.designation, 'Hospital Staff');
  }, [user]);

  const loggedInDept = useMemo(() => {
    const rawDept = (user as any)?.department || (user as any)?.departments?.[0];
    return safeStr(rawDept, 'Clinical Operations');
  }, [user]);

  // Auto-load Incoming Handover Notes on Clock-In OR Auto-Generated Shift Report Draft on Clock-Out
  // Reset per-user handover state immediately whenever the active user switches (e.g. 1-Click Switch User)
  useEffect(() => {
    setSavedHandoverId(null);
    setClockNote('');
    setIncomingHandovers([]);
    setConfirmModal((prev) => ({ ...prev, open: false }));
  }, [loggedInEmpId]);

  useEffect(() => {
    if (!confirmModal.open) {
      stopReadingAloud();
      if (voiceSessionRef.current) {
        try { voiceSessionRef.current.cancel(); } catch {}
        voiceSessionRef.current = null;
        setIsDictating(false);
      }
      return;
    }

    let cancelled = false;
    if (confirmModal.type === 'IN') {
      setLoadingHandovers(true);
      api.get('/hr/attendance/incoming-handovers', {
        params: {
          role: loggedInRole,
          department: loggedInDept,
          empId: loggedInEmpId,
          staffName: loggedInName,
        },
      })
        .then((res) => {
          if (!cancelled) {
            setIncomingHandovers(Array.isArray(res.data?.data) ? res.data.data : []);
          }
        })
        .catch(() => {
          if (!cancelled) setIncomingHandovers([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingHandovers(false);
        });
    } else if (confirmModal.type === 'OUT' || confirmModal.type === 'HANDOVER') {
      setLoadingDraft(true);
      api.get('/hr/attendance/handover-draft', {
        params: {
          empId: loggedInEmpId,
          staffName: loggedInName,
          role: loggedInRole,
          department: loggedInDept,
        },
      })
        .then((res) => {
          if (!cancelled) {
            setSavedHandoverId(res.data?.handoverId || null);
            if (res.data?.draft) {
              setClockNote(res.data.draft);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingDraft(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [confirmModal.open, confirmModal.type, loggedInEmpId, loggedInName, loggedInRole, loggedInDept]);

  // Shared Dialog Body for both Compact (Sidebar) and Default (Dashboard) Clock-In / Clock-Out Modals
  const renderHandoverDialogBody = () => {
    if (confirmModal.type === 'IN') {
      return (
        <Box>
          <Box sx={{ p: 1.5, mb: 2, borderRadius: 2, bgcolor: '#f0fdf4', border: '1px solid #bbf7d0' }}>
            <Typography variant="body2" fontWeight={800} color="#166534">
              Ready to begin duty session for {attendance.shiftName}?
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              Staff ID: <strong>{user?.username || loggedInEmpId}</strong> · Role: <strong>{loggedInRole}</strong> · Dept: <strong>{loggedInDept}</strong>
            </Typography>
          </Box>

          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
            <Stack direction="row" spacing={0.8} alignItems="center">
              <Assignment sx={{ fontSize: 18, color: PRIMARY }} />
              <Typography variant="subtitle2" fontWeight={800} color={PRIMARY}>
                Incoming Handover Briefing from Previous Shift
              </Typography>
            </Stack>
            {incomingHandovers.length > 0 && (
              <Chip
                size="small"
                label={`${incomingHandovers.length} Note${incomingHandovers.length === 1 ? '' : 's'}`}
                color="primary"
                sx={{ fontWeight: 800, height: 22, fontSize: '0.7rem' }}
              />
            )}
          </Stack>

          {loadingHandovers ? (
            <Box sx={{ py: 3, textAlign: 'center' }}>
              <CircularProgress size={22} />
              <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 1 }}>
                Checking handover notes from outgoing staff...
              </Typography>
            </Box>
          ) : incomingHandovers.length === 0 ? (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              <Typography variant="body2" fontWeight={700}>
                No pending handover notes from the previous shift.
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Tap <strong>Clock In Now</strong> below to begin your duty session.
              </Typography>
            </Alert>
          ) : (
            <Stack spacing={1.5} sx={{ maxHeight: 320, overflowY: 'auto', pr: 0.5 }}>
              {incomingHandovers.map((h: any) => {
                const isReading = speakingNoteId === h.id;
                return (
                  <Box
                    key={h.id}
                    sx={{
                      p: 1.6,
                      borderRadius: 2,
                      bgcolor: '#eff6ff',
                      border: '1.5px solid #bfdbfe',
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ mb: 1 }}>
                      <Box>
                        <Typography variant="body2" fontWeight={800} color="#1e3a8a">
                          From: {h.staffName} ({h.role})
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {h.shiftName} · {h.date} ({h.clockIn} → {h.clockOut})
                        </Typography>
                      </Box>
                      <Button
                        size="small"
                        variant={isReading ? 'contained' : 'outlined'}
                        color={isReading ? 'error' : 'primary'}
                        startIcon={isReading ? <Stop sx={{ fontSize: 15 }} /> : <VolumeUp sx={{ fontSize: 15 }} />}
                        onClick={() => handleToggleReadAloud(h.id, `Handover note from ${h.staffName}. ${h.handoverNote}`, h.handoverAudioUrl)}
                        sx={{ textTransform: 'none', fontWeight: 800, fontSize: '0.72rem', py: 0.3, px: 1.1, borderRadius: 1.5, flexShrink: 0 }}
                      >
                        {isReading ? 'Stop Audio' : h.handoverAudioUrl ? 'Play Voice Note' : 'Listen (NG)'}
                      </Button>
                    </Stack>
                    <Typography
                      variant="body2"
                      sx={{
                        whiteSpace: 'pre-line',
                        color: '#0f172a',
                        bgcolor: '#ffffff',
                        p: 1.2,
                        borderRadius: 1.5,
                        border: '1px solid #dbeafe',
                        fontSize: '0.8rem',
                        lineHeight: 1.5,
                      }}
                    >
                      {h.handoverNote}
                    </Typography>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Box>
      );
    }

    // OUTGOING SHIFT CLOCK-OUT OR STANDALONE HANDOVER WRITING
    const isStandaloneHandover = confirmModal.type === 'HANDOVER';
    return (
      <Box>
        {savedHandoverId && (
          <Alert severity="success" sx={{ mb: 1.5, borderRadius: 2, py: 0.4 }}>
            <Typography variant="body2" fontWeight={800}>
              Handover Linked to Active Shift — ID: {savedHandoverId}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {isStandaloneHandover
                ? 'Your handover note is saved and linked to this shift. You can update it anytime before clocking out.'
                : 'Your saved handover note is already linked to this shift. Review or click Submit Handover & Clock Out.'}
            </Typography>
          </Alert>
        )}
        <Box sx={{ p: 1.5, mb: 1.5, borderRadius: 2, bgcolor: isStandaloneHandover ? '#eff6ff' : '#fef2f2', border: `1px solid ${isStandaloneHandover ? '#bfdbfe' : '#fecaca'}` }}>
          <Typography variant="body2" fontWeight={800} color={isStandaloneHandover ? '#1e3a8a' : '#991b1b'}>
            {isStandaloneHandover
              ? `Prepare Shift Handover Note — ${loggedInName}`
              : `Closing active duty session for ${loggedInName}`}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
            {isStandaloneHandover
              ? 'Write or dictate your handover note now. It will be saved with a Handover ID tied to your current shift and automatically attached when you clock out.'
              : 'Your full shift activity report has been auto-drafted below. You can edit it, tap a quick status, or speak to add remarks before clocking out.'}
          </Typography>
        </Box>

        {/* Big, accessible Voice-to-Text & AI Polish Controls for low-tech / busy staff */}
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1.2 }}>
          <Button
            variant="contained"
            color={isDictating ? 'error' : 'success'}
            startIcon={
              isTranscribing ? (
                <CircularProgress size={16} color="inherit" />
              ) : isDictating ? (
                <MicOff />
              ) : (
                <Mic />
              )
            }
            disabled={isTranscribing}
            onClick={handleToggleHandoverMic}
            sx={{
              textTransform: 'none',
              fontWeight: 800,
              fontSize: '0.82rem',
              px: 2,
              py: 0.75,
              borderRadius: 2,
              boxShadow: isDictating ? '0 0 0 3px rgba(239,68,68,0.28)' : 'none',
            }}
          >
            {isTranscribing
              ? 'Transcribing Voice...'
              : isDictating
              ? 'Listening... Tap When Done'
              : 'Tap to Speak (Voice-to-Text)'}
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={isRewriting ? <CircularProgress size={14} /> : <AutoAwesome sx={{ fontSize: 16 }} />}
            disabled={isRewriting || isDictating || !clockNote.trim()}
            onClick={() => handleRewriteHandover()}
            sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.76rem', py: 0.65, px: 1.4, borderRadius: 2 }}
          >
            {isRewriting ? 'Polishing...' : 'Polish Note'}
          </Button>
        </Stack>

        {/* One-Tap Quick Status Chips (Zero Typing Needed) */}
        <Stack direction="row" spacing={0.7} flexWrap="wrap" useFlexGap sx={{ mb: 1.4 }}>
          {QUICK_HANDOVER_CHIPS.map((chipText) => (
            <Chip
              key={chipText}
              label={`+ ${chipText.split(' ').slice(0, 5).join(' ')}…`}
              size="small"
              clickable
              variant="outlined"
              color="primary"
              onClick={() => handleAppendQuickChip(chipText)}
              sx={{ fontSize: '0.68rem', fontWeight: 700, bgcolor: '#f8fafc' }}
            />
          ))}
        </Stack>

        {loadingDraft ? (
          <Box sx={{ py: 3, textAlign: 'center', bgcolor: '#f8fafc', borderRadius: 2, border: '1px dashed #cbd5e1' }}>
            <CircularProgress size={22} />
            <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 1 }}>
              Generating your full shift activity report (including overnight activities)...
            </Typography>
          </Box>
        ) : (
          <TextField
            label="Auto-Generated Shift Activity & Handover Report (Editable)"
            placeholder="Speak or type any additional handover remarks for the incoming staff..."
            value={clockNote}
            onChange={(e) => setClockNote(e.target.value)}
            multiline
            minRows={6}
            maxRows={12}
            fullWidth
            size="small"
            InputProps={{ sx: { fontSize: '0.82rem', lineHeight: 1.5 } }}
          />
        )}
      </Box>
    );
  };

  // Save Handover Note tied to active shift (with Handover ID) without clocking out yet
  const handleSaveHandoverDraft = async () => {
    const clean = clockNote.trim();
    if (!clean) {
      enqueueSnackbar('Please enter or dictate your handover note before saving.', { variant: 'warning' });
      return;
    }
    setSavingHandover(true);
    try {
      const res = await api.post('/hr/attendance/handover-draft', {
        empId: loggedInEmpId,
        staffName: loggedInName,
        handoverNote: clean,
        handoverAudioData,
      });
      const hid = res.data?.data?.handoverId || null;
      if (hid) setSavedHandoverId(hid);
      enqueueSnackbar(res.data?.message || `Handover note saved (${hid || 'linked to shift'}).`, { variant: 'success' });
      setConfirmModal({ open: false, type: 'HANDOVER' });
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to save handover note', { variant: 'error' });
    } finally {
      setSavingHandover(false);
    }
  };

  // Instant Clock In
  const handleClockIn = async () => {
    setActionLoading(true);
    try {
      const res = await api.post('/hr/attendance/clock-in', {
        empId: loggedInEmpId,
        staffName: loggedInName,
        role: loggedInRole,
        department: loggedInDept,
        shift: attendance.shiftName,
        notes: clockNote || 'Dashboard 1-Click Biometric Punch',
        autoStartShift: true,
      });

      const nowIso = new Date().toISOString();
      const nowTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      const userKey = user?.id || user?.staffId || (user as any)?.empId || user?.username || 'user';
      const storageKey = `hospital_clockin_${userKey}`;
      const clockData = {
        clockInIso: nowIso,
        clockInTime: nowTime,
        date: new Date().toISOString().slice(0, 10),
        isClockedIn: true,
      };
      localStorage.setItem(storageKey, JSON.stringify(clockData));
      localStorage.setItem('hospital_active_clockin_fallback', JSON.stringify(clockData));
      window.dispatchEvent(new CustomEvent(ATTENDANCE_EVENT, { detail: clockData }));

      enqueueSnackbar(res.data?.message || 'Clocked in successfully! Active shift session started.', {
        variant: 'success',
      });
      setConfirmModal({ open: false, type: 'IN' });
      setClockNote('');
      await attendance.refreshStatus();
      if (onStatusChange) onStatusChange();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to clock in', { variant: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  // Instant Clock Out
  const handleClockOut = async () => {
    setActionLoading(true);
    try {
      const res = await api.post('/hr/attendance/clock-out', {
        empId: loggedInEmpId,
        staffName: loggedInName,
        role: loggedInRole,
        notes: clockNote || 'Dashboard 1-Click Handover Punch Out',
        handoverAudioData,
        autoCloseShift: true,
      });

      const userKey = user?.id || user?.staffId || (user as any)?.empId || user?.username || 'user';
      const storageKey = `hospital_clockin_${userKey}`;
      localStorage.removeItem(storageKey);
      localStorage.removeItem('hospital_active_clockin_fallback');
      window.dispatchEvent(new CustomEvent(ATTENDANCE_EVENT, { detail: { isClockedIn: false } }));

      enqueueSnackbar(res.data?.message || 'Clocked out successfully. Total duty hours calculated.', {
        variant: 'success',
      });
      setConfirmModal({ open: false, type: 'OUT' });
      setClockNote('');
      await attendance.refreshStatus();
      if (onStatusChange) onStatusChange();
    } catch (err: any) {
      enqueueSnackbar(err.response?.data?.message || 'Failed to clock out', { variant: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  if (variant === 'sidebar') {
    return (
      <>
        <Box
          sx={{
            borderRadius: 2.5,
            border: attendance.isClockedIn ? '1px solid rgba(34, 197, 94, 0.4)' : '1px solid rgba(255, 255, 255, 0.09)',
            background: attendance.isClockedIn
              ? 'linear-gradient(145deg, rgba(34, 197, 94, 0.12) 0%, rgba(15, 23, 42, 0.85) 100%)'
              : 'linear-gradient(145deg, rgba(255, 255, 255, 0.05) 0%, rgba(15, 23, 42, 0.7) 100%)',
            backdropFilter: 'blur(10px)',
            p: 1.5,
            position: 'relative',
            overflow: 'hidden',
            transition: 'all 0.25s ease',
            boxShadow: attendance.isClockedIn ? '0 4px 18px rgba(34, 197, 94, 0.15)' : '0 2px 8px rgba(0,0,0,0.2)',
            ...sx,
          }}
        >
          {/* Header Row: Status Chip & Quick Actions */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: attendance.isClockedIn ? '#22c55e' : attendance.isOnApprovedLeave ? '#f59e0b' : '#94a3b8',
                  boxShadow: attendance.isClockedIn ? '0 0 8px #22c55e' : 'none',
                  animation: attendance.isClockedIn ? 'pulse 2s infinite' : 'none',
                }}
              />
              <Typography sx={{ color: '#fff', fontSize: '0.68rem', fontWeight: 800, letterSpacing: 0.5, textTransform: 'uppercase' }}>
                {attendance.isClockedIn ? 'On Duty' : attendance.isOnApprovedLeave ? 'On Leave' : 'Off Duty'}
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.3 }}>
              <Tooltip title="Attendance Roster">
                <IconButton
                  size="small"
                  onClick={() => navigate('/staff/attendance-roster/clock-logs')}
                  sx={{ color: 'rgba(255,255,255,0.6)', p: 0.4, '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.1)' } }}
                >
                  <Launch sx={{ fontSize: '0.85rem' }} />
                </IconButton>
              </Tooltip>
              <Tooltip title="Refresh Status">
                <span>
                  <IconButton
                    size="small"
                    onClick={() => attendance.refreshStatus()}
                    disabled={attendance.loading}
                    sx={{ color: 'rgba(255,255,255,0.6)', p: 0.4, '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.1)' } }}
                  >
                    <Refresh sx={{ fontSize: '0.85rem', animation: attendance.loading ? 'spin 1s linear infinite' : 'none' }} />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          </Box>

          {/* Shift Details */}
          <Typography sx={{ color: '#f8fafc', fontSize: '0.74rem', fontWeight: 700, lineHeight: 1.25, mb: 0.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {attendance.shiftName}
          </Typography>
          <Typography sx={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: '0.66rem', mb: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {attendance.dutyStation} · {attendance.clockInTime || '07:00 – 15:00'}
          </Typography>

          {/* Progress / Countdown if Clocked In */}
          {attendance.isClockedIn && (
            <Box sx={{ mb: 1.2 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                <Typography sx={{ color: '#86efac', fontSize: '0.68rem', fontWeight: 800, fontFamily: 'monospace' }}>
                  {attendance.remainingStr}
                </Typography>
                <Typography sx={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.64rem' }}>
                  {attendance.percent}%
                </Typography>
              </Box>
              <LinearProgress
                variant="determinate"
                value={attendance.percent}
                sx={{
                  height: 5,
                  borderRadius: 3,
                  bgcolor: 'rgba(255,255,255,0.1)',
                  '& .MuiLinearProgress-bar': {
                    borderRadius: 3,
                    background: attendance.isOvertime
                      ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                      : 'linear-gradient(90deg, #22c55e, #10b981)',
                  },
                }}
              />
            </Box>
          )}

          {/* Action Button */}
          {attendance.isClockedIn ? (
            <Stack spacing={0.8}>
              <Button
                variant="contained"
                color="error"
                size="small"
                fullWidth
                startIcon={<ExitToApp sx={{ fontSize: '0.9rem !important' }} />}
                onClick={() => setConfirmModal({ open: true, type: 'OUT' })}
                sx={{
                  borderRadius: 2,
                  fontWeight: 800,
                  fontSize: '0.72rem',
                  textTransform: 'none',
                  py: 0.6,
                  boxShadow: '0 4px 12px rgba(220, 38, 38, 0.35)',
                }}
              >
                Clock Out
              </Button>
              <Button
                variant="outlined"
                size="small"
                fullWidth
                startIcon={<Assignment sx={{ fontSize: '0.88rem !important', color: savedHandoverId ? '#86efac' : '#93c5fd' }} />}
                onClick={() => setConfirmModal({ open: true, type: 'HANDOVER' })}
                sx={{
                  borderRadius: 2,
                  fontWeight: 700,
                  fontSize: '0.7rem',
                  textTransform: 'none',
                  py: 0.45,
                  color: savedHandoverId ? '#bbf7d0' : '#dbeafe',
                  borderColor: savedHandoverId ? 'rgba(134, 239, 172, 0.45)' : 'rgba(147, 197, 253, 0.38)',
                  bgcolor: savedHandoverId ? 'rgba(22, 163, 74, 0.16)' : 'rgba(37, 99, 235, 0.16)',
                  '&:hover': {
                    bgcolor: savedHandoverId ? 'rgba(22, 163, 74, 0.28)' : 'rgba(37, 99, 235, 0.28)',
                    borderColor: savedHandoverId ? '#86efac' : '#93c5fd',
                  },
                }}
              >
                {savedHandoverId ? `Handover Saved (${savedHandoverId.slice(-4)})` : 'Write Shift Handover'}
              </Button>
            </Stack>
          ) : attendance.isOnApprovedLeave ? (
            <Button
              variant="contained"
              size="small"
              fullWidth
              disabled
              startIcon={<Lock sx={{ fontSize: '0.85rem !important', color: '#fde68a !important' }} />}
              sx={{
                borderRadius: 2,
                fontWeight: 800,
                fontSize: '0.7rem',
                textTransform: 'none',
                py: 0.6,
                bgcolor: 'rgba(217, 119, 6, 0.4) !important',
                color: '#fde68a !important',
              }}
            >
              Leave Active
            </Button>
          ) : (attendance.shiftAccess?.reason === 'PENDING_MATRON_APPROVAL' || attendance.scheduledShift?.status === 'PENDING_MATRON_APPROVAL') ? (
            <Tooltip title="Your nursing duty roster is awaiting approval from the Nursing Unit Lead before clock-in is enabled." arrow>
              <span>
                <Button
                  variant="contained"
                  size="small"
                  fullWidth
                  disabled
                  startIcon={<Lock sx={{ fontSize: '0.85rem !important', color: '#fde68a !important' }} />}
                  sx={{
                    borderRadius: 2,
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    textTransform: 'none',
                    py: 0.6,
                    bgcolor: 'rgba(217, 119, 6, 0.45) !important',
                    color: '#fde68a !important',
                  }}
                >
                  Awaiting Approval
                </Button>
              </span>
            </Tooltip>
          ) : isClockInLockedByShift ? (
            <Tooltip title={shiftLockTooltip} arrow>
              <span>
                <Button
                  variant="contained"
                  size="small"
                  fullWidth
                  disabled
                  startIcon={<Lock sx={{ fontSize: '0.85rem !important', color: '#fecaca !important' }} />}
                  sx={{
                    borderRadius: 2,
                    fontWeight: 800,
                    fontSize: '0.7rem',
                    textTransform: 'none',
                    py: 0.6,
                    bgcolor: 'rgba(220, 38, 38, 0.35) !important',
                    color: '#fecaca !important',
                    border: '1px solid rgba(248, 113, 113, 0.4)',
                  }}
                >
                  {shiftLockLabel}
                </Button>
              </span>
            </Tooltip>
          ) : (
            <Button
              variant="contained"
              size="small"
              fullWidth
              startIcon={<Fingerprint sx={{ fontSize: '0.95rem !important' }} />}
              onClick={() => setConfirmModal({ open: true, type: 'IN' })}
              sx={{
                borderRadius: 2,
                fontWeight: 800,
                fontSize: '0.72rem',
                textTransform: 'none',
                py: 0.6,
                bgcolor: '#16a34a',
                boxShadow: '0 4px 12px rgba(22, 163, 74, 0.35)',
                '&:hover': { bgcolor: '#15803d' },
              }}
            >
              Biometric Clock In
            </Button>
          )}
        </Box>

        {/* Modal Dialog */}
        {/* ── Quick Clock In / Out Confirmation Dialog (Sidebar Compact Mode) ── */}
      <Dialog
        open={confirmModal.open}
        onClose={() => setConfirmModal({ open: false, type: 'IN' })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 900, color: PRIMARY, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Fingerprint sx={{ color: confirmModal.type === 'IN' ? SUCCESS : confirmModal.type === 'HANDOVER' ? PRIMARY : '#dc2626' }} />
          {confirmModal.type === 'IN'
            ? 'Confirm Shift Clock-In & Incoming Handover'
            : confirmModal.type === 'HANDOVER'
            ? 'Write Shift Handover Note'
            : 'Confirm Shift Clock-Out & Handover Report'}
        </DialogTitle>
        <DialogContent dividers>
          {renderHandoverDialogBody()}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setConfirmModal({ open: false, type: 'IN' })} color="inherit" disabled={actionLoading || savingHandover || isTranscribing}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color={confirmModal.type === 'IN' ? 'success' : confirmModal.type === 'HANDOVER' ? 'primary' : 'error'}
            onClick={
              confirmModal.type === 'IN'
                ? handleClockIn
                : confirmModal.type === 'HANDOVER'
                ? handleSaveHandoverDraft
                : handleClockOut
            }
            disabled={actionLoading || savingHandover || isTranscribing}
            startIcon={(actionLoading || savingHandover) ? <CircularProgress size={16} color="inherit" /> : confirmModal.type === 'IN' ? <CheckCircle /> : confirmModal.type === 'HANDOVER' ? <Assignment /> : <ExitToApp />}
            sx={{ fontWeight: 800, px: 2.5 }}
          >
            {actionLoading || savingHandover
              ? 'Saving...'
              : confirmModal.type === 'IN'
              ? (incomingHandovers.length > 0 ? 'Acknowledge & Clock In' : 'Clock In Now')
              : confirmModal.type === 'HANDOVER'
              ? (savedHandoverId ? 'Update Handover Note' : 'Save Handover Note')
              : 'Submit Handover & Clock Out'}
          </Button>
        </DialogActions>
      </Dialog>
      </>
    );
  }

  return (
    <>
      <Card
        elevation={0}
        sx={{
          borderRadius: 3,
          border: attendance.isClockedIn ? '1.5px solid #86efac' : '1px solid #e2e8f0',
          background: attendance.isClockedIn
            ? 'linear-gradient(135deg, #f0fdf4 0%, #ffffff 70%, #ecfdf5 100%)'
            : 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)',
          boxShadow: attendance.isClockedIn
            ? '0 8px 24px rgba(22, 163, 74, 0.08)'
            : '0 4px 16px rgba(0, 0, 0, 0.03)',
          p: compact ? 1.5 : 2,
          position: 'relative',
          overflow: 'hidden',
          transition: 'all 0.3s ease',
          ...sx,
        }}
      >
        {/* Glowing Top Ambient Line when active */}
        {attendance.isClockedIn && (
          <Box
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 4,
              background: 'linear-gradient(90deg, #22c55e, #10b981, #06b6d4, #22c55e)',
              backgroundSize: '200% auto',
            }}
          />
        )}

        {/* ── Approved Leave Lock Alert Banner ── */}
        {attendance.isOnApprovedLeave && !attendance.isClockedIn && (
          <Alert
            severity="warning"
            icon={<BeachAccess sx={{ fontSize: '1.4rem', color: '#b45309' }} />}
            sx={{
              mb: 1.8,
              borderRadius: 2.5,
              bgcolor: '#fef3c7',
              color: '#92400e',
              border: '1.5px solid #fde68a',
              py: 0.8,
              px: 1.5,
              '& .MuiAlert-message': { width: '100%' }
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 900, color: '#92400e', fontSize: '0.85rem' }}>
                  🏖️ Biometric Clock-In Disabled: On Approved {attendance.approvedLeave?.type || 'Annual'} Leave
                </Typography>
                <Typography variant="caption" sx={{ color: '#78350f', display: 'block', fontSize: '0.78rem', mt: 0.25 }}>
                  Your approved leave is active from <strong>{attendance.approvedLeave?.startDate}</strong> to <strong>{attendance.approvedLeave?.endDate || attendance.approvedLeave?.startDate}</strong>. Duties have been reassigned to relief officer <strong>{attendance.approvedLeave?.reliefOfficer || 'Relief Officer'}</strong>. Clock-in buttons are disabled until leave ends.
                </Typography>
              </Box>
              <Chip
                size="small"
                icon={<Lock sx={{ fontSize: '0.85rem !important', color: '#fff !important' }} />}
                label="Duty Locked"
                sx={{ bgcolor: '#d97706', color: '#fff', fontWeight: 800, fontSize: '0.72rem' }}
              />
            </Box>
          </Alert>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 1.8 }}>
          {/* Top Row: Presence State + Shift Info */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: attendance.isClockedIn ? '#dcfce7' : attendance.isOnApprovedLeave ? '#fef3c7' : '#f1f5f9',
                color: attendance.isClockedIn ? SUCCESS : attendance.isOnApprovedLeave ? '#d97706' : '#64748b',
                boxShadow: attendance.isClockedIn ? '0 0 14px rgba(34, 197, 94, 0.25)' : attendance.isOnApprovedLeave ? '0 0 14px rgba(217, 119, 6, 0.2)' : 'none',
              }}
            >
              {attendance.isClockedIn ? (
                <Fingerprint sx={{ fontSize: 26, color: '#16a34a' }} />
              ) : attendance.isOnApprovedLeave ? (
                <BeachAccess sx={{ fontSize: 24, color: '#d97706' }} />
              ) : (
                <Schedule sx={{ fontSize: 24 }} />
              )}
            </Box>

            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography variant="overline" sx={{ fontWeight: 800, fontSize: '0.68rem', letterSpacing: 0.8, color: attendance.isClockedIn ? '#15803d' : attendance.isOnApprovedLeave ? '#b45309' : 'text.secondary' }}>
                  {attendance.isClockedIn ? '🟢 ACTIVE ON-DUTY SESSION' : attendance.isOnApprovedLeave ? '🏖️ ON APPROVED LEAVE' : '⚪ NOT CLOCKED IN'}
                </Typography>
                {attendance.isClockedIn && (
                  <Chip
                    label="PUNCHED IN"
                    size="small"
                    color="success"
                    sx={{ height: 18, fontSize: '0.58rem', fontWeight: 800, px: 0.5 }}
                  />
                )}
                {attendance.isOnApprovedLeave && !attendance.isClockedIn && (
                  <Chip
                    label="LOCKED"
                    size="small"
                    color="warning"
                    sx={{ height: 18, fontSize: '0.58rem', fontWeight: 800, px: 0.5, bgcolor: '#d97706', color: '#fff' }}
                  />
                )}
              </Box>

              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: PRIMARY, lineHeight: 1.2 }}>
                {attendance.shiftName}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.72rem' }}>
                Station: <strong>{attendance.dutyStation}</strong> · Staff: <strong>{loggedInName}</strong>
              </Typography>
            </Box>
          </Box>

          {/* Middle Column: Countdown Timer & Elapsed Punch Stats */}
          {attendance.isClockedIn ? (
            <Box sx={{ flex: 1, px: { xs: 0, md: 2 }, width: '100%' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.6 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                  <Timer sx={{ fontSize: '1rem', color: attendance.isOvertime ? WARNING : '#15803d' }} />
                  <Typography variant="body2" sx={{ fontWeight: 900, color: attendance.isOvertime ? WARNING : '#166534', fontFamily: 'monospace', fontSize: '0.95rem' }}>
                    {attendance.isOvertime ? `OVERTIME ${attendance.remainingStr}` : `${attendance.remainingStr} REMAINING`}
                  </Typography>
                </Box>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, fontSize: '0.72rem' }}>
                  Elapsed: <strong style={{ color: PRIMARY }}>{attendance.elapsedStr}</strong> ({attendance.percent}%)
                </Typography>
              </Box>

              <Tooltip title={`Shift Progress: ${attendance.percent}% completed`} arrow>
                <LinearProgress
                  variant="determinate"
                  value={attendance.percent}
                  sx={{
                    height: 8,
                    borderRadius: 4,
                    bgcolor: '#e2e8f0',
                    '& .MuiLinearProgress-bar': {
                      borderRadius: 4,
                      background: attendance.isOvertime
                        ? 'linear-gradient(90deg, #f59e0b, #dc2626)'
                        : 'linear-gradient(90deg, #10b981, #059669)',
                    },
                  }}
                />
              </Tooltip>

              <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.6 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.68rem' }}>
                  Clocked In: <strong>{attendance.clockInTime || '—'}</strong>
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.68rem' }}>
                  Shift Date: <strong>{attendance.clockInDate}</strong>
                </Typography>
              </Box>
            </Box>
          ) : attendance.isOnApprovedLeave ? (
            <Box sx={{ flex: 1, px: { xs: 0, md: 2 } }}>
              <Typography variant="body2" sx={{ color: '#b45309', fontSize: '0.82rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <BeachAccess sx={{ fontSize: '1.1rem', color: '#d97706' }} />
                Approved {attendance.approvedLeave?.type || 'Annual'} Leave ({attendance.approvedLeave?.startDate} to {attendance.approvedLeave?.endDate || attendance.approvedLeave?.startDate})
              </Typography>
              <Typography variant="caption" sx={{ color: '#78350f', fontSize: '0.74rem', display: 'block', mt: 0.2 }}>
                🔒 Biometric clock-in is disabled. Duties covered by {attendance.approvedLeave?.reliefOfficer || 'Relief Officer'}.
              </Typography>
            </Box>
          ) : (
            <Box sx={{ width: '100%' }}>
              <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.84rem', fontWeight: 500, lineHeight: 1.55, whiteSpace: 'normal', wordBreak: 'break-word' }}>
                You are currently off-duty. Punch in to activate your shift hours, record biometric presence, and link your clinical activities.
              </Typography>
            </Box>
          )}

          {/* Bottom Row: Actions */}
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0, width: '100%', justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            {attendance.isClockedIn ? (
              <Button
                variant="contained"
                color="error"
                size="small"
                startIcon={<ExitToApp />}
                onClick={() => setConfirmModal({ open: true, type: 'OUT' })}
                sx={{
                  borderRadius: 2,
                  fontWeight: 800,
                  fontSize: '0.75rem',
                  textTransform: 'none',
                  px: 1.8,
                  boxShadow: '0 2px 8px rgba(220, 38, 38, 0.25)',
                }}
              >
                Clock Out / Handover
              </Button>
            ) : attendance.isOnApprovedLeave ? (
              <Tooltip
                title={`🚫 Biometric Clock-In Disabled: You are on Approved ${attendance.approvedLeave?.type || 'Annual'} Leave (${attendance.approvedLeave?.startDate} to ${attendance.approvedLeave?.endDate || attendance.approvedLeave?.startDate}). Scheduled duties are reassigned to ${attendance.approvedLeave?.reliefOfficer || 'Relief Officer'}.`}
                arrow
              >
                <span>
                  <Button
                    variant="contained"
                    color="warning"
                    size="small"
                    disabled
                    startIcon={<Lock sx={{ color: '#fff !important' }} />}
                    onClick={() => {
                      enqueueSnackbar(`🚫 Clock-In Disabled: You are currently on Approved ${attendance.approvedLeave?.type || 'Annual'} Leave (${attendance.approvedLeave?.startDate} to ${attendance.approvedLeave?.endDate || attendance.approvedLeave?.startDate}).`, { variant: 'warning' });
                    }}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      textTransform: 'none',
                      px: 2,
                      bgcolor: '#d97706 !important',
                      color: '#ffffff !important',
                      boxShadow: '0 2px 10px rgba(217, 119, 6, 0.3)',
                      cursor: 'not-allowed',
                      pointerEvents: 'auto !important'
                    }}
                  >
                    🔒 Locked (On Approved Leave)
                  </Button>
                </span>
              </Tooltip>
            ) : isPendingMatronApproval ? (
              <Tooltip title="Your nursing/midwifery duty roster is awaiting final approval from the Nursing Unit Lead (Matron / Director) before biometric clock-in unlocks." arrow>
                <span>
                  <Button
                    variant="contained"
                    size="small"
                    disabled
                    startIcon={<Lock sx={{ fontSize: '0.9rem !important' }} />}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 800,
                      fontSize: '0.72rem',
                      textTransform: 'none',
                      px: 1.8,
                      bgcolor: '#fef3c7 !important',
                      color: '#92400e !important',
                      border: '1px solid #f59e0b',
                      pointerEvents: 'auto !important',
                    }}
                  >
                    🔒 Awaiting Matron / Unit Lead Approval
                  </Button>
                </span>
              </Tooltip>
            ) : isClockInLockedByShift ? (
              <Tooltip title={shiftLockTooltip} arrow>
                <span>
                  <Button
                    variant="contained"
                    size="small"
                    disabled
                    startIcon={<Lock sx={{ fontSize: '0.9rem !important' }} />}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 800,
                      fontSize: '0.72rem',
                      textTransform: 'none',
                      px: 1.8,
                      bgcolor: '#fee2e2 !important',
                      color: '#991b1b !important',
                      border: '1px solid #fca5a5',
                      pointerEvents: 'auto !important',
                    }}
                  >
                    🔒 {shiftLockLabel}
                  </Button>
                </span>
              </Tooltip>
            ) : (
              <Button
                variant="contained"
                color="success"
                size="small"
                startIcon={<Fingerprint />}
                onClick={() => setConfirmModal({ open: true, type: 'IN' })}
                sx={{
                  borderRadius: 2,
                  fontWeight: 800,
                  fontSize: '0.75rem',
                  textTransform: 'none',
                  px: 2,
                  bgcolor: '#16a34a',
                  boxShadow: '0 2px 10px rgba(220, 38, 38, 0.3)',
                  '&:hover': { bgcolor: '#15803d' },
                }}
              >
                ⚡ Biometric Clock In
              </Button>
            )}

            <Tooltip title="Open Full Workforce & Attendance Portal">
              <Button
                variant="outlined"
                size="small"
                onClick={() => navigate('/staff/attendance-roster/clock-logs')}
                sx={{
                  borderRadius: 2,
                  fontWeight: 700,
                  fontSize: '0.72rem',
                  textTransform: 'none',
                  borderColor: '#cbd5e1',
                  color: '#475569',
                  minWidth: 'auto',
                  px: 1.2,
                }}
              >
                <Launch sx={{ fontSize: '0.9rem', mr: 0.5 }} /> Portal
              </Button>
            </Tooltip>

            <Tooltip title="Refresh Shift Status">
              <IconButton size="small" onClick={() => attendance.refreshStatus()} disabled={attendance.loading} sx={{ color: '#94a3b8' }}>
                <Refresh sx={{ fontSize: '1rem', animation: attendance.loading ? 'spin 1s linear infinite' : 'none' }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </Box>
      </Card>

      {/* ── Quick Clock In / Out Confirmation Dialog ── */}
      <Dialog
        open={confirmModal.open}
        onClose={() => setConfirmModal({ open: false, type: 'IN' })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 900, color: PRIMARY, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Fingerprint sx={{ color: confirmModal.type === 'IN' ? SUCCESS : confirmModal.type === 'HANDOVER' ? PRIMARY : '#dc2626' }} />
          {confirmModal.type === 'IN'
            ? 'Confirm Shift Clock-In & Incoming Handover'
            : confirmModal.type === 'HANDOVER'
            ? 'Write Shift Handover Note'
            : 'Confirm Shift Clock-Out & Handover Report'}
        </DialogTitle>
        <DialogContent dividers>
          {renderHandoverDialogBody()}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setConfirmModal({ open: false, type: 'IN' })} color="inherit" disabled={actionLoading || savingHandover || isTranscribing}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color={confirmModal.type === 'IN' ? 'success' : confirmModal.type === 'HANDOVER' ? 'primary' : 'error'}
            onClick={
              confirmModal.type === 'IN'
                ? handleClockIn
                : confirmModal.type === 'HANDOVER'
                ? handleSaveHandoverDraft
                : handleClockOut
            }
            disabled={actionLoading || savingHandover || isTranscribing}
            startIcon={(actionLoading || savingHandover) ? <CircularProgress size={16} color="inherit" /> : confirmModal.type === 'IN' ? <CheckCircle /> : confirmModal.type === 'HANDOVER' ? <Assignment /> : <ExitToApp />}
            sx={{ fontWeight: 800, px: 2.5 }}
          >
            {actionLoading || savingHandover
              ? 'Saving...'
              : confirmModal.type === 'IN'
              ? (incomingHandovers.length > 0 ? 'Acknowledge & Clock In' : 'Clock In Now')
              : confirmModal.type === 'HANDOVER'
              ? (savedHandoverId ? 'Update Handover Note' : 'Save Handover Note')
              : 'Submit Handover & Clock Out'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default ActiveDutySessionCard;
