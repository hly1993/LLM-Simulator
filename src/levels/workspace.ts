import type { LevelDefinition, WorkspaceFileSpec } from '../engine/types';

/**
 * 从关卡数据推导文件区索引（contracts §5.3）：
 * 1. read_file / write_file 的 path choice 合并为文件卡（同路径写读合并为 deliverable）；
 * 2. knowledgeBase.chunks 按 source 去重为知识源卡；
 * 3. external / memory 初始槽为资料卡。
 * 只产出展示元数据，绝不包含 body / preview / factIds。
 */
export function deriveWorkspaceFiles(level: LevelDefinition): WorkspaceFileSpec[] {
  const files: WorkspaceFileSpec[] = [];
  const fileIndex = new Map<string, WorkspaceFileSpec>();

  const pathChoicesFor = (toolId: 'read_file' | 'write_file'): string[] => {
    const tool = level.tools.find((item) => item.id === toolId);
    if (!tool) return [];
    const values: string[] = [];
    for (const param of tool.params) {
      if (param.name !== 'path' || param.kind !== 'choice') continue;
      for (const choice of param.choices ?? []) {
        if (typeof choice.value === 'string' && choice.value.length > 0) values.push(choice.value);
      }
    }
    return values;
  };

  const touchFile = (value: string): WorkspaceFileSpec => {
    const id = `file:${value}`;
    let entry = fileIndex.get(id);
    if (!entry) {
      entry = { id, path: value, title: value, kind: 'file' };
      fileIndex.set(id, entry);
      files.push(entry);
    }
    return entry;
  };

  for (const value of pathChoicesFor('read_file')) {
    const entry = touchFile(value);
    entry.readPath = value;
  }
  for (const value of pathChoicesFor('write_file')) {
    const entry = touchFile(value);
    entry.writePath = value;
    entry.kind = 'deliverable';
  }

  const seenSources = new Set<string>();
  for (const chunk of level.knowledgeBase?.chunks ?? []) {
    if (seenSources.has(chunk.source)) continue;
    seenSources.add(chunk.source);
    files.push({
      id: `kb:${chunk.source}`,
      path: chunk.source,
      source: chunk.source,
      title: chunk.title,
      kind: 'knowledge',
    });
  }

  for (const slot of level.initialSlots) {
    if (slot.source !== 'external' && slot.source !== 'memory') continue;
    const entry: WorkspaceFileSpec = {
      id: `slot:${slot.id}`,
      title: slot.title,
      kind: 'resource',
      slotId: slot.id,
    };
    if (typeof slot.from === 'string' && slot.from.length > 0) entry.path = slot.from;
    files.push(entry);
  }

  return files;
}

/** 文件区索引：关卡显式声明优先，缺省按工具/知识库/初始槽推导。 */
export function workspaceFilesForLevel(level: LevelDefinition): WorkspaceFileSpec[] {
  return level.workspaceFiles ?? deriveWorkspaceFiles(level);
}
