// مسؤولية الملف: إشعار قصير يظهر أعلى العالم ثم يختفي
// File responsibility: short notification shown over the world, then dismissed

import { esc } from '../utils/html';

/** زر داخل الإشعار / A button inside the notification */
export interface ToastAction {
  label: string;
  run: () => void;
}

export class Toast {
  private timer = 0;
  private action: (() => void) | null = null;

  constructor(private readonly el: HTMLElement) {
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[data-toast-action]')) return;
      this.el.hidden = true;
      this.action?.();
    });
  }

  /** عرض رسالة لمدة محددة / Show a message for a while */
  show(message: string, ms = 3200, action?: ToastAction): void {
    this.action = action?.run ?? null;
    this.el.innerHTML = `<i></i><span>${esc(message)}</span>${action ? `<button type="button" class="text-btn" data-toast-action>${esc(action.label)}</button>` : ''}`;
    this.el.hidden = false;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.el.hidden = true), ms);
  }

  /** إخفاء الرسالة حين ينفذ اللاعب ما تطلبه / Hide the message once the player has done what it asks */
  hide(): void {
    clearTimeout(this.timer);
    this.el.hidden = true;
  }
}
