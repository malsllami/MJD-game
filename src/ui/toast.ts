// مسؤولية الملف: إشعار قصير يظهر أعلى العالم ثم يختفي
// File responsibility: short notification shown over the world, then dismissed

import { esc } from '../utils/html';

/** زر داخل الإشعار / A button inside the notification */
export interface ToastAction {
  label: string;
  run: () => void;
}

type Message = [message: string, ms: number, action: ToastAction];

export class Toast {
  private timer = 0;
  private action: (() => void) | null = null;
  private current: Message | null = null;
  private holding = false;
  private held: Message[] = [];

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
    if (action && this.holding) return void this.held.push([message, ms, action]);
    this.action = action?.run ?? null;
    this.current = action ? [message, ms, action] : null;
    this.el.innerHTML = `<i></i><span>${esc(message)}</span>${action ? `<button type="button" class="text-btn" data-toast-action>${esc(action.label)}</button>` : ''}`;
    this.el.hidden = false;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.el.hidden = true), ms);
  }

  /** ما له زر يعمل في المدينة، فيؤجل ما دامت نافذة تغطيها ثم يُعرض واحدًا بعد آخر / A message with a button acts on the city, so it waits while a window covers it, then each shows in turn */
  hold(on: boolean): void {
    if (on === this.holding) return;
    this.holding = on;
    if (on) {
      if (this.current && !this.el.hidden) {
        this.held.push(this.current);
        this.hide();
      }
      return;
    }
    let wait = 0;
    for (const message of this.held.splice(0)) {
      window.setTimeout(() => this.show(...message), wait);
      wait += message[1];
    }
  }

  /** إخفاء الرسالة حين ينفذ اللاعب ما تطلبه / Hide the message once the player has done what it asks */
  hide(): void {
    clearTimeout(this.timer);
    this.el.hidden = true;
  }
}
