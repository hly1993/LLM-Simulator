/** 中文/日文输入法组词中：不触发发送/执行/全局快捷键。 */
export function isImeComposing(event: {
  nativeEvent?: { isComposing?: boolean };
  isComposing?: boolean;
  keyCode?: number;
}): boolean {
  return (
    event.nativeEvent?.isComposing === true ||
    event.isComposing === true ||
    event.keyCode === 229
  );
}
