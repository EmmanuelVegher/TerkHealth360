import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  InputAdornment,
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
  ChildCare,
  LocalHospital,
  OpenInNew,
  PersonAdd,
  Search,
  Vaccines,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { useLiveDataRefresh } from '../utils/liveDataEvents';

interface HospitalDeliveryBaby {
  neonatalRecordId: string;
  deliveryRecordId: string;
  motherId: string;
  motherName: string;
  motherPatientNumber: string;
  motherPhone: string;
  motherAddress: string;
  motherCity: string;
  motherState: string;
  fatherName: string;
  babyName: string;
  dateOfBirth: string;
  sex: 'M' | 'F';
  birthWeight?: number;
  birthCertificateNo: string;
  deliveryType: string;
  alreadyRegistered: boolean;
  existingCardNumber?: string | null;
  existingPatientId?: string | null;
}

interface ImmunizationCard {
  id: string;
  patientId: string;
  cardNumber: string;
  childName: string;
  dateOfBirth: string;
  sex: string;
  birthCertificateNo: string;
  motherName: string;
  fatherName: string;
  caregiverName: string;
  contactNumber: string;
  villageSettlement: string;
  followUpAddress: string;
  phcFacility: string;
  lga: string;
  state: string;
  sourceType: 'HOSPITAL_BORN' | 'EXTERNAL_WALKIN' | string;
  createdAt: string;
}

interface Props {
  onChildRegistered?: () => void;
}

const DEFAULT_FACILITY = 'Faith Foundation Mission Hospital, Nsukka';

const emptyCardForm = {
  cardNumber: '',
  childName: '',
  dateOfBirth: new Date().toISOString().slice(0, 10),
  sex: 'M' as 'M' | 'F',
  birthCertificateNo: '',
  motherName: '',
  motherPatientId: '',
  fatherName: '',
  caregiverName: '',
  contactNumber: '',
  villageSettlement: '',
  followUpAddress: '',
  phcFacility: DEFAULT_FACILITY,
  lga: 'Nsukka',
  state: 'Enugu',
  neonatalRecordId: '',
  deliveryRecordId: '',
};

export const ImmunizationChildRegistryPanel: React.FC<Props> = ({ onChildRegistered }) => {
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { enqueueSnackbar } = useSnackbar();

  const [cards, setCards] = useState<ImmunizationCard[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [cardSearch, setCardSearch] = useState('');

  // Modal state
  const [modalMode, setModalMode] = useState<'HOSPITAL_BORN' | 'EXTERNAL_WALKIN' | null>(null);
  const [deliveries, setDeliveries] = useState<HospitalDeliveryBaby[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);
  const [selectedMotherId, setSelectedMotherId] = useState<string>('');
  const [selectedBaby, setSelectedBaby] = useState<HospitalDeliveryBaby | null>(null);
  const [form, setForm] = useState({ ...emptyCardForm });
  const [saving, setSaving] = useState(false);

  const loadCards = useCallback(async () => {
    setLoadingCards(true);
    try {
      const res = await api.get('/disease-clinics/immunization/cards', {
        params: cardSearch.trim() ? { search: cardSearch.trim() } : {},
      });
      setCards(res.data?.data || []);
    } catch {
      // silent
    } finally {
      setLoadingCards(false);
    }
  }, [cardSearch]);

  const loadHospitalDeliveries = useCallback(async () => {
    setLoadingDeliveries(true);
    try {
      const res = await api.get('/disease-clinics/immunization/hospital-deliveries');
      setDeliveries(res.data?.data || []);
      return (res.data?.data || []) as HospitalDeliveryBaby[];
    } catch {
      return [] as HospitalDeliveryBaby[];
    } finally {
      setLoadingDeliveries(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadCards();
    }, cardSearch ? 250 : 0);
    return () => clearTimeout(t);
  }, [loadCards, cardSearch]);

  useLiveDataRefresh(() => {
    loadCards();
  }, ['general', 'patients'], 300);

  const populateFormFromBaby = useCallback((baby: HospitalDeliveryBaby) => {
    setSelectedMotherId(baby.motherId);
    setSelectedBaby(baby);
    setForm({
      cardNumber: baby.existingCardNumber || `FFH-EPI-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`,
      childName: baby.babyName || '',
      dateOfBirth: baby.dateOfBirth || new Date().toISOString().slice(0, 10),
      sex: baby.sex === 'F' ? 'F' : 'M',
      birthCertificateNo: baby.birthCertificateNo || '',
      motherName: baby.motherName || '',
      motherPatientId: baby.motherId || '',
      fatherName: baby.fatherName || '',
      caregiverName: baby.motherName || '',
      contactNumber: baby.motherPhone || '',
      villageSettlement: baby.motherCity || '',
      followUpAddress: baby.motherAddress || '',
      phcFacility: DEFAULT_FACILITY,
      lga: baby.motherCity || 'Nsukka',
      state: baby.motherState || 'Enugu',
      neonatalRecordId: baby.neonatalRecordId,
      deliveryRecordId: baby.deliveryRecordId,
    });
  }, []);

  // Auto-open Hospital-Born modal if navigated from Labour & Delivery Ward or Postnatal Ward
  useEffect(() => {
    const referMotherId = searchParams.get('referMotherId');
    const referDeliveryId = searchParams.get('referDeliveryId');
    const referNeonateId = searchParams.get('referNeonateId');
    if (referMotherId || referDeliveryId || referNeonateId) {
      setModalMode('HOSPITAL_BORN');
      loadHospitalDeliveries().then((list) => {
        const match =
          list.find(b => referNeonateId && b.neonatalRecordId === referNeonateId) ||
          list.find(b => referDeliveryId && b.deliveryRecordId === referDeliveryId) ||
          list.find(b => referMotherId && b.motherId === referMotherId);
        if (match) {
          populateFormFromBaby(match);
        }
      });
      // Clean URL params so refreshing doesn't re-trigger
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('referMotherId');
      nextParams.delete('referDeliveryId');
      nextParams.delete('referNeonateId');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, loadHospitalDeliveries, populateFormFromBaby]);

  // Unique mothers who have delivered at the hospital
  const uniqueMothers = useMemo(() => {
    const map = new Map<string, { motherId: string; motherName: string; motherPatientNumber: string; motherPhone: string; babiesCount: number }>();
    for (const d of deliveries) {
      const ex = map.get(d.motherId);
      if (ex) {
        ex.babiesCount += 1;
      } else {
        map.set(d.motherId, {
          motherId: d.motherId,
          motherName: d.motherName,
          motherPatientNumber: d.motherPatientNumber,
          motherPhone: d.motherPhone,
          babiesCount: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [deliveries]);

  const babiesForSelectedMother = useMemo(
    () => (selectedMotherId ? deliveries.filter(d => d.motherId === selectedMotherId) : []),
    [deliveries, selectedMotherId]
  );

  const handleOpenHospitalBorn = async () => {
    setForm({
      ...emptyCardForm,
      cardNumber: `FFH-EPI-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`,
    });
    setSelectedMotherId('');
    setSelectedBaby(null);
    setModalMode('HOSPITAL_BORN');
    await loadHospitalDeliveries();
  };

  const handleOpenExternal = () => {
    setForm({
      ...emptyCardForm,
      cardNumber: `FFH-EPI-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`,
    });
    setSelectedMotherId('');
    setSelectedBaby(null);
    setModalMode('EXTERNAL_WALKIN');
  };

  const handleSubmit = async () => {
    if (!form.childName.trim() || !form.dateOfBirth || !form.motherName.trim()) {
      enqueueSnackbar('Child Name, Date of Birth, and Mother Name are required.', { variant: 'warning' });
      return;
    }
    if (modalMode === 'HOSPITAL_BORN' && !selectedBaby) {
      enqueueSnackbar('Please search a mother and select her delivered baby first.', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/disease-clinics/immunization/register-child', {
        ...form,
        sourceType: modalMode || 'EXTERNAL_WALKIN',
      });
      enqueueSnackbar(res.data?.message || 'Child registered for Routine Immunization!', { variant: 'success' });
      setModalMode(null);
      await loadCards();
      if (onChildRegistered) onChildRegistered();
      if (res.data?.data?.patientId) {
        nav(`/clinics/immunization/patient/${res.data.data.patientId}`);
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to register child for immunization', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ mb: 3 }}>
      {/* Action Bar: 2 Clear Registration Paths (Hospital-Born vs External Walk-In) */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: 4,
          mb: 2.5,
          bgcolor: '#ffffff',
          border: '1px solid #dbeafe',
          boxShadow: '0 4px 20px rgba(37,99,235,0.06)',
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Vaccines sx={{ color: '#2563eb' }} />
              <Typography variant="h6" fontWeight={800} color="#1e3a8a">
                Child Immunization Registration (NPHCDA EPI Card)
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" mt={0.3}>
              Register babies delivered in Labour &amp; Delivery / Postnatal Ward (auto-populated from mother&apos;s delivery record) or enroll children delivered outside the hospital.
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} flexShrink={0}>
            <Button
              variant="contained"
              startIcon={<ChildCare />}
              onClick={handleOpenHospitalBorn}
              sx={{
                textTransform: 'none',
                fontWeight: 800,
                borderRadius: 2.5,
                px: 2.2,
                py: 1,
                bgcolor: '#1d4ed8',
                '&:hover': { bgcolor: '#1e40af' },
              }}
            >
              Register Hospital-Born Baby (Existing Mother)
            </Button>
            <Button
              variant="outlined"
              startIcon={<PersonAdd />}
              onClick={handleOpenExternal}
              sx={{
                textTransform: 'none',
                fontWeight: 800,
                borderRadius: 2.5,
                px: 2.2,
                py: 1,
                borderColor: '#0f766e',
                color: '#0f766e',
                '&:hover': { bgcolor: '#f0fdfa', borderColor: '#115e59' },
              }}
            >
              Register External / Walk-In Child (Born Outside)
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {/* Registered Child Immunization Cards Table */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: 4,
          bgcolor: '#ffffff',
          border: '1px solid #e2e8f0',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} mb={2}>
          <Box>
            <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
              Registered Child Immunization Cards ({cards.length})
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Click any child to open their Routine Immunization (EPI) vaccination schedule &amp; doses
            </Typography>
          </Box>
          <TextField
            size="small"
            placeholder="Search child name, card no., mother, phone..."
            value={cardSearch}
            onChange={e => setCardSearch(e.target.value)}
            sx={{ minWidth: { xs: '100%', sm: 290 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
        </Stack>

        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: '#1e3a8a' }}>
                {['Card No.', "Child's Name", 'DOB / Sex', "Mother's Name", 'Birth Cert No.', 'Origin', 'Contact', 'Action'].map(h => (
                  <TableCell key={h} sx={{ color: '#ffffff !important', fontWeight: 700, fontSize: '0.75rem' }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {loadingCards ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                    <CircularProgress size={22} />
                  </TableCell>
                </TableRow>
              ) : cards.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                    No child immunization cards registered yet. Use one of the buttons above to register a baby.
                  </TableCell>
                </TableRow>
              ) : (
                cards.map(c => (
                  <TableRow key={c.id} hover sx={{ cursor: 'pointer' }} onClick={() => nav(`/clinics/immunization/patient/${c.patientId}`)}>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#1d4ed8' }}>{c.cardNumber}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{c.childName}</TableCell>
                    <TableCell>{c.dateOfBirth} · {c.sex}</TableCell>
                    <TableCell>{c.motherName}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{c.birthCertificateNo || '—'}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={c.sourceType === 'HOSPITAL_BORN' ? 'Hospital-Born' : 'External Walk-In'}
                        color={c.sourceType === 'HOSPITAL_BORN' ? 'primary' : 'success'}
                        variant="outlined"
                        sx={{ fontWeight: 700, fontSize: '0.68rem', height: 22 }}
                      />
                    </TableCell>
                    <TableCell>{c.contactNumber || '—'}</TableCell>
                    <TableCell>
                      <Button
                        size="small"
                        variant="outlined"
                        endIcon={<OpenInNew sx={{ fontSize: 13 }} />}
                        onClick={e => {
                          e.stopPropagation();
                          nav(`/clinics/immunization/patient/${c.patientId}`);
                        }}
                        sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.72rem', borderRadius: 1.5 }}
                      >
                        Immunize
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Registration Modal (Supports Both Hospital-Born & External Walk-In) */}
      <Dialog
        open={modalMode !== null}
        onClose={() => !saving && setModalMode(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1, bgcolor: modalMode === 'HOSPITAL_BORN' ? '#eff6ff' : '#f0fdfa' }}>
          {modalMode === 'HOSPITAL_BORN' ? <LocalHospital color="primary" /> : <PersonAdd sx={{ color: '#0f766e' }} />}
          {modalMode === 'HOSPITAL_BORN'
            ? 'Register Hospital-Born Baby for Immunization (Existing Mother)'
            : 'Register External / Walk-In Child for Immunization (Born Outside)'}
        </DialogTitle>
        <DialogContent dividers sx={{ pt: 2 }}>
          <Stack spacing={2}>
            {modalMode === 'HOSPITAL_BORN' && (
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f8fafc', borderColor: '#bfdbfe' }}>
                <Typography variant="caption" fontWeight={800} color="#1d4ed8" sx={{ textTransform: 'uppercase', display: 'block', mb: 1.25 }}>
                  Step 1: Search Mother &amp; Select Delivered Baby (Auto-Fills Card Below)
                </Typography>
                {loadingDeliveries ? (
                  <Box sx={{ py: 1.5, textAlign: 'center' }}><CircularProgress size={22} /></Box>
                ) : (
                  <Grid container spacing={1.5}>
                    <Grid item xs={12} sm={6}>
                      <Autocomplete
                        size="small"
                        options={uniqueMothers}
                        value={uniqueMothers.find(m => m.motherId === selectedMotherId) || null}
                        onChange={(_, val) => {
                          if (!val) {
                            setSelectedMotherId('');
                            setSelectedBaby(null);
                            return;
                          }
                          setSelectedMotherId(val.motherId);
                          const babies = deliveries.filter(d => d.motherId === val.motherId);
                          if (babies.length === 1) {
                            populateFormFromBaby(babies[0]);
                          } else {
                            setSelectedBaby(null);
                          }
                        }}
                        getOptionLabel={m => `${m.motherName}${m.motherPatientNumber ? ` (${m.motherPatientNumber})` : ''}`}
                        renderInput={params => (
                          <TextField
                            {...params}
                            label="Search Mother (Delivered at Hospital) *"
                            placeholder="Type mother's name or folder number..."
                          />
                        )}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Autocomplete
                        size="small"
                        options={babiesForSelectedMother}
                        disabled={!selectedMotherId}
                        value={selectedBaby}
                        onChange={(_, val) => {
                          if (val) populateFormFromBaby(val);
                          else setSelectedBaby(null);
                        }}
                        getOptionLabel={b => `${b.babyName} (${b.sex} · Born ${b.dateOfBirth})`}
                        renderInput={params => (
                          <TextField
                            {...params}
                            label="Select Delivered Baby *"
                            placeholder={selectedMotherId ? 'Choose baby by name...' : 'Select mother first'}
                          />
                        )}
                      />
                    </Grid>
                    {selectedBaby?.alreadyRegistered && (
                      <Grid item xs={12}>
                        <Alert
                          severity="info"
                          action={
                            selectedBaby.existingPatientId ? (
                              <Button
                                size="small"
                                variant="contained"
                                onClick={() => nav(`/clinics/immunization/patient/${selectedBaby.existingPatientId}`)}
                                sx={{ textTransform: 'none', fontWeight: 700 }}
                              >
                                Open Immunization Workspace
                              </Button>
                            ) : undefined
                          }
                        >
                          This baby is already registered for Immunization (Card #{selectedBaby.existingCardNumber}).
                        </Alert>
                      </Grid>
                    )}
                  </Grid>
                )}
              </Paper>
            )}

            <Divider>
              <Chip label="CHILD INFORMATION (NPHCDA IMMUNIZATION CARD)" size="small" sx={{ fontWeight: 800, fontSize: '0.7rem' }} />
            </Divider>

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={4}>
                <TextField
                  size="small"
                  fullWidth
                  label="Card Number *"
                  value={form.cardNumber}
                  onChange={e => setForm(p => ({ ...p, cardNumber: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={8}>
                <TextField
                  size="small"
                  fullWidth
                  required
                  label="Child's Name *"
                  value={form.childName}
                  onChange={e => setForm(p => ({ ...p, childName: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  size="small"
                  fullWidth
                  required
                  type="date"
                  label="Date of Birth *"
                  value={form.dateOfBirth}
                  onChange={e => setForm(p => ({ ...p, dateOfBirth: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  select
                  size="small"
                  fullWidth
                  label="Sex *"
                  value={form.sex}
                  onChange={e => setForm(p => ({ ...p, sex: e.target.value as 'M' | 'F' }))}
                >
                  <MenuItem value="M">Male (M)</MenuItem>
                  <MenuItem value="F">Female (F)</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  size="small"
                  fullWidth
                  label="Birth Certificate No."
                  placeholder="Optional for external walk-ins"
                  value={form.birthCertificateNo}
                  onChange={e => setForm(p => ({ ...p, birthCertificateNo: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  required
                  label="Mother's Name *"
                  value={form.motherName}
                  onChange={e => setForm(p => ({ ...p, motherName: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  label="Father's Name"
                  value={form.fatherName}
                  onChange={e => setForm(p => ({ ...p, fatherName: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  label="Caregiver's Name"
                  value={form.caregiverName}
                  onChange={e => setForm(p => ({ ...p, caregiverName: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  label="Contact Number *"
                  placeholder="e.g. 0803..."
                  value={form.contactNumber}
                  onChange={e => setForm(p => ({ ...p, contactNumber: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  label="Village / Settlement"
                  value={form.villageSettlement}
                  onChange={e => setForm(p => ({ ...p, villageSettlement: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  label="Follow-up Address"
                  value={form.followUpAddress}
                  onChange={e => setForm(p => ({ ...p, followUpAddress: e.target.value }))}
                />
              </Grid>
            </Grid>

            <Divider>
              <Chip label="HEALTH FACILITY INFORMATION" size="small" sx={{ fontWeight: 800, fontSize: '0.7rem' }} />
            </Divider>

            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  fullWidth
                  label="PHC / Health Facility"
                  value={form.phcFacility}
                  onChange={e => setForm(p => ({ ...p, phcFacility: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField
                  size="small"
                  fullWidth
                  label="LGA"
                  value={form.lga}
                  onChange={e => setForm(p => ({ ...p, lga: e.target.value }))}
                />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField
                  size="small"
                  fullWidth
                  label="State"
                  value={form.state}
                  onChange={e => setForm(p => ({ ...p, state: e.target.value }))}
                />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setModalMode(null)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={saving || (modalMode === 'HOSPITAL_BORN' && (!selectedBaby || selectedBaby.alreadyRegistered))}
            sx={{ fontWeight: 800, textTransform: 'none', px: 2.5 }}
          >
            {saving ? 'Registering…' : 'Register Child & Open Immunization Card'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
