'use strict';
const fs = require('node:fs');
const path = require('node:path');

const UA = 'Quantumult%20X/1.5.5';
const DEFAULT_BASELINE_VERSION = '0.1.61';
const REPORT_PATH = path.resolve(__dirname, '../.github/weibo-upstream-report.md');

function extractVersion(jsText) {
  const head = jsText.slice(0, 600);
  const m = head.match(/(\d+\.\d+\.\d+)/);
  return m ? m[1] : null;
}

function extractLatestNotes(jsText) {
  const m = jsText.match(/\{"version":"([^"]+)","date":"([^"]+)","notes":\[([^\]]*)\]\}/);
  if (!m) return null;
  try {
    const notes = JSON.parse('[' + m[3] + ']');
    return { version: m[1], date: m[2], notes };
  } catch (_) {
    return null;
  }
}

function extractRoutes(confText) {
  return confText
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#') && !line.startsWith(';') && /\surl\s/.test(line))
    .map(line => line.split(/\s+url\s+/)[0].trim())
    .sort();
}

function parseLastIssue(raw) {
  if (!raw) return { version: DEFAULT_BASELINE_VERSION, routes: [] };
  try {
    const list = JSON.parse(raw);
    const latest = Array.isArray(list) ? list[0] : null;
    if (!latest) return { version: DEFAULT_BASELINE_VERSION, routes: [] };
    const titleVer = (latest.title || '').match(/(\d+\.\d+\.\d+)/)?.[1] || DEFAULT_BASELINE_VERSION;
    const routesMatch = (latest.body || '').match(/<!--\s*routes:(\[[\s\S]*?\])\s*-->/);
    let routes = [];
    if (routesMatch) {
      try { routes = JSON.parse(routesMatch[1]); } catch (_) { routes = []; }
    }
    return { version: titleVer, routes: Array.isArray(routes) ? routes : [] };
  } catch (_) {
    return { version: DEFAULT_BASELINE_VERSION, routes: [] };
  }
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function main() {
  const jsUrl = (process.env.UPSTREAM_JS_URL || '').trim();
  const confUrl = (process.env.UPSTREAM_CONF_URL || '').trim();
  if (!jsUrl && !confUrl) {
    console.log('No UPSTREAM_JS_URL or UPSTREAM_CONF_URL configured; skipping.');
    return;
  }

  const prev = parseLastIssue(process.env.LAST_ISSUE_JSON || '');
  let nextVersion = prev.version;
  let latestNotes = null;
  let nextRoutes = prev.routes;

  if (jsUrl) {
    const jsText = await fetchText(jsUrl);
    const ver = extractVersion(jsText);
    if (!ver) {
      console.log('Upstream JS response did not contain a recognizable version header; skipping.');
      return;
    }
    nextVersion = ver;
    latestNotes = extractLatestNotes(jsText);
  }

  if (confUrl) {
    const confText = await fetchText(confUrl);
    const parsed = extractRoutes(confText);
    if (parsed.length > 0) nextRoutes = parsed;
  }

  const prevSet = new Set(prev.routes);
  const nextSet = new Set(nextRoutes);
  const addedRoutes = prev.routes.length > 0 ? nextRoutes.filter(r => !prevSet.has(r)) : [];
  const removedRoutes = prev.routes.length > 0 ? [...prevSet].filter(r => !nextSet.has(r)) : [];

  const versionChanged = nextVersion !== prev.version;
  const routesChanged = addedRoutes.length > 0 || removedRoutes.length > 0;

  if (!versionChanged && !routesChanged) {
    console.log(`No upstream changes detected (version ${nextVersion}, ${nextRoutes.length} routes).`);
    return;
  }

  const lines = [
    '## 上游微博脚本更新提醒',
    '',
    `- 版本变化：\`${prev.version}\` -> \`${nextVersion}\``,
    `- 检查时间：${new Date().toISOString()}`,
  ];

  if (latestNotes && Array.isArray(latestNotes.notes) && latestNotes.notes.length > 0) {
    lines.push('', `### 最新更新日志 (${latestNotes.version} / ${latestNotes.date})`);
    for (const note of latestNotes.notes) lines.push(`- ${note}`);
  }

  if (addedRoutes.length > 0) {
    lines.push('', `### 新增路由 (${addedRoutes.length})`);
    for (const r of addedRoutes) lines.push(`- \`${r}\``);
  }

  if (removedRoutes.length > 0) {
    lines.push('', `### 移除路由 (${removedRoutes.length})`);
    for (const r of removedRoutes) lines.push(`- \`${r}\``);
  }

  lines.push(
    '',
    '> 本提醒仅用于通知人工评估，不会自动修改 `Weibo/weibo.js` 或 `WeiboAds.conf`。',
    '',
    `<!-- routes:${JSON.stringify(nextRoutes)} -->`
  );

  fs.writeFileSync(REPORT_PATH, lines.join('\n') + '\n');
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=true\nversion=${nextVersion || 'unknown'}\n`);
  }
  console.log(`Detected upstream change: ${prev.version} -> ${nextVersion}`);
}

main().catch(err => {
  console.error('Watch check failed:', err.message);
  process.exit(1);
});
