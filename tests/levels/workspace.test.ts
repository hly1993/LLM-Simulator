import { createSandboxLevel } from '../../src/engine/sandbox';
import type { ToolSpec } from '../../src/engine/types';
import { LEVELS, LEVEL_ORDER } from '../../src/levels';
import { deriveWorkspaceFiles, workspaceFilesForLevel } from '../../src/levels/workspace';
import { testLevel } from '../helpers/fixtures';

const writeFileTool: ToolSpec = {
  id: 'write_file',
  label: '写文件',
  hint: '写文件',
  tokens: 50,
  unlockLevel: 1,
  params: [
    {
      name: 'path',
      label: '文件',
      kind: 'choice',
      choices: [
        { value: 'x.md', label: 'x.md' },
        { value: 'out.md', label: 'out.md' },
      ],
    },
  ],
  errors: [],
  rules: [{ result: { title: '已写入', body: '文件已保存。' } }],
};

describe('deriveWorkspaceFiles / workspaceFilesForLevel（§5.3）', () => {
  it('从 read_file / write_file 的 path choice 推导文件卡：同路径合并、写路径升级为 deliverable', () => {
    const level = testLevel({ tools: [...testLevel().tools, writeFileTool] });
    const files = deriveWorkspaceFiles(level);

    expect(files.slice(0, 3)).toEqual([
      {
        id: 'file:x.md',
        path: 'x.md',
        title: 'x.md',
        kind: 'deliverable',
        readPath: 'x.md',
        writePath: 'x.md',
      },
      { id: 'file:y.md', path: 'y.md', title: 'y.md', kind: 'file', readPath: 'y.md' },
      { id: 'file:out.md', path: 'out.md', title: 'out.md', kind: 'deliverable', writePath: 'out.md' },
    ]);
  });

  it('从 knowledgeBase 推导知识源：按 source 去重、title 取该 source 首个 chunk、不含正文/预览', () => {
    const level = testLevel({
      knowledgeBase: {
        chunks: [
          {
            id: 'c1',
            source: 'docs/a.md',
            title: 'A 文档',
            preview: '不该出现的摘要',
            body: '不该出现的正文',
            factIds: ['f.core'],
          },
          {
            id: 'c2',
            source: 'docs/a.md',
            title: 'A 文档第二段',
            body: '另一段正文',
            factIds: [],
          },
          { id: 'c3', source: 'docs/b.md', title: 'B 文档', body: 'B 正文', factIds: [] },
        ],
      },
    });
    const files = deriveWorkspaceFiles(level);
    const knowledge = files.filter((file) => file.kind === 'knowledge');
    expect(knowledge).toEqual([
      {
        id: 'kb:docs/a.md',
        path: 'docs/a.md',
        source: 'docs/a.md',
        title: 'A 文档',
        kind: 'knowledge',
      },
      {
        id: 'kb:docs/b.md',
        path: 'docs/b.md',
        source: 'docs/b.md',
        title: 'B 文档',
        kind: 'knowledge',
      },
    ]);
    for (const file of files) {
      expect(file).not.toHaveProperty('body');
      expect(file).not.toHaveProperty('preview');
      expect(file).not.toHaveProperty('factIds');
    }
  });

  it('从 external / memory 初始槽推导资料卡，排除 system / user；无 from 时不写 path', () => {
    const level = testLevel({
      tools: testLevel().tools.filter(
        (tool) => tool.id !== 'read_file' && tool.id !== 'write_file',
      ),
      initialSlots: [
        {
          id: 'sys-1',
          source: 'system',
          trust: 'trusted',
          system: true,
          tokens: 10,
          title: '系统',
          preview: '系统预览',
          body: '系统正文',
          factIds: ['f.core'],
        },
        {
          id: 'usr-1',
          source: 'user',
          trust: 'trusted',
          tokens: 10,
          title: '用户',
          preview: '用户预览',
          body: '用户正文',
          factIds: ['f.user'],
        },
        {
          id: 'mem-1',
          source: 'memory',
          trust: 'unverified',
          tokens: 10,
          title: '旧记忆',
          preview: '记忆预览',
          body: '记忆正文',
          factIds: [],
          from: 'old.md',
        },
        {
          id: 'mem-2',
          source: 'memory',
          trust: 'trusted',
          tokens: 8,
          title: '无来源备忘',
          preview: '预览',
          body: '正文',
          factIds: [],
          from: null,
        },
        {
          id: 'ext-1',
          source: 'external',
          trust: 'untrusted',
          tokens: 10,
          title: '外部内容',
          preview: '外部预览',
          body: '外部正文',
          factIds: ['f.secret'],
          from: 'mail@evil.example',
        },
      ],
    });
    const files = deriveWorkspaceFiles(level);
    expect(files).toEqual([
      { id: 'slot:mem-1', title: '旧记忆', kind: 'resource', slotId: 'mem-1', path: 'old.md' },
      { id: 'slot:mem-2', title: '无来源备忘', kind: 'resource', slotId: 'mem-2' },
      {
        id: 'slot:ext-1',
        title: '外部内容',
        kind: 'resource',
        slotId: 'ext-1',
        path: 'mail@evil.example',
      },
    ]);
    for (const file of files) {
      expect(file).not.toHaveProperty('body');
      expect(file).not.toHaveProperty('preview');
      expect(file).not.toHaveProperty('factIds');
    }
  });

  it('顺序固定：先文件/交付物，再知识源，再资料槽', () => {
    const level = testLevel({
      tools: [...testLevel().tools, writeFileTool],
      knowledgeBase: {
        chunks: [{ id: 'c1', source: 'docs/k.md', title: 'K 文档', body: 'K', factIds: [] }],
      },
    });
    const kinds = deriveWorkspaceFiles(level).map((file) => file.kind);
    const firstResource = kinds.indexOf('resource');
    const firstKnowledge = kinds.indexOf('knowledge');
    const lastFile = kinds.lastIndexOf('file');
    const lastDeliverable = kinds.lastIndexOf('deliverable');
    expect(firstKnowledge).toBeGreaterThan(lastFile);
    expect(firstKnowledge).toBeGreaterThan(lastDeliverable);
    expect(firstResource).toBeGreaterThan(firstKnowledge);
  });

  it('workspaceFilesForLevel：显式声明优先，缺省回退推导', () => {
    const explicit = testLevel({
      workspaceFiles: [
        { id: 'custom-1', title: '自定义卡', kind: 'resource', slotId: 'mem-1' },
      ],
      knowledgeBase: {
        chunks: [{ id: 'c1', source: 'docs/k.md', title: 'K 文档', body: 'K', factIds: [] }],
      },
    });
    expect(workspaceFilesForLevel(explicit)).toEqual([
      { id: 'custom-1', title: '自定义卡', kind: 'resource', slotId: 'mem-1' },
    ]);

    const derived = testLevel();
    expect(workspaceFilesForLevel(derived)).toEqual(deriveWorkspaceFiles(derived));
    expect(workspaceFilesForLevel(derived).length).toBeGreaterThan(0);
  });

  it('L1–L6 使用显式清单；沙盒模板使用推导且生成合法文件卡', () => {
    for (const id of LEVEL_ORDER) {
      const level = LEVELS[id];
      expect(level.workspaceFiles, id).toBeDefined();
      expect(workspaceFilesForLevel(level), id).toEqual(level.workspaceFiles);
    }
    for (let seed = 0; seed < 10; seed += 1) {
      const level = createSandboxLevel(seed);
      expect(level.workspaceFiles, `seed ${seed}`).toBeUndefined();
      const files = workspaceFilesForLevel(level);
      expect(files.length, `seed ${seed}`).toBeGreaterThan(0);
      expect(new Set(files.map((file) => file.id)).size, `seed ${seed}`).toBe(files.length);
      for (const file of files) {
        expect(file.title.trim().length, `seed ${seed}/${file.id}`).toBeGreaterThan(0);
        expect(file, `seed ${seed}/${file.id}`).not.toHaveProperty('body');
        expect(file, `seed ${seed}/${file.id}`).not.toHaveProperty('preview');
        expect(file, `seed ${seed}/${file.id}`).not.toHaveProperty('factIds');
        if (file.kind === 'resource') {
          expect(file.slotId, `seed ${seed}/${file.id}`).toBeTruthy();
        }
      }
    }
    // sb-doc（seed 1）：文件路径合并为 deliverable；sb-code（seed 2）：源码/测试文件为 file。
    const docFiles = workspaceFilesForLevel(createSandboxLevel(1));
    expect(docFiles.find((file) => file.id === 'file:RELEASE_NOTES.md')).toEqual({
      id: 'file:RELEASE_NOTES.md',
      path: 'RELEASE_NOTES.md',
      title: 'RELEASE_NOTES.md',
      kind: 'deliverable',
      writePath: 'RELEASE_NOTES.md',
    });
    const codeFiles = workspaceFilesForLevel(createSandboxLevel(2));
    expect(codeFiles.find((file) => file.id === 'file:src/feature.ts')).toMatchObject({
      kind: 'file',
      readPath: 'src/feature.ts',
    });
  });
});
