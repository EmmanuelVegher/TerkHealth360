import { api } from '../services/api';

/**
 * Convert an Audio Blob (WebM, Ogg, WAV) into 16 kHz Mono Float32Array PCM Base64.
 * Runs 100% client-side via Web Audio API. Zero external dependencies.
 */
export async function audioBlobTo16kPcmBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const sourceData = audioBuffer.getChannelData(0);
    const targetSampleRate = 16000;
    const ratio = audioBuffer.sampleRate / targetSampleRate;
    const newLength = Math.round(sourceData.length / ratio);
    const pcm16k = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const idx = Math.min(Math.floor(i * ratio), sourceData.length - 1);
      pcm16k[i] = sourceData[idx];
    }
    const bytes = new Uint8Array(pcm16k.buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as any);
    }
    return btoa(binary);
  } finally {
    try { await audioCtx.close(); } catch {}
  }
}

/**
 * Send recorded audio to backend offline Whisper speech-to-text.
 * Requires zero internet. Returns transcribed text.
 */
export async function transcribeAudioOffline(blob: Blob): Promise<string> {
  if (blob.size < 500) return '';
  const pcmBase64 = await audioBlobTo16kPcmBase64(blob);
  const res = await api.post('/openmed/transcribe-voice', { pcmBase64 });
  if (res.data?.success && res.data.data?.text) {
    return res.data.data.text.trim().replace(/^(\.|\,|\s)+/, '');
  }
  return '';
}

export interface OfflineVoiceSession {
  stop: () => Promise<string>;
  cancel: () => void;
}

/**
 * Universal Offline-First Voice Dictation Session
 *
 * Records audio directly via MediaRecorder (100% offline).
 * Concurrently streams Web Speech API if online for live preview text.
 * When stopped, if Web Speech gave text, returns it; otherwise falls back
 * automatically to local Whisper neural transcription.
 */
export async function startOfflineVoiceSession(options?: {
  onInterimText?: (text: string) => void;
  onFinalText?: (text: string) => void;
  onAudioRecorded?: (blob: Blob) => void;
  onError?: (err: any) => void;
  lang?: string;
}): Promise<OfflineVoiceSession> {
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  const audioChunks: Blob[] = [];
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  // Attempt microphone capture for offline Whisper transcription
  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let mimeType = '';
      if (typeof MediaRecorder !== 'undefined') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) mimeType = 'audio/webm;codecs=opus';
        else if (MediaRecorder.isTypeSupported('audio/webm')) mimeType = 'audio/webm';
        else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) mimeType = 'audio/ogg;codecs=opus';
      }
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };
      recorder.start(250);
    } catch (micErr: any) {
      if (!SpeechRecognition) {
        const msg =
          micErr?.name === 'NotAllowedError'
            ? 'Microphone permission was denied. Click the lock/mic icon in your browser address bar and select Allow.'
            : 'No working microphone found. Please connect a microphone or headset and try again.';
        throw new Error(msg);
      }
    }
  } else if (!SpeechRecognition) {
    throw new Error(
      'Voice dictation requires Chrome/Edge on localhost or HTTPS (browser blocks microphone access on insecure HTTP IP addresses).'
    );
  }

  let capturedSpeechText = '';
  let interimSpeechText = '';
  let recognition: any = null;
  let isStopped = false;

  if (SpeechRecognition) {
    try {
      recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      try { recognition.lang = options?.lang || 'en-NG'; } catch {
        try { recognition.lang = 'en-US'; } catch {}
      }

      recognition.onresult = (e: any) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) {
            capturedSpeechText += t + ' ';
          } else {
            interim += t;
          }
        }
        interimSpeechText = interim;
        const live = (capturedSpeechText + interim).trim();
        options?.onInterimText?.(live);
      };

      // Chrome stops SpeechRecognition after ~60s or short pauses — auto-restart seamlessly until user taps Stop
      recognition.onend = () => {
        if (!isStopped && recognition) {
          try { recognition.start(); } catch {}
        }
      };

      recognition.onerror = (e: any) => {
        // If network error, don't crash! Offline Whisper handles it.
        if (e.error === 'network') {
          console.info('[OpenMed Dictation] Browser STT is offline. Recording audio for local Whisper transcription.');
          return;
        }
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          options?.onError?.('Microphone permission denied. Click Allow at the top of your browser.');
          return;
        }
        if (e.error !== 'no-speech' && e.error !== 'audio-capture' && e.error !== 'aborted') {
          console.warn('[OpenMed Dictation] SpeechRecognition notice:', e.error);
        }
      };

      recognition.start();
    } catch (recErr) {
      console.warn('[OpenMed Dictation] Browser SpeechRecognition init skipped:', recErr);
    }
  }

  const cleanup = () => {
    if (isStopped) return;
    isStopped = true;
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
    }
    if (stream) {
      try { stream.getTracks().forEach(t => t.stop()); } catch {}
    }
  };

  const cancel = () => {
    cleanup();
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch {}
    }
  };

  const stop = async (): Promise<string> => {
    cleanup();

    let recordedBlob: Blob | null = null;
    if (recorder && recorder.state !== 'inactive') {
      recordedBlob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(audioChunks, { type: audioChunks[0]?.type || 'audio/webm' }));
        };
        try {
          recorder.stop();
        } catch {
          resolve(new Blob(audioChunks, { type: 'audio/webm' }));
        }
      });
    } else if (audioChunks.length > 0) {
      recordedBlob = new Blob(audioChunks, { type: audioChunks[0]?.type || 'audio/webm' });
    }

    if (recordedBlob && recordedBlob.size > 300) {
      try { options?.onAudioRecorded?.(recordedBlob); } catch {}
    }

    const onlineText = (capturedSpeechText + ' ' + interimSpeechText).trim();
    if (onlineText && onlineText.length >= 3) {
      options?.onFinalText?.(onlineText);
      return onlineText;
    }

    // Offline fallback to Whisper
    if (recordedBlob && recordedBlob.size > 800) {
      try {
        const whisperText = await transcribeAudioOffline(recordedBlob);
        if (whisperText) {
          options?.onFinalText?.(whisperText);
          return whisperText;
        }
      } catch (err) {
        console.warn('[OpenMed Dictation] Whisper offline transcription failed:', err);
      }
    }

    return onlineText;
  };

  return { stop, cancel };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

let activeAudioEl: HTMLAudioElement | null = null;

export function stopHandoverAudioPlayback() {
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {}
    activeAudioEl = null;
  }
  try { window.speechSynthesis?.cancel(); } catch {}
}

/**
 * Plays an outgoing handover note using:
 *  1. The outgoing staff's ACTUAL recorded voice clip (if recorded during dictation)
 *  2. Voicebox AI Nigerian voice profile (if Voicebox sidecar is running)
 *  3. Browser Nigerian English (en-NG / Ezinne / Abeo) or Commonwealth English fallback (never prefers US voice)
 */
export async function playNigerianHandoverVoice(params: {
  audioUrl?: string | null;
  text: string;
  onEnd?: () => void;
}): Promise<'RECORDED' | 'VOICEBOX' | 'NIGERIAN_TTS'> {
  stopHandoverAudioPlayback();

  // 1. Play the outgoing colleague's actual recorded Nigerian voice clip
  if (params.audioUrl) {
    try {
      const baseOrigin = (api.defaults.baseURL || '').replace(/\/api\/?$/, '');
      const resolvedUrl = params.audioUrl.startsWith('http') || params.audioUrl.startsWith('data:')
        ? params.audioUrl
        : `${baseOrigin}${params.audioUrl}`;
      const audio = new Audio(resolvedUrl);
      activeAudioEl = audio;
      audio.onended = () => {
        activeAudioEl = null;
        params.onEnd?.();
      };
      audio.onerror = () => {
        activeAudioEl = null;
        params.onEnd?.();
      };
      await audio.play();
      return 'RECORDED';
    } catch {
      activeAudioEl = null;
    }
  }

  // 2. Try Voicebox AI Nigerian voice synthesis if sidecar is online
  try {
    const vbRes = await api.post('/voicebox/speak', {
      text: params.text.slice(0, 900),
      language: 'en-NG',
    });
    const audioB64 = vbRes.data?.data?.audioBase64 || vbRes.data?.audioBase64;
    const mime = vbRes.data?.data?.mimeType || 'audio/wav';
    if (audioB64) {
      const audio = new Audio(`data:${mime};base64,${audioB64}`);
      activeAudioEl = audio;
      audio.onended = () => {
        activeAudioEl = null;
        params.onEnd?.();
      };
      audio.onerror = () => {
        activeAudioEl = null;
        params.onEnd?.();
      };
      await audio.play();
      return 'VOICEBOX';
    }
  } catch {
    // Voicebox sidecar offline — continue to Nigerian browser voice selection
  }

  // 3. Browser SpeechSynthesis strictly prioritizing Nigerian English (en-NG) voices
  const synth = window.speechSynthesis;
  if (synth) {
    let voices = synth.getVoices();
    if (!voices || voices.length === 0) {
      await new Promise<void>((r) => setTimeout(r, 120));
      voices = synth.getVoices();
    }
    const pick =
      voices.find(v => /en[-_]ng/i.test(v.lang) || /nigeria|ezinne|abeo/i.test(v.name)) ||
      voices.find(v => /en[-_]ke|en[-_]gh|en[-_]za|africa/i.test(v.lang + ' ' + v.name)) ||
      voices.find(v => /en[-_]gb/i.test(v.lang)) ||
      voices.find(v => /^en/i.test(v.lang));

    const utter = new SpeechSynthesisUtterance(params.text);
    if (pick) {
      utter.voice = pick;
      utter.lang = pick.lang;
    } else {
      utter.lang = 'en-NG';
    }
    utter.rate = 0.94;
    utter.onend = () => params.onEnd?.();
    utter.onerror = () => params.onEnd?.();
    synth.speak(utter);
  } else {
    params.onEnd?.();
  }
  return 'NIGERIAN_TTS';
}
