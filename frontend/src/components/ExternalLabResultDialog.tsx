import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Typography,
  Box,
  Stack,
  Alert,
  Chip,
  CircularProgress,
} from '@mui/material';
import { Biotech, UploadFile, CheckCircle, Science } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { emitLiveDataUpdate } from '../utils/liveDataEvents';

export interface ExternalLabReferralTarget {
  referralId: string;
  orderNumber?: string;
  testName?: string;
  referredTo?: string;
  patientName?: string;
  existingResult?: string;
}

interface ExternalLabResultDialogProps {
  open: boolean;
  referral: ExternalLabReferralTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

export const ExternalLabResultDialog: React.FC<ExternalLabResultDialogProps> = ({
  open,
  referral,
  onClose,
  onSaved,
}) => {
  const { enqueueSnackbar } = useSnackbar();
  const [resultValues, setResultValues] = useState('');
  const [impression, setImpression] = useState('');
  const [resultDate, setResultDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attachedFileName, setAttachedFileName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && referral) {
      setResultValues(referral.existingResult || '');
      setImpression('');
      setResultDate(new Date().toISOString().slice(0, 10));
      setAttachedFileName('');
    }
  }, [open, referral]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachedFileName(file.name);
  };

  const handleSave = async () => {
    if (!referral?.referralId) return;
    if (!resultValues.trim()) {
      enqueueSnackbar('Please enter the external laboratory test result values.', { variant: 'warning' });
      return;
    }

    setSaving(true);
    try {
      const parts = [resultValues.trim()];
      if (impression.trim()) parts.push(`Impression: ${impression.trim()}`);
      if (attachedFileName) parts.push(`[Attached Report: ${attachedFileName}]`);

      await api.patch(`/lims/referrals/${referral.referralId}/result`, {
        resultSummary: parts.join(' | '),
        resultDate,
        enteredFrom: 'CLINICAL_WORKSPACE',
      });

      enqueueSnackbar(
        `✓ External result saved for ${referral.testName || referral.orderNumber || 'referral'} and synced to EMR & Lab External Referrals!`,
        { variant: 'success' }
      );
      emitLiveDataUpdate('lims', `/lims/referrals/${referral.referralId}/result`, 'PATCH');
      onSaved();
      onClose();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || err?.response?.data?.error || 'Failed to save external lab result', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1.2, bgcolor: '#fffbeb', borderBottom: '1px solid #fde68a', color: '#92400e' }}>
        <Biotech />
        <Box>
          <Typography variant="subtitle1" fontWeight={850} color="#78350f">
            Enter External Laboratory Result
          </Typography>
          <Typography variant="caption" color="#b45309">
            {referral?.orderNumber ? `Ref: ${referral.orderNumber}` : 'External Referral'}
            {referral?.patientName ? ` · Patient: ${referral.patientName}` : ''}
          </Typography>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ pt: 2.5, pb: 1.5 }}>
        <Alert severity="info" icon={<Science />} sx={{ mb: 2, borderRadius: 2 }}>
          Transcribing external findings received from <strong>{referral?.referredTo || 'External Laboratory'}</strong> for{' '}
          <strong>{referral?.testName || 'Laboratory Investigation'}</strong>. Saving here immediately updates the Patient EMR and the Laboratory External Referrals desk.
        </Alert>

        <Stack spacing={2}>
          <TextField
            label="Test Results & Values *"
            placeholder="Transcribe key figures / qualitative values from the patient's external lab report..."
            multiline
            minRows={3}
            fullWidth
            required
            value={resultValues}
            onChange={(e) => setResultValues(e.target.value)}
          />

          <TextField
            label="Clinical Findings / Impression Summary (Optional)"
            placeholder="e.g. Normal findings, mild anaemia, positive malaria parasitaemia..."
            multiline
            minRows={2}
            fullWidth
            value={impression}
            onChange={(e) => setImpression(e.target.value)}
          />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
            <TextField
              label="Result Date"
              type="date"
              size="small"
              InputLabelProps={{ shrink: true }}
              value={resultDate}
              onChange={(e) => setResultDate(e.target.value)}
              sx={{ minWidth: 180 }}
            />

            <Box sx={{ flex: 1 }}>
              <Button
                component="label"
                variant="outlined"
                size="small"
                startIcon={<UploadFile />}
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                {attachedFileName ? 'Change Attached Report' : 'Attach Paper Report (Photo / PDF)'}
                <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={handleFilePick} />
              </Button>
              {attachedFileName && (
                <Chip
                  size="small"
                  icon={<CheckCircle />}
                  label={attachedFileName}
                  color="success"
                  variant="outlined"
                  onDelete={() => setAttachedFileName('')}
                  sx={{ ml: 1, fontWeight: 700 }}
                />
              )}
            </Box>
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
        <Button onClick={onClose} disabled={saving} sx={{ textTransform: 'none', fontWeight: 700 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={saving || !resultValues.trim()}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <CheckCircle />}
          sx={{ bgcolor: '#047857', '&:hover': { bgcolor: '#065f46' }, textTransform: 'none', fontWeight: 800, borderRadius: 2, px: 2.5 }}
        >
          {saving ? 'Saving & Syncing...' : 'Save & Update EMR'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ExternalLabResultDialog;
