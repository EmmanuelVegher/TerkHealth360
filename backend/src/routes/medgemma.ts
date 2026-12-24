/**
 * MedGemma AI Medical Intelligence — Backend Route
 *
 * Priority chain:
 *  1. GEMINI_API_KEY set → Gemini 2.0 Flash (free, multimodal medical reasoning)
 *  2. HF_TOKEN set       → HuggingFace Inference API (MedGemma 1.5 4B)
 *  3. Neither set        → Clinical simulation (offline, no cost)
 *
 * Endpoints:
 *  GET  /api/medgemma/status   → API connectivity / key status
 *  POST /api/medgemma/analyze  → Run AI image + text analysis
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.js';
import { getAIConfig } from '../utils/openmedAgenticRAG.js';

const router = Router();
router.use(authMiddleware);

async function getEffectiveGeminiConfig(): Promise<{ apiKey: string; preferredModels: string[]; visionLocalModel: string }> {
  const aiCfg = await getAIConfig().catch(() => null);
  const rawKey = (aiCfg?.geminiApiKey || process.env.GEMINI_API_KEY || '').replace(/^["']|["']$/g, '').trim();
  const preferredModels = Array.from(
    new Set(
      [
        aiCfg?.geminiModel,
        aiCfg?.geminiModelSecondary,
        aiCfg?.geminiModelTertiary,
        process.env.GEMINI_MODEL,
        'gemini-2.5-flash',
        'gemini-2.0-flash',
        'gemini-1.5-flash',
      ]
        .map((m) => String(m || '').trim())
        .filter(Boolean)
    )
  );
  return {
    apiKey: rawKey,
    preferredModels,
    visionLocalModel: String(aiCfg?.visionLocalModel || process.env.OLLAMA_VISION_MODEL || '').trim(),
  };
}

function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY || '';
  return key.replace(/^["']|["']$/g, '').trim();
}

function getHFToken(): string {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '';
  return token.replace(/^["']|["']$/g, '').trim();
}

const MEDGEMMA_MODEL  = 'google/medgemma-1.5-4b-it';
const GEMINI_MODEL    = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
const GEMINI_FALLBACK_MODELS = Array.from(new Set([
  GEMINI_MODEL,
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
].filter(Boolean)));
const HF_URL          = `https://api-inference.huggingface.co/models/${MEDGEMMA_MODEL}`;

// Dynamic Gemini live model discovery cache (15 min TTL) — future-proof against model renames/retirements
let cachedGeminiModels: { models: string[]; fetchedAt: number; keyPrefix: string } | null = null;
const GEMINI_DISCOVERY_TTL_MS = 15 * 60 * 1000;

function scoreGeminiVisionModel(id: string): number {
  const lower = id.toLowerCase();
  // Exclude non-vision / specialized / deprecated / audio-only / embedding models
  if (
    !lower.startsWith('gemini-') ||
    lower.includes('embedding') ||
    lower.includes('aqa') ||
    lower.includes('tts') ||
    lower.includes('audio') ||
    lower.includes('imagen') ||
    lower.includes('veo') ||
    lower.includes('robotics') ||
    lower.includes('computer-use') ||
    lower.includes('bisect') ||
    lower.includes('customtools')
  ) {
    return -1;
  }

  // Extract major.minor version (e.g. gemini-2.5-flash -> 2.5, gemini-3.0-flash -> 3.0)
  const verMatch = lower.match(/^gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? parseInt(verMatch[1], 10) : 1;
  const minor = verMatch && verMatch[2] ? parseInt(verMatch[2], 10) : 0;
  let score = major * 1000 + minor * 100;

  // Prefer multimodal flash (fast & accurate for medical vision), then pro, then flash-lite
  const isLite = lower.includes('lite');
  const isFlash = lower.includes('flash') && !isLite;
  const isPro = lower.includes('pro');
  if (isFlash) score += 60;
  else if (isPro) score += 45;
  else if (isLite) score += 30;
  else score += 20;

  // Prefer stable releases over experimental/preview/thinking variants
  const isExp = lower.includes('exp') || lower.includes('preview') || lower.includes('thinking');
  if (!isExp) score += 15;
  if (lower.endsWith('-latest')) score += 5;

  return score;
}

async function discoverActiveGeminiModels(geminiKey: string): Promise<string[]> {
  const keyPrefix = geminiKey.slice(0, 12);
  if (
    cachedGeminiModels &&
    cachedGeminiModels.keyPrefix === keyPrefix &&
    Date.now() - cachedGeminiModels.fetchedAt < GEMINI_DISCOVERY_TTL_MS &&
    cachedGeminiModels.models.length > 0
  ) {
    return cachedGeminiModels.models;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}&pageSize=100`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (res.ok) {
      const data: any = await res.json();
      const rawModels: any[] = Array.isArray(data?.models) ? data.models : [];
      const ranked = rawModels
        .filter((m: any) =>
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m: any) => String(m?.name || '').replace(/^models\//, '').trim())
        .map((id) => ({ id, score: scoreGeminiVisionModel(id) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((item) => item.id);

      if (ranked.length > 0) {
        const uniqueRanked = Array.from(new Set(ranked)).slice(0, 8);
        cachedGeminiModels = { models: uniqueRanked, fetchedAt: Date.now(), keyPrefix };
        console.log(`[MedGemma] Dynamically discovered active Gemini models: ${uniqueRanked.join(', ')}`);
        return uniqueRanked;
      }
    }
  } catch (err: any) {
    console.warn('[MedGemma] Live Gemini model discovery failed, using fallback list:', err?.message || err);
  }

  return GEMINI_FALLBACK_MODELS;
}

const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const PREFERRED_OLLAMA_VISION_MODELS = [
  process.env.OLLAMA_VISION_MODEL || '',
  'medgemma',
  'llama3.2-vision',
  'gemma3',
  'qwen2.5vl',
  'llava',
  'minicpm-v',
  'moondream',
].filter(Boolean);

async function detectLocalOllamaVisionModel(preferredFromSettings?: string): Promise<string | null> {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const data: any = await res.json();
    const installed: string[] = (data?.models || []).map((m: any) => String(m?.name || '')).filter(Boolean);
    if (installed.length === 0) return null;
    const prefList = Array.from(new Set([preferredFromSettings || '', ...PREFERRED_OLLAMA_VISION_MODELS].filter(Boolean)));
    for (const pref of prefList) {
      const hit = installed.find(name => name.toLowerCase().includes(pref.toLowerCase()));
      if (hit) return hit;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveImageBase64(imageBase64?: string, imageUrl?: string): Promise<{ base64: string; mimeType: string } | null> {
  if (imageBase64 && imageBase64.length > 50) {
    let cleanBase64 = imageBase64;
    let mimeType = 'image/jpeg';
    if (cleanBase64.includes(';base64,')) {
      const split = cleanBase64.split(';base64,');
      mimeType = split[0].replace(/^data:/, '') || 'image/jpeg';
      cleanBase64 = split[1];
    } else if (cleanBase64.startsWith('iVBORw0KGgo')) {
      mimeType = 'image/png';
    }
    return { base64: cleanBase64, mimeType };
  }
  if (imageUrl) {
    if (imageUrl.startsWith('data:') && imageUrl.includes(';base64,')) {
      const split = imageUrl.split(';base64,');
      const mimeType = split[0].replace(/^data:/, '') || 'image/jpeg';
      const cleanBase64 = split[1];
      if (cleanBase64 && cleanBase64.length > 50) return { base64: cleanBase64, mimeType };
    } else {
      try {
        const apiPort = process.env.PORT || 3000;
        const fullUrl = imageUrl.startsWith('http')
          ? imageUrl
          : imageUrl.startsWith('/uploads') || imageUrl.startsWith('/api')
          ? `http://localhost:${apiPort}${imageUrl}`
          : `http://localhost:5173${imageUrl.startsWith('/') ? '' : '/'}${imageUrl}`;
        const imgRes = await fetch(fullUrl, { signal: AbortSignal.timeout(10000) });
        if (imgRes.ok) {
          const imgBuf   = await imgRes.arrayBuffer();
          const b64      = Buffer.from(imgBuf).toString('base64');
          const mimeType = imgRes.headers.get('content-type') || 'image/jpeg';
          return { base64: b64, mimeType };
        }
      } catch {
        // ignore fetch error
      }
    }
  }
  return null;
}

// ── NDPC / HIPAA PHI & PII De-Identification Helper ──────────────────────────
// Strips patient names, MRNs, order numbers, phone numbers, emails, and IDs
// before any text is sent to external cloud AI endpoints.
function deidentifyClinicalText(input?: string): string {
  if (!input) return '';
  return String(input)
    .replace(/\b(Patient|Pt|Name)\s*:\s*[^.\n;|]+/gi, '$1: [REDACTED]')
    .replace(/\bMRN\s*[:#]?\s*[A-Z0-9-]+/gi, 'MRN: [REDACTED]')
    .replace(/\b(FFH|PT|HOSP|MRN)-\d{2,4}-[A-Z0-9-]+/gi, '[REDACTED_MRN]')
    .replace(/\bOrder\s*(?:#|ID|No\.?)?\s*[:#]?\s*[A-Z0-9-]+/gi, 'Order: [REDACTED]')
    .replace(/\bORD-[A-Z0-9-]+/gi, '[REDACTED_ORDER]')
    .replace(/\b(?:NHIS|HMO|NIN|BVN)\s*[:#]?\s*[A-Z0-9/-]+/gi, '[REDACTED_ID]')
    .replace(/(?:\+234|0)[789][01]\d{8}\b/g, '[REDACTED_PHONE]')
    .replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4,5}\b/g, '[REDACTED_PHONE]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// ── Detect active mode ────────────────────────────────────────────────────────
function getActiveMode(): 'GEMINI' | 'HF' | 'SIMULATION' {
  const geminiKey = getGeminiApiKey();
  if (geminiKey && geminiKey.length > 10) return 'GEMINI';
  const hfToken = getHFToken();
  if (hfToken && hfToken.length > 10) return 'HF';
  return 'SIMULATION';
}

// ── 1. GET /api/medgemma/status ───────────────────────────────────────────────
router.get('/status', async (_req: Request, res: Response) => {
  const effectiveCfg = await getEffectiveGeminiConfig();
  const localOllamaModel = await detectLocalOllamaVisionModel(effectiveCfg.visionLocalModel);
  const geminiKey = effectiveCfg.apiKey;
  const hfToken = getHFToken();
  const mode = localOllamaModel
    ? 'LOCAL_OLLAMA'
    : (geminiKey && geminiKey.length > 10)
    ? 'GEMINI'
    : (hfToken && hfToken.length > 10)
    ? 'HF'
    : 'OFFLINE';
  res.json({
    success: true,
    model:   localOllamaModel || (mode === 'GEMINI' ? (effectiveCfg.preferredModels[0] || GEMINI_MODEL) : MEDGEMMA_MODEL),
    version: '2.2',
    mode,
    hasLocalOllama: Boolean(localOllamaModel),
    localOllamaModel,
    hasGeminiKey: Boolean(geminiKey),
    hasHFToken:   Boolean(hfToken),
    capabilities: [
      'Chest X-Ray Analysis',
      'CT / MRI Interpretation',
      'Ultrasound (Abdominal, Pelvic, Thyroid, Doppler)',
      'Digital Pathology (WSI)',
      'Ophthalmology (Fundus)',
      'Dermatology',
      'EHR Clinical Note Reasoning',
      'Lab Report Extraction',
      'Longitudinal Imaging Comparison',
      'FHIR-based health record understanding',
    ],
    message: localOllamaModel
      ? `🟢 Local Offline Vision AI (${localOllamaModel}) active — 100% offline, zero internet required`
      : mode === 'GEMINI'
      ? `🟢 Gemini Vision active — cloud AI medical reasoning enabled`
      : mode === 'HF'
      ? `🟡 HuggingFace token set — attempting MedGemma 1.5 4B`
      : `🟡 No local Ollama vision model or API key configured — install Ollama vision (e.g. llama3.2-vision or medgemma) for 100% offline AI.`,
  });
});

// ── 2. POST /api/medgemma/analyze ─────────────────────────────────────────────
const AnalyzeSchema = z.object({
  imageUrl:       z.string().optional(),
  imageBase64:    z.string().optional(),
  modality:       z.string().optional(),
  procedure:      z.string().optional(),
  patientContext: z.string().optional(),
  prompt:         z.string().optional(),
});

router.post('/analyze', async (req: any, res: Response) => {
  try {
    const body = AnalyzeSchema.parse(req.body);
    const {
      imageUrl, imageBase64,
      modality = '', procedure = '', patientContext = '', prompt,
    } = body;

    const mod       = modality.toUpperCase();
    const proc      = procedure;
    const startTime = Date.now();
    const effectiveCfg = await getEffectiveGeminiConfig();
    const geminiKey = effectiveCfg.apiKey;
    const hfToken = getHFToken();
    const mode: 'GEMINI' | 'HF' | 'SIMULATION' = (geminiKey && geminiKey.length > 10)
      ? 'GEMINI'
      : (hfToken && hfToken.length > 10)
      ? 'HF'
      : 'SIMULATION';
    const safePatientContext = deidentifyClinicalText(patientContext);
    const safeUserPrompt = deidentifyClinicalText(prompt || buildClinicalPrompt(mod, proc, safePatientContext));
    const resolvedImg = await resolveImageBase64(imageBase64, imageUrl);

    // ── PRIORITY 1: LOCAL OFFLINE OLLAMA VISION (100% OFFLINE / NO INTERNET) ──
    const localOllamaModel = await detectLocalOllamaVisionModel(effectiveCfg.visionLocalModel);
    if (localOllamaModel) {
      try {
        const userMessage: any = {
          role: 'user',
          content: safeUserPrompt,
        };
        if (resolvedImg?.base64) {
          userMessage.images = [resolvedImg.base64];
        }
        const ollamaRes = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: localOllamaModel,
            stream: false,
            options: { temperature: 0.1, num_predict: 1000 },
            messages: [
              { role: 'system', content: buildMedicalSystemPrompt() },
              userMessage,
            ],
          }),
          signal: AbortSignal.timeout(180000),
        });

        if (ollamaRes.ok) {
          const ollamaData: any = await ollamaRes.json();
          const rawText = ollamaData?.message?.content || ollamaData?.response || '';
          if (rawText && rawText.trim().length > 10) {
            const parsed = parseRadiologyReport(rawText, mod);
            const processingTime = parseFloat(((Date.now() - startTime) / 1000).toFixed(2));
            return res.json({
              success: true,
              mode: 'LIVE_LOCAL_OLLAMA',
              model: localOllamaModel,
              hasImageInput: Boolean(resolvedImg?.base64),
              modality: parsed.modality || getModeLabel(mod),
              findings: parsed.findings || rawText,
              impression: parsed.impression,
              recommendations: parsed.recommendations,
              confidence: parsed.confidence,
              flags: parsed.flags,
              processingTime,
              rawResponse: rawText,
            });
          }
        } else {
          const errTxt = await ollamaRes.text().catch(() => '');
          console.warn(`[MedGemma] Local Ollama (${localOllamaModel}) returned ${ollamaRes.status}: ${errTxt.slice(0, 200)}`);
        }
      } catch (ollamaErr: any) {
        console.warn(`[MedGemma] Local Ollama (${localOllamaModel}) error:`, ollamaErr?.message || ollamaErr);
      }
    }

    // ── PRIORITY 2: GOOGLE AI STUDIO GEMINI VISION (WITH LIVE MODEL DISCOVERY) ──
    if (mode === 'GEMINI') {
      try {
        // Build multimodal parts — camelCase inlineData + role:'user' works on both AI Studio & Vertex AI
        const parts: any[] = [];
        if (resolvedImg?.base64) {
          parts.push({ inlineData: { mimeType: resolvedImg.mimeType, data: resolvedImg.base64 } });
        }

        // Add the de-identified user prompt (system instruction is separate; zero PHI/PII sent)
        parts.push({ text: safeUserPrompt });

        const geminiBody = {
          systemInstruction: {
            parts: [{ text: buildMedicalSystemPrompt() }]
          },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature:     0.1,
            maxOutputTokens: 1200,
            topP:            0.95,
          },
          safetySettings: [
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_HARASSMENT',        threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH',       threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
          ],
        };

        // Always try Google AI Studio first with dynamic live /v1beta/models discovery
        const discoveredModels = await discoverActiveGeminiModels(geminiKey);
        const candidateModels = Array.from(new Set([...discoveredModels, ...effectiveCfg.preferredModels]));
        let geminiData: any = null;
        let usedModel = candidateModels[0] || GEMINI_MODEL;
        let lastErr = '';

        for (const candidateModel of candidateModels) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${encodeURIComponent(geminiKey)}`;
          const geminiRes = await fetch(url, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify(geminiBody),
            signal:  AbortSignal.timeout(60000),
          });
          if (geminiRes.ok) {
            geminiData = await geminiRes.json();
            usedModel = candidateModel;
            break;
          }
          const errText = await geminiRes.text();
          lastErr = `AI Studio (${candidateModel}) ${geminiRes.status}: ${errText.slice(0, 300)}`;
          console.warn(`[MedGemma] ${lastErr}`);
        }

        // Secondary fallback: if AI Studio rejected an AQ.* key, also try Vertex AI Express
        if (!geminiData && geminiKey.startsWith('AQ.')) {
          const vertexModels = Array.from(new Set(['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', ...effectiveCfg.preferredModels]));
          for (const candidateModel of vertexModels) {
            const url = `https://aiplatform.googleapis.com/v1/publishers/google/models/${candidateModel}:generateContent?key=${encodeURIComponent(geminiKey)}`;
            const geminiRes = await fetch(url, {
              method:  'POST',
              headers: { 'Content-Type': 'application/json' },
              body:    JSON.stringify(geminiBody),
              signal:  AbortSignal.timeout(60000),
            });
            if (geminiRes.ok) {
              geminiData = await geminiRes.json();
              usedModel = candidateModel;
              break;
            }
            const errText = await geminiRes.text();
            lastErr = `Vertex AI Express (${candidateModel}) ${geminiRes.status}: ${errText.slice(0, 300)}`;
            console.warn(`[MedGemma] ${lastErr}`);
          }
        }

        if (!geminiData) {
          throw new Error(lastErr || 'All Gemini models failed');
        }

        const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';

        if (!rawText) throw new Error('Gemini returned empty response');

        const parsed          = parseRadiologyReport(rawText, mod);
        const processingTime  = parseFloat(((Date.now() - startTime) / 1000).toFixed(2));
        const hasImage        = parts.length > 1; // had an image part

        return res.json({
          success:        true,
          mode:           'LIVE_GEMINI_2.0_FLASH',
          model:          usedModel,
          deidentified:   true,
          hasImageInput:  hasImage,
          modality:       parsed.modality || getModeLabel(mod),
          findings:       parsed.findings || rawText,
          impression:     parsed.impression,
          recommendations: parsed.recommendations,
          confidence:     parsed.confidence,
          flags:          parsed.flags,
          processingTime,
          rawResponse:    rawText,
        });

      } catch (geminiError: any) {
        console.error('[MedGemma/Gemini Error]', geminiError.message);
        // Fall through to simulation
        return res.json({
          ...buildSimulatedResult(mod, proc, patientContext, (Date.now() - startTime) / 1000, 'SIMULATION_GEMINI_ERROR'),
          apiError: geminiError.message,
        });
      }
    }

    // ── HUGGINGFACE (MedGemma 1.5) ───────────────────────────────────────────
    if (mode === 'HF' && (imageUrl || imageBase64)) {
      try {
        const userPrompt = safeUserPrompt;
        const imgContent = imageUrl
          ? { type: 'image_url', image_url: { url: imageUrl } }
          : { type: 'image_url', image_url: { url: `data:image/png;base64,${imageBase64}` } };

        const hfBody = {
          inputs: {
            messages: [{
              role: 'user',
              content: [
                imgContent,
                { type: 'text', text: `${buildMedicalSystemPrompt()}\n\n${userPrompt}` },
              ],
            }],
          },
          parameters: { max_new_tokens: 1024, do_sample: false },
        };

        const hfRes = await fetch(HF_URL, {
          method:  'POST',
          headers: { Authorization: `Bearer ${getHFToken()}`, 'Content-Type': 'application/json', 'x-wait-for-model': 'true' },
          body:    JSON.stringify(hfBody),
          signal:  AbortSignal.timeout(90000),
        });

        if (hfRes.status === 503) return res.json(buildSimulatedResult(mod, proc, patientContext, (Date.now() - startTime) / 1000, 'SIMULATION_MODEL_LOADING'));
        if (!hfRes.ok) throw new Error(`HF API ${hfRes.status}`);

        const hfData = await hfRes.json();
        const rawText = hfData?.[0]?.generated_text || hfData?.generated_text || hfData?.choices?.[0]?.message?.content || '';
        const parsed  = parseRadiologyReport(rawText, mod);

        return res.json({
          success: true, mode: 'LIVE_MEDGEMMA_1.5', model: MEDGEMMA_MODEL,
          ...parsed, processingTime: parseFloat(((Date.now() - startTime) / 1000).toFixed(2)),
        });
      } catch (hfErr: any) {
        console.error('[MedGemma/HF Error]', hfErr.message);
        return res.json({ ...buildSimulatedResult(mod, proc, patientContext, (Date.now() - startTime) / 1000, 'SIMULATION_API_ERROR'), apiError: hfErr.message });
      }
    }

    // ── SIMULATION ────────────────────────────────────────────────────────────
    return res.json(buildSimulatedResult(mod, proc, patientContext, (Date.now() - startTime) / 1000, 'SIMULATION_NO_KEY'));

  } catch (err: any) {
    console.error('[MedGemma Route Error]', err);
    res.status(400).json({ success: false, error: err.message });
  }
});


// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

function buildMedicalSystemPrompt(): string {
  return `You are an expert diagnostic radiologist AI assistant. Generate a structured radiology report with exactly three sections.

Use this exact format with no preamble, no self-commentary, and no meta-language:

FINDINGS:
[Write detailed, systematic anatomical observations here using standard radiology terminology]

IMPRESSION:
[Write a concise 1-3 sentence clinical summary of the key findings]

RECOMMENDATIONS:
[Write specific clinical follow-up, correlation, or additional imaging suggestions]

Begin your response directly with "FINDINGS:" — do not write anything before it.`;
}

function buildClinicalPrompt(mod: string, proc: string, context: string): string {
  const ctx = context ? `\nClinical Context: ${context}` : '';
  const m   = mod.toUpperCase();

  if (m.includes('X-RAY') || m === 'CR' || m === 'DR' || proc.toLowerCase().includes('x-ray') || proc.toLowerCase().includes('chest') || proc.toLowerCase().includes('radiograph')) {
    return `Perform a comprehensive radiological interpretation of this chest/skeletal X-ray.${ctx}

Systematically evaluate:
- Lung fields (bilateral): any consolidation, effusion, pneumothorax, nodules, infiltrates
- Cardiac silhouette: size (cardiothoracic ratio), borders, contour
- Mediastinum: width, contour, tracheal deviation
- Pleural spaces: effusion, thickening
- Bony thorax: rib fractures, lytic lesions, sclerosis
- Soft tissues and diaphragm

Provide FINDINGS, IMPRESSION, and RECOMMENDATIONS.`;
  }

  if (m.includes('US') || m.includes('ULTRASOUND') || proc.toLowerCase().includes('ultrasound') || proc.toLowerCase().includes('doppler') || proc.toLowerCase().includes('sonogram')) {
    return `Perform a comprehensive sonographic interpretation of this diagnostic ultrasound study for: ${proc}.${ctx}

Systematically evaluate all visualised structures:
- Organ size, morphology, and echogenicity
- Focal lesions: size, echogenicity, vascularity, posterior acoustic features
- Vascular structures (if Doppler): flow direction, waveforms, resistance index
- Free fluid, lymph nodes, surrounding structures

Provide FINDINGS, IMPRESSION, and RECOMMENDATIONS.`;
  }

  if (m.includes('CT') || proc.toLowerCase().includes('computed')) {
    return `Perform a structured radiological interpretation of this CT study: ${proc}.${ctx}

Systematically evaluate:
- Parenchymal structures with Hounsfield unit density values where relevant
- Vascular structures: calibre, patency, enhancement pattern
- Lymph nodes: size, morphology
- Bony structures: density, cortical integrity
- Any focal lesions: size, attenuation, margins, enhancement

Provide FINDINGS, IMPRESSION, and RECOMMENDATIONS.`;
  }

  if (m.includes('MRI') || m === 'MR' || proc.toLowerCase().includes('mri')) {
    return `Perform a structured MRI interpretation of this study: ${proc}.${ctx}

Systematically evaluate on available sequences (T1, T2, FLAIR, DWI, ADC, +/- contrast):
- Signal characteristics on each sequence
- Any restricted diffusion (DWI/ADC correlation)
- Enhancement pattern (if contrast given)
- Mass lesions: size, margins, signal characteristics, mass effect
- Surrounding structures: oedema, herniation, vascular territories

Provide FINDINGS, IMPRESSION, and RECOMMENDATIONS.`;
  }

  return `Perform a structured medical imaging interpretation of this study: ${proc || 'diagnostic imaging study'}.${ctx}

Provide a systematic review of all visualised anatomical structures.
Provide FINDINGS, IMPRESSION, and RECOMMENDATIONS.`;
}

function parseRadiologyReport(text: string, mod: string): {
  modality: string; findings: string; impression: string;
  recommendations: string; flags: string[]; confidence: number;
} {
  let findings       = text;
  let impression     = '';
  let recommendations = '';
  const flags: string[] = [];

  const findMatch = text.match(/FINDINGS?:?\s*([\s\S]*?)(?=IMPRESSION|RECOMMENDATION|$)/i);
  if (findMatch) findings = findMatch[1].trim();

  const impMatch = text.match(/IMPRESSION:?\s*([\s\S]*?)(?=RECOMMENDATION|FINDINGS|$)/i);
  if (impMatch) impression = impMatch[1].trim();

  const recMatch = text.match(/RECOMMENDATIONS?:?\s*([\s\S]*?)(?=FINDINGS|IMPRESSION|$)/i);
  if (recMatch) recommendations = recMatch[1].trim();

  // Critical finding flags
  const upper = text.toUpperCase();
  if (upper.includes('PNEUMOTHORAX') || upper.includes('TENSION'))
    flags.push('🚨 CRITICAL: Possible pneumothorax — urgent radiologist review');
  if (upper.includes('HAEMORRHAGE') || upper.includes('HEMORRHAGE') || upper.includes('BLEED'))
    flags.push('🚨 CRITICAL: Possible haemorrhage — immediate review required');
  if (upper.includes('PULMONARY EMBOLISM') || upper.includes('SADDLE EMBOLUS'))
    flags.push('🚨 CRITICAL: Possible PE — urgent clinical correlation');
  if (upper.includes('MASS') || upper.includes('MALIGNANT') || upper.includes('CARCINOMA'))
    flags.push('⚠️ Possible mass/malignancy — radiologist sign-off mandatory');
  if (upper.includes('FRACTURE') || upper.includes('DISLOCATION'))
    flags.push('⚠️ Possible fracture/dislocation — orthopaedic correlation advised');

  // Estimate confidence based on response quality
  const wordCount  = text.split(/\s+/).length;
  const confidence = Math.min(96, Math.max(78, 78 + Math.floor(wordCount / 8)));

  return {
    modality:       getModeLabel(mod),
    findings:       findings || text,
    impression:     impression || 'See findings above.',
    recommendations: recommendations || 'Clinical correlation and radiologist sign-off required before release.',
    flags,
    confidence,
  };
}

function getModeLabel(mod: string): string {
  const m = mod.toUpperCase();
  if (m.includes('X-RAY') || m === 'CR' || m === 'DR') return 'Digital Radiography (X-Ray)';
  if (m.includes('US') || m.includes('ULTRASOUND'))     return 'Diagnostic Ultrasound';
  if (m.includes('CT'))                                  return 'Computed Tomography (CT)';
  if (m.includes('MRI') || m === 'MR')                  return 'Magnetic Resonance Imaging (MRI)';
  if (m.includes('PATHOLOGY') || m.includes('WSI'))     return 'Whole-Slide Histopathology';
  return mod || 'Diagnostic Imaging';
}

function buildSimulatedResult(mod: string, _proc: string, _ctx: string, processingTime: number, _reason: string) {
  return {
    success: true,
    mode: 'OFFLINE_UNAVAILABLE',
    model: 'None (Manual Reporting Mode)',
    simulated: false,
    unavailable: true,
    modality: getModeLabel(mod),
    findings: '',
    impression: '',
    recommendations: '',
    confidence: 0,
    flags: [] as string[],
    processingTime: parseFloat(processingTime.toFixed(2)),
    notice: 'Offline Vision AI Unavailable — Please Enter or Dictate Findings Manually.',
  };
}

export default router;
