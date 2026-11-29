// `npx scintle install`: shows Claude Code's own install command, asks, then runs it.
// It writes nothing itself and has no postinstall. context/decisions.md D29.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const MIN_NODE = [22, 13, 0];
const MIN_CLAUDE = [2, 1, 292];
const SCOPES = ['user', 'project', 'local'];
const DOCS = 'https://scintle.github.io/scintle/';
const ISSUES = 'https://github.com/scintle/scintle/issues';

/** Text styles; plain when colour is off. The accent is the board's #6467ff. @param {boolean} color */
export function styles(color) {
  /** @param {string} open */
  const wrap = (open) => (/** @type {string} */ text) => (color ? `\x1b[${open}m${text}\x1b[0m` : text);
  const truecolor = /truecolor|24bit/.test(process.env['COLORTERM'] ?? '');
  return {
    accent: wrap(truecolor ? '1;38;2;100;103;255' : '1;34'),
    bold: wrap('1'),
    dim: wrap('2'),
    ok: wrap('32'),
    bad: wrap('31'),
  };
}

const HELP = `Scintle: your AI chats, turned into a history of your ideas.
It is a Claude Code plugin.

Usage:
  npx scintle install [--scope user|project|local] [--yes]

install   shows Claude Code's own install command, asks, then runs it:
          claude plugin install scintle --marketplace scintle/scintle
--scope   where Claude Code installs it (default: user)
--yes     skip the question; needed when no terminal is attached

Or, in Claude Code:
  /plugin marketplace add scintle/scintle
  /plugin install scintle@scintle

Docs: ${DOCS}`;

/**
 * @typedef {object} Deps
 * @property {(cmd: string, args: string[]) => Promise<number>} run  runs with the output shown live; resolves to the exit code
 * @property {(cmd: string, args: string[]) => Promise<string | null>} capture  stdout, or null when the command could not start
 * @property {(question: string) => Promise<string>} ask
 * @property {(line: string) => void} out
 * @property {(line: string) => void} err
 * @property {boolean} interactive  stdin and stdout are both a terminal
 * @property {string} nodeVersion
 * @property {boolean} color  ANSI colour on stdout
 */

/** @param {string} text @returns {number[] | null} */
export function parseVersion(text) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** @param {number[]} a @param {number[]} b @returns {boolean} a >= b */
export function atLeast(a, b) {
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

/**
 * @param {string[]} argv
 * @returns {{ command: string | null, yes: boolean, scope: string | null, help: boolean } | { error: string }}
 */
export function parseArgs(argv) {
  /** @type {string | null} */
  let command = null;
  let yes = false;
  let help = false;
  /** @type {string | null} */
  let scope = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--yes' || a === '-y') yes = true;
    else if (a === '--help' || a === '-h') help = true;
    else if (a === '--scope' || a === '-s') {
      const v = argv[++i];
      if (v === undefined) return { error: '--scope needs a value: user, project or local' };
      scope = v;
    } else if (a.startsWith('--scope=')) scope = a.slice('--scope='.length);
    else if (a.startsWith('-')) return { error: `unknown option ${a}` };
    else if (command === null) command = a;
    else return { error: `unexpected argument ${a}` };
  }
  if (scope !== null && !SCOPES.includes(scope)) {
    return { error: `--scope must be user, project or local, not ${scope}` };
  }
  return { command, yes, scope, help };
}

/** @param {string | null} scope @returns {string[]} */
export function installArgs(scope) {
  const args = ['plugin', 'install', 'scintle', '--marketplace', 'scintle/scintle'];
  return scope ? [...args, '--scope', scope] : args;
}

/** @param {string[]} argv @param {Deps} deps @returns {Promise<number>} */
export async function main(argv, deps) {
  const st = styles(deps.color);
  const header = () => deps.out(`\n  ${st.accent('✦ Scintle')}\n  ${st.dim('Your AI chats, turned into a history of your ideas.')}\n`);
  /** @param {string} what @param {string} fix */
  const fail = (what, fix) => deps.err(`  ${st.bad('✗')} ${what}\n    ${fix}\n`);

  const parsed = parseArgs(argv);
  if ('error' in parsed) {
    deps.err(`scintle: ${parsed.error}\n\n${HELP}`);
    return 2;
  }
  if (parsed.help || parsed.command === null) {
    deps.out(HELP);
    return 0;
  }
  if (parsed.command !== 'install') {
    deps.err(`scintle: unknown command ${parsed.command}\n\n${HELP}`);
    return 2;
  }

  header();
  const nodeText = deps.nodeVersion.replace(/^v/, '');
  const node = parseVersion(deps.nodeVersion);
  if (node && !atLeast(node, MIN_NODE)) {
    fail(`Node ${nodeText} is too old (needs ${MIN_NODE.slice(0, 2).join('.')} or later)`, `Install a newer Node on your PATH, then try again.`);
    return 1;
  }
  deps.out(`  ${st.ok('✓')} Node ${nodeText}`);

  const version = await deps.capture('claude', ['--version']);
  if (version === null) {
    fail("Claude Code's `claude` command is not on your PATH", `Install Claude Code first: ${st.bold('https://code.claude.com/docs')}`);
    return 1;
  }
  const claude = parseVersion(version);
  if (claude && !atLeast(claude, MIN_CLAUDE)) {
    fail(`Claude Code ${claude.join('.')} is too old (needs ${MIN_CLAUDE.join('.')} or later)`, `Run ${st.bold('claude update')}, then try again.`);
    return 1;
  }
  deps.out(`  ${st.ok('✓')} Claude Code${claude ? ` ${claude.join('.')}` : ''}\n`);

  const args = installArgs(parsed.scope);
  deps.out(`  This runs Claude Code's own installer:\n\n    ${st.dim('$')} ${st.bold(`claude ${args.join(' ')}`)}\n`);
  if (!parsed.yes) {
    if (!deps.interactive) {
      deps.out('  No terminal to ask in. Run that command yourself, or rerun with --yes.');
      return 1;
    }
    const answer = (await deps.ask(`  Install? ${st.dim('[y/N]')} `)).trim();
    if (!/^y(es)?$/i.test(answer)) {
      deps.out('\n  Nothing was installed.');
      return 1;
    }
  }

  if (!parsed.yes) deps.out('');
  deps.out(`  ${st.dim(`── Claude Code ${'─'.repeat(32)}`)}`);
  const code = await deps.run('claude', args);
  deps.out(`  ${st.dim('─'.repeat(47))}\n`);
  if (code !== 0) {
    fail(`Claude Code's installer exited with code ${code}`, `Its message is above. Stuck? ${st.bold(ISSUES)}`);
    return code;
  }
  deps.out([
    `  ${st.ok('✓')} ${st.bold('Scintle is installed')}`,
    '',
    `  ${st.accent('Next')}`,
    `   ${st.accent('1')}  Start a new Claude Code session`,
    `   ${st.accent('2')}  Type ${st.bold('/scintle')} and your board opens in the browser`,
    `   ${st.accent('3')}  Say yes on the board to start. Nothing is read before that.`,
    '',
    `  ${st.dim('Docs')}   ${DOCS}`,
    `  ${st.dim('Help')}   ${ISSUES}`,
    '',
  ].join('\n'));
  return 0;
}

/** @param {NodeJS.Platform} platform @returns {boolean} */
export function needsShell(platform) {
  // Windows installs `claude` as a .cmd shim, which Node only starts through a shell.
  return platform === 'win32';
}

/** @returns {Deps} */
export function defaultDeps() {
  const shell = needsShell(process.platform);
  return {
    run: (cmd, args) =>
      new Promise((resolve) => {
        const child = spawn(cmd, args, { stdio: 'inherit', shell });
        child.on('error', () => resolve(127));
        child.on('close', (code) => resolve(code ?? 1));
      }),
    capture: (cmd, args) =>
      new Promise((resolve) => {
        // stdin closed, or a child waiting on it never exits.
        const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'], shell });
        let text = '';
        child.stdout.on('data', (d) => { text += String(d); });
        child.on('error', () => resolve(null));
        child.on('close', (code) => resolve(code === 0 ? text : null));
      }),
    ask: async (question) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      // Ctrl+D or Ctrl+C rejects; that's a no, not a crash.
      try { return await rl.question(question); } catch { return ''; } finally { rl.close(); }
    },
    out: (line) => { process.stdout.write(`${line}\n`); },
    err: (line) => { process.stderr.write(`${line}\n`); },
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    nodeVersion: process.version,
    color: Boolean(process.stdout.isTTY) && !('NO_COLOR' in process.env) && process.env['TERM'] !== 'dumb',
  };
}
