import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatDateDDMMYYYY,
  getIndianFinancialYear,
} from '../../shared/utils/dates';

describe('Date and Indian Financial Year helpers', () => {
  it('formats dates as DD-MM-YYYY', () => {
    assert.equal(formatDateDDMMYYYY(new Date(2026, 3, 5)), '05-04-2026');
    assert.equal(formatDateDDMMYYYY(new Date(2026, 11, 17)), '17-12-2026');
  });

  it('computes April-to-March financial year correctly', () => {
    assert.equal(getIndianFinancialYear(new Date(2026, 2, 31)), '2025-26');
    assert.equal(getIndianFinancialYear(new Date(2026, 3, 1)), '2026-27');
    assert.equal(getIndianFinancialYear(new Date(2026, 11, 17)), '2026-27');
  });
});
