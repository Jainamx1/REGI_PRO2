import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatIndianRupeesFromPaise,
  paiseToEnglishWords,
} from '../../shared/utils/money';

describe('Indian money formatting and words (integer paise)', () => {
  it('formats paise in Indian grouping style', () => {
    assert.equal(formatIndianRupeesFromPaise(0), '₹0.00');
    assert.equal(formatIndianRupeesFromPaise(105), '₹1.05');
    assert.equal(formatIndianRupeesFromPaise(123456700), '₹12,34,567.00');
    assert.equal(formatIndianRupeesFromPaise(1000000000), '₹1,00,00,000.00');
  });

  it('throws on non-integer paise to forbid floating-point money', () => {
    assert.throws(() => formatIndianRupeesFromPaise(12.34));
  });

  it('converts integer paise to Indian English words', () => {
    assert.equal(paiseToEnglishWords(0), 'Rupees Zero Only');
    assert.equal(
      paiseToEnglishWords(123456750),
      'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paise Only'
    );
  });
});
