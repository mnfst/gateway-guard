// Starts gateways with Docker Compose. run.mjs removes them all when the tests are over.
import { execFile, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { openSync, writeSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const docker = async (args, env = {}) => {
  const { stdout } = await execute('docker', args, {
    env: { ...process.env, ...env },
    maxBuffer: 50 * 1024 * 1024,
  });
  return stdout;
};

/** Gets the newest version of a published image. */
export const pull = (image) => docker(['pull', '--quiet', image]);

/** Every container and network of this run starts with this name. */
const runName = () => `guard-${basename(process.env.GUARD_RUN_DIR)}`;

async function freePorts(count) {
  const servers = Array.from({ length: count }, () => createServer().listen(0, '127.0.0.1'));
  await Promise.all(servers.map((server) => once(server, 'listening')));
  const ports = servers.map((server) => String(server.address().port));
  servers.forEach((server) => server.close());
  return ports;
}

/** Boots one gateway. Resolves once it answers. */
export async function boot(name, { image, cloud = false }) {
  const [port, fakesPort] = await freePorts(2);
  const url = `http://localhost:${port}`;
  const files = ['compose.yml', ...(cloud ? ['compose.cloud.yml'] : [])];
  const compose = (args, currentImage) =>
    docker(
      [
        'compose',
        ...['--progress', 'quiet', '--project-name', `${runName()}-${name}`],
        ...files.flatMap((file) => ['--file', join(import.meta.dirname, file)]),
        ...args,
      ],
      {
        IMAGE: currentImage,
        RUN_DIR: process.env.GUARD_RUN_DIR,
        GATEWAY_PORT: port,
        FAKES_PORT: fakesPort,
      },
    );

  /** Runs `newImage` on the same database, as an upgrade does. */
  const switchTo = async (newImage) => {
    await compose(['up', '--detach', '--wait'], newImage).catch(({ stderr }) => {
      throw new Error(`${newImage} does not start as a gateway: ${stderr.trim()}`);
    });
  };

  await switchTo(image);
  return { url, fakesUrl: `http://localhost:${fakesPort}`, switchTo };
}

/** Saves what the gateways printed, errors included, to understand a failure. */
export async function saveLogs(file) {
  const names = await docker([
    'ps',
    '--all',
    '--filter',
    `name=${runName()}-`,
    '--format',
    '{{.Names}}',
  ]);
  const output = openSync(file, 'a');
  for (const name of names.split('\n').filter((name) => name.includes('-app-'))) {
    writeSync(output, `===== ${name}\n`);
    spawnSync('docker', ['logs', name], { stdio: ['ignore', output, output] });
  }
}

/** Removes everything this run started, even what a crashed test left behind. */
export async function removeAll() {
  const list = async (...args) =>
    (await docker([...args, '--quiet', '--filter', `name=${runName()}-`]))
      .split('\n')
      .filter(Boolean);
  const containers = await list('ps', '--all');
  if (containers.length) await docker(['rm', '--force', '--volumes', ...containers]);
  const networks = await list('network', 'ls');
  if (networks.length) await docker(['network', 'rm', ...networks]);
}
