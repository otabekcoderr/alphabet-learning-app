#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CORE_FILES = [
  'src/logic/pedagogy.ts',
  'src/logic/scaffoldingTimer.ts',
  'src/logic/wordPoolEngine.ts',
  'src/logic/sttValidator.ts',
  'src/logic/optionShuffle.ts',
  'src/data/curriculum.ts',
];

const API_LIMIT = 12;
const AGENTS_MD_MAX_BYTES = 12 * 1024;
const MAX_CUSTOMIZATION_BYTES = 24000;
const MAX_CUSTOMIZATION_LINES = 500;
const ZUKKO_SKILL_MAX_BYTES = 12 * 1024;
const ZUKKO_SKILL_MAX_LINES = 250;
const VALID_RULE_TRIGGERS = new Set(['always_on', 'glob', 'model_decision', 'manual']);
const NEGATIVE_TRIGGER_RE = /(don['’]t use|do not use|never use|not for)/i;

function printHelp() {
  console.log(`Usage: node qa_gate.mjs [options]

Options:
  --base <ref>         Git base ref for pedagogy-core diff check (default: main)
  --only <mode>        Which checks to run: all | guards | agents (default: all)
  --root <dir>         Repository root directory (default: current working directory)
  --json               Output machine-readable JSON report
  -h, --help           Show this help message
`);
}

function parseArgs(argv) {
  const opts = { base: 'main', only: 'all', root: process.cwd(), json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      process.exit(0);
    } else if (arg === '--base' && argv[i + 1]) {
      opts.base = argv[++i];
    } else if (arg === '--only' && argv[i + 1]) {
      opts.only = argv[++i];
    } else if (arg === '--root' && argv[i + 1]) {
      opts.root = path.resolve(argv[++i]);
    } else if (arg === '--json') {
      opts.json = true;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!['all', 'guards', 'agents'].includes(opts.only)) {
    console.error(`Invalid --only value: ${opts.only} (expected all|guards|agents)`);
    process.exit(2);
  }
  return opts;
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function isForbiddenSecretPath(rel) {
  const norm = rel.replace(/\\/g, '/').replace(/^\.\//, '');
  if (norm === 'api.txt') return true;
  if (norm === 'assets-src' || norm.startsWith('assets-src/')) return true;
  const base = path.posix.basename(norm);
  if ((base === '.env' || base.startsWith('.env.')) && base !== '.env.example') return true;
  return false;
}

function walkFiles(dir, root) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, root));
    } else if (entry.isFile()) {
      out.push(path.relative(root, full).replace(/\\/g, '/'));
    }
  }
  return out;
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return { ok: false, error: 'missing YAML frontmatter block' };
  const raw = match[1];
  const lines = raw.split(/\r?\n/);
  const fields = {};
  const keys = [];
  let currentKey = null;
  let blockMode = false;

  for (const line of lines) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (blockMode && /^[ \t]+/.test(line)) {
      fields[currentKey] = fields[currentKey] ? `${fields[currentKey]} ${line.trim()}` : line.trim();
      continue;
    }
    blockMode = false;
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) return { ok: false, error: `invalid frontmatter line: ${line}` };
    const [, key, rawVal] = kv;
    keys.push(key);
    currentKey = key;
    const val = rawVal.trim();
    if (val === '>' || val === '>-' || val === '|' || val === '|-') {
      fields[key] = '';
      blockMode = true;
    } else {
      fields[key] = val.replace(/^["']|["']$/g, '');
    }
  }
  return { ok: true, fields, keys };
}

function runGuards(root, baseRef) {
  const checks = [];

  // 1. Secret & raw asset hygiene
  const tracked = git(root, ['ls-files']).split(/\r?\n/).filter(Boolean);
  const staged = git(root, ['diff', '--cached', '--name-only']).split(/\r?\n/).filter(Boolean);
  const statusLines = git(root, ['status', '--porcelain', '-uall'])
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.slice(3).trim().replace(/^"|"$/g, ''));

  const leaks = [...new Set([...tracked, ...staged, ...statusLines].filter(isForbiddenSecretPath))];
  checks.push({
    name: 'secrets-and-assets-src',
    ok: leaks.length === 0,
    detail: leaks.length === 0 ? 'clean (0 tracked/staged/untracked leaks)' : `leaked: ${leaks.join(', ')}`,
  });

  // 2. Pedagogy core files exist and untouched vs baseRef & working tree
  const missingCore = CORE_FILES.filter((f) => !fs.existsSync(path.join(root, f)));
  let diffBase = [];
  let diffWork = [];
  let diffStaged = [];
  if (missingCore.length === 0) {
    try {
      diffBase = git(root, ['diff', '--name-only', `${baseRef}...HEAD`, '--', ...CORE_FILES])
        .split(/\r?\n/)
        .filter(Boolean);
    } catch {
      diffBase = [`unable to diff against ${baseRef}`];
    }
    diffWork = git(root, ['diff', '--name-only', '--', ...CORE_FILES]).split(/\r?\n/).filter(Boolean);
    diffStaged = git(root, ['diff', '--cached', '--name-only', '--', ...CORE_FILES]).split(/\r?\n/).filter(Boolean);
  }
  const touchedCore = [...new Set([...diffBase, ...diffWork, ...diffStaged])];
  checks.push({
    name: 'pedagogy-core-untouched',
    ok: missingCore.length === 0 && touchedCore.length === 0,
    detail:
      missingCore.length > 0
        ? `missing core files: ${missingCore.join(', ')}`
        : touchedCore.length === 0
          ? `clean (all ${CORE_FILES.length} core files untouched vs ${baseRef})`
          : `modified: ${touchedCore.join(', ')}`,
  });

  // 3. api/ serverless function count <= 12
  const apiDir = path.join(root, 'api');
  const apiFiles = walkFiles(apiDir, root).filter(
    (rel) =>
      /\.(ts|js|mjs|cjs)$/.test(rel) &&
      !rel.startsWith('api/_lib/') &&
      !rel.includes('/__tests__/') &&
      !/\.test\./.test(rel),
  );
  checks.push({
    name: 'api-serverless-cap',
    ok: apiFiles.length <= API_LIMIT,
    detail: `${apiFiles.length}/${API_LIMIT} serverless functions (${apiFiles.join(', ')})`,
  });

  return checks;
}

function runAgentsLint(root) {
  const checks = [];
  const errors = [];

  // 1. AGENTS.md size
  const agentsMd = path.join(root, 'AGENTS.md');
  if (!fs.existsSync(agentsMd)) {
    errors.push('AGENTS.md missing');
  } else {
    const bytes = fs.statSync(agentsMd).size;
    if (bytes > AGENTS_MD_MAX_BYTES) {
      errors.push(`AGENTS.md is ${bytes} bytes (> ${AGENTS_MD_MAX_BYTES})`);
    }
    checks.push({
      name: 'agents-md-size',
      ok: bytes <= AGENTS_MD_MAX_BYTES,
      detail: `${bytes} / ${AGENTS_MD_MAX_BYTES} bytes`,
    });
  }

  // 2. Flat 1-level skills check & SKILL.md validation
  const skillsRoot = path.join(root, '.agents', 'skills');
  const allSkillMds = walkFiles(skillsRoot, root).filter((rel) => path.posix.basename(rel) === 'SKILL.md');
  const depthViolations = allSkillMds.filter((rel) => rel.split('/').length !== 4);
  if (depthViolations.length > 0) {
    errors.push(`skills not 1-level deep: ${depthViolations.join(', ')}`);
  }

  const skillDirs = fs.existsSync(skillsRoot)
    ? fs.readdirSync(skillsRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
    : [];

  for (const dir of skillDirs) {
    const rel = `.agents/skills/${dir.name}/SKILL.md`;
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      errors.push(`${rel}: missing SKILL.md`);
      continue;
    }
    const content = fs.readFileSync(abs, 'utf8');
    const bytes = Buffer.byteLength(content, 'utf8');
    const lines = content.split(/\r?\n/).length;
    const fm = parseFrontmatter(content);
    const localErrors = [];

    if (!fm.ok) {
      localErrors.push(fm.error);
    } else {
      const name = fm.fields.name || '';
      const desc = fm.fields.description || '';
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) localErrors.push(`invalid name '${name}'`);
      if (name !== dir.name) localErrors.push(`name '${name}' != folder '${dir.name}'`);
      if (!desc) localErrors.push('missing description');
      if ((dir.name.startsWith('zukko-') || dir.name === 'web-games' || dir.name === '2d-games') && !NEGATIVE_TRIGGER_RE.test(desc)) {
        localErrors.push('description missing negative trigger ("Don\'t use...")');
      }
    }
    if (bytes >= MAX_CUSTOMIZATION_BYTES) localErrors.push(`bytes ${bytes} >= ${MAX_CUSTOMIZATION_BYTES}`);
    if (lines >= MAX_CUSTOMIZATION_LINES) localErrors.push(`lines ${lines} >= ${MAX_CUSTOMIZATION_LINES}`);
    if (dir.name.startsWith('zukko-')) {
      if (bytes >= ZUKKO_SKILL_MAX_BYTES) localErrors.push(`zukko-* bytes ${bytes} >= ${ZUKKO_SKILL_MAX_BYTES}`);
      if (lines >= ZUKKO_SKILL_MAX_LINES) localErrors.push(`zukko-* lines ${lines} >= ${ZUKKO_SKILL_MAX_LINES}`);
    }

    checks.push({
      name: `skill:${dir.name}`,
      ok: localErrors.length === 0,
      detail: localErrors.length === 0 ? `${lines} lines, ${bytes} B` : localErrors.join('; '),
    });
    errors.push(...localErrors.map((e) => `${rel}: ${e}`));
  }

  checks.push({
    name: 'skills-flat-1-level',
    ok: depthViolations.length === 0,
    detail: depthViolations.length === 0 ? `${allSkillMds.length} skills at exact depth 1` : depthViolations.join(', '),
  });

  // 3. Rules validation (.agents/rules/*.md)
  const rulesRoot = path.join(root, '.agents', 'rules');
  const ruleFiles = walkFiles(rulesRoot, root).filter((rel) => rel.endsWith('.md'));
  for (const rel of ruleFiles) {
    const abs = path.join(root, rel);
    const content = fs.readFileSync(abs, 'utf8');
    const bytes = Buffer.byteLength(content, 'utf8');
    const lines = content.split(/\r?\n/).length;
    const fm = parseFrontmatter(content);
    const localErrors = [];

    if (!fm.ok) {
      localErrors.push(fm.error);
    } else {
      const badKeys = fm.keys.filter((k) => !/^[a-z][a-z0-9_]*$/.test(k));
      if (badKeys.length > 0) localErrors.push(`non-snake_case keys: ${badKeys.join(', ')}`);
      const trigger = fm.fields.trigger || '';
      if (!VALID_RULE_TRIGGERS.has(trigger)) localErrors.push(`invalid trigger '${trigger}'`);
      if (trigger === 'glob') {
        const globs = (fm.fields.globs || '')
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean);
        if (globs.length === 0) {
          localErrors.push('missing globs');
        } else {
          for (const g of globs) {
            if (!/[*?[\]{}]/.test(g) && !fs.existsSync(path.join(root, g))) {
              localErrors.push(`literal glob target does not exist: ${g}`);
            }
          }
        }
      }
    }
    if (bytes >= MAX_CUSTOMIZATION_BYTES) localErrors.push(`bytes ${bytes} >= ${MAX_CUSTOMIZATION_BYTES}`);
    if (lines >= MAX_CUSTOMIZATION_LINES) localErrors.push(`lines ${lines} >= ${MAX_CUSTOMIZATION_LINES}`);

    checks.push({
      name: `rule:${path.posix.basename(rel)}`,
      ok: localErrors.length === 0,
      detail: localErrors.length === 0 ? `${lines} lines, ${bytes} B` : localErrors.join('; '),
    });
    errors.push(...localErrors.map((e) => `${rel}: ${e}`));
  }

  return checks;
}

const opts = parseArgs(process.argv.slice(2));
const checks = [];
if (opts.only === 'all' || opts.only === 'guards') {
  checks.push(...runGuards(opts.root, opts.base));
}
if (opts.only === 'all' || opts.only === 'agents') {
  checks.push(...runAgentsLint(opts.root));
}

const ok = checks.every((c) => c.ok);
if (opts.json) {
  console.log(JSON.stringify({ ok, checks }, null, 2));
} else {
  for (const c of checks) {
    console.log(`[${c.ok ? 'PASS' : 'FAIL'}] ${c.name}: ${c.detail}`);
  }
  console.log(`\nQA GATE: ${ok ? 'PASS' : 'FAIL'}`);
}
process.exit(ok ? 0 : 1);
