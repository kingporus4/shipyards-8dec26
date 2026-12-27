#!/usr/bin/env node
/**
 * Zero-dependency documentation integrity checker for ShipYards.
 *
 * Verifies inside docs/*.md:
 *   1. Every referenced `docs/...md` file path exists on disk.
 *   2. Every `docs/<name>.md §N` (including §N.M and ranges like §7.4–7.5)
 *      resolves to an existing numbered heading in the target doc.
 *   3. Status tags in backticks claiming `built ...` (or `planned ...`) use only
 *      the allowed vocabulary: `built · verified`, `built · unverified`, `planned`.
 *
 * Exits 0 when clean, 1 when any issue is found.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = path.join(ROOT, 'docs');

const ALLOWED_STATUS_TAGS = new Set([
  'built · verified',
  'built · unverified',
  'planned',
]);

// Cache parsed heading numbers per doc relative path (e.g. "docs/12-frontend.md").
const headingsCache = new Map();

function collectMarkdownFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Skip binary screenshot directories.
      if (entry.name === 'evidence') continue;
      results.push(...collectMarkdownFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(full);
    }
  }
  return results.sort();
}

function getHeadingNumbers(relDocPath) {
  if (headingsCache.has(relDocPath)) return headingsCache.get(relDocPath);
  const abs = path.join(ROOT, relDocPath);
  if (!fs.existsSync(abs)) {
    headingsCache.set(relDocPath, null);
    return null;
  }
  const nums = new Set();
  const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^#{1,6}\s+(\d+(?:\.\d+)*)\b/);
    if (match) nums.add(match[1]);
  }
  headingsCache.set(relDocPath, nums);
  return nums;
}

function isStatusTagCandidate(raw) {
  const trimmed = raw.trim();
  // Explicit status tag claims in backticks:
  // - exact "built" or "built · ..." / "built - ..." / "built: ..." / "built / ..."
  // - exact "planned · ..." / "planned - ..." (bare `planned` is valid)
  // Ignore file names, SQL, commands, or longer prose sentences (> 48 chars).
  if (trimmed.length > 48) return false;
  if (trimmed === 'built') return true;
  if (/^built\s*[·•:\-\/]/.test(trimmed)) return true;
  if (/^planned\s*[·•:\-\/]/.test(trimmed)) return true;
  return false;
}

function normalizeDocPath(rawPath) {
  return rawPath.replace(/[),.;:`'"]+$/, '');
}

const issues = [];
let filesScanned = 0;
let fileRefsChecked = 0;
let sectionRefsChecked = 0;
let statusTagsChecked = 0;

if (!fs.existsSync(DOCS_DIR)) {
  console.error('docs/ directory not found.');
  process.exit(1);
}

const docFiles = collectMarkdownFiles(DOCS_DIR);

for (const absFile of docFiles) {
  filesScanned += 1;
  const relFile = path.relative(ROOT, absFile).replaceAll(path.sep, '/');
  const lines = fs.readFileSync(absFile, 'utf8').split(/\r?\n/);
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = i + 1;

    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    // 1. Check referenced docs/...md paths (including prefixed paths like platform/docs/ARCHITECTURE.md;
    //    skip template/glob placeholders like NN or * or ...).
    const docPathRe = /(?<![a-zA-Z0-9_.-])((?:[a-zA-Z0-9_-]+\/)*docs\/[a-zA-Z0-9_./-]+\.md)\b/g;
    for (const m of line.matchAll(docPathRe)) {
      const target = normalizeDocPath(m[1]);
      if (target.includes('NN-') || target.includes('*') || target.includes('…') || target.includes('...')) {
        continue;
      }
      fileRefsChecked += 1;
      const absTarget = path.join(ROOT, target);
      if (!fs.existsSync(absTarget)) {
        issues.push(`${relFile}:${lineNo} — missing doc reference "${target}" — ${line.trim()}`);
      }
    }

    // 2. Check section references like `docs/12-frontend.md` §12 or docs/13-backend-api.md §7.4–7.5
    const sectionRe = /(?<![a-zA-Z0-9_.-])((?:[a-zA-Z0-9_-]+\/)*docs\/[a-zA-Z0-9_./-]+\.md)`?\s+§(\d+(?:\.\d+)*)(?:\s*[–-]\s*§?(\d+(?:\.\d+)*))?/g;
    for (const m of line.matchAll(sectionRe)) {
      const target = normalizeDocPath(m[1]);
      if (target.includes('NN-') || target.includes('*')) continue;
      const nums = getHeadingNumbers(target);
      if (nums === null) continue; // already reported as missing doc
      const startSec = m[2];
      sectionRefsChecked += 1;
      if (!nums.has(startSec)) {
        issues.push(
          `${relFile}:${lineNo} — missing section §${startSec} in "${target}" — ${line.trim()}`
        );
      }
      if (m[3]) {
        const endSec = m[3];
        sectionRefsChecked += 1;
        if (!nums.has(endSec)) {
          issues.push(
            `${relFile}:${lineNo} — missing section §${endSec} in "${target}" — ${line.trim()}`
          );
        }
      }
    }

    // 3. Check backticked status tags.
    const codeSpanRe = /`([^`\n]+)`/g;
    for (const m of line.matchAll(codeSpanRe)) {
      const token = m[1].trim();
      if (!isStatusTagCandidate(token)) continue;
      statusTagsChecked += 1;
      if (!ALLOWED_STATUS_TAGS.has(token)) {
        issues.push(
          `${relFile}:${lineNo} — invalid status tag \`${token}\` (allowed: built · verified | built · unverified | planned) — ${line.trim()}`
        );
      }
    }
  }
}

if (issues.length > 0) {
  console.error(`DOCS CHECK FAIL — ${issues.length} issue(s) across ${filesScanned} doc file(s):`);
  for (const issue of issues) {
    console.error(`  ${issue}`);
  }
  process.exit(1);
}

console.log(
  `DOCS CHECK PASS — ${filesScanned} files, ${fileRefsChecked} doc refs, ${sectionRefsChecked} section refs, ${statusTagsChecked} status tags checked.`
);
