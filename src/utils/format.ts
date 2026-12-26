// مسؤولية الملف: تنسيق الأرقام والمدد والتواريخ (الميلادي والهجري معًا) للعرض بالعربية
// File responsibility: Arabic display formatting for numbers, durations and dates (Gregorian + Hijri)

import { APP_CONFIG } from '../config/app.config';

const numberFormat = new Intl.NumberFormat(`ar-SA-u-nu-${APP_CONFIG.numberingSystem}`, { maximumFractionDigits: 0 });

/** تنسيق رقم صحيح بفواصل الآلاف / Formats an integer with thousands separators */
export function formatNumber(n: number): string {
  return numberFormat.format(n);
}

const compactFormat = new Intl.NumberFormat(`ar-SA-u-nu-${APP_CONFIG.numberingSystem}`, { maximumFractionDigits: 1 });

/** رقم مختصر للأماكن الضيقة: ٩٨٨٢٧ ← ٩٨٫٨ ألف؛ يُقرَّب للأسفل فلا يَعِد بأكثر من الموجود / A short number for tight spots: 98,827 → 98.8 thousand; rounded down so it never promises more than there is */
export function formatCompact(n: number): string {
  const [size, unit] = n >= 1e6 ? [1e6, 'م'] : n >= 1e4 ? [1e3, 'ألف'] : [1, ''];
  const digits = n / size >= 100 ? 1 : 10;
  return unit ? `${compactFormat.format(Math.floor((n / size) * digits) / digits)} ${unit}` : formatNumber(n);
}

/**
 * قراءة رقم كتبه المستخدم بالأرقام العربية أو الفارسية أو الإنجليزية، مع فواصل الآلاف؛ NaN إن لم يكن رقمًا
 * Reads a number typed in Arabic, Persian or English digits, with thousands separators; NaN when it is not a number
 */
export function parseNumber(text: string): number {
  const normal = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[٬,\s]/g, '')
    .replace('٫', '.');
  return normal && /^-?\d+(\.\d+)?$/.test(normal) ? Number(normal) : NaN;
}

/**
 * تنسيق مدة بالثواني إلى صيغة مختصرة: "45 ث" أو "3 د" أو "1 س 5 د"
 * Formats a duration in seconds as a short Arabic label
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${formatNumber(seconds)} ث`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest ? `${formatNumber(minutes)} د ${formatNumber(rest)} ث` : `${formatNumber(minutes)} د`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins ? `${formatNumber(hours)} س ${formatNumber(mins)} د` : `${formatNumber(hours)} س`;
}

/** التاريخ الميلادي والهجري (أم القرى) لتاريخ معيّن / Gregorian and Umm al-Qura Hijri dates */
export function formatDualDate(date: Date): { gregorian: string; hijri: string } {
  const ns = APP_CONFIG.numberingSystem;
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  return {
    gregorian: new Intl.DateTimeFormat(`ar-SA-u-ca-gregory-nu-${ns}`, opts).format(date),
    hijri: new Intl.DateTimeFormat(`ar-SA-u-ca-islamic-umalqura-nu-${ns}`, opts).format(date),
  };
}
