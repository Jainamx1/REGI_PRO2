/**
 * All money values are stored as integer paise (1 Rupee = 100 paise)
 * to avoid floating-point rounding bugs.
 */
export function formatIndianRupeesFromPaise(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error('Money amount must be a safe integer in paise');
  }
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const wholeRupees = Math.floor(abs / 100);
  const remPaise = abs % 100;

  const formattedWhole = formatIndianInteger(wholeRupees);
  const paiseStr = String(remPaise).padStart(2, '0');
  return `${negative ? '-' : ''}₹${formattedWhole}.${paiseStr}`;
}

export function formatIndianInteger(value: number): string {
  const str = String(Math.trunc(Math.abs(value)));
  if (str.length <= 3) return str;
  const lastThree = str.slice(-3);
  const rest = str.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${grouped},${lastThree}`;
}

/**
 * Converts integer paise into Indian English words (Rupees and Paise).
 */
export function paiseToEnglishWords(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new Error('Amount must be a non-negative safe integer in paise');
  }
  if (paise === 0) return 'Rupees Zero Only';

  const rupees = Math.floor(paise / 100);
  const remPaise = paise % 100;

  const parts: string[] = [];
  if (rupees > 0) {
    parts.push(`Rupees ${indianNumberToWords(rupees)}`);
  }
  if (remPaise > 0) {
    parts.push(`and ${indianNumberToWords(remPaise)} Paise`);
  }
  return `${parts.join(' ')} Only`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o === 0 ? TENS[t] : `${TENS[t]} ${ONES[o]}`;
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitWords(rem));
  return parts.join(' ');
}

function indianNumberToWords(num: number): string {
  if (num === 0) return 'Zero';
  const crore = Math.floor(num / 10_000_000);
  const lakh = Math.floor((num % 10_000_000) / 100_000);
  const thousand = Math.floor((num % 100_000) / 1_000);
  const remainder = num % 1_000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${indianNumberToWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitWords(remainder));
  return parts.join(' ');
}

/**
 * Converts integer paise into readable Indian Hindi words (Devanagari).
 */
export function paiseToHindiWords(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new Error('Amount must be a non-negative safe integer in paise');
  }
  const rupees = Math.floor(paise / 100);
  const remPaise = paise % 100;
  if (paise === 0) return 'शून्य रुपये मात्र';

  const parts: string[] = [];
  if (rupees > 0) {
    parts.push(`${indianNumberToHindiWords(rupees)} रुपये`);
  }
  if (remPaise > 0) {
    parts.push(`${hindiUnder100(remPaise)} पैसे`);
  }
  return `${parts.join(' ')} मात्र`;
}

const HI_ONES = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पन्द्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरेसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानबे', 'बानबे', 'तिरानबे', 'चौरानबे', 'पचानबे', 'छियानबे', 'सत्तानबे', 'अट्ठानबे', 'निन्यानबे',
];

function hindiUnder100(n: number): string {
  return HI_ONES[n] ?? String(n);
}

function hindiThreeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${HI_ONES[h]} सौ`);
  if (rem > 0) parts.push(hindiUnder100(rem));
  return parts.join(' ');
}

function indianNumberToHindiWords(num: number): string {
  if (num === 0) return HI_ONES[0];
  const crore = Math.floor(num / 10_000_000);
  const lakh = Math.floor((num % 10_000_000) / 100_000);
  const thousand = Math.floor((num % 100_000) / 1_000);
  const remainder = num % 1_000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${indianNumberToHindiWords(crore)} करोड़`);
  if (lakh > 0) parts.push(`${hindiUnder100(lakh)} लाख`);
  if (thousand > 0) parts.push(`${hindiUnder100(thousand)} हजार`);
  if (remainder > 0) parts.push(hindiThreeDigits(remainder));
  return parts.join(' ');
}

