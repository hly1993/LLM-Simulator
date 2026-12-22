export const SAVE_KEY = 'llm-agent-sim/save';
export const SAVE_VERSION = 3;
/** 损坏 / 版本不兼容的原始内容另存一份，便于排查，不影响正常开局。 */
export const SAVE_REJECTED_KEY = `${SAVE_KEY}.rejected`;
/** 仅局内 run 损坏被单独丢弃时的原始 run 备份，progress/profile 保留。 */
export const SAVE_REJECTED_RUN_KEY = `${SAVE_KEY}.rejected.run`;
/** v1 → v3 迁移时备份原档（规格 §13.3 / 工作台重构 §9.1）。 */
export const SAVE_V1_BACKUP_KEY = `${SAVE_KEY}.v1.bak`;
/** 单档上限 256KB：超出视为坏档，防止撑爆 localStorage。 */
export const SAVE_MAX_BYTES = 262144;
