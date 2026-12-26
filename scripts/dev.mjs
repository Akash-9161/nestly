import { spawn } from 'node:child_process';

const procs = [
  spawn(process.execPath, ['--experimental-strip-types', 'server/index.ts'], {
    stdio: 'inherit',
    env: process.env,
  }),
  spawn('npx', ['vite'], {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  }),
];

function shutdown(signal) {
  for (const p of procs) {
    if (!p.killed) p.kill(signal);
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const p of procs) {
  p.on('exit', (code) => {
    if (code && code !== 0) {
      shutdown('SIGTERM');
    }
  });
}
