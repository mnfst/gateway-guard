// Runs the mnfst CLI: the one of the pull request, or the published one.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const { IMAGE } = process.env;

// The gateway's `Key features` workflow puts the pull request's source next to this folder.
const SOURCE = process.env.GATEWAY_SOURCE ?? join(import.meta.dirname, '../../gateway');
const isCandidate = !IMAGE.startsWith('manifestdotbuild/') && existsSync(SOURCE);

async function run(command, args, { input = '', env = process.env } = {}) {
  const child = spawn(command, args, { env });
  child.stdin.end(input);
  const [output, errors] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, 'close'),
  ]);
  if (child.exitCode !== 0) throw new Error((errors || output).trim().slice(-2000));
  return output;
}

/** Returns what starts the CLI with only `home` and `env`. */
async function prepare() {
  if (!isCandidate) {
    const bin = fileURLToPath(import.meta.resolve('mnfst-gateway-cli/bin/mnfst.js'));
    return () => [process.execPath, bin];
  }
  // The host's network, here and below: a new one would disturb Chrome.
  const options = ['--builder', 'default', '--network', 'host', '--quiet'];
  const file = join(import.meta.dirname, 'cli.Dockerfile');
  const image = (await run('docker', ['build', ...options, '--file', file, SOURCE])).trim();
  const user = `${process.getuid()}:${process.getgid()}`;
  return (home, env) => [
    ...['docker', 'run', '--rm', '--interactive', '--network', 'host', '--user', user],
    ...['--volume', `${home}:${home}`],
    ...Object.entries(env).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
    image,
  ];
}

let start;

/** Runs one CLI command with its own empty home, and returns what it printed. */
export async function mnfst(url, home, args, input) {
  start ??= prepare();
  const env = {
    HOME: home,
    XDG_CONFIG_HOME: home,
    MANIFEST_URL: url,
    MANIFEST_TELEMETRY_DISABLED: '1',
  };
  const [command, ...before] = (await start)(home, env);
  try {
    return await run(command, [...before, ...args], {
      input,
      env: { PATH: process.env.PATH, ...env, ...(isCandidate && { HOME: process.env.HOME }) },
    });
  } catch (error) {
    throw new Error(`mnfst ${args.join(' ')} failed`, { cause: error });
  }
}
