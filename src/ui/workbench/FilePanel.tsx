import type { FileCardView } from './types';

const KIND_LABEL: Record<FileCardView['kind'], string> = {
  file: '文件',
  deliverable: '交付物',
  knowledge: '知识源',
  resource: '资料',
};

export interface FilePanelProps {
  files: FileCardView[];
  /** 运行阶段且未等待/未结束才可操作；准备阶段/等待中按钮一律禁用。 */
  interactive: boolean;
  onFileAction: (file: FileCardView) => void;
}

/**
 * 左列文件区：只渲染 FileCardView 元数据/状态/动作，不渲染任何正文或 preview。
 * 未读/已读/已写/被挤出/知识源索引状态一目了然。
 */
export function FilePanel({ files, interactive, onFileAction }: FilePanelProps): JSX.Element {
  return (
    <section className="panel wb-files" data-testid="files-panel" aria-label="文件区">
      <header className="panel__head">
        <span className="mono-label">WORKSPACE // 文件与资料</span>
        <span className="panel__count">{files.length}</span>
      </header>
      {files.length === 0 ? (
        <p className="wb-files__empty" data-testid="files-empty">
          本关没有文件或资料索引。
        </p>
      ) : (
        <ul className="wb-files__list">
          {files.map((file) => {
            const actionDisabled = !file.enabled || !interactive;
            const reason = file.disabledReason;
            return (
              <li
                className="wb-file"
                key={file.id}
                data-testid={`file-card-${file.id}`}
                data-status={file.status}
                data-kind={file.kind}
              >
                <div className="wb-file__head">
                  <span className="wb-file__kind mono-label">{KIND_LABEL[file.kind]}</span>
                  <span className="wb-file__title">{file.title}</span>
                  <span
                    className={`wb-file__status wb-file__status--${file.status}`}
                    data-testid={`file-status-${file.id}`}
                  >
                    {file.statusLabel}
                  </span>
                </div>
                {file.path ? <span className="wb-file__path mono-label">{file.path}</span> : null}
                {file.note ? <p className="wb-file__note">{file.note}</p> : null}
                {file.action.kind === 'read_file' ? (
                  <button
                    type="button"
                    className="btn btn--tiny"
                    data-testid={`file-read-${file.id}`}
                    disabled={actionDisabled}
                    title={reason ?? undefined}
                    aria-label={`读取 ${file.title}`}
                    onClick={() => {
                      if (!actionDisabled) onFileAction(file);
                    }}
                  >
                    读取
                  </button>
                ) : null}
                {file.action.kind === 'focus_slot' || file.action.kind === 'locate_slot' ? (
                  <button
                    type="button"
                    className="btn btn--tiny"
                    data-testid={`file-action-${file.id}`}
                    disabled={actionDisabled}
                    title={reason ?? undefined}
                    aria-label={`${
                      file.action.kind === 'focus_slot' ? '选择聚焦' : '定位'
                    } ${file.title}`}
                    onClick={() => {
                      if (!actionDisabled) onFileAction(file);
                    }}
                  >
                    {file.action.kind === 'focus_slot' ? '选择聚焦' : '定位'}
                  </button>
                ) : null}
                {reason ? (
                  <span className="wb-file__reason" data-testid={`file-reason-${file.id}`}>
                    {reason}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
