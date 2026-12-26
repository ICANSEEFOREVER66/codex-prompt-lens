import { execFile } from 'node:child_process';
import { Agent, request } from 'node:https';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const official = 'https://api.deepseek.com';
export const releaseStorage = Object.freeze(['https://release-assets.githubusercontent.com', 'https://objects.githubusercontent.com']);
const github = ['https://api.github.com', ...releaseStorage];
const proxyError = code => Object.assign(new Error('Windows proxy unavailable'), { code });

// Windows decides whether this host is proxied. Never pass credentials, prompts,
// arbitrary endpoints or a proxy password to (or from) the helper.
async function systemProxy(origin) {
  // Only constant origins may reach the PowerShell command, never a signed path.
  if (origin !== official && !github.includes(origin)) throw proxyError('LENS_PROXY_CONFIG');
  const shell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const query = [
    "$ErrorActionPreference='Stop'",
    "$target=[Uri]'" + origin + "/'",
    '$proxy=[System.Net.WebRequest]::GetSystemWebProxy()',
    "if($proxy.IsBypassed($target)){[Console]::Write('DIRECT')}else{",
    '$route=$proxy.GetProxy($target)',
    'if($route.UserInfo){exit 1}',
    '[Console]::Write($route.AbsoluteUri)}'
  ].join('\n');
  const { stdout } = await execute(shell, ['-NoProfile', '-NonInteractive', '-Command', query], {
    windowsHide: true, shell: false, timeout: 5000, maxBuffer: 4096, encoding: 'utf8'
  });
  const value = stdout.trim();
  return value === 'DIRECT' ? null : value;
}

function supportsProxy(version) {
  const [major, minor] = version.split('.').map(Number);
  return major > 24 || (major === 24 && minor >= 5) || (major === 22 && minor >= 21);
}

// Use a dedicated HTTPS agent for the CONNECT tunnel. Leave global networking
// alone and never follow a redirect or retry a generation on another route.
function viaProxy(url, { method, headers, signal, body }, agent) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method, headers: { ...headers, 'Accept-Encoding': 'identity' }, signal, agent
    }, res => {
      const status = res.statusCode;
      const metadata = new Headers();
      for (const name of ['content-length','location','x-ratelimit-remaining','retry-after']) {
        if (res.headers[name] != null) metadata.set(name, res.headers[name]);
      }
      resolve({ status, ok: status >= 200 && status < 300, headers:metadata, body: Readable.toWeb(res) });
    });
    req.once('error', reject);
    req.end(body);
  });
}

export function createTransport({
  origin = official, windows = process.platform === 'win32', lookup = () => systemProxy(origin),
  direct = (...args) => globalThis.fetch(...args), tunnel = viaProxy,
  version = process.versions.node
} = {}) {
  let pending, expires = 0, route, agent;
  async function resolveRoute() {
    let next;
    try {
      const raw = await lookup();
      if (raw !== null) {
        const p = new URL(raw);
        if (!['http:', 'https:'].includes(p.protocol) || p.username || p.password ||
            p.pathname !== '/' || p.search || p.hash) throw new Error();
        next = p.href;
      }
    } catch {
      throw proxyError('LENS_PROXY_CONFIG');
    }
    if (next && !supportsProxy(version)) throw proxyError('LENS_PROXY_NODE');
    if (route !== next) {
      route = next;
      agent = next ? new Agent({ keepAlive: true, maxFreeSockets: 2, timeout: 15000,
        proxyEnv: { HTTPS_PROXY: next } }) : undefined;
    }
    expires = Date.now() + 30000;
    return agent;
  }
  return async function transport(url, options) {
    if (!windows || new URL(url).origin !== origin) return direct(url, options);
    options.signal?.throwIfAborted();
    if (Date.now() >= expires && !pending) {
      pending = resolveRoute().finally(() => { pending = undefined; });
    }
    const selected = pending ? await pending : agent;
    options.signal?.throwIfAborted();
    if (!selected) return direct(url, options);
    try {
      return await tunnel(url, options, selected);
    } catch (error) {
      expires = 0;
      throw error;
    }
  };
}

export const providerFetch = createTransport();

// Cache Windows routing independently per origin. Never share a provider
// connection with updates or send a signed asset path to proxy discovery.
export function createUpdateTransport(options = {}) {
  const routes = new Map(github.map(origin => [origin, createTransport({
    ...options, origin, lookup: () => (options.lookup ?? systemProxy)(origin)
  })]));
  return async (url, options) => {
    const target = new URL(url);
    const route = routes.get(target.origin);
    if (!route || target.username || target.password) throw proxyError('LENS_UPDATE_HOST');
    return route(url, options);
  };
}

export const updateFetch = createUpdateTransport();
