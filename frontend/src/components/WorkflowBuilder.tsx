import React, { useState, useEffect } from 'react';
import {
  Card,
  CardContent,
  Typography,
  Box,
  Select,
  MenuItem,
  Button,
  Grid,
  Chip,
  Switch,
  FormControlLabel,
  TextField,
  Stack,
  Alert,
  Divider,
} from '@mui/material';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { AccountTree, Save, DragIndicator, Shield } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';

const AVAILABLE_BLOCKS = [
  { id: 'opd', label: 'OPD Consultation', statusCode: 'WAITING_CONSULTATION', assignedRole: 'DOCTOR', module: 'opd', moduleRoute: '/opd', configKey: 'OPD', templateVisitType: 'OUTPATIENT' },
  { id: 'ipd', label: 'IPD/Ward Admission', statusCode: 'ADMITTED', assignedRole: 'NURSE', module: 'ipd', moduleRoute: '/ipd', configKey: 'IPD', templateVisitType: 'INPATIENT' },
  { id: 'pathology', label: 'Pathology & Laboratory', statusCode: 'AWAITING_INVESTIGATION', assignedRole: 'LAB_TECHNICIAN', module: 'lims', moduleRoute: '/lims', configKey: 'PATHOLOGY', templateVisitType: 'LAB_ONLY' },
  { id: 'radiology', label: 'Radiology & Imaging', statusCode: 'WAITING_IMAGING', assignedRole: 'RADIOLOGIST', module: 'radiology', moduleRoute: '/radiology', configKey: 'RADIOLOGY', templateVisitType: 'RADIOLOGY_ONLY' },
  { id: 'blood_bank', label: 'Blood Bank', statusCode: 'WAITING_BLOOD', assignedRole: 'PHARMACIST', module: 'bloodbank', moduleRoute: '/blood-bank', configKey: 'BLOOD_BANK', templateVisitType: 'LAB_ONLY' },
  { id: 'operating_theatre', label: 'Operating Theatre', statusCode: 'IN_SURGERY', assignedRole: 'SURGEON', module: 'theatre', moduleRoute: '/theatre', configKey: 'OPERATING_THEATRE', templateVisitType: 'SURGERY_SCHEDULED' },
  { id: 'icu', label: 'Intensive Care (ICU)', statusCode: 'IN_ICU', assignedRole: 'DOCTOR', module: 'icu', moduleRoute: '/icu', configKey: 'ICU', templateVisitType: 'INPATIENT' },
  { id: 'emergency', label: 'Accident & Emergency', statusCode: 'IN_EMERGENCY', assignedRole: 'DOCTOR', module: 'emergency', moduleRoute: '/emergency', configKey: 'EMERGENCY', templateVisitType: 'EMERGENCY' },
  { id: 'maternity', label: 'Maternity Ward', statusCode: 'IN_MATERNITY', assignedRole: 'MIDWIFE', module: 'maternity', moduleRoute: '/maternity', configKey: 'MATERNITY', templateVisitType: 'MATERNITY' },
  { id: 'labour_delivery', label: 'Labour & Delivery Ward', statusCode: 'IN_LABOUR', assignedRole: 'MIDWIFE', module: 'maternity', moduleRoute: '/labour-ward', configKey: 'MATERNITY', templateVisitType: 'LABOUR_DELIVERY' },
  { id: 'labour_delivered', label: 'Delivered (Birth Record)', statusCode: 'DELIVERED', assignedRole: 'MIDWIFE', module: 'maternity', moduleRoute: '/labour-ward', configKey: 'MATERNITY', templateVisitType: 'LABOUR_DELIVERY' },
  { id: 'labour_recovery', label: 'Post-Delivery Recovery', statusCode: 'RECOVERY', assignedRole: 'NURSE', module: 'maternity', moduleRoute: '/labour-ward', configKey: 'MATERNITY', templateVisitType: 'LABOUR_DELIVERY' },
  { id: 'physio', label: 'Physiotherapy SOAP Assessment', statusCode: 'IN_TRIAGE', assignedRole: 'PHYSIOTHERAPIST', module: 'rehabilitation', moduleRoute: '/rehabilitation', configKey: 'PHYSIO', templateVisitType: 'PHYSIO' },
  { id: 'physio_mirror', label: 'Kinematic Biofeedback Mirror & Therapy', statusCode: 'IN_CONSULTATION', assignedRole: 'PHYSIOTHERAPIST', module: 'rehabilitation', moduleRoute: '/rehabilitation/mirror', configKey: 'PHYSIO', templateVisitType: 'PHYSIO' },
  { id: 'physio_hep', label: 'Discharge / Home Exercise Program (HEP)', statusCode: 'DISCHARGED', assignedRole: 'PHYSIOTHERAPIST', module: 'rehabilitation', moduleRoute: '/rehabilitation', configKey: 'PHYSIO', templateVisitType: 'PHYSIO' },
  { id: 'mortuary', label: 'Mortuary & Funeral', statusCode: 'IN_MORTUARY', assignedRole: 'MORTICIAN', module: 'mortician', moduleRoute: '/mortuary', configKey: 'MORTUARY', templateVisitType: 'MORTUARY_ONLY' },
  { id: 'pharmacy', label: 'Pharmacy', statusCode: 'WAITING_PHARMACY', assignedRole: 'PHARMACIST', module: 'pharmacy', moduleRoute: '/pharmacy', configKey: 'PHARMACY', templateVisitType: 'PHARMACY_ONLY' },
  { id: 'triage', label: 'Nursing Triage', statusCode: 'WAITING_TRIAGE', assignedRole: 'NURSE', module: 'nursing', moduleRoute: '/nursing', configKey: 'OPD', templateVisitType: 'OUTPATIENT' },
  { id: 'billing', label: 'Billing / Cashier', statusCode: 'AWAITING_PAYMENT', assignedRole: 'RECEPTIONIST', module: 'billing', moduleRoute: '/billing', isBillingGate: true, configKey: 'OPD', templateVisitType: 'OUTPATIENT' },
];

export const WorkflowBuilder = () => {
  const { enqueueSnackbar } = useSnackbar();
  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [activeSteps, setActiveSteps] = useState<any[]>([]);
  const [configs, setConfigs] = useState<Record<string, boolean>>({});
  const [emPolicy, setEmPolicy] = useState({
    enabled: true,
    windowHours: 24,
    creditLimitNgn: 50000,
    warningThresholdPercent: 80,
    coveredDepartments: {
      pharmacy: true,
      laboratory: true,
      radiology: true,
      emar: true,
      procedures: true,
    },
  });
  const [savingEmPolicy, setSavingEmPolicy] = useState(false);

  useEffect(() => {
    fetchConfigs();
    fetchTemplates();
    fetchEmergencyPolicy();
  }, []);

  const fetchEmergencyPolicy = async () => {
    try {
      const res = await api.get('/workflow/emergency-credit-policy');
      if (res.data?.data) {
        setEmPolicy(prev => ({
          ...prev,
          ...res.data.data,
          coveredDepartments: {
            ...prev.coveredDepartments,
            ...(res.data.data.coveredDepartments || {}),
          },
        }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveEmergencyPolicy = async () => {
    setSavingEmPolicy(true);
    try {
      await api.put('/workflow/emergency-credit-policy', {
        enabled: emPolicy.enabled,
        windowHours: Number(emPolicy.windowHours) || 24,
        creditLimitNgn: Number(emPolicy.creditLimitNgn) || 50000,
        warningThresholdPercent: Number(emPolicy.warningThresholdPercent) || 80,
        coveredDepartments: emPolicy.coveredDepartments,
      });
      enqueueSnackbar('🛡️ Emergency Stabilization Credit Shield policy saved!', { variant: 'success' });
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to save Emergency Credit policy', { variant: 'error' });
    } finally {
      setSavingEmPolicy(false);
    }
  };

  const fetchConfigs = async () => {
    try {
      const res = await api.get('/config/modules');
      if (res.data?.success) {
        const cfgObj: Record<string, boolean> = {};
        res.data.data.forEach((mod: any) => { cfgObj[mod.moduleKey] = mod.isActive; });
        setConfigs(cfgObj);
      }
    } catch (err) { console.error(err); }
  };

  const fetchTemplates = async () => {
    try {
      const res = await api.get('/workflow/templates');
      setTemplates(res.data.data || []);
      if (res.data.data?.length > 0 && !selectedTemplateId) {
        handleSelectTemplate(res.data.data[0].id, res.data.data);
      }
    } catch (err) { console.error(err); }
  };

  const handleSelectTemplate = async (id: string, allTemplates = templates) => {
    setSelectedTemplateId(id);
    try {
      const res = await api.get(`/workflow/templates/${id}`);
      setActiveSteps(res.data.data.steps || []);
    } catch (err) { console.error(err); }
  };

  const onDragEnd = (result: DropResult) => {
    const { source, destination } = result;
    if (!destination) return;

    if (source.droppableId === 'palette' && destination.droppableId === 'activeFlow') {
      // Adding a new block to the flow
      const block = availableBlocksFiltered[source.index];
      if (!block) return;
      const newStep = {
        id: `temp-${Date.now()}`,
        templateId: selectedTemplateId,
        label: block.label,
        statusCode: block.statusCode,
        assignedRole: block.assignedRole,
        module: block.module,
        moduleRoute: block.moduleRoute,
        isBillingGate: block.isBillingGate || false,
        isOptional: false,
        stepOrder: destination.index + 1
      };
      const newSteps = Array.from(activeSteps);
      newSteps.splice(destination.index, 0, newStep);
      setActiveSteps(newSteps);
    } else if (source.droppableId === 'activeFlow' && destination.droppableId === 'activeFlow') {
      // Reordering within the active flow
      const newSteps = Array.from(activeSteps);
      const [moved] = newSteps.splice(source.index, 1);
      newSteps.splice(destination.index, 0, moved);
      setActiveSteps(newSteps);
    }
  };

  const saveFlow = async () => {
    try {
      // First, create any new steps (they have temp- IDs)
      for (let i = 0; i < activeSteps.length; i++) {
        const step = activeSteps[i];
        if (step.id.startsWith('temp-')) {
          const res = await api.post(`/workflow/templates/${selectedTemplateId}/steps`, {
            label: step.label,
            statusCode: step.statusCode,
            assignedRole: step.assignedRole,
            module: step.module,
            moduleRoute: step.moduleRoute,
            isBillingGate: step.isBillingGate,
            stepOrder: i + 1
          });
          activeSteps[i].id = res.data.data.id;
        }
      }

      // Then save the order
      const stepIds = activeSteps.map(s => s.id);
      await api.put(`/workflow/templates/${selectedTemplateId}/reorder`, { steps: stepIds });
      enqueueSnackbar('Workflow saved successfully', { variant: 'success' });
      handleSelectTemplate(selectedTemplateId); // Refresh
    } catch (err) {
      console.error(err);
      enqueueSnackbar('Failed to save workflow', { variant: 'error' });
    }
  };

  const removeStep = async (stepId: string, index: number) => {
    if (!window.confirm('Remove this step from the workflow?')) return;
    if (!stepId.startsWith('temp-')) {
      try {
        await api.delete(`/workflow/steps/${stepId}`);
      } catch (err) {
        enqueueSnackbar('Failed to delete step', { variant: 'error' });
        return;
      }
    }
    const newSteps = Array.from(activeSteps);
    newSteps.splice(index, 1);
    setActiveSteps(newSteps);
  };

  // Filter out blocks that belong to deactivated modules
  const availableBlocksFiltered = AVAILABLE_BLOCKS.filter(b => configs[b.configKey] !== false);

  const selectedTemplate = templates.find(t => t.id === selectedTemplateId);

  const handleClickDepartment = (block: typeof AVAILABLE_BLOCKS[number]) => {
    if (!templates.length) return;
    const match =
      templates.find(t => t.visitType === block.templateVisitType) ||
      templates.find(t =>
        (t.name || '').toLowerCase().includes(block.module.toLowerCase()) ||
        (t.name || '').toLowerCase().includes(block.label.split(' ')[0].toLowerCase())
      ) ||
      templates.find(t => t.visitType === 'OUTPATIENT');

    if (match) {
      if (match.id !== selectedTemplateId) {
        handleSelectTemplate(match.id);
      }
      enqueueSnackbar(`Switched Active Patient Flow to: ${match.name}`, { variant: 'info' });
    }
  };

  return (
    <Stack spacing={3}>
      {/* Configurable 24-Hour / ₦50,000 Emergency Stabilization Credit Shield Policy */}
      <Card elevation={0} sx={{ borderRadius: 3, border: '1.5px solid #a7f3d0', bgcolor: '#f0fdf4' }}>
        <CardContent sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
              <Shield sx={{ color: '#059669' }} />
              <Box>
                <Typography variant="h6" fontWeight={800} sx={{ color: '#065f46' }}>
                  Emergency Stabilization Credit Shield Policy (Unblocked A&amp;E Window)
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Allows Emergency patients (from Records check-in or A&amp;E Quick Admit) to receive prescriptions, labs &amp; eMAR care without billing blocks during the stabilization window until the credit cap or time limit is reached.
                </Typography>
              </Box>
            </Box>
            <FormControlLabel
              control={
                <Switch
                  checked={emPolicy.enabled}
                  color="success"
                  onChange={e => setEmPolicy(prev => ({ ...prev, enabled: e.target.checked }))}
                />
              }
              label={<Typography variant="body2" fontWeight={800}>{emPolicy.enabled ? 'Shield Enabled' : 'Disabled (Pay-As-You-Go)'}</Typography>}
            />
          </Box>

          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Stabilization Window (Hours)"
                value={emPolicy.windowHours}
                onChange={e => setEmPolicy(prev => ({ ...prev, windowHours: Number(e.target.value) }))}
                helperText="Default: 24 hours. After expiry, switches to Pay-As-You-Go."
                sx={{ bgcolor: '#fff', borderRadius: 1 }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Unblocked Credit Cap (₦)"
                value={emPolicy.creditLimitNgn}
                onChange={e => setEmPolicy(prev => ({ ...prev, creditLimitNgn: Number(e.target.value) }))}
                helperText="Default: ₦50,000. Locks when unpaid emergency bills reach cap."
                sx={{ bgcolor: '#fff', borderRadius: 1 }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Early Warning Alert (%)"
                value={emPolicy.warningThresholdPercent}
                onChange={e => setEmPolicy(prev => ({ ...prev, warningThresholdPercent: Number(e.target.value) }))}
                helperText="Turns amber at e.g. 80% (₦40,000) to notify relatives."
                sx={{ bgcolor: '#fff', borderRadius: 1 }}
              />
            </Grid>
          </Grid>

          <Divider sx={{ my: 2 }} />

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography variant="caption" fontWeight={800} color="text.secondary">UNBLOCKED DURING WINDOW:</Typography>
              {(['pharmacy', 'laboratory', 'radiology', 'emar', 'procedures'] as const).map(dept => (
                <Chip
                  key={dept}
                  size="small"
                  label={dept.toUpperCase()}
                  color={emPolicy.coveredDepartments[dept] ? 'success' : 'default'}
                  variant={emPolicy.coveredDepartments[dept] ? 'filled' : 'outlined'}
                  onClick={() =>
                    setEmPolicy(prev => ({
                      ...prev,
                      coveredDepartments: {
                        ...prev.coveredDepartments,
                        [dept]: !prev.coveredDepartments[dept],
                      },
                    }))
                  }
                  sx={{ fontWeight: 700, cursor: 'pointer' }}
                />
              ))}
            </Stack>
            <Button
              variant="contained"
              color="success"
              startIcon={<Save />}
              disabled={savingEmPolicy}
              onClick={handleSaveEmergencyPolicy}
              sx={{ fontWeight: 800, bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}
            >
              {savingEmPolicy ? 'Saving...' : 'Save Emergency Policy'}
            </Button>
          </Box>

          <Alert severity="info" sx={{ mt: 2, borderRadius: 2, py: 0.5 }}>
            <Typography variant="caption">
              <strong>How it works:</strong> Paying part of the balance at Cashier within the {emPolicy.windowHours}h window automatically re-opens the shield if unpaid balance drops below ₦{Number(emPolicy.creditLimitNgn || 50000).toLocaleString()}. Once {emPolicy.windowHours} hours elapse, standard Pay-As-You-Go applies regardless of balance, and Cashier generates one consolidated receipt.
            </Typography>
          </Alert>
        </CardContent>
      </Card>

    <Card elevation={0} sx={{ border: '1px solid rgba(0,0,0,0.08)', borderRadius: 3, mb: 3 }}>
      <CardContent sx={{ p: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h6" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AccountTree color="primary" /> Patient Flow Workflow Builder
          </Typography>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Select
              size="small"
              value={selectedTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              sx={{ minWidth: 200 }}
            >
              {templates.map(t => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
            </Select>
            <Button variant="contained" startIcon={<Save />} onClick={saveFlow}>
              Save Flow
            </Button>
          </Box>
        </Box>

        <DragDropContext onDragEnd={onDragEnd}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={4}>
              <Typography variant="subtitle2" fontWeight={700} mb={2}>Available Departments (Click to Switch Flow · Drag to Add)</Typography>
              <Droppable droppableId="palette" isDropDisabled={true}>
                {(provided) => (
                  <Box {...provided.droppableProps} ref={provided.innerRef} sx={{ bgcolor: 'rgba(0,0,0,0.02)', p: 2, borderRadius: 2, minHeight: 400 }}>
                    {availableBlocksFiltered.map((block, index) => {
                      const isActiveDept = selectedTemplate?.visitType === block.templateVisitType;
                      return (
                        <Draggable key={block.id} draggableId={block.id} index={index}>
                          {(provided, snapshot) => (
                            <Box
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              {...provided.dragHandleProps}
                              onClick={() => handleClickDepartment(block)}
                              sx={{
                                p: 1.5, mb: 1.5,
                                bgcolor: isActiveDept ? 'rgba(59, 91, 219, 0.08)' : '#fff',
                                border: isActiveDept ? '1.5px solid #3b5bdb' : '1px solid #ddd',
                                borderRadius: 2,
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                '&:hover': { borderColor: '#3b5bdb', bgcolor: 'rgba(59, 91, 219, 0.04)' },
                                boxShadow: snapshot.isDragging ? 3 : 1
                              }}
                            >
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <DragIndicator sx={{ color: isActiveDept ? 'primary.main' : 'text.secondary' }} />
                                <Typography variant="body2" fontWeight={isActiveDept ? 700 : 600} color={isActiveDept ? 'primary.main' : 'text.primary'}>
                                  {block.label}
                                </Typography>
                              </Box>
                              {isActiveDept && (
                                <Chip label="Active" size="small" color="primary" sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }} />
                              )}
                            </Box>
                          )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                  </Box>
                )}
              </Droppable>
            </Grid>

            <Grid item xs={12} md={8}>
              <Typography variant="subtitle2" fontWeight={700} mb={2}>Active Patient Flow (Drop & Reorder)</Typography>
              <Droppable droppableId="activeFlow">
                {(provided) => (
                  <Box {...provided.droppableProps} ref={provided.innerRef} sx={{ bgcolor: 'rgba(59, 91, 219, 0.05)', p: 2, borderRadius: 2, minHeight: 400 }}>
                    {activeSteps.map((step, index) => (
                      <Draggable key={step.id} draggableId={step.id} index={index}>
                        {(provided, snapshot) => (
                          <Box
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            sx={{
                              p: 1.5, mb: 1, bgcolor: '#fff', border: '1px solid #3b5bdb', borderRadius: 2,
                              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                              boxShadow: snapshot.isDragging ? 4 : 1
                            }}
                          >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                              <Chip label={index + 1} size="small" color="primary" />
                              <DragIndicator sx={{ color: 'primary.main' }} />
                              <Box>
                                <Typography variant="body2" fontWeight={700}>{step.label}</Typography>
                                <Typography variant="caption" color="text.secondary">State: {step.statusCode}</Typography>
                              </Box>
                            </Box>
                            <Button size="small" color="error" onClick={() => removeStep(step.id, index)}>Remove</Button>
                          </Box>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </Box>
                )}
              </Droppable>
            </Grid>
          </Grid>
        </DragDropContext>
      </CardContent>
    </Card>
    </Stack>
  );
};
