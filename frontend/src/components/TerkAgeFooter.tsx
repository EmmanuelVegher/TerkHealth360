import React from 'react';
import { Box, Link, Typography } from '@mui/material';
import { assetUrl } from '../utils/assetUrl';

interface TerkAgeFooterProps {
  variant?: 'sidebar' | 'page' | 'dark';
}

export const TerkAgeFooter: React.FC<TerkAgeFooterProps> = ({ variant = 'page' }) => {
  const logoSrc = assetUrl('/docs/terkage-logo.png');

  if (variant === 'sidebar') {
    return (
      <Box
        sx={{
          mt: 1.25,
          pt: 1,
          borderTop: '1px solid rgba(255,255,255,0.08)',
          textAlign: 'center',
          lineHeight: 1.35,
        }}
      >
        <Box
          component="a"
          href="https://terkage.com"
          target="_blank"
          rel="noopener noreferrer"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.75,
            textDecoration: 'none',
            mb: 0.4,
          }}
        >
          <Box
            sx={{
              bgcolor: '#ffffff',
              borderRadius: '6px',
              px: 0.6,
              py: 0.25,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
            }}
          >
            <Box
              component="img"
              src={logoSrc}
              alt="Terk-Age LTD"
              sx={{ height: 18, width: 'auto', display: 'block', objectFit: 'contain' }}
            />
          </Box>
          <Typography
            sx={{
              color: 'rgba(255,255,255,0.78)',
              fontSize: '0.66rem',
              fontWeight: 700,
              letterSpacing: '0.02em',
              textAlign: 'left',
              lineHeight: 1.2,
            }}
          >
            Built by
            <Box component="span" sx={{ display: 'block', color: '#ffffff', fontWeight: 800 }}>
              Terk-Age LTD
            </Box>
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.1 }}>
          <Link
            href="mailto:info@terkage.com"
            underline="hover"
            sx={{ color: '#93c5fd', fontSize: '0.63rem', fontWeight: 600 }}
          >
            info@terkage.com
          </Link>
          <Link
            href="https://terkage.com"
            target="_blank"
            rel="noopener noreferrer"
            underline="hover"
            sx={{ color: '#93c5fd', fontSize: '0.63rem', fontWeight: 600 }}
          >
            https://terkage.com
          </Link>
        </Box>
      </Box>
    );
  }

  const isDark = variant === 'dark';

  return (
    <Box
      component="footer"
      sx={{
        mt: isDark ? 3 : 'auto',
        py: 1.75,
        px: 2,
        borderTop: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(15, 23, 42, 0.08)',
        textAlign: 'center',
        width: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 1.25,
      }}
    >
      <Box
        component="a"
        href="https://terkage.com"
        target="_blank"
        rel="noopener noreferrer"
        sx={{
          bgcolor: '#ffffff',
          border: isDark ? 'none' : '1px solid #e2e8f0',
          borderRadius: '6px',
          px: 0.75,
          py: 0.3,
          display: 'inline-flex',
          alignItems: 'center',
          textDecoration: 'none',
        }}
      >
        <Box
          component="img"
          src={logoSrc}
          alt="Terk-Age LTD"
          sx={{ height: 22, width: 'auto', display: 'block', objectFit: 'contain' }}
        />
      </Box>

      <Typography
        variant="caption"
        sx={{
          color: isDark ? 'rgba(255,255,255,0.75)' : '#475569',
          fontSize: '0.75rem',
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexWrap: 'wrap',
          gap: 0.75,
        }}
      >
        <Box component="span">
          Powered by{' '}
          <Box component="span" sx={{ fontWeight: 800, color: isDark ? '#ffffff' : '#0f172a' }}>
            Terk-Age LTD
          </Box>
        </Box>
        <Box component="span" sx={{ opacity: 0.5 }}>&bull;</Box>
        <Link
          href="mailto:info@terkage.com"
          underline="hover"
          sx={{ color: isDark ? '#93c5fd' : '#1d4ed8', fontWeight: 600 }}
        >
          info@terkage.com
        </Link>
        <Box component="span" sx={{ opacity: 0.5 }}>&bull;</Box>
        <Link
          href="https://terkage.com"
          target="_blank"
          rel="noopener noreferrer"
          underline="hover"
          sx={{ color: isDark ? '#93c5fd' : '#1d4ed8', fontWeight: 600 }}
        >
          https://terkage.com
        </Link>
      </Typography>
    </Box>
  );
};

export default TerkAgeFooter;
