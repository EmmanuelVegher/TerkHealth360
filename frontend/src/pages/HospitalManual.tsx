import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Button,
  Stack,
  Chip,
  Card,
  Grid,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  ArrowBack,
  Download,
  MenuBook,
  OpenInNew,
  LocalHospital,
  Healing,
  MedicalServices,
  LocalPharmacy,
  Biotech,
  CameraAlt,
  Receipt,
  AdminPanelSettings,
  HelpOutline,
  Computer,
  Layers,
  ContentCut,
  Vaccines,
  PregnantWoman,
  Inventory2,
  AccessibilityNew,
  VerifiedUser,
  Cable,
} from '@mui/icons-material';
import { assetUrl } from '../utils/assetUrl';

const ROLE_SECTIONS = [
  {
    id: 'installation',
    anchor: '1-master-installation-deployment-guide-windows-macos-linux',
    label: '1. Master Installation (Win / Mac / Linux)',
    icon: <Computer />,
    color: '#0d2560',
    summary: 'Step-by-step setup for Windows Desktop (.exe), Apple macOS (.dmg), and Linux (.AppImage / .deb), plus LAN server networking.',
  },
  {
    id: 'architecture',
    anchor: '2-hospital-cross-cutting-clinical-architecture-lifecycle-diagram',
    label: '2. Patient Lifecycle & Cross-Cutting Architecture',
    icon: <Layers />,
    color: '#0ca678',
    summary: 'The master patient journey sequence diagram showing zero duplicate entries across Reception, Triage, OPD, Lab, Pharmacy, and Billing.',
  },
  {
    id: 'records',
    anchor: '4-section-a-health-records-officers-receptionists-front-desk',
    label: 'Section A: Health Records & Reception',
    icon: <LocalHospital />,
    color: '#1c7ed6',
    summary: 'Master Patient Index (MPI), Demographic Registrations, Payer Types (Cash, NHIA, HMO), Visits, Appointments, and Clinic Queue Check-In.',
  },
  {
    id: 'nursing',
    anchor: '5-section-b-nursing-staff-triage-inpatient-wards-labour-ward-emergency-icu',
    label: 'Section B: Nursing Staff & Wards',
    icon: <Healing />,
    color: '#d6336c',
    summary: 'Vital Signs Acquisition, Automated NEWS2 Clinical Early Warning Alerts, Inpatient Bed Allocation, Emergency/ICU, and e-MAR Sign-Offs.',
  },
  {
    id: 'doctors',
    anchor: '6-section-c-medical-doctors-clinical-specialists',
    label: 'Section C: Medical Doctors, Eye & Dental',
    icon: <MedicalServices />,
    color: '#2b8a3e',
    summary: 'SOAP Consultations, Voicebox Offline AI Dictation, Auto ICD-10 Coding, Eye Clinic (Ophthalmology), and FDI Odontogram Dental Clinic.',
  },
  {
    id: 'pharmacy',
    anchor: '7-section-d-pharmacy-inventory-supply-chain-management-scm',
    label: 'Section D: Pharmacy & Supply Chain (SCM)',
    icon: <LocalPharmacy />,
    color: '#e8590c',
    summary: 'Prescription Verification, Drug Safety & Allergies, FEFO Batch Allocations, Store Balances, and Spoken Patient Care Audio Guides.',
  },
  {
    id: 'lab',
    anchor: '8-section-e-laboratory-information-management-system-lims-pathology',
    label: 'Section E: Laboratory (LIMS / Pathology)',
    icon: <Biotech />,
    color: '#7048e8',
    summary: 'Phlebotomy Sample Collection, Barcode Tube Labelling, Analyzer Worklists, External Lab Referrals, Reference Ranges, and Sign-Off.',
  },
  {
    id: 'radiology',
    anchor: '9-section-f-radiology-pacs-digital-medical-imaging',
    label: 'Section F: Radiology & PACS Imaging',
    icon: <CameraAlt />,
    color: '#1098ad',
    summary: 'X-Ray & Ultrasound Imaging Orders, Cashier Payment Gate, Web DICOM Viewer, Voice Dictation & MedGemma AI Radiographic Findings.',
  },
  {
    id: 'billing',
    anchor: '10-section-g-billing-cashier-finance-health-insurance-nhia-hmo',
    label: 'Section G: Billing, Cashier & Insurance',
    icon: <Receipt />,
    color: '#364fc7',
    summary: 'Point-of-Sale Invoicing, Cash / POS / Transfer Receipts, Till Shift Close, NHIA & HMO Pre-Authorization, and 90/10 Co-Payment Splits.',
  },
  {
    id: 'admin',
    anchor: '11-section-h-hospital-administration-hr-medical-director-it-system-engineers',
    label: 'Section H: Staff Management, HR, Admin & IT',
    icon: <AdminPanelSettings />,
    color: '#f08c00',
    summary: 'Employee Directory Onboarding, Supervisor Hierarchy Mapping, Duty Rosters, Timesheet Archiving, Daily 2:00 AM Backups & Starter Catalogs.',
  },
  {
    id: 'theatre',
    anchor: '12-section-i-surgical-theatre--operating-room',
    label: 'Section I: Surgical Theatre & OR',
    icon: <ContentCut />,
    color: '#b91c1c',
    summary: 'Theatre Booking Roster, Category 1 Emergency Quick-Start, WHO Safety Checklist, Anesthesia, Surgeon Op-Notes & PACU Handover.',
  },
  {
    id: 'specialty-clinics',
    anchor: '13-section-j-specialty-disease-clinics',
    label: 'Section J: Specialty Clinics (ART / TB / MCH)',
    icon: <Vaccines />,
    color: '#7e22ce',
    summary: 'ART Clinic (PEPFAR 28-Day TX_CURR vs IIT), TB DOTS, Malaria, Structured Care Cards, Longitudinal Viral Load Charts & NHMIS Sync.',
  },
  {
    id: 'maternal',
    anchor: '14-section-k-maternal-reproductive--child-health',
    label: 'Section K: ANC, Labour Ward & Family Planning',
    icon: <PregnantWoman />,
    color: '#db2777',
    summary: 'Antenatal Booking & Risk Screening, WHO Digital Partograph, Delivery & APGAR Newborn Record, Postnatal Maternity & Family Planning.',
  },
  {
    id: 'mortuary',
    anchor: '15-section-l-mortuary--funeral-services',
    label: 'Section L: Mortuary & Funeral (Mortician)',
    icon: <Inventory2 />,
    color: '#475569',
    summary: 'Deceased Body Intake, Personal Effects Chain of Custody, Cooling Vault Trays, Autopsies, Embalmment, Storage Billing & Body Release.',
  },
  {
    id: 'physio',
    anchor: '16-section-m-physiotherapy-rehabilitation--ambulance-fleet',
    label: 'Section M: Physiotherapy & Ambulance Fleet',
    icon: <AccessibilityNew />,
    color: '#0d9488',
    summary: 'Physiotherapy Referrals, ROM/Mobility Assessments, Rehab Session Tracking, and Emergency Ambulance Dispatch with A&E Pre-Alert.',
  },
  {
    id: 'workforce-gov',
    anchor: '17-section-n-workforce-self-service-messaging-audit--executive-governance',
    label: 'Section N: Clock-In, Messages, Audit & Bishop',
    icon: <VerifiedUser />,
    color: '#4338ca',
    summary: 'Biometric Attendance Clock, Staff Messages (Live On-Duty & Alerts), Monthly Timesheets, Leave, Internal Audit, DMS & Bishop Desk.',
  },
  {
    id: 'integrations',
    anchor: '18-section-o-external-systems-hardware--interoperability-integration-guide',
    label: 'Section O: External Integrations (X-Ray, Lab, FHIR)',
    icon: <Cable />,
    color: '#0e7490',
    summary: 'Step-by-step setup for Digital X-Ray/DICOM PACS, Ultrasound Capture Cards, Lab Analyzers (:5050), HL7 FHIR R4, NMRS, DHIS2 & POS.',
  },
  {
    id: 'faq',
    anchor: '19-troubleshooting--frequently-asked-questions-faq',
    label: 'Troubleshooting & FAQs',
    icon: <HelpOutline />,
    color: '#495057',
    summary: 'Microphone access permissions, offline LAN operating rules, external drive backup recovery, and NMRS / DHIS2 reporting.',
  },
  {
    id: 'v110-updates',
    anchor: '20-clinical-ward-pharmacy-lims-workforce-updates-v110',
    label: 'v1.1.0 Clinical, Ward & Workforce Updates',
    icon: <VerifiedUser />,
    color: '#0f766e',
    summary: '7-Tab Clinical Charts, Age/Weight AI Dosing, 1-Click Switch User, Smart Shift Handovers, Split-Dispensing, Locked External Labs & Ward Types.',
  },
  {
    id: 'scripts-reference',
    anchor: '21-system-scripts-background-services-build-commands',
    label: 'Scripts, Background Services & Build Commands',
    icon: <Computer />,
    color: '#1e3a8a',
    summary: 'Complete IT reference for Windows/Mac/Linux background auto-start services, HTTPS LAN camera/mic mode, Electron builds & offline AI/terminology scripts.',
  },
];

export const HospitalManual: React.FC<{ publicView?: boolean }> = ({ publicView = false }) => {
  const [selectedSection, setSelectedSection] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const readerRef = useRef<HTMLDivElement | null>(null);
  const pendingAnchorRef = useRef<string | null>(null);
  const navigate = useNavigate();

  const pdfUrl = assetUrl('/docs/Hospital_Master_Operational_Manual.pdf?v=20261231');
  const htmlUrl = assetUrl('/docs/manual.html?v=20261231');

  const scrollIframeToAnchor = (anchor: string) => {
    try {
      const iframe = iframeRef.current;
      const doc = iframe?.contentDocument || iframe?.contentWindow?.document;
      const target = doc?.getElementById(anchor);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        pendingAnchorRef.current = null;
        return true;
      }
    } catch {
      // Fallback to hash update if contentDocument is unavailable
    }
    if (iframeRef.current) {
      iframeRef.current.src = `${htmlUrl}#${anchor}`;
    }
    return false;
  };

  const handleSelectSection = (idx: number) => {
    setSelectedSection(idx);
    const sec = ROLE_SECTIONS[idx];
    if (!sec) return;
    pendingAnchorRef.current = sec.anchor;
    readerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    scrollIframeToAnchor(sec.anchor);
  };

  const handleIframeLoad = () => {
    if (pendingAnchorRef.current) {
      scrollIframeToAnchor(pendingAnchorRef.current);
    }
  };

  const handleDownloadPdf = () => {
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = 'Faith_Foundation_Hospital_Master_Operational_Manual.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOpenHtml = () => {
    const anchor = ROLE_SECTIONS[selectedSection]?.anchor;
    window.open(anchor ? `${htmlUrl}#${anchor}` : htmlUrl, '_blank');
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, bgcolor: '#f8fafc', minHeight: '100vh' }}>
      {/* Header Banner */}
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2.5, md: 3.5 },
          mb: 3,
          borderRadius: 3,
          background: 'linear-gradient(135deg, #0d1550 0%, #1e2a78 100%)',
          color: '#ffffff',
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', md: 'center' },
          gap: 2,
        }}
      >
        <Box>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
            <MenuBook sx={{ fontSize: 32, color: '#38bdf8' }} />
            <Typography variant="h5" fontWeight={800} letterSpacing="-0.5px">
              Hospital Master Operational Manual
            </Typography>
            <Chip
              label="v1.0.0 Enterprise"
              size="small"
              sx={{ bgcolor: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', fontWeight: 700 }}
            />
          </Stack>
          <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.85)', maxWidth: 750 }}>
            Official step-by-step role manual, multi-platform desktop installation guide (Windows, macOS, Linux),
            and complete departmental workflows for Faith Foundation Hospital Management System (TerkHealth360).
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          {publicView && (
            <Button
              variant="outlined"
              startIcon={<ArrowBack />}
              onClick={() => navigate('/login')}
              sx={{
                color: '#ffffff',
                borderColor: 'rgba(255, 255, 255, 0.5)',
                textTransform: 'none',
                fontWeight: 700,
                '&:hover': { borderColor: '#ffffff', bgcolor: 'rgba(255, 255, 255, 0.12)' },
              }}
            >
              Back to Login
            </Button>
          )}
          <Button
            variant="outlined"
            startIcon={<OpenInNew />}
            onClick={handleOpenHtml}
            sx={{
              color: '#ffffff',
              borderColor: 'rgba(255, 255, 255, 0.4)',
              textTransform: 'none',
              fontWeight: 700,
              '&:hover': { borderColor: '#ffffff', bgcolor: 'rgba(255, 255, 255, 0.08)' },
            }}
          >
            Read Full Document
          </Button>
          <Button
            variant="contained"
            startIcon={<Download />}
            onClick={handleDownloadPdf}
            sx={{
              bgcolor: '#0ca678',
              color: '#ffffff',
              textTransform: 'none',
              fontWeight: 800,
              px: 2.5,
              '&:hover': { bgcolor: '#099268' },
            }}
          >
            Download PDF Manual
          </Button>
        </Stack>
      </Paper>

      {/* Role Navigation Grid */}
      <Typography variant="subtitle2" fontWeight={800} color="text.secondary" sx={{ mb: 1.5, letterSpacing: '0.05em' }}>
        SELECT YOUR DESIGNATION OR ROLE TO JUMP TO MODULE INSTRUCTIONS:
      </Typography>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {ROLE_SECTIONS.map((sec, idx) => (
          <Grid item xs={12} sm={6} md={4} lg={3} key={sec.id}>
            <Card
              variant="outlined"
              onClick={() => handleSelectSection(idx)}
              sx={{
                p: 1.5,
                borderRadius: 2,
                cursor: 'pointer',
                borderColor: selectedSection === idx ? sec.color : 'divider',
                borderWidth: selectedSection === idx ? 2 : 1,
                bgcolor: selectedSection === idx ? 'rgba(59, 91, 219, 0.04)' : '#ffffff',
                transition: 'all 0.2s ease-in-out',
                '&:hover': {
                  borderColor: sec.color,
                  transform: 'translateY(-2px)',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.05)',
                },
              }}
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    p: 1,
                    borderRadius: 1.5,
                    bgcolor: `${sec.color}15`,
                    color: sec.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {sec.icon}
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="caption" fontWeight={800} noWrap sx={{ color: sec.color, display: 'block' }}>
                    {sec.label}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      fontSize: '0.72rem',
                    }}
                  >
                    {sec.summary}
                  </Typography>
                </Box>
              </Stack>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Embedded Document Viewer Panel */}
      <Paper ref={readerRef} variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', bgcolor: '#ffffff' }}>
        <Box
          sx={{
            px: 2.5,
            py: 1.5,
            bgcolor: '#f1f5f9',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="subtitle2" fontWeight={800} color="#0d2560">
              Interactive Operational Reader: {ROLE_SECTIONS[selectedSection]?.label}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1}>
            <Tooltip title="Open in new window">
              <IconButton size="small" onClick={handleOpenHtml}>
                <OpenInNew fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Download PDF file">
              <IconButton size="small" onClick={handleDownloadPdf}>
                <Download fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Box>

        <Box sx={{ height: '75vh', width: '100%', bgcolor: '#ffffff' }}>
          <iframe
            ref={iframeRef}
            src={htmlUrl}
            onLoad={handleIframeLoad}
            title="Hospital Master Operational Manual"
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
            }}
          />
        </Box>
      </Paper>
    </Box>
  );
};

export default HospitalManual;

