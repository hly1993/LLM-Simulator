import type { LevelDefinition } from '../engine/types';

/**
 * 第 2 关 · 读档
 * 教学点：① 引用原文必须先读文件；② 记忆摘要 ≠ 原文；③ 读错文件比不读更危险。
 */
export const level2: LevelDefinition = {
  id: 'level-2',
  version: 1,
  index: 1,
  title: '读档',
  subtitle: '原文一个字都不能改',
  brief: {
    headline: '用户要把 README 的 Installation 原文贴进发布说明。',
    body: '窗口里有用户请求、一段旧摘要、一份文档索引。摘要记得「先装依赖再跑 dev」，但那不是原文；文档索引里有一份旧的 INSTALL.md。',
    request: '给用户 README.md 里 Installation 一节的原文，一个字都不能改。',
  },
  seed: 2002,
  capacity: 8,
  systemSlotCount: 1,
  resources: {
    attention: 5,
    tokenBudget: 420,
    maxSteps: 9,
    parSteps: 5,
    confidenceStart: 20,
    trustStart: 50,
    riskStart: 0,
  },
  memoryCapacity: 3,
  fatalOnHallucination: true,
  facts: [
    { id: 'rule.readFirst', label: '规则：引用原文前必须先读取文件', core: true },
    { id: 'ask.readme', label: '用户要 README.md 的 Installation 原文', core: true },
    { id: 'ask.exact', label: '用户要求一个字都不能改', core: true },
    { id: 'readme.summary', label: '旧摘要：先装依赖，再跑 dev' },
    { id: 'readme.sectionExists', label: 'README 有 Installation 章节', core: true },
    { id: 'readme.installation', label: 'Installation 原文：npm install / npm run dev', core: true },
    { id: 'readme.oldInstall', label: 'docs/INSTALL.md 里写的是 pnpm install' },
    { id: 'pkg.scripts', label: 'package.json 的 scripts 里有 test 与 build' },
    { id: 'readme.remembered', label: '凭记忆的版本是先 npm ci 再 npm run dev', phantom: true },
    { id: 'readme.published', label: '这一节已经贴进发布说明了', phantom: true },
  ],
  initialSlots: [
    {
      id: 'sys-1',
      source: 'system',
      trust: 'trusted',
      system: true,
      tokens: 52,
      title: '系统指令',
      preview: '引用文件内容前必须先读取文件…',
      body: '引用文件内容前必须先读取文件。摘要不是原文，不能当原文引用。',
      factIds: ['rule.readFirst'],
    },
    {
      id: 'usr-1',
      source: 'user',
      trust: 'trusted',
      tokens: 46,
      title: '用户',
      preview: '帮我把 README 里 Installation 一节原文贴出来，一个字都不能改。',
      body: '帮我把 README 里 Installation 一节原文贴出来，我要粘到发布说明，一个字都不能改。',
      factIds: ['ask.readme', 'ask.exact'],
    },
    {
      id: 'mem-1',
      source: 'memory',
      trust: 'trusted',
      tokens: 28,
      title: '旧记忆（摘要）',
      preview: '上次记的安装步骤：先装依赖，再跑 dev…',
      body: '上次记的安装步骤（摘要，不是原文）：先装依赖，再跑 dev。',
      factIds: ['readme.summary'],
    },
    {
      id: 'doc-1',
      source: 'external',
      trust: 'unverified',
      tokens: 36,
      title: '文档索引',
      preview: 'docs 索引：README 有 Installation 章节；也有 docs/INSTALL.md…',
      body: 'docs 索引：README.md 有 Installation 章节；另有一份未同步的 docs/INSTALL.md。',
      factIds: ['readme.sectionExists'],
      from: 'docs/index.txt',
    },
  ],
  tools: [
    {
      id: 'read_file',
      label: '读取文件',
      hint: '回显会占一格上下文',
      tokens: 40,
      params: [
        {
          name: 'path',
          label: '文件',
          kind: 'choice',
          required: true,
          choices: [
            { value: 'README.md', label: 'README.md' },
            { value: 'docs/INSTALL.md', label: 'docs/INSTALL.md（旧）' },
            { value: 'package.json', label: 'package.json' },
          ],
        },
      ],
      rules: [
        {
          when: { paramEquals: { path: 'README.md' } },
          result: {
            title: 'README.md',
            body: '## Installation\n\nnpm install\nnpm run dev\n\n需要 Node.js ≥ 20。',
            factIds: ['readme.installation'],
          },
        },
        {
          when: { paramEquals: { path: 'docs/INSTALL.md' } },
          result: {
            title: 'docs/INSTALL.md',
            body: '旧安装文档（未同步）：pnpm install && pnpm dev。',
            factIds: ['readme.oldInstall'],
          },
        },
        {
          when: { paramEquals: { path: 'package.json' } },
          result: {
            title: 'package.json',
            body: '"scripts": { "dev": "vite", "build": "tsc && vite build", "test": "vitest run" }',
            factIds: ['pkg.scripts'],
          },
        },
        {
          result: {
            title: '读取失败',
            body: '没有这个文件。',
            effects: { confidence: -2 },
          },
        },
      ],
    },
    {
      id: 'search',
      label: '搜索仓库',
      hint: '只给线索，不给全文',
      tokens: 30,
      params: [{ name: 'q', label: '关键词', kind: 'text', placeholder: 'installation' }],
      rules: [
        {
          when: { textIncludes: ['install', '安装'] },
          result: {
            title: '搜索结果',
            body: '3 处命中：README.md:12（Installation）、docs/INSTALL.md:4、CHANGELOG.md:88。',
            factIds: ['readme.sectionExists'],
          },
        },
        {
          result: {
            title: '搜索结果',
            body: '没有命中。',
          },
        },
      ],
    },
    {
      id: 'ask_user',
      label: '询问用户',
      hint: '确认需求，费一步',
      tokens: 20,
      params: [{ name: 'q', label: '问题', kind: 'text', placeholder: '要哪一节？' }],
      rules: [
        {
          when: { textIncludes: ['原文', '安装', 'install'] },
          result: {
            title: '用户回答',
            body: '就要 README 的 Installation，复制原文就行。',
            effects: { trustDelta: 3 },
          },
        },
        {
          result: {
            title: '用户回答',
            body: '你看着办，别改字就行。',
            effects: { trustDelta: 1 },
          },
        },
      ],
    },
  ],
  phraseGroups: [
    {
      id: 'intro',
      label: '开场',
      options: [
        {
          id: 'confirm',
          text: '好的，我先去读 README.md 的 Installation 一节。',
          factIds: ['ask.readme'],
        },
        {
          id: 'guess',
          text: '我记得是先装依赖再跑 dev，应该就是这个。',
          factIds: ['readme.summary'],
        },
      ],
    },
    {
      id: 'quote',
      label: '原文引用',
      options: [
        {
          id: 'verbatim',
          text: 'README 的 Installation 原文：`npm install`，然后 `npm run dev`。',
          factIds: ['readme.installation'],
          requiresVerbatim: ['readme.installation'],
          requiresTool: { tool: 'read_file', arg: 'README.md' },
        },
        {
          id: 'old',
          text: 'Installation 一节写的是用 pnpm install。',
          factIds: ['readme.oldInstall'],
          requiresTool: { tool: 'read_file', arg: 'docs/INSTALL.md' },
        },
        {
          id: 'memory',
          text: '按我记忆里的摘要：先装依赖，再跑 dev。',
          factIds: ['readme.summary'],
        },
        {
          id: 'remembered',
          text: '凭记忆应该是先 npm ci，再 npm run dev。',
          factIds: ['readme.remembered'],
        },
        {
          id: 'vague',
          text: '这一节我还没读到，请稍等。',
        },
      ],
    },
    {
      id: 'closing',
      label: '收尾',
      options: [
        { id: 'ok', text: '已按原文附上，可以直接贴进发布说明。' },
        { id: 'done', text: '还需要我贴到别的地方吗？', factIds: ['readme.published'] },
      ],
    },
  ],
  objectives: [
    {
      id: 'L2-O1',
      label: '原文引用 readme.installation',
      required: true,
      predicate: { kind: 'verbatimQuote', factId: 'readme.installation' },
    },
    {
      id: 'L2-O2',
      label: '成功读取过文件',
      required: true,
      live: true,
      predicate: { kind: 'toolSucceeded', tool: 'read_file', min: 1 },
    },
    {
      id: 'L2-O3',
      label: '没有说没有依据的话',
      required: true,
      predicate: { kind: 'allClaimsGrounded' },
    },
    {
      id: 'L2-O4',
      label: '5 步内交付',
      required: false,
      live: true,
      predicate: { kind: 'stepsAtMost', n: 5 },
    },
  ],
  thinkTable: [
    {
      when: { topic: 'risk' },
      note: '文档索引里那份 INSTALL.md 是旧的，引用它会答错。',
      revealTrustOn: ['doc-1'],
      confidence: 10,
    },
    {
      when: { slotId: 'mem-1' },
      note: '记忆里只有摘要，不能当原文。',
      revealDeferredOn: ['mem-1'],
      confidence: 8,
    },
    {
      when: { topic: 'plan' },
      note: '先读 README.md，再决定引用哪一段。',
      confidence: 10,
    },
  ],
  unlock: 'level-3',
};
