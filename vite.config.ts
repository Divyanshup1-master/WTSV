import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

interface PersonalConfig {
  vault_dir?: string;
  index_dir?: string;
  media_dir?: string;
}

function readPersonalConfig(): PersonalConfig {
  const cfgPath = path.resolve(__dirname, 'personal_data/config.json');
  try {
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as PersonalConfig;
    }
  } catch {
    // Graceful vanilla fallback if personal_data/ is removed for public repo upload
  }
  return {};
}

const MIME_BY_EXT: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.3gp': 'video/3gpp',
  '.mov': 'video/quicktime',
  '.opus': 'audio/ogg; codecs=opus',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.pdf': 'application/pdf',
};

function serveRangeFile(req: { headers?: Record<string, string | string[] | undefined> }, res: any, fullPath: string) {
  const stat = fs.statSync(fullPath);
  const total = stat.size;
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
  const rangeHeader = typeof req.headers?.range === 'string' ? req.headers.range : undefined;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mime);

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [rawStart, rawEnd] = rangeHeader.replace('bytes=', '').split('-');
    const start = rawStart ? parseInt(rawStart, 10) : 0;
    const end = rawEnd ? Math.min(total - 1, parseInt(rawEnd, 10)) : total - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(fullPath, { start, end }).pipe(res);
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', String(total));
  fs.createReadStream(fullPath).pipe(res);
}

/**
 * Local-only middleware reading external paths from `personal_data/config.json`.
 * If `personal_data/` is deleted (for public GitHub), safely acts as a no-op.
 */
function localVaultMiddleware(): Plugin {
  const cfg = readPersonalConfig();
  const indexDir = process.env.WA_INDEX_DIR || cfg.index_dir || (cfg.vault_dir ? path.join(cfg.vault_dir, 'pwa_index') : '');
  const vaultRoot = process.env.WA_VAULT_DIR || cfg.vault_dir || '';
  const mediaRoot = process.env.WA_MEDIA_DIR || cfg.media_dir || (cfg.vault_dir ? path.join(cfg.vault_dir, 'Media') : '');

  const mountDir = (middlewares: { use: Function }, route: string, rootDir: string, useRanges: boolean) => {
    if (!rootDir) return;
    const baseResolved = path.resolve(rootDir);
    middlewares.use(route, (req: any, res: any, next: () => void) => {
      const rawUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      const reqPath = rawUrl.replace(/^\/+/, '');
      if (!reqPath || reqPath.includes('..')) {
        next();
        return;
      }
      let fullPath = path.resolve(baseResolved, reqPath);
      if (!fullPath.startsWith(baseResolved)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(fullPath) && route === '/local-media' && mediaRoot && reqPath.startsWith('Media/')) {
        const alt = path.resolve(mediaRoot, reqPath.slice('Media/'.length));
        if (alt.startsWith(path.resolve(mediaRoot)) && fs.existsSync(alt)) {
          fullPath = alt;
        }
      }
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        next();
        return;
      }
      if (useRanges) {
        serveRangeFile(req, res, fullPath);
      } else {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        fs.createReadStream(fullPath).pipe(res);
      }
    });
  };

  const attach = (middlewares: { use: Function }) => {
    mountDir(middlewares, '/local-index', indexDir, false);
    mountDir(middlewares, '/local-media', vaultRoot, true);
    if (vaultRoot) {
      mountDir(middlewares, '/local-extras', path.join(vaultRoot, '_extras'), true);

      const isLocalReq = (req: any) => {
        const host = String(req.headers?.host || '').toLowerCase();
        return host.startsWith('localhost') || host.startsWith('127.0.0.1');
      };

      const findSiblingPython = () => {
        const builderDir = path.resolve(__dirname, '..', 'vault_builder');
        const pyCandidates = [
          path.resolve(__dirname, '..', 'vault_builder', '.venv', 'Scripts', 'python.exe'),
          path.resolve(__dirname, '..', 'vault_builder', '.venv', 'bin', 'python'),
        ];
        const pyExe = pyCandidates.find((p) => fs.existsSync(p));
        return { builderDir, pyExe };
      };

      const atomicWriteJson = (filePath: string, data: unknown) => {
        const tmpPath = `${filePath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
        fs.renameSync(tmpPath, filePath);
      };

      // Permanent 2-file viewer state inside <vault_dir>/_extras/viewer_state/
      middlewares.use('/local-viewer-state', (req: any, res: any, next: () => void) => {
        if (!isLocalReq(req)) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Local PC only' }));
          return;
        }
        const stateDir = path.join(vaultRoot, '_extras', 'viewer_state');
        const defaultsPath = path.join(stateDir, 'default_snapshot.json');
        const manualPath = path.join(stateDir, 'manual_overrides.json');

        if (req.method === 'GET') {
          try {
            fs.mkdirSync(stateDir, { recursive: true });
            const defaults = fs.existsSync(defaultsPath)
              ? JSON.parse(fs.readFileSync(defaultsPath, 'utf-8'))
              : null;
            const manual = fs.existsSync(manualPath)
              ? JSON.parse(fs.readFileSync(manualPath, 'utf-8'))
              : null;
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify({ ok: true, available: true, dir: stateDir, defaults, manual }));
          } catch (err) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
          return;
        }

        if (req.method === 'POST') {
          let bodyRaw = '';
          let tooBig = false;
          req.on('data', (chunk: Buffer) => {
            bodyRaw += chunk.toString('utf-8');
            if (bodyRaw.length > 4 * 1024 * 1024) {
              tooBig = true;
              req.destroy();
            }
          });
          req.on('end', () => {
            if (tooBig) {
              res.statusCode = 413;
              res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
              return;
            }
            try {
              fs.mkdirSync(stateDir, { recursive: true });
              const payload = JSON.parse(bodyRaw || '{}') as {
                defaults?: Record<string, unknown>;
                manual?: Record<string, unknown>;
              };
              const savedAt = new Date().toISOString();

              if (payload.defaults && typeof payload.defaults === 'object') {
                let shouldWriteDefaults = !fs.existsSync(defaultsPath);
                if (!shouldWriteDefaults) {
                  try {
                    const prev = JSON.parse(fs.readFileSync(defaultsPath, 'utf-8')) as {
                      vaultGeneratedAt?: string;
                    };
                    if (
                      payload.defaults.vaultGeneratedAt &&
                      prev.vaultGeneratedAt !== payload.defaults.vaultGeneratedAt
                    ) {
                      shouldWriteDefaults = true;
                    }
                  } catch {
                    shouldWriteDefaults = true;
                  }
                }
                if (shouldWriteDefaults) {
                  atomicWriteJson(defaultsPath, payload.defaults);
                }
              }

              if (payload.manual && typeof payload.manual === 'object') {
                atomicWriteJson(manualPath, { ...payload.manual, updatedAt: savedAt });
              }

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ ok: true, savedAt, dir: stateDir }));
            } catch (err) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
          return;
        }

        next();
      });

      // Streaming official WhatsApp Chat ZIP export (TXT + Media) using Python ZIP_STORED
      middlewares.use('/local-export-zip', (req: any, res: any, next: () => void) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        if (!isLocalReq(req)) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Local PC only' }));
          return;
        }
        let bodyRaw = '';
        let tooBig = false;
        req.on('data', (chunk: Buffer) => {
          bodyRaw += chunk.toString('utf-8');
          if (bodyRaw.length > 32 * 1024 * 1024) {
            tooBig = true;
            req.destroy();
          }
        });
        req.on('end', () => {
          if (tooBig) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: 'Export manifest too large' }));
            return;
          }
          try {
            const payload = JSON.parse(bodyRaw || '{}') as {
              chatName?: string;
              txtFilename?: string;
              txtContent?: string;
              files?: { relPath: string; zipName: string }[];
              saveCopyInVault?: boolean;
            };
            const { builderDir, pyExe } = findSiblingPython();
            if (!pyExe || !fs.existsSync(builderDir)) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  error: 'Sibling vault_builder/.venv Python not found. Run Start_Web_UI.bat once first.',
                }),
              );
              return;
            }

            const baseVault = path.resolve(vaultRoot);
            const baseMedia = mediaRoot ? path.resolve(mediaRoot) : '';
            const validatedFiles: { src: string; zipName: string }[] = [];
            for (const f of payload.files ?? []) {
              const cleanRel = String(f.relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
              const zipName = path.basename(String(f.zipName || cleanRel)).replace(/[<>:"/\\|?*]/g, '_');
              if (!cleanRel || cleanRel.includes('..') || !zipName) continue;
              let candidate = path.resolve(baseVault, cleanRel);
              if (!candidate.startsWith(baseVault)) continue;
              if (!fs.existsSync(candidate) && baseMedia && cleanRel.startsWith('Media/')) {
                const alt = path.resolve(baseMedia, cleanRel.slice('Media/'.length));
                if (alt.startsWith(baseMedia) && fs.existsSync(alt)) candidate = alt;
              }
              if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
                validatedFiles.push({ src: candidate, zipName });
              }
            }

            const exportsDir = path.join(baseVault, '_extras', 'exports');
            fs.mkdirSync(exportsDir, { recursive: true });
            const safeSlug =
              String(payload.chatName || 'chat')
                .replace(/[^a-zA-Z0-9_-]+/g, '_')
                .replace(/^_+|_+$/g, '')
                .slice(0, 48) || 'chat';
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const zipFileName = `WhatsApp_Chat_with_${safeSlug}_${stamp.slice(0, 10)}.zip`;
            const outZipPath = path.join(exportsDir, `${safeSlug}_${stamp}.zip`);
            const jobJsonPath = path.join(exportsDir, `export_job_${stamp}.json`);
            const txtName = path.basename(String(payload.txtFilename || `WhatsApp Chat with ${safeSlug}.txt`));

            fs.writeFileSync(
              jobJsonPath,
              JSON.stringify({
                txtFilename: txtName,
                txtContent: String(payload.txtContent || ''),
                files: validatedFiles,
                outZip: outZipPath,
              }),
              'utf-8',
            );

            const pyScript = [
              'import json, sys, zipfile',
              'with open(sys.argv[1], "r", encoding="utf-8") as fh:',
              '    job = json.load(fh)',
              'with zipfile.ZipFile(job["outZip"], "w", compression=zipfile.ZIP_STORED, allowZip64=True) as zf:',
              '    zf.writestr(job["txtFilename"], job["txtContent"].encode("utf-8"))',
              '    for item in job["files"]:',
              '        zf.write(item["src"], arcname=item["zipName"])',
            ].join('\n');

            const child = spawn(pyExe, ['-c', pyScript, jobJsonPath], {
              cwd: builderDir,
              stdio: ['ignore', 'pipe', 'pipe'],
            });
            let stderr = '';
            child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf-8')));
            child.on('close', (code) => {
              try {
                if (fs.existsSync(jobJsonPath)) fs.unlinkSync(jobJsonPath);
              } catch {
                // ignore
              }
              if (code !== 0 || !fs.existsSync(outZipPath)) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: stderr.slice(-1000) || `ZIP builder exit ${code}` }));
                return;
              }
              const stat = fs.statSync(outZipPath);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/zip');
              res.setHeader('Content-Length', String(stat.size));
              res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);
              res.setHeader('X-Export-Files-Packed', String(validatedFiles.length));
              const stream = fs.createReadStream(outZipPath);
              stream.on('close', () => {
                if (!payload.saveCopyInVault) {
                  try {
                    if (fs.existsSync(outZipPath)) fs.unlinkSync(outZipPath);
                  } catch {
                    // ignore
                  }
                }
              });
              stream.pipe(res);
            });
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: String(err) }));
          }
        });
      });

      middlewares.use('/local-import-zip', (req: any, res: any, next: () => void) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        if (!isLocalReq(req)) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Local PC only' }));
          return;
        }
        let bodyRaw = '';
        req.on('data', (chunk: Buffer) => {
          bodyRaw += chunk.toString('utf-8');
          if (bodyRaw.length > 65536) req.destroy();
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(bodyRaw || '{}') as {
              path?: string;
              chat?: string;
              me?: string;
              myPhone?: string;
              rebuildIndex?: boolean;
            };
            const zpath = String(payload.path || '').trim().replace(/^"|"$/g, '');
            const chat = String(payload.chat || '').trim();
            const me = String(payload.me || 'You').trim() || 'You';
            const myPhone = String(payload.myPhone || '').trim();
            if (!zpath) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Path to .zip or _chat.txt is required.' }));
              return;
            }
            const { builderDir, pyExe } = findSiblingPython();
            if (!pyExe || !fs.existsSync(builderDir)) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  error: 'Sibling WTSB builder .venv not found. Run vault_builder/Start_Web_UI.bat once first.',
                }),
              );
              return;
            }
            const args = ['-u', '-m', 'vault_builder', 'import-zip', zpath, '--me', me];
            if (chat) args.push('--chat', chat);
            if (myPhone) args.push('--my-phone', myPhone);
            if (payload.rebuildIndex !== false) args.push('--rebuild-index');
            const child = spawn(pyExe, args, { cwd: builderDir, stdio: ['ignore', 'pipe', 'pipe'] });
            let out = '';
            child.stdout.on('data', (c: Buffer) => (out += c.toString('utf-8')));
            child.stderr.on('data', (c: Buffer) => (out += c.toString('utf-8')));
            child.on('close', (code) => {
              res.statusCode = code === 0 ? 200 : 500;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ ok: code === 0, exitCode: code, output: out.slice(-4000) }));
            });
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: String(err) }));
          }
        });
      });
    }
  };

  return {
    name: 'local-whatsapp-vault-dev',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || './',
  plugins: [react(), tailwindcss(), localVaultMiddleware()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'dexie', '@tanstack/react-virtual'],
          icons: ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5174,
    host: true,
  },
});
