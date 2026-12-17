import { readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('standalone/llm-process-animation.html', 'utf8');
const match = html.match(/<script id="llm-anim-data" type="application\/json">([\s\S]*?)<\/script>/);
if (!match) throw new Error('llm-anim-data not found');
const source = JSON.parse(match[1]);

const byId = (scenes) => Object.fromEntries(scenes.map((scene) => [scene.id, scene]));
const captions = Object.fromEntries(
  source.scenes.map((scene) => [
    scene.id,
    scene.captions.map(({ from, to, text, hot }) =>
      hot === undefined ? { from, to, text } : { from, to, text, hot },
    ),
  ]),
);
const summaries = byId(source.scenes.map((scene) => ({ ...scene, id: scene.id })));
const authored = {
  imageName: source.meta.imageName,
  patches: source.patches.map(({ semantic, short }) => ({ semantic, short })),
  summaries: Object.fromEntries(
    source.scenes.map((scene) => [scene.id, scene.summary]),
  ),
  captions,
  attention: source.attention,
  qa: source.qa,
};

const body = JSON.stringify(authored, null, 2);
const content = `import type { AuthoredScript } from './types';

/**
 * 独立版 v1「月夜灯塔」的手写内容：字幕、隐藏摘要、12 步注意力、两张问答卡与 16 个 patch 语义。
 * 由离线脚本从 standalone/llm-process-animation.html 的 #llm-anim-data 提取，逐字保留。
 */
export const LIGHTHOUSE_AUTHORED: AuthoredScript = ${body};
`;
writeFileSync('src/features/llm-animation/lighthouseAuthored.ts', content, 'utf8');
console.log('authored bytes', Buffer.byteLength(content));
