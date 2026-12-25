// مسؤولية الملف: اختبار الشارع الرئيسي — يصل البوابة بالساحة بأقصر طريق، ويتجاهل الأزقة والبوابات المقطوعة
// File responsibility: tests the main street — joins the gate to the plaza by the shortest way, ignoring alleys and cut-off gates

import { expect, it } from 'vitest';
import { mainStreet } from './main-street';

const roads = ['v:4,0', 'v:4,1', 'v:4,2', 'h:4,1', 'v:5,1', 'h:4,2', 'h:3,2'];

it('أقصر طريق من البوابة إلى الساحة دون الأزقة', () => expect(mainStreet(roads, ['4,0'], '4,3')).toEqual(['v:4,0', 'v:4,1', 'v:4,2']));
it('بوابتان تشتركان في آخر الشارع', () => expect(mainStreet(roads, ['4,0', '3,2'], '4,3')).toEqual(['h:3,2', 'v:4,0', 'v:4,1', 'v:4,2']));
it('بوابة بلا طريق لا شارع لها', () => expect(mainStreet(roads, ['9,9'], '4,3')).toEqual([]));
