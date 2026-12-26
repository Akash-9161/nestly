import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNestlyApp } from './app.ts';
import { NestlyDatabase } from './db.ts';

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(__dirname, '..');
  loadEnvFile(path.join(rootDir, '.env'));

  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  const dbPath = path.resolve(rootDir, process.env.NESTLY_DB_PATH || './data/nestly.sqlite');
  const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
  const tursoAuthToken = process.env.TURSO_AUTH_TOKEN?.trim();
  const distDir = path.join(rootDir, 'dist');

  const db = await NestlyDatabase.create({ dbPath, tursoUrl, tursoAuthToken });
  await db.ensureDemoSeeded();

  const { server, scheduler } = createNestlyApp(db, { staticDir: distDir });
  scheduler.start(15_000);

  server.listen(port, host, () => {
    const aiStatus = process.env.GEMINI_API_KEY?.trim()
      ? 'Gemini API configured'
      : 'Local NLP fallback active (set GEMINI_API_KEY in .env to enable Gemini)';
    const dbStatus =
      db.storageKind === 'turso'
        ? 'Turso cloud SQLite (persistent)'
        : `Local SQLite (${dbPath})`;
    console.log(`[Nestly Server] Listening on http://${host}:${port}`);
    console.log(`[Nestly Server] Database: ${dbStatus}`);
    console.log(`[Nestly Server] AI Engine: ${aiStatus}`);
  });
}

main().catch((err) => {
  console.error('[Nestly Server Fatal]', err);
  process.exit(1);
});
