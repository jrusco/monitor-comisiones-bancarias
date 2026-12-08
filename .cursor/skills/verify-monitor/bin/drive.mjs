#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const sessionDir = process.env.VERIFY_SESSION || '/tmp/verify-monitor-session';
const evidenceDir = process.env.VERIFY_EVIDENCE || '/tmp/verify-monitor-evidence';
const sessionPath = path.join(sessionDir, 'session.json');
const port = Number(process.env.VERIFY_PORT || 8765);
const debugPort = Number(process.env.VERIFY_DEBUG_PORT || 9334);

function readSession() {
    if (!fs.existsSync(sessionPath)) {
        throw new Error(`No verification session at ${sessionPath}. Run: node .cursor/skills/verify-monitor/bin/drive.mjs launch`);
    }
    return JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
}

function alive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

async function waitFor(url, attempts = 40) {
    for (let i = 0; i < attempts; i++) {
        try {
            const response = await fetch(url);
            if (response.ok) return response;
        } catch {
            // server still starting
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new Error(`Timed out waiting for ${url}`);
}

function start(command, args, extra = {}) {
    const child = spawn(command, args, {
        cwd: repoRoot,
        detached: true,
        stdio: 'ignore',
        ...extra,
    });
    child.unref();
    return child.pid;
}

async function launch() {
    if (fs.existsSync(sessionPath)) {
        const existing = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
        if (alive(existing.serverPid) || alive(existing.chromePid)) {
            throw new Error(`A verification instance is already running on port ${existing.port} (session ${sessionPath}). Refusing to start a second one on the same port. Run cleanup first.`);
        }
    }
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.mkdirSync(evidenceDir, { recursive: true });
    const serverPid = start('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1']);
    const ready = await waitFor(`http://127.0.0.1:${port}/data.json`);
    const data = await ready.json();
    if (!Array.isArray(data) || !data.some((entity) => entity.id === 'bna')) {
        process.kill(-serverPid, 'SIGTERM');
        throw new Error('data.json did not include Banco Nación. The server is not this repo.');
    }
    const userData = path.join(sessionDir, 'chrome');
    fs.rmSync(userData, { recursive: true, force: true });
    const chromePid = start('google-chrome', [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${userData}`,
        '--window-size=1280,900',
        `http://127.0.0.1:${port}/`,
    ]);
    await waitFor(`http://127.0.0.1:${debugPort}/json/version`);
    const session = { port, debugPort, serverPid, chromePid, root: repoRoot, url: `http://127.0.0.1:${port}/` };
    fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2));
    console.log(`ready ${session.url}`);
    console.log(`evidence ${evidenceDir}`);
}

async function doctor() {
    const session = readSession();
    if (!alive(session.serverPid)) throw new Error(`server pid ${session.serverPid} is not running`);
    if (!alive(session.chromePid)) throw new Error(`chrome pid ${session.chromePid} is not running`);
    const version = await (await fetch(`http://127.0.0.1:${session.debugPort}/json/version`)).json();
    if (!String(version.Browser).includes('Chrome')) {
        throw new Error(`debug port is not Chrome: ${version.Browser}`);
    }
    const page = await (await fetch(session.url)).text();
    if (!page.includes('cobrocontarjeta')) throw new Error('the page is not cobrocontarjeta');
    const data = await (await fetch(`${session.url}data.json`)).json();
    const bna = data.find((entity) => entity.id === 'bna');
    if (!bna) throw new Error('data.json has no bna row');
    console.log(JSON.stringify({
        url: session.url,
        browser: version.Browser,
        serverPid: session.serverPid,
        chromePid: session.chromePid,
        bnaLastUpdated: bna.lastUpdated,
        entities: data.map((entity) => entity.id),
    }, null, 2));
}

async function connect() {
    const session = readSession();
    const targets = await (await fetch(`http://127.0.0.1:${session.debugPort}/json/list`)).json();
    const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
    if (!page) throw new Error('Chrome has no page target');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve);
        ws.addEventListener('error', () => reject(new Error('Chrome DevTools socket failed')));
    });
    let next = 1;
    const pending = new Map();
    ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) {
            const { resolve, reject } = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) reject(new Error(JSON.stringify(message.error)));
            else resolve(message.result);
        }
    });
    function send(method, params = {}) {
        const id = next++;
        ws.send(JSON.stringify({ id, method, params }));
        return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    }
    return { ws, send, session };
}

async function withPage(fn) {
    const client = await connect();
    try {
        await client.send('Runtime.enable');
        await client.send('Page.enable');
        return await fn(client);
    } finally {
        client.ws.close();
    }
}

async function evaluate(expression) {
    return withPage(async ({ send }) => {
        const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) {
            throw new Error(result.exceptionDetails.text || 'evaluation failed');
        }
        return result.result.value;
    });
}

function arg(name) {
    const index = process.argv.indexOf(name);
    if (index < 0 || !process.argv[index + 1]) throw new Error(`missing ${name}`);
    return process.argv[index + 1];
}

async function text() {
    const selector = arg('--selector');
    const value = await evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
    process.stdout.write(String(value));
    if (!String(value).endsWith('\n')) process.stdout.write('\n');
}

async function click() {
    const selector = arg('--selector');
    const clicked = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
    if (!clicked) throw new Error(`no element ${selector}`);
    console.log(`clicked ${selector}`);
}

async function fill() {
    const selector = arg('--selector');
    const value = arg('--value');
    const ok = await evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        el.focus();
        el.value = ${JSON.stringify(value)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    })()`);
    if (!ok) throw new Error(`no element ${selector}`);
    console.log(`filled ${selector}`);
}

async function screenshot() {
    const file = arg('--path');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const data = await withPage(async ({ send }) => {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        return shot.data;
    });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(file);
}

function cleanup() {
    if (!fs.existsSync(sessionPath)) {
        console.log('no session');
        return;
    }
    const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
    for (const pid of [session.chromePid, session.serverPid]) {
        if (!pid || !alive(pid)) continue;
        try {
            process.kill(-pid, 'SIGTERM');
        } catch {
            try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
        }
    }
    fs.rmSync(sessionDir, { recursive: true, force: true });
    console.log(`cleaned session. evidence kept at ${evidenceDir}`);
}

const command = process.argv[2];
const commands = { launch, doctor, text, click, fill, screenshot, cleanup, eval: async () => console.log(await evaluate(arg('--expression'))) };
if (!commands[command]) {
    console.error('commands: launch, doctor, text, click, fill, screenshot, eval, cleanup');
    process.exit(2);
}
Promise.resolve(commands[command]()).catch((error) => {
    console.error(error.message || error);
    process.exit(1);
});
