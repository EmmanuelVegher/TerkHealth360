import { Request, Response, NextFunction } from 'express';

const sseClients = new Set<Response>();
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function registerLiveEventsClient(req: Request, res: Response) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
}

export function broadcastDataChange(domain: string, method: string, path: string) {
  if (sseClients.size === 0) return;

  // Debounce bursts per domain (250ms) so rapid batch writes emit one clean refresh
  const existing = pendingTimers.get(domain);
  if (existing) clearTimeout(existing);

  pendingTimers.set(
    domain,
    setTimeout(() => {
      pendingTimers.delete(domain);
      const payload = `data: ${JSON.stringify({
        type: 'data-updated',
        domain,
        method,
        path,
        ts: Date.now(),
      })}\n\n`;
      for (const client of Array.from(sseClients)) {
        try {
          client.write(payload);
        } catch {
          sseClients.delete(client);
        }
      }
    }, 250)
  );
}

/**
 * Express middleware: automatically broadcasts a lightweight SSE event whenever
 * any mutating API call (POST/PUT/PATCH/DELETE) succeeds with a 2xx status.
 */
export function liveEventsMutationMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const cleanPath = (req.originalUrl || req.path || '').split('?')[0];
        // Skip noisy auth/voice/health pings
        if (/\/(auth\/refresh|voicebox|health|live-events)/.test(cleanPath)) return;
        const segments = cleanPath.replace(/^\/api\//, '').split('/').filter(Boolean);
        const domain = (segments[0] || 'general').toLowerCase();
        broadcastDataChange(domain, method, cleanPath);
      }
    });
  }
  next();
}
