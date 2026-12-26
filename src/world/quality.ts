// مسؤولية الملف: تحديد مستوى جودة الرسوم المناسب للجهاز
// File responsibility: resolves the graphics quality level for the current device

import { APP_CONFIG, type QualityPreset } from '../config/app.config';
import type { QualityLevel } from '../core/types';

/**
 * يحوّل الإعداد (auto أو مستوى محدد) إلى مستوى فعلي وإعداداته
 * Resolves the setting ("auto" or explicit) to a concrete level and its preset
 */
export function resolveQuality(setting: QualityLevel | 'auto'): { level: QualityLevel; preset: QualityPreset } {
  const level = setting === 'auto' ? detectQuality() : setting;
  return { level, preset: APP_CONFIG.quality[level] };
}

/** تقدير بسيط لقوة الجهاز: أجهزة اللمس ضعيفة الذاكرة = منخفض، واللمس والرسوم المدمجة = متوسط / Simple device estimate: touch with little memory is low; touch or integrated graphics is medium */
function detectQuality(): QualityLevel {
  const touch = navigator.maxTouchPoints > 0;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (touch && memory <= 4) return 'low';
  if (touch || integratedGraphics()) return 'medium';
  return 'high';
}

/** بطاقات الرسوم المدمجة والمحمولة الضعيفة، من اسمها الذي يعلنه المتصفح / Integrated and weak mobile graphics, from the name the browser reports */
const WEAK_GRAPHICS = /intel(?!.*\barc\b)|\bMX\d{3}\b|radeon(\(tm\))? (vega|graphics)|swiftshader|llvmpipe/i;

function integratedGraphics(): boolean {
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return WEAK_GRAPHICS.test(name);
}
