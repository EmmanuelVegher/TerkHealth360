import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import {
  CloudDownload,
  CloudUpload,
  CheckCircle,
  Code,
  DataObject,
  Refresh,
  Security,
  Storage,
} from '@mui/icons-material';
import { useSnackbar } from 'notistack';
import { api } from '../services/api';

interface PackSummary {
  id: 'patients' | 'staff_roles' | 'lab_inventory' | 'pharmacy_inventory';
  title: string;
  subtitle: string;
  badge: string;
  color: string;
  notes: string;
  totalRows: number;
  tables: Array<{ table: string; label: string; count: number; exists: boolean; conflictCol: string }>;
  jsonFiles: Array<{ filename: string; present: boolean; itemCount: number }>;
}

const ModuleDataPacks: React.FC = () => {
  const { enqueueSnackbar } = useSnackbar();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingKey, setExportingKey] = useState<string>('');

  // Import / Merge state
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedPack, setUploadedPack] = useState<any | null>(null);
  const [uploadedSqlText, setUploadedSqlText] = useState<string | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [mergeResult, setMergeResult] = useState<any | null>(null);

  const loadPacks = async () => {
    setLoading(true);
    try {
      const res = await api.get('/data-packs');
      setPacks(res.data?.data || []);
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to load Module Data Packs', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPacks();
  }, []);

  const handleExport = async (packId: string, format: 'sql' | 'json') => {
    const key = `${packId}-${format}`;
    setExportingKey(key);
    try {
      const res = await api.get(`/data-packs/${encodeURIComponent(packId)}/export?format=${format}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: format === 'sql' ? 'application/sql;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.href = url;
      a.download = format === 'sql' ? `terkhealth_${packId}_upsert_${ts}.sql` : `terkhealth_${packId}_pack_${ts}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      enqueueSnackbar(
        `Exported ${packId.replace('_', ' ')} pack as safe ${format.toUpperCase()}!`,
        { variant: 'success' }
      );
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || `Failed to export ${format.toUpperCase()} pack`, { variant: 'error' });
    } finally {
      setExportingKey('');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMergeResult(null);
    setPreview(null);
    setUploadedPack(null);
    setUploadedSqlText(null);
    setUploadedFileName(file.name);

    const lowerName = file.name.toLowerCase();
    const isSqlFile = lowerName.endsWith('.sql');

    try {
      const text = await file.text();

      if (isSqlFile) {
        setUploadedSqlText(text);
        setPreviewLoading(true);
        const res = await api.post('/data-packs/import/sql/preview', { sql: text, filename: file.name }, { timeout: 120000 } as any);
        setPreview(res.data?.preview || null);
        enqueueSnackbar('SQL Dry-Run validation passed! Review target tables below before merging.', { variant: 'info' });
        return;
      }

      const parsed = JSON.parse(text);
      if (!parsed || parsed.format !== 'TERKHEALTH360_DATA_PACK' || !parsed.tables) {
        enqueueSnackbar('Please upload a valid .json Data Pack or .sql Upsert file exported from TerkHealth360.', { variant: 'warning' });
        return;
      }
      setUploadedPack(parsed);
      setPreviewLoading(true);
      const res = await api.post('/data-packs/import/preview', { pack: parsed }, { timeout: 120000 } as any);
      setPreview(res.data?.preview || null);
      enqueueSnackbar('Dry-run preview ready! Review counts below before merging.', { variant: 'info' });
    } catch (err: any) {
      setUploadedSqlText(null);
      setUploadedPack(null);
      enqueueSnackbar(
        err?.response?.data?.message || (isSqlFile ? 'Could not validate the uploaded .sql file.' : 'Could not parse or preview the uploaded JSON pack.'),
        { variant: 'error' }
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCommitMerge = async () => {
    if (!uploadedPack && !uploadedSqlText) return;
    if (!window.confirm('Safely merge this data pack into the hospital database? No unrelated tables or records will be wiped.')) {
      return;
    }
    setCommitting(true);
    try {
      const res = uploadedSqlText
        ? await api.post('/data-packs/import/sql/commit', { sql: uploadedSqlText, filename: uploadedFileName }, { timeout: 180000 } as any)
        : await api.post('/data-packs/import/commit', { pack: uploadedPack }, { timeout: 180000 } as any);
      setMergeResult(res.data?.data || null);
      setPreview(null);
      setUploadedPack(null);
      setUploadedSqlText(null);
      setUploadedFileName('');
      enqueueSnackbar(res.data?.message || 'Module Data Pack merged successfully!', { variant: 'success' });
      loadPacks();
    } catch (err: any) {
      enqueueSnackbar(err?.response?.data?.message || 'Failed to merge data pack.', { variant: 'error' });
    } finally {
      setCommitting(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2.5, md: 3 }, maxWidth: 1440, mx: 'auto' }}>
      {/* Header */}
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2, sm: 3 },
          mb: 3,
          borderRadius: 3,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
          color: '#fff',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Storage sx={{ color: '#60a5fa' }} />
              <Typography variant="h5" fontWeight={900} sx={{ fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
                4-Pack Selective Export &amp; Safe Merge Import
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: '#cbd5e1', mt: 0.5 }}>
              Export isolated modules from separate laptops as safe <strong>.sql upserts</strong> (zero DROP/TRUNCATE) or full <strong>.json data packs</strong> (includes staff metadata JSON files) and merge without wiping other departments.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            size="small"
            startIcon={<Refresh />}
            onClick={loadPacks}
            sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.4)', textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            Refresh Counts
          </Button>
        </Stack>
      </Paper>

      <Alert severity="info" icon={<Security />} sx={{ mb: 3, borderRadius: 2.5 }}>
        <strong>Best Practice:</strong> Every export uses non-destructive <strong><code>INSERT ... ON CONFLICT DO UPDATE</code></strong> matching natural keys (<code>patientNumber</code>, <code>email</code>, <code>employeeId</code>, <code>testCode</code>, <code>itemCode</code>, warehouse <code>code</code>). Use <strong>.json Full Pack</strong> when importing directly here — especially for <strong>Pack 2 (Staff, Roles &amp; Pharmacy Config)</strong> so disk JSON files (<code>employees_metadata.json</code>, <code>shift_definitions_config.json</code>, <code>role_portfolios_config.json</code>) merge automatically.
      </Alert>

      {/* 4 Selective Export Cards */}
      {loading ? (
        <Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress /></Box>
      ) : (
        <Grid container spacing={2.5} sx={{ mb: 4 }}>
          {packs.map((pack) => (
            <Grid item xs={12} md={6} key={pack.id}>
              <Card
                variant="outlined"
                sx={{
                  borderRadius: 3,
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  borderTop: `5px solid ${pack.color}`,
                }}
              >
                <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                    <Box>
                      <Chip
                        size="small"
                        label={pack.badge}
                        sx={{ bgcolor: `${pack.color}18`, color: pack.color, fontWeight: 800, fontSize: '0.7rem', mb: 0.75 }}
                      />
                      <Typography variant="h6" fontWeight={900} color="#0f172a">
                        {pack.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                        {pack.subtitle}
                      </Typography>
                    </Box>
                    <Chip
                      label={`${pack.totalRows.toLocaleString()} rows`}
                      sx={{ fontWeight: 800, bgcolor: '#f1f5f9', flexShrink: 0 }}
                    />
                  </Stack>

                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>
                    {pack.tables.map((t) => (
                      <Chip
                        key={t.table}
                        size="small"
                        variant="outlined"
                        label={`${t.label}: ${t.count}`}
                        sx={{ fontSize: '0.68rem', fontWeight: 600 }}
                      />
                    ))}
                    {pack.jsonFiles?.map((jf) => (
                      <Chip
                        key={jf.filename}
                        size="small"
                        color={jf.present ? 'secondary' : 'default'}
                        label={`${jf.filename}${jf.present ? ` (${jf.itemCount})` : ' (missing)'}`}
                        sx={{ fontSize: '0.68rem', fontWeight: 700 }}
                      />
                    ))}
                  </Box>

                  <Typography variant="caption" color="text.secondary">
                    {pack.notes}
                  </Typography>

                  <Divider sx={{ mt: 'auto' }} />

                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                    <Button
                      fullWidth
                      variant="contained"
                      startIcon={exportingKey === `${pack.id}-json` ? <CircularProgress size={16} color="inherit" /> : <DataObject />}
                      disabled={Boolean(exportingKey)}
                      onClick={() => handleExport(pack.id, 'json')}
                      sx={{ bgcolor: pack.color, '&:hover': { bgcolor: pack.color, filter: 'brightness(0.92)' }, fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
                    >
                      Export .json Full Pack
                    </Button>
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={exportingKey === `${pack.id}-sql` ? <CircularProgress size={16} /> : <Code />}
                      disabled={Boolean(exportingKey)}
                      onClick={() => handleExport(pack.id, 'sql')}
                      sx={{ borderColor: pack.color, color: pack.color, fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
                    >
                      Export .sql Upsert
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Safe Merge / Import Section */}
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3, borderWidth: 2, borderStyle: 'dashed', borderColor: '#cbd5e1' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
          <Box>
            <Typography variant="h6" fontWeight={900} color="#0f172a">
              Safe Merge Import (Dry-Run Preview &rarr; Atomic Upsert)
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Upload any <code>.json</code> Full Data Pack or safe <code>.sql</code> Upsert file exported from another laptop. Only rows in that pack are inserted or updated; every other department stays untouched.
            </Typography>
          </Box>
          <Box>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.sql,application/json,application/sql,text/plain"
              hidden
              onChange={handleFileSelected}
            />
            <Button
              variant="contained"
              startIcon={<CloudUpload />}
              onClick={() => fileInputRef.current?.click()}
              sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2, px: 2.5 }}
            >
              Select .json or .sql Pack
            </Button>
          </Box>
        </Stack>

        {previewLoading && (
          <Box sx={{ py: 3, textAlign: 'center' }}>
            <CircularProgress size={28} />
            <Typography variant="caption" display="block" sx={{ mt: 1 }}>Analyzing pack against current database...</Typography>
          </Box>
        )}

        {preview && (
          <Box sx={{ mt: 2 }}>
            <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
              <strong>Dry-Run Preview ({uploadedFileName}):</strong>{' '}
              <strong>{preview.packTitle}</strong> &bull;{' '}
              {preview.format === 'sql' ? (
                <>
                  <strong style={{ color: '#059669' }}>{preview.totalStatements} safe SQL upsert statement(s)</strong> verified across{' '}
                  <strong>{preview.tableSummaries.length} table(s)</strong>. Zero DROP/TRUNCATE statements detected.
                </>
              ) : (
                <>
                  <strong style={{ color: '#059669' }}>{preview.totalNew} new rows</strong> will be added,{' '}
                  <strong style={{ color: '#1d4ed8' }}>{preview.totalUpdates} existing rows</strong> will be updated. Zero data will be deleted.
                </>
              )}
            </Alert>

            <TableContainer component={Paper} variant="outlined" sx={{ mb: 2, borderRadius: 2 }}>
              <Table size="small">
                <TableHead sx={{ bgcolor: '#1e293b', '& th': { color: '#fff', fontWeight: 800 } }}>
                  <TableRow>
                    <TableCell>Table</TableCell>
                    <TableCell>{preview.format === 'sql' ? 'Upsert Strategy' : 'Match Key'}</TableCell>
                    <TableCell align="right">{preview.format === 'sql' ? 'Statements' : 'In Pack'}</TableCell>
                    {preview.format !== 'sql' && <TableCell align="right">New Rows</TableCell>}
                    {preview.format !== 'sql' && <TableCell align="right">Will Update</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.tableSummaries.map((t: any) => (
                    <TableRow key={t.table}>
                      <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.78rem' }}>{t.table}</TableCell>
                      <TableCell sx={{ fontSize: '0.78rem' }}>{t.conflictCol}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{t.totalInPack}</TableCell>
                      {preview.format !== 'sql' && (
                        <TableCell align="right" sx={{ color: '#059669', fontWeight: 700 }}>{t.newRows}</TableCell>
                      )}
                      {preview.format !== 'sql' && (
                        <TableCell align="right" sx={{ color: '#1d4ed8', fontWeight: 700 }}>{t.existingUpdates}</TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {preview.jsonFiles?.length > 0 && (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                <Typography variant="caption" fontWeight={800} sx={{ alignSelf: 'center' }}>
                  Disk JSON Config Files to Merge:
                </Typography>
                {preview.jsonFiles.map((jf: any) => (
                  <Chip key={jf.filename} size="small" color="secondary" label={`${jf.filename} (${jf.entries} entries)`} sx={{ fontWeight: 700 }} />
                ))}
              </Stack>
            )}

            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button onClick={() => { setPreview(null); setUploadedPack(null); setUploadedSqlText(null); setUploadedFileName(''); }}>
                Cancel
              </Button>
              <Button
                variant="contained"
                color="success"
                disabled={committing}
                startIcon={committing ? <CircularProgress size={16} color="inherit" /> : <CloudDownload />}
                onClick={handleCommitMerge}
                sx={{ fontWeight: 800, textTransform: 'none', borderRadius: 2 }}
              >
                {committing ? 'Merging Safely...' : 'Commit Safe Merge'}
              </Button>
            </Stack>
          </Box>
        )}

        {mergeResult && (
          <Alert severity="success" icon={<CheckCircle />} sx={{ mt: 2, borderRadius: 2 }}>
            <strong>Merge Completed!</strong> {mergeResult.totalMerged} record(s) merged safely
            {mergeResult.totalSkipped ? ` (${mergeResult.totalSkipped} skipped)` : ''}
            {mergeResult.mergedJsonFiles?.length
              ? ` • Merged JSON configs: ${mergeResult.mergedJsonFiles.map((f: any) => f.filename).join(', ')}`
              : ''}.
          </Alert>
        )}
      </Paper>
    </Box>
  );
};

export default ModuleDataPacks;
