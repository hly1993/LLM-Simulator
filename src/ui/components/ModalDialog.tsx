import {
  useEffect,
  useRef,
  type DialogHTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';

export interface ModalDialogProps
  extends Omit<DialogHTMLAttributes<HTMLDialogElement>, 'onClose' | 'aria-labelledby'> {
  className: string;
  labelledBy: string;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function visibleFocusables(dialog: HTMLDialogElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.hidden,
  );
}

export function ModalDialog({
  className,
  labelledBy,
  onClose,
  initialFocusRef,
  children,
  role,
  ...dialogProps
}: ModalDialogProps): JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const supportsShowModal = typeof dialog.showModal === 'function';
    if (supportsShowModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    const target = initialFocusRef?.current ?? dialog;
    target.focus();

    // 无 showModal 的降级（例如旧环境/裁剪实现）：保留 aria-modal，并补 Tab 焦点陷阱与 Esc 关闭。
    let removeFallback: (() => void) | undefined;
    if (!supportsShowModal) {
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          onCloseRef.current();
          return;
        }
        if (event.key !== 'Tab') return;
        const focusables = visibleFocusables(dialog);
        if (focusables.length === 0) {
          event.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement;
        if (event.shiftKey) {
          if (active === first || !dialog.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialog.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      };
      document.addEventListener('keydown', onKeyDown);
      removeFallback = () => document.removeEventListener('keydown', onKeyDown);
    }

    return () => {
      removeFallback?.();
      if (dialog.open || dialog.hasAttribute('open')) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
      if (previous && previous !== document.body && previous.isConnected) {
        previous.focus();
      }
    };
  }, [initialFocusRef]);

  return (
    <div className="overlay" role="presentation">
      <dialog
        {...dialogProps}
        role={role ?? 'dialog'}
        aria-modal="true"
        className={className}
        aria-labelledby={labelledBy}
        ref={dialogRef}
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
      >
        {children}
      </dialog>
    </div>
  );
}
