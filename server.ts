import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  checkAndInitCloudflare,
} from './server/cloudflareService';
import {
  initBackendStorage,
  getAllKhatmahs,
  getKhatmahById,
  createNewKhatmah,
  reserveKhatmahPart,
  unreserveKhatmahPart,
  completeKhatmahPart,
  uncompleteKhatmahPart,
  clearAllBackendKhatmahs,
} from './server/khatmahBackend';
import { GoogleGenAI } from '@google/genai';

async function startServer() {
  const app = express();
  const portArgIdx = process.argv.indexOf('--port');
  const portFromArgs = portArgIdx !== -1 && process.argv[portArgIdx + 1] ? parseInt(process.argv[portArgIdx + 1], 10) : NaN;
  const PORT = !isNaN(portFromArgs) ? portFromArgs : (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000);

  // Bind port immediately so readiness probes and container health checks succeed in < 5ms
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Quran Server running on port ${PORT} (0.0.0.0)`);
  });

  app.use(cors());
  app.use(express.json());

  // Immediate health endpoint for instant health checking
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Initialize storage in the background
  initBackendStorage().catch(err => {
    console.error('Initial storage init error:', err);
  });

  // ==========================================
  // API Routes (must be declared BEFORE Vite)
  // ==========================================

  // Middleware to disable HTTP caching on all API responses
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.set('Surrogate-Control', 'no-store');
    next();
  });

  app.post('/api/ai/analyze', async (req, res) => {
    try {
      const { word, customPrompt, dataString } = req.body ?? {};
      if (!word && !customPrompt) {
        return res.status(400).json({ error: 'يرجى تحديد الكلمة أو نص التحليل المطلوب.' });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const fullContent = `
الكلمة المراد تحليلها: "${word ?? ''}"

تعليمات التحليل:
${customPrompt ?? ''}

البيانات الإحصائية المستخرجة من القرآن (المثاني):
${dataString ?? ''}
      `;

      const maxAttempts = 3;
      let stream: AsyncIterable<any> | null = null;
      let lastError: any = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          stream = await ai.models.generateContentStream({
            model: 'gemini-4-hydrogen',
            contents: fullContent,
          });
          break;
        } catch (err: any) {
          lastError = err;
          const errMsg = String(err?.message || '');
          const status = Number(err?.status || err?.code || 0);
          const isZeroQuota = errMsg.includes('limit: 0');
          const isRetryable = (status === 429 && !isZeroQuota) || status === 503 || status === 500;
          if (!isRetryable || attempt === maxAttempts) {
            throw err;
          }
          await new Promise(resolve => setTimeout(resolve, 600 * Math.pow(2, attempt - 1)));
        }
      }

      if (!stream) {
        throw lastError || new Error('Failed to start AI stream');
      }

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Transfer-Encoding', 'chunked');

      for await (const chunk of stream) {
        if (chunk.text) {
          res.write(chunk.text);
        }
      }
      res.end();
    } catch (err: any) {
      console.error('AI Error:', err);
      const errMsg = String(err?.message || '');
      const rawStatus = Number(err?.status || err?.code || 0);

      let httpStatus = 500;
      let clientMessage = 'حدث خطأ أثناء الاتصال بالذكاء الاصطناعي.';

      if (rawStatus === 429 || errMsg.includes('RESOURCE_EXHAUSTED')) {
        httpStatus = 429;
        clientMessage = 'خدمة التحليل المباشر مزدحمة مؤقتاً. يرجى المحاولة بعد قليل، أو استخدام زر "مشاركة للذكاء الاصطناعي" لإرسال البرومبت مع النتائج وتحليله مباشرة.';
      } else if (rawStatus === 403 || rawStatus === 400 || errMsg.includes('PERMISSION_DENIED') || errMsg.includes('API_KEY_INVALID')) {
        httpStatus = rawStatus === 403 ? 403 : 400;
        clientMessage = 'تعذر إتمام التحليل المباشر عبر الخادم حالياً. يمكنك استخدام زر "مشاركة للذكاء الاصطناعي" لإرسال البرومبت مع النتائج وتحليله مباشرة.';
      } else if (rawStatus === 404 || errMsg.includes('NOT_FOUND')) {
        httpStatus = 404;
        clientMessage = 'خدمة التحليل المباشر غير متاحة حالياً. يمكنك استخدام زر "مشاركة للذكاء الاصطناعي" لتحليل النتائج مباشرة.';
      }

      if (!res.headersSent) {
        res.status(httpStatus).json({ error: clientMessage });
      } else {
        res.write(`\n\n[${clientMessage}]`);
        res.end();
      }
    }
  });


  // 2. Cloudflare Connection & Auto-Diagnostic Status
  app.get('/api/cloudflare/status', async (req, res) => {
    try {
      const status = await checkAndInitCloudflare(true);
      res.json(status);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Clear all khatmahs endpoint
  app.post('/api/khatmah/admin/clear-all', async (req, res) => {
    try {
      await clearAllBackendKhatmahs();
      res.json({ success: true, message: 'All khatmahs deleted' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // 3. Khatmah CRUD & Interactions (supporting both /api/khatmah and /api/khatmahs)
  const getKhatmahsHandler = async (req: express.Request, res: express.Response) => {
    try {
      const list = await getAllKhatmahs();
      res.json(list);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  };

  app.get('/api/khatmah', getKhatmahsHandler);
  app.get('/api/khatmahs', getKhatmahsHandler);

  const createKhatmahHandler = async (req: express.Request, res: express.Response) => {
    try {
      const { title, dedication, targetDate, createdBy, khatmahType } = req.body;
      const created = await createNewKhatmah({
        title,
        dedication,
        targetDate,
        createdBy,
        khatmahType,
      });
      res.json(created);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  };

  app.post('/api/khatmah', createKhatmahHandler);
  app.post('/api/khatmahs', createKhatmahHandler);

  app.get('/api/khatmah/:id', async (req, res) => {
    try {
      const item = await getKhatmahById(req.params.id);
      if (!item) {
        return res.status(404).json({ error: 'الختمة غير موجودة' });
      }
      res.json(item);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/khatmah/:id/reserve', async (req, res) => {
    try {
      const { partNumber, reservedBy } = req.body;
      if (!partNumber || partNumber < 1 || partNumber > 30) {
        return res.status(400).json({ error: 'رقم الجزء غير صالح' });
      }
      const updated = await reserveKhatmahPart(
        req.params.id,
        Number(partNumber),
        reservedBy || 'فاعل خير'
      );
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/khatmah/:id/unreserve', async (req, res) => {
    try {
      const { partNumber } = req.body;
      if (!partNumber || partNumber < 1 || partNumber > 30) {
        return res.status(400).json({ error: 'رقم الجزء غير صالح' });
      }
      const updated = await unreserveKhatmahPart(
        req.params.id,
        Number(partNumber)
      );
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/khatmah/:id/complete', async (req, res) => {
    try {
      const { partNumber, completedBy } = req.body;
      if (!partNumber || partNumber < 1 || partNumber > 30) {
        return res.status(400).json({ error: 'رقم الجزء غير صالح' });
      }
      const updated = await completeKhatmahPart(
        req.params.id,
        Number(partNumber),
        completedBy
      );
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/khatmah/:id/uncomplete', async (req, res) => {
    try {
      const { partNumber } = req.body;
      if (!partNumber || partNumber < 1 || partNumber > 30) {
        return res.status(400).json({ error: 'رقم الجزء غير صالح' });
      }
      const updated = await uncompleteKhatmahPart(
        req.params.id,
        Number(partNumber)
      );
      res.json(updated);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // Vite Middleware & SPA Static Files
  // ==========================================
  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    vitePromise.catch(err => {
      console.error('Vite initialization error:', err);
    });
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');

    // Serve precompressed .br / .gz files generated by vite-plugin-compression2 with proper cache headers
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
      }

      const safePath = path.posix.normalize(req.path || '/');
      if (safePath.includes('..')) {
        return next();
      }

      const isCriticalUpdateFile = safePath === '/version.json' || safePath === '/service-worker.js';
      if (isCriticalUpdateFile) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return next();
      }

      const relPath = safePath === '/' ? 'index.html' : safePath.replace(/^\/+/, '');
      const fullPath = path.resolve(distPath, relPath);
      if (!fullPath.startsWith(distPath + path.sep) && fullPath !== path.join(distPath, 'index.html')) {
        return next();
      }

      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        return next();
      }

      if (safePath.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (relPath === 'index.html') {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }

      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (acceptEncoding.includes('br') && fs.existsSync(`${fullPath}.br`)) {
        res.type(fullPath);
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Vary', 'Accept-Encoding');
        return res.sendFile(`${fullPath}.br`);
      }
      if (acceptEncoding.includes('gzip') && fs.existsSync(`${fullPath}.gz`)) {
        res.type(fullPath);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        return res.sendFile(`${fullPath}.gz`);
      }

      return next();
    });

    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('version.json') || filePath.endsWith('service-worker.js')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    app.get('*all', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
});
