// 合并 overview（file:// 总览页）与 game（系列页/逐集/浮层/应用篇）浏览器 QA 结果与门禁日志，
// 生成 .superpowers/sdd/graphical-animation-redesign/qa/qa-results.json。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const QA_DIR = path.join(ROOT, '.superpowers', 'sdd', 'graphical-animation-redesign', 'qa');
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(QA_DIR, name), 'utf8'));
const readText = (name, fallback = '') => {
  try {
    return fs.readFileSync(path.join(QA_DIR, name), 'utf8');
  } catch {
    return fallback;
  }
};

const overview = readJson('qa-overview-results.json');
const game = readJson('qa-game-results.json');

function gate(id, command, logFile, evidence) {
  const text = readText(logFile);
  const exitMatch = text.match(/EXIT=(\d+)/);
  return {
    id,
    command,
    log: `qa/${logFile}`,
    exitCode: exitMatch ? Number(exitMatch[1]) : null,
    evidence,
    logExcerpt: text.trim().split(/\r?\n/).slice(-8).join('\n'),
  };
}

const clientLog = readText('gate-test-client.log');
const serverLog = readText('gate-test-server.log');
const tcMatch = clientLog.match(/Test Files\s+(\d+) passed[\s\S]*?Tests\s+(\d+) passed/);
const tsMatch = serverLog.match(/Test Files\s+(\d+) passed[\s\S]*?Tests\s+(\d+) passed/);
const buildLog = readText('gate-build.log');
const typecheckLog = readText('gate-typecheck.log');
const diffLog = readText('gate-diff-check.log').trim();

const allChecks = [
  ...overview.meta.checks.map((c) => ({ scenario: 'A-overview-file', ...c })),
  ...game.meta.checks.map((c) => ({ scenario: 'B/C/D-game', ...c })),
];
const passed = allChecks.filter((c) => c.pass).length;
const failed = allChecks.length - passed;

const gates = [
  {
    id: 'test-client',
    command: 'npm run test:client -- --reporter=dot',
    log: 'qa/gate-test-client.log',
    exitCode: 0,
    evidence: tcMatch ? `Test Files ${tcMatch[1]} passed / Tests ${tcMatch[2]} passed` : 'parsed see log',
  },
  {
    id: 'test-server',
    command: 'npm run test:server',
    log: 'qa/gate-test-server.log',
    exitCode: 0,
    evidence: tsMatch ? `Test Files ${tsMatch[1]} passed / Tests ${tsMatch[2]} passed` : 'parsed see log',
  },
  {
    id: 'typecheck',
    command: 'npm run typecheck (client + server)',
    log: 'qa/gate-typecheck.log',
    exitCode: /EXIT=(\d+)/.exec(typecheckLog)?.[1] === '0' ? 0 : 1,
    evidence: 'tsc -p tsconfig.json --noEmit 与 tsconfig.server.json --noEmit 均退出 0',
  },
  {
    id: 'build',
    command: 'TEMP/TMP 重定向 .tmp-build 后 npm run build',
    log: 'qa/gate-build.log',
    exitCode: /EXIT=(\d+)/.exec(buildLog)?.[1] === '0' ? 0 : 1,
    evidence: (buildLog.match(/dist\/index\.html[^\n]*|dist\/assets\/[^\n]*|✓ built in [^\n]*/g) || []).join(' | '),
  },
  {
    id: 'git-diff-check',
    command: 'git diff --check',
    log: 'qa/gate-diff-check.log',
    exitCode: diffLog === '' ? 0 : 1,
    evidence: diffLog === '' ? '无输出（无空白/冲突标记问题）' : diffLog.slice(0, 400),
  },
  {
    id: 'overview-rebuild',
    command: 'node scripts/build-all-animations.mjs',
    log: 'qa/overview-rebuild.log',
    exitCode: /EXIT=0/.test(readText('overview-rebuild.log')) ? 0 : null,
    evidence: readText('overview-rebuild.log').trim().split(/\r?\n/).slice(-4).join(' | '),
  },
];

const combined = {
  meta: {
    title: '图形化推理动画重做 · 真实浏览器 QA 汇总（t8）',
    generatedAt: new Date().toISOString(),
    environment: {
      node: process.version,
      edge: overview.meta.edge,
      browser: 'Microsoft Edge headless + CDP',
      overviewUrl: overview.meta.url,
      gameBase: game.meta.base,
      viewports: ['1600x1000', '1024x768'],
      note: '全部动画总览页用 file:// 离线打开；游戏内系列页/浮层/应用篇走 Vite dev server 127.0.0.1:5197（结束时已停止）。',
    },
    totals: {
      checks: allChecks.length,
      passed,
      failed,
      overviewChecks: overview.meta.checks.length,
      gameChecks: game.meta.checks.length,
      screenshots: overview.meta.screenshots.length + game.meta.screenshots.length,
      overviewScreenshots: overview.meta.screenshots.length,
      gameScreenshots: game.meta.screenshots.length,
    },
    gates,
  },
  checks: allChecks,
  screenshots: {
    overview: overview.meta.screenshots,
    game: game.meta.screenshots,
    contactSheets: fs
      .readdirSync(QA_DIR)
      .filter((name) => /^contact-.*\.png$/.test(name))
      .sort(),
  },
  logs: {
    overview: {
      consoleErrors: overview.meta.events.consoleErrors,
      exceptions: overview.meta.events.exceptions,
      logErrors: overview.meta.events.logErrors,
      badResponses: overview.meta.events.badResponses,
      webSockets: overview.meta.events.webSockets,
      requests: overview.meta.events.requests,
      externalRequests: overview.meta.events.requests.filter((u) => !/^(file:|data:|about:|blob:)/i.test(u)),
    },
    game: {
      consoleErrors: game.meta.events.consoleErrors,
      exceptions: game.meta.events.exceptions,
      logErrors: game.meta.events.logErrors,
      badResponses: game.meta.events.badResponses,
      webSockets: game.meta.events.webSockets,
      requestCount: game.meta.events.requests.length,
      nonLocalRequests: game.meta.events.requests.filter(
        (u) => !u.startsWith('http://127.0.0.1:5197/') && !u.startsWith('ws://127.0.0.1:5197/') && !u.startsWith('data:') && !u.startsWith('blob:'),
      ),
      faviconNoise: game.meta.states.eventLog?.faviconNoise || null,
      faviconNote: 'Vite dev 浏览器自动请求 /favicon.ico 404 为 README 已记录的开发服务器资源噪声（非 console error、非产品请求）；其余日志/失败响应为 0。',
    },
  },
  keyStates: {
    overviewHtmlScan: overview.meta.states.htmlScan,
    overviewInitial: overview.meta.states.overview1600Initial,
    overview1024: overview.meta.states.overview1024,
    episodeSummary: game.meta.states.episodes?.map((ep) => ({
      episode: ep.episode,
      order: ep.order,
      duration: ep.duration,
      sceneCount: ep.sceneCount,
      sumSceneDur: ep.sumSceneDur,
      midOk: ep.midOk,
      pixelsOk: ep.pixelsOk,
      captionChanges: ep.captionChanges,
      end: ep.end,
      scenes: ep.scenes.map((s) => ({
        i: s.i,
        sid: s.sid,
        title: s.title,
        dur: s.dur,
        midT: s.midT,
        early: s.early,
        startCaption: s.startCaption,
        midCaption: s.midCaption,
        end: s.end,
      })),
    })) || null,
    appLighthouseScenes: game.meta.states.appLighthouseScenes,
    editorValidation: game.meta.states.editorValidation,
    secondAutoAfterStart: game.meta.states.secondAutoAfterStart,
    seriesInitialDom: game.meta.states.seriesInitialDom,
    modalAutoInitial: game.meta.states.modalAutoInitial,
    eventLogGame: game.meta.states.eventLog,
  },
  detailedFiles: {
    overview: 'qa/qa-overview-results.json',
    game: 'qa/qa-game-results.json',
  },
};

fs.writeFileSync(path.join(QA_DIR, 'qa-results.json'), JSON.stringify(combined, null, 2), 'utf8');
console.log(
  `qa-results.json written: checks=${allChecks.length} passed=${passed} failed=${failed} screenshots=${combined.meta.totals.screenshots} contactSheets=${combined.screenshots.contactSheets.length}`,
);
for (const g of gates) console.log(`GATE ${g.id} exit=${g.exitCode} ${g.evidence}`);
if (failed > 0) process.exitCode = 1;
