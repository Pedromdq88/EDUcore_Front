import { schoolDate } from './school-date';

describe('schoolDate', () => {
  it('changes date at midnight in Buenos Aires', () => {
    expect(schoolDate(new Date('2026-11-20T02:59:59Z'))).toBe('2026-11-19');
    expect(schoolDate(new Date('2026-11-20T03:00:00Z'))).toBe('2026-11-20');
  });
});
