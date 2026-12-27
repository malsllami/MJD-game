// مسؤولية الملف: مجموعة أيقونات SVG المضمّنة ودالة إدراجها بالمعرّف
// File responsibility: inline SVG icon sprite and a helper to reference icons by id

/** رموز الأيقونات؛ معرّفاتها تُستخدم في التعريفات (عمود "الأيقونة") / Icon symbols; ids are referenced by definitions */
export const ICON_SPRITE = `
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="i-food" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1c3 2 4 5 0 14C4 6 5 3 8 1z"/></symbol>
  <symbol id="i-wood" viewBox="0 0 16 16"><rect x="1" y="5" width="14" height="6" rx="3" fill="currentColor"/></symbol>
  <symbol id="i-stone" viewBox="0 0 16 16"><path fill="currentColor" d="M3 12l1-6 5-3 5 4-1 6z"/></symbol>
  <symbol id="i-iron" viewBox="0 0 16 16"><path fill="currentColor" d="M3 11h10l-2-5H5z"/></symbol>
  <symbol id="i-oil" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1c3 5 5 7 5 9a5 5 0 0 1-10 0c0-2 2-4 5-9z"/></symbol>
  <symbol id="i-grid" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.5" d="M1 1h14v14H1zM1 6h14M1 10.5h14M6 1v14M10.5 1v14"/></symbol>
  <symbol id="i-copper" viewBox="0 0 16 16"><path fill="currentColor" d="M2 11l3-6h6l3 6z"/><path fill="rgba(0,0,0,.25)" d="M5 9h6v1H5z"/></symbol>
  <symbol id="i-silver" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1l6 5-6 9-6-9z"/></symbol>
  <symbol id="i-move" viewBox="0 0 16 16"><path fill="currentColor" d="M8 0l3 3H9v4h4V5l3 3-3 3V9H9v4h2l-3 3-3-3h2V9H3v2L0 8l3-3v2h4V3H5z"/></symbol>
  <symbol id="i-demolish" viewBox="0 0 16 16"><path fill="currentColor" d="M5 1h6v2h4v2H1V3h4zm-2 5h10l-1 9H4z"/></symbol>
  <symbol id="i-water" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1c2 4 5 6 5 9a5 5 0 0 1-10 0c0-3 3-5 5-9zM5.5 10a2.5 2.5 0 0 0 2.5 2.5v-1A1.5 1.5 0 0 1 6.5 10z"/></symbol>
  <symbol id="i-power" viewBox="0 0 16 16"><path fill="currentColor" d="M9 1L3 9h4l-1 6 6-8H8z"/></symbol>
  <symbol id="i-gold" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="currentColor"/><circle cx="8" cy="8" r="3" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/></symbol>
  <symbol id="i-pop" viewBox="0 0 16 16"><circle cx="8" cy="5" r="3" fill="currentColor"/><path fill="currentColor" d="M2 15c0-4 3-6 6-6s6 2 6 6z"/></symbol>
  <symbol id="i-shield" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1l6 2v5c0 4-3 6-6 7-3-1-6-3-6-7V3z"/></symbol>
  <symbol id="i-down" viewBox="0 0 16 16"><path stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" d="M3 6l5 5 5-5"/></symbol>
  <symbol id="i-army" viewBox="0 0 16 16"><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M3 3l10 10M13 3L3 13"/></symbol>
  <symbol id="i-lab" viewBox="0 0 16 16"><path fill="currentColor" d="M6 1h4v5l4 8H2l4-8z"/></symbol>
  <symbol id="i-ally" viewBox="0 0 16 16"><circle cx="5" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="11" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/></symbol>
  <symbol id="i-hammer" viewBox="0 0 16 16"><path fill="currentColor" d="M2.5 4.5L6 1.5h5l2.5 2V6h-3L9 5 7.8 6.2l6 6.3-1.9 1.9-6.2-6.1L4.5 7z"/></symbol>
  <symbol id="i-palace" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1l7 4v1.5H1V5zM2.5 7.5h2v5h-2zm4.5 0h2v5H7zm4.5 0h2v5h-2zM1 13.5h14V15H1z"/></symbol>
  <symbol id="i-build" viewBox="0 0 16 16"><path fill="currentColor" d="M2 14V7l6-5 6 5v7h-4v-4H6v4z"/></symbol>
  <symbol id="i-road" viewBox="0 0 16 16"><path fill="currentColor" d="M5 1h2v14H2zm4 0h2l3 14H9z"/></symbol>
  <symbol id="i-sound" viewBox="0 0 16 16"><path fill="currentColor" d="M1 6h3l4-4v12l-4-4H1z"/><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.7 3.3a6.6 6.6 0 0 1 0 9.4"/></symbol>
  <symbol id="i-mute" viewBox="0 0 16 16"><path fill="currentColor" d="M1 6h3l4-4v12l-4-4H1z"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M11 6l4 4M15 6l-4 4"/></symbol>
  <symbol id="i-map" viewBox="0 0 16 16"><path fill="currentColor" d="M1 3l4-2 6 2 4-2v12l-4 2-6-2-4 2z"/></symbol>
  <symbol id="i-info" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path fill="currentColor" d="M7 7h2v5H7zM7 4h2v2H7z"/></symbol>
  <symbol id="i-up" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1l6 7H10v7H6V8H2z"/></symbol>
  <symbol id="i-trade" viewBox="0 0 16 16"><path fill="currentColor" d="M1 5h10V2l4 4-4 4V7H1zm14 6H5v3l-4-4 4-4v3h10z"/></symbol>
  <symbol id="i-rotl" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M3 8a5 5 0 1 0 2-4"/><path fill="currentColor" d="M2 1v5h5z"/></symbol>
  <symbol id="i-rotr" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M13 8a5 5 0 1 1-2-4"/><path fill="currentColor" d="M14 1v5H9z"/></symbol>
  <symbol id="i-plus" viewBox="0 0 16 16"><path fill="currentColor" d="M7 2h2v5h5v2H9v5H7V9H2V7h5z"/></symbol>
  <symbol id="i-minus" viewBox="0 0 16 16"><path fill="currentColor" d="M2 7h12v2H2z"/></symbol>
  <symbol id="i-fire" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1c.5 2.6 3.5 4 3.5 7.3A3.5 3.5 0 0 1 8 12a3.5 3.5 0 0 1-3.5-3.7C4.5 6.6 5.6 5.4 6.3 4c.3 1.3.9 2 1.7 2.4C8.4 4.6 8 2.8 8 1zM6 13h4l-.6 2H6.6z"/></symbol>
  <symbol id="i-more" viewBox="0 0 16 16"><circle cx="3" cy="8" r="1.6" fill="currentColor"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/><circle cx="13" cy="8" r="1.6" fill="currentColor"/></symbol>
  <symbol id="i-overview" viewBox="0 0 16 16"><path fill="currentColor" d="M1 1h6v6H1zm8 0h6v6H9zM1 9h6v6H1zm8 0h6v6H9z"/></symbol>
  <symbol id="i-tasks" viewBox="0 0 16 16"><path fill="currentColor" d="M6 2h9v2H6zm0 5h9v2H6zm0 5h9v2H6zM1 2.5l1 1 2-2 .8.8L2 5.1.2 3.3zm0 5l1 1 2-2 .8.8L2 10.1.2 8.3zM1 12h3v3H1z"/></symbol>
  <symbol id="i-bell" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1a4 4 0 0 1 4 4v4l2 3H2l2-3V5a4 4 0 0 1 4-4zM6 13h4a2 2 0 0 1-4 0z"/></symbol>
  <symbol id="i-chart" viewBox="0 0 16 16"><path fill="currentColor" d="M1 14h14v1.5H1zM2 8h3v5H2zm4.5-5h3v10h-3zM11 6h3v7h-3z"/></symbol>
  <symbol id="i-globe" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill="none" stroke="currentColor" stroke-width="1.3" d="M1.5 8h13M8 1.4c4 4 4 9.2 0 13.200M8 1.400c-4 4-4 9.2 0 13.2"/></symbol>
  <symbol id="i-close" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 4l8 8M12 4l-8 8"/></symbol>
  <symbol id="i-hunt" viewBox="0 0 16 16"><circle cx="6.8" cy="9.2" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="6.8" cy="9.2" r="2" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M6.8 9.200L14 2M11.5 2H14v2.5"/></symbol>
  <symbol id="i-eye" viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M1 8c2-3.300 4.300-5 7-5s5 1.700 7 5c-2 3.300-4.300 5-7 5S3 11.300 1 8z"/><circle cx="8" cy="8" r="2.300" fill="currentColor"/></symbol>
  <symbol id="i-panel" viewBox="0 0 16 16"><path fill="currentColor" d="M1 2h14v12H1zm2 2v8h6V4z"/></symbol>
</svg>`;

/** وسم أيقونة بالمعرّف / Icon markup by id */
export function icon(id: string, cls = 'ico'): string {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${id.replace(/[^a-z0-9_-]/gi, '')}"/></svg>`;
}
