// English mode must read as English: whole texts, mixed texts with numbers, dates and lists; user data is left alone.
import { describe, it, expect } from 'vitest';
import { translateText } from '../src/lib/i18n.jsx';

describe('translateText (English mode)', () => {
  it('translates exact UI texts and mixed texts with numbers', () => {
    expect(translateText('الأوردرات')).toBe('Orders');
    expect(translateText('12 بوكس')).toBe('12 boxes');
    expect(translateText('1.5 كجم')).toBe('1.5 kg');
    expect(translateText('Size: 30×20×6 سم')).toBe('Size: 30×20×6 cm');
    expect(translateText('٤٨ ساعة').includes('48')).toBe(true);
  });
  it('dates, times and lists', () => {
    expect(translateText('الاثنين، 21 ديسمبر')).toBe('Monday, 21 December');
    expect(translateText('20 ديسمبر، 10:00 ص')).toBe('20 December, 10:00 AM');
    expect(translateText('خبز توست، شيدر مكعبات، عسل')).toBe('Toast bread, Cheddar cubes, Honey');
  });
  it('keeps the other language name and user data as they are', () => {
    expect(translateText('العربية')).toBe('العربية');
    expect(translateText('شركة النخبة للعقارات')).toBe('شركة النخبة للعقارات');
    expect(translateText('Hello')).toBe('Hello');
  });
  it('keeps surrounding spaces', () => { expect(translateText('  الكل ')).toBe('  All '); });
});
