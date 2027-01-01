import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Add, Bolt, Inventory2, LocalHospital, Refresh } from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';
import { useLiveDataRefresh } from '../utils/liveDataEvents';

export interface UnitMiniStoreItem {
  id: string;
  unitCode: string;
  itemType: 'DRUG' | 'LAB_KIT' | 'CONSUMABLE' | string;
  itemCode: string;
  itemName: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  unitPrice: number;
}

interface UnitMiniStorePanelProps {
  unitCode: 'AE_STORE' | 'THEATRE_STORE';
  patientId?: string | null;
  arrivalId?: string | null;
  patientName?: string;
  embedded?: boolean;
  onDispensed?: (payload: { patientId?: string; creditStatus?: any; invoiceNo?: string }) => void;
}

export const UnitMiniStorePanel: React.FC<UnitMiniStorePanelProps> = ({
  unitCode,
  patientId,
  arrivalId,
  patientName,
  embedded = false,
  onDispensed,
}) => {
  const { enqueueSnackbar } = useSnackbar();
  const [items, setItems] = useState<UnitMiniStoreItem[]>([]);
  const [linkedWarehouse, setLinkedWarehouse] = useState<{ id: string; name: string; code: string; departmentName?: string } | null>(null);
  const [usageList, setUsageList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState<UnitMiniStoreItem | null>(null);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [dispensing, setDispensing] = useState(false);

  // Replenish modal
  const [replenishOpen, setReplenishOpen] = useState(false);
  const [replenishMode, setReplenishMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [repItemId, setRepItemId] = useState('');
  const [repName, setRepName] = useState('');
  const [repType, setRepType] = useState<'DRUG' | 'LAB_KIT' | 'CONSUMABLE'>('DRUG');
  const [repUnit, setRepUnit] = useState('Vial');
  const [repQty, setRepQty] = useState(20);
  const [repPrice, setRepPrice] = useState(1500);
  const [savingRep, setSavingRep] = useState(false);

  const unitLabel = unitCode === 'THEATRE_STORE' ? 'Operating Theatre Mini-Store' : 'A&E Crash-Cart / Mini-Store';

  const loadStore = useCallback(async () => {
    setLoading(true);
    try {
      const [storeRes, usageRes] = await Promise.all([
        api.get('/emergency/mini-store', { params: { unit: unitCode } }),
        api.get('/emergency/mini-store/usage', {
          params: patientId ? { patientId, unit: unitCode } : { unit: unitCode },
        }),
      ]);
      setItems(storeRes.data?.items || []);
      setLinkedWarehouse(storeRes.data?.linkedWarehouse || null);
      setUsageList(usageRes.data?.data || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [unitCode, patientId]);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  useLiveDataRefresh(() => {
    loadStore();
  }, ['pharmacy', 'inventory'], 300);

  const lowStockCount = useMemo(
    () => items.filter((i) => i.currentStock <= i.reorderLevel).length,
    [items]
  );

  const handleDispense = async () => {
    if (!selectedItem) return;
    if (!patientId && !arrivalId) {
      enqueueSnackbar('Select an active patient first to administer from Unit Mini-Store.', { variant: 'warning' });
      return;
    }
    setDispensing(true);
    try {
      const res = await api.post('/emergency/mini-store/dispense', {
        unitCode,
        itemId: selectedItem.id,
        patientId: patientId || undefined,
        arrivalId: arrivalId || undefined,
        quantity: qty,
        notes: notes.trim(),
      });
      enqueueSnackbar(res.data?.message || 'Administered from Unit Mini-Store & billed!', { variant: 'success' });
      setSelectedItem(null);
      setQty(1);
      setNotes('');
      await loadStore();
      if (onDispensed) {
        onDispensed({
          patientId: res.data?.data?.patientId,
          creditStatus: res.data?.creditStatus,
          invoiceNo: res.data?.data?.invoiceNo,
        });
      }
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to dispense from Unit Mini-Store', { variant: 'error' });
    } finally {
      setDispensing(false);
    }
  };

  const handleReplenish = async () => {
    setSavingRep(true);
    try {
      await api.post('/emergency/mini-store/replenish', {
        unitCode,
        itemId: replenishMode === 'EXISTING' ? repItemId : undefined,
        itemName: replenishMode === 'NEW' ? repName : undefined,
        itemType: repType,
        unit: repUnit,
        quantity: repQty,
        unitPrice: repPrice,
      });
      enqueueSnackbar(`✅ ${unitLabel} replenished!`, { variant: 'success' });
      setReplenishOpen(false);
      setRepName('');
      await loadStore();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to replenish Mini-Store', { variant: 'error' });
    } finally {
      setSavingRep(false);
    }
  };

  return (
    <Paper
      variant={embedded ? 'elevation' : 'outlined'}
      elevation={0}
      sx={
        embedded
          ? { p: 0, bgcolor: 'transparent' }
          : { p: 2, borderRadius: 2.5, borderColor: '#0f766e', bgcolor: '#f0fdfa' }
      }
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 1.5 }}>
        <Box>
          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
            <Inventory2 sx={{ fontSize: 18, color: '#0f766e' }} />
            <Typography variant="subtitle2" fontWeight={900} color="#115e59">
              {unitLabel} (Instant Bedside Supply &amp; Auto-Billing)
            </Typography>
            <Chip size="small" label={`${items.length} Items`} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800, bgcolor: '#ccfbf1', color: '#0f766e' }} />
            {linkedWarehouse ? (
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={`Linked Store: ${linkedWarehouse.name} (${linkedWarehouse.code})`}
                sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#fff' }}
              />
            ) : (
              <Chip
                size="small"
                color="warning"
                label="No Store Linked"
                sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700 }}
              />
            )}
            {lowStockCount > 0 && (
              <Chip size="small" color="warning" label={`${lowStockCount} Low Stock`} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800 }} />
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Administer drugs, bedside RDT kits, or consumables directly from unit floor stock — deducts stock, logs eMAR, bills Cashier &amp; updates the ₦50,000 Shield immediately.
          </Typography>
        </Box>
        <Stack direction="row" spacing={0.75}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<Add />}
            onClick={() => {
              setReplenishMode('EXISTING');
              setRepItemId(items[0]?.id || '');
              setReplenishOpen(true);
            }}
            sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 1.5, borderColor: '#0f766e', color: '#0f766e', bgcolor: '#fff' }}
          >
            Replenish Stock
          </Button>
          <Button size="small" variant="text" onClick={loadStore} sx={{ minWidth: 32 }}>
            <Refresh fontSize="small" />
          </Button>
        </Stack>
      </Stack>

      {loading ? (
        <Box sx={{ py: 2, textAlign: 'center' }}><CircularProgress size={22} /></Box>
      ) : items.length === 0 ? (
        <Alert severity={linkedWarehouse ? 'info' : 'warning'} sx={{ borderRadius: 2, py: 0.75 }}>
          {linkedWarehouse ? (
            <>
              No stock has been transferred to <strong>{linkedWarehouse.name} ({linkedWarehouse.code})</strong> yet. Transfer drugs or supplies from Central Pharmacy Store via <strong>Pharmacy Inventory → Stock Transfers</strong> to make them available here.
            </>
          ) : (
            <>
              No dispensary/store is linked to this department yet. An Admin can link one under <strong>Pharmacy Inventory → Warehouse Locations</strong>.
            </>
          )}
        </Alert>
      ) : (
        <Stack spacing={1.5}>
          <Grid container spacing={1.25} alignItems="center">
            <Grid item xs={12} sm={6}>
              <Autocomplete
                size="small"
                options={items}
                value={selectedItem}
                onChange={(_e, v) => setSelectedItem(v)}
                getOptionLabel={(o) => `${o.itemName} (Stock: ${o.currentStock} · ₦${o.unitPrice.toLocaleString()})`}
                renderOption={(props, o) => (
                  <Box component="li" {...props} key={o.id} sx={{ borderBottom: '1px solid #f1f5f9', py: 0.6 }}>
                    <Box sx={{ width: '100%' }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Typography variant="body2" fontWeight={700}>{o.itemName}</Typography>
                        <Chip
                          size="small"
                          label={o.currentStock <= 0 ? 'OUT' : `${o.currentStock} ${o.unit}`}
                          color={o.currentStock <= 0 ? 'error' : o.currentStock <= o.reorderLevel ? 'warning' : 'success'}
                          sx={{ height: 18, fontSize: '0.65rem', fontWeight: 800 }}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {o.itemType} · ₦{o.unitPrice.toLocaleString()} / {o.unit}
                      </Typography>
                    </Box>
                  </Box>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={`Search ${unitCode === 'THEATRE_STORE' ? 'Theatre' : 'A&E'} Mini-Store Drug / Kit / Pack`}
                    placeholder="e.g. Ceftriaxone, Normal Saline, Malaria RDT, Suture..."
                    sx={{ bgcolor: '#fff' }}
                  />
                )}
              />
            </Grid>
            <Grid item xs={4} sm={2}>
              <TextField
                label="Qty"
                type="number"
                size="small"
                fullWidth
                inputProps={{ min: 1, max: selectedItem?.currentStock || 99 }}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Number(e.target.value || 1)))}
                sx={{ bgcolor: '#fff' }}
              />
            </Grid>
            <Grid item xs={8} sm={4}>
              <Button
                fullWidth
                variant="contained"
                startIcon={<Bolt />}
                disabled={!selectedItem || dispensing || (selectedItem?.currentStock || 0) < qty}
                onClick={handleDispense}
                sx={{ py: 0.95, fontWeight: 800, textTransform: 'none', borderRadius: 2, bgcolor: '#0f766e', '&:hover': { bgcolor: '#0d9488' } }}
              >
                {dispensing
                  ? 'Billing...'
                  : selectedItem
                  ? `Give & Bill ₦${(selectedItem.unitPrice * qty).toLocaleString()}`
                  : 'Administer & Bill'}
              </Button>
            </Grid>
          </Grid>

          {/* Recent Unit Mini-Store Consumption for this Patient / Unit */}
          {usageList.length > 0 && (
            <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: '#fff', border: '1px solid #99f6e4' }}>
              <Typography variant="caption" fontWeight={800} color="#0f766e" display="block" sx={{ mb: 0.75 }}>
                🏥 {patientId ? `Administered from ${unitLabel} for ${patientName || 'Patient'}` : `Recent ${unitLabel} Consumption`} ({usageList.length}):
              </Typography>
              <Stack spacing={0.5}>
                {usageList.slice(0, 6).map((u) => (
                  <Stack key={u.id} direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" sx={{ fontSize: '0.74rem', borderBottom: '1px dashed #e2e8f0', pb: 0.4 }}>
                    <Typography variant="caption" fontWeight={700} color="#0f172a">
                      • {u.itemName} × {u.quantity} {!patientId ? `(${u.patientName})` : ''}
                    </Typography>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Chip size="small" label={`₦${Number(u.totalAmount || 0).toLocaleString()}`} sx={{ height: 18, fontSize: '0.65rem', fontWeight: 800, bgcolor: '#ecfdf5', color: '#065f46' }} />
                      {u.invoiceNo && <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', fontSize: '0.65rem' }}>{u.invoiceNo}</Typography>}
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      )}

      {/* Replenish Mini-Store Dialog */}
      <Dialog open={replenishOpen} onClose={() => !savingRep && setReplenishOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, bgcolor: '#0f766e', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <LocalHospital /> Replenish {unitLabel}
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Stack spacing={1.75}>
            <Alert severity="info" sx={{ borderRadius: 2, py: 0.5 }}>
              Transfer stock from Main Pharmacy / Lab Store into {unitLabel}.
            </Alert>
            <Stack direction="row" spacing={1}>
              <Chip label="Restock Existing Item" color={replenishMode === 'EXISTING' ? 'primary' : 'default'} onClick={() => setReplenishMode('EXISTING')} sx={{ fontWeight: 700 }} />
              <Chip label="+ Add New Item" color={replenishMode === 'NEW' ? 'primary' : 'default'} onClick={() => setReplenishMode('NEW')} sx={{ fontWeight: 700 }} />
            </Stack>
            {replenishMode === 'EXISTING' ? (
              <FormControl fullWidth size="small">
                <InputLabel>Select Item to Restock</InputLabel>
                <Select label="Select Item to Restock" value={repItemId} onChange={(e) => setRepItemId(e.target.value)}>
                  {items.map((it) => (
                    <MenuItem key={it.id} value={it.id}>
                      {it.itemName} (Current: {it.currentStock} {it.unit})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : (
              <>
                <TextField size="small" fullWidth label="Item Name *" value={repName} onChange={(e) => setRepName(e.target.value)} placeholder="e.g. IV Artesunate 60mg Vial" />
                <FormControl fullWidth size="small">
                  <InputLabel>Category</InputLabel>
                  <Select label="Category" value={repType} onChange={(e) => setRepType(e.target.value as any)}>
                    <MenuItem value="DRUG">Emergency / Theatre Drug</MenuItem>
                    <MenuItem value="LAB_KIT">Bedside Lab / RDT Kit</MenuItem>
                    <MenuItem value="CONSUMABLE">Surgical / Procedure Consumable</MenuItem>
                  </Select>
                </FormControl>
                <TextField size="small" fullWidth label="Unit (Vial / Bag / Kit / Pack)" value={repUnit} onChange={(e) => setRepUnit(e.target.value)} />
              </>
            )}
            <Grid container spacing={1.5}>
              <Grid item xs={6}>
                <TextField size="small" fullWidth type="number" label="Quantity Added" value={repQty} onChange={(e) => setRepQty(Math.max(1, Number(e.target.value || 1)))} />
              </Grid>
              <Grid item xs={6}>
                <TextField size="small" fullWidth type="number" label="Unit Price (₦)" value={repPrice} onChange={(e) => setRepPrice(Math.max(0, Number(e.target.value || 0)))} />
              </Grid>
            </Grid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setReplenishOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleReplenish} disabled={savingRep} sx={{ fontWeight: 800, bgcolor: '#0f766e' }}>
            {savingRep ? 'Saving...' : 'Confirm Replenishment'}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};
