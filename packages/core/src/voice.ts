import type { ReminderKind, ReminderRule } from '@family-checkin/contracts';

/**
 * Voice reminders (PRD story 7, issue #7): the phone's own dictation turns speech into text, and
 * this deterministic parser turns the text into a reminder draft. No speech API, no model, no
 * network: the same words always give the same draft, and every draft goes through a confirm
 * screen. The parser never invents anything. A medicine name comes only from the words spoken;
 * when they hold no name, or a time could be morning or evening, it says so and the app asks.
 */

export type VoiceLanguage = 'en' | 'hi' | 'es' | 'te';

export type VoiceIssue =
  | { type: 'no_time' }
  /** "at 9" with no morning/evening word: the app offers both and asks. */
  | { type: 'ambiguous_time'; options: [string, string] }
  /** A medicine reminder with no name in what was said. The name is never guessed. */
  | { type: 'no_name' };

export interface VoiceDraft {
  heard: string;
  kind: ReminderKind;
  /** Words from the speech itself, or null to use the template's translated name. */
  title: string | null;
  times: string[];
  repeat: ReminderRule['repeat'];
  /** 1 when the speech said "tomorrow". */
  startOffsetDays: 0 | 1;
  issues: VoiceIssue[];
}

type Daypart = 'am' | 'pm' | 'night' | 'noon' | 'midnight';
type Phrase = readonly string[];

interface Lexicon {
  /** Inflected languages: keywords match as word prefixes ("सोमवार" in "सोमवारको"). */
  inflected: boolean;
  numbers: Record<string, number>;
  dayparts: Record<string, Daypart>;
  /** Words that mark the number next to them as a clock time ("at", "बजे", "las", "గంటలకు"). */
  cues: readonly string[];
  /** Words that may sit between a number and its cue or daypart ("de la", "को"). */
  connectors: readonly string[];
  /** Words after the hour that introduce minutes ("बजकर"), and minute units. */
  minuteIntro: readonly string[];
  minuteUnits: readonly string[];
  /** Before the hour: "half past 9" → +30, "quarter to 9" → -15. */
  fractionsBefore: readonly (readonly [Phrase, number])[];
  /** After the hour: "9 y media" → +30. */
  fractionsAfter: readonly (readonly [Phrase, number])[];
  daily: readonly Phrase[];
  every: readonly string[];
  dayUnits: readonly string[];
  everyOther: readonly Phrase[];
  weekdays: Record<string, number>;
  weekdayGroups: readonly (readonly [Phrase, readonly number[]])[];
  tomorrow: readonly string[];
  today: readonly string[];
  once: readonly string[];
  /** Ordered: the first kind with a keyword in the speech wins. */
  kinds: readonly (readonly [ReminderKind, readonly Phrase[]])[];
  /** Words that only say "medicine", not which one. */
  genericMedicine: readonly string[];
  filler: readonly string[];
}

const WEEK = [1, 2, 3, 4, 5];
const WEEKEND = [6, 7];

const en: Lexicon = {
  inflected: false,
  numbers: {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
  },
  dayparts: {
    am: 'am',
    morning: 'am',
    mornings: 'am',
    pm: 'pm',
    afternoon: 'pm',
    afternoons: 'pm',
    evening: 'pm',
    evenings: 'pm',
    night: 'night',
    nights: 'night',
    tonight: 'night',
    noon: 'noon',
    midday: 'noon',
    midnight: 'midnight',
  },
  cues: ['at', "o'clock", 'oclock', 'o’clock'],
  connectors: ['in', 'the', 'at', 'every', 'each', "o'clock", 'oclock', 'o’clock'],
  minuteIntro: [],
  minuteUnits: ['minutes'],
  fractionsBefore: [
    [['half', 'past'], 30],
    [['quarter', 'past'], 15],
    [['quarter', 'to'], -15],
  ],
  fractionsAfter: [],
  daily: [['every', 'day'], ['daily'], ['everyday'], ['each', 'day']],
  every: ['every', 'each'],
  dayUnits: ['day', 'days'],
  everyOther: [
    ['every', 'other', 'day'],
    ['alternate', 'days'],
  ],
  weekdays: {
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
    sunday: 7,
  },
  weekdayGroups: [
    [['weekdays'], WEEK],
    [['weekday'], WEEK],
    [['weekends'], WEEKEND],
    [['weekend'], WEEKEND],
  ],
  tomorrow: ['tomorrow'],
  today: ['today'],
  once: ['once'],
  kinds: [
    ['eye_drops', [['eye', 'drop'], ['eyedrop']]],
    [
      'medicine',
      [
        ['tablet'],
        ['pill'],
        ['medicine'],
        ['medication'],
        ['meds'],
        ['capsule'],
        ['insulin'],
        ['syrup'],
        ['vitamin'],
      ],
    ],
    ['blood_pressure', [['bp'], ['blood', 'pressure']]],
    ['sugar', [['sugar'], ['glucose']]],
    ['water', [['water']]],
    ['walk', [['walk'], ['exercise'], ['yoga']]],
    ['appointment', [['appointment'], ['doctor']]],
    ['bill', [['bill'], ['rent'], ['payment']]],
    ['call_family', [['call']]],
  ],
  genericMedicine: [
    'medicine',
    'medicines',
    'medication',
    'medications',
    'meds',
    'tablet',
    'tablets',
    'pill',
    'pills',
    'capsule',
    'capsules',
    'dose',
  ],
  filler: [
    'remind',
    'reminder',
    'me',
    'to',
    'take',
    'my',
    'her',
    'his',
    'mom',
    'dad',
    'please',
    'a',
    'an',
    'the',
    'and',
    'of',
    'on',
    'for',
    'set',
    'about',
    'check',
    'drink',
    'go',
    'pay',
    'have',
    'should',
    'needs',
    'need',
    'with',
    'every',
    'each',
    'in',
  ],
};

const hi: Lexicon = {
  inflected: true,
  numbers: {
    एक: 1,
    दो: 2,
    तीन: 3,
    चार: 4,
    पांच: 5,
    छह: 6,
    छः: 6,
    सात: 7,
    आठ: 8,
    नौ: 9,
    दस: 10,
    ग्यारह: 11,
    बारह: 12,
  },
  dayparts: { सुबह: 'am', सवेरे: 'am', दोपहर: 'pm', शाम: 'pm', रात: 'night' },
  cues: ['बजे', 'बजकर'],
  connectors: ['को', 'के', 'में', 'हर'],
  minuteIntro: ['बजकर'],
  minuteUnits: ['मिनट'],
  fractionsBefore: [
    [['साढे'], 30],
    [['सवा'], 15],
    [['पौने'], -15],
  ],
  fractionsAfter: [],
  daily: [['रोज'], ['रोजाना'], ['प्रतिदिन'], ['हर', 'दिन'], ['हर', 'रोज'], ['रोज़']],
  every: ['हर', 'प्रति'],
  dayUnits: ['दिन'],
  everyOther: [
    ['हर', 'दूसरे', 'दिन'],
    ['एक', 'दिन', 'छोड़कर'],
  ],
  weekdays: {
    सोमवार: 1,
    मंगलवार: 2,
    बुधवार: 3,
    गुरुवार: 4,
    बृहस्पतिवार: 4,
    शुक्रवार: 5,
    शनिवार: 6,
    रविवार: 7,
    इतवार: 7,
  },
  weekdayGroups: [],
  tomorrow: ['कल'],
  today: ['आज'],
  once: [],
  kinds: [
    ['eye_drops', [['आंख'], ['आई', 'ड्रॉप']]],
    ['medicine', [['दवा'], ['गोली'], ['टैबलेट'], ['कैप्सूल'], ['इंसुलिन'], ['सिरप'], ['विटामिन']]],
    ['blood_pressure', [['बीपी'], ['ब्लड', 'प्रेशर'], ['रक्तचाप']]],
    ['sugar', [['शुगर']]],
    ['water', [['पानी']]],
    ['walk', [['टहल'], ['सैर'], ['वॉक'], ['घूम'], ['योग']]],
    ['appointment', [['डॉक्टर'], ['अपॉइंटमेंट']]],
    ['bill', [['बिल'], ['किराया']]],
    ['call_family', [['फोन'], ['कॉल']]],
  ],
  genericMedicine: ['दवा', 'दवाई', 'दवाइयां', 'गोली', 'गोलियां', 'टैबलेट'],
  filler: [
    'मुझे',
    'याद',
    'दिलाना',
    'दिलाओ',
    'दिलाएं',
    'दिला',
    'दो',
    'देना',
    'की',
    'का',
    'के',
    'को',
    'लेनी',
    'लेना',
    'लेने',
    'है',
    'हैं',
    'और',
    'पर',
    'में',
    'मां',
    'माँ',
    'पापा',
    'अपनी',
    'अपना',
    'करना',
    'करने',
    'पीना',
    'जाना',
    'भरना',
    'हर',
  ],
};

const es: Lexicon = {
  inflected: false,
  numbers: {
    una: 1,
    uno: 1,
    dos: 2,
    tres: 3,
    cuatro: 4,
    cinco: 5,
    seis: 6,
    siete: 7,
    ocho: 8,
    nueve: 9,
    diez: 10,
    once: 11,
    doce: 12,
  },
  // "mañana" after "la" is "morning"; on its own it is "tomorrow" (rewritten before matching).
  dayparts: {
    '@manana': 'am',
    madrugada: 'am',
    tarde: 'pm',
    tardes: 'pm',
    noche: 'night',
    noches: 'night',
    mediodia: 'noon',
    medianoche: 'midnight',
  },
  cues: ['las', 'la', 'horas'],
  connectors: ['de', 'la', 'las', 'por', 'en', 'a', 'cada', 'todas'],
  minuteIntro: [],
  minuteUnits: ['minutos'],
  fractionsBefore: [],
  fractionsAfter: [
    [['y', 'media'], 30],
    [['y', 'cuarto'], 15],
    [['menos', 'cuarto'], -15],
  ],
  daily: [
    ['todos', 'los', 'dias'],
    ['cada', 'dia'],
    ['diario'],
    ['diariamente'],
    ['a', 'diario'],
    ['todas', 'las', 'noches'],
    ['todas', 'las', '@manana'],
    ['todas', 'las', 'mananas'],
    ['todas', 'las', 'tardes'],
  ],
  every: ['cada'],
  dayUnits: ['dia', 'dias'],
  everyOther: [
    ['dia', 'por', 'medio'],
    ['un', 'dia', 'si', 'y', 'otro', 'no'],
  ],
  weekdays: {
    lunes: 1,
    martes: 2,
    miercoles: 3,
    jueves: 4,
    viernes: 5,
    sabado: 6,
    domingo: 7,
  },
  weekdayGroups: [
    [['entre', 'semana'], WEEK],
    [['fines', 'de', 'semana'], WEEKEND],
    [['fin', 'de', 'semana'], WEEKEND],
  ],
  tomorrow: ['manana'],
  today: ['hoy'],
  once: [],
  kinds: [
    ['eye_drops', [['gotas']]],
    [
      'medicine',
      [
        ['pastilla'],
        ['pildora'],
        ['medicina'],
        ['medicamento'],
        ['capsula'],
        ['insulina'],
        ['jarabe'],
        ['tableta'],
        ['vitamina'],
      ],
    ],
    ['blood_pressure', [['presion'], ['tension']]],
    ['sugar', [['azucar'], ['glucosa']]],
    ['water', [['agua']]],
    ['walk', [['caminar'], ['caminata'], ['pasear'], ['paseo']]],
    ['appointment', [['cita'], ['medico']]],
    ['bill', [['factura'], ['recibo'], ['pagar'], ['pago'], ['alquiler']]],
    ['call_family', [['llamar'], ['llamada']]],
  ],
  genericMedicine: [
    'medicina',
    'medicinas',
    'pastilla',
    'pastillas',
    'medicamento',
    'medicamentos',
    'pildora',
    'pildoras',
    'tableta',
    'tabletas',
  ],
  filler: [
    'recuerdame',
    'recordar',
    'recordarme',
    'recuerda',
    'que',
    'tome',
    'tomar',
    'toma',
    'mi',
    'mis',
    'su',
    'el',
    'la',
    'los',
    'las',
    'de',
    'del',
    'a',
    'al',
    'y',
    'por',
    'favor',
    'en',
    'para',
    'beber',
    'medir',
    'ir',
    'mama',
    'papa',
    'cada',
    'todos',
    'todas',
  ],
};

const te: Lexicon = {
  inflected: true,
  numbers: {
    ఒకటి: 1,
    రెండు: 2,
    మూడు: 3,
    నాలుగు: 4,
    ఐదు: 5,
    ఆరు: 6,
    ఏడు: 7,
    ఎనిమిది: 8,
    తొమ్మిది: 9,
    పది: 10,
    పదకొండు: 11,
    పన్నెండు: 12,
  },
  dayparts: {
    ఉదయం: 'am',
    పొద్దున: 'am',
    మధ్యాహ్నం: 'pm',
    సాయంత్రం: 'pm',
    రాత్రి: 'night',
  },
  cues: ['గంటలకు', 'గంటకు', 'గంటలు', 'గంట'],
  connectors: ['ప్రతి'],
  minuteIntro: [],
  minuteUnits: ['నిమిషాలకు', 'నిమిషాలు'],
  fractionsBefore: [],
  fractionsAfter: [],
  daily: [['ప్రతిరోజు'], ['ప్రతి', 'రోజు'], ['రోజూ'], ['ప్రతిరోజూ']],
  every: ['ప్రతి'],
  dayUnits: ['రోజు'],
  everyOther: [['రోజు', 'విడిచి', 'రోజు']],
  weekdays: {
    సోమవార: 1,
    మంగళవార: 2,
    బుధవార: 3,
    గురువార: 4,
    శుక్రవార: 5,
    శనివార: 6,
    ఆదివార: 7,
  },
  weekdayGroups: [],
  tomorrow: ['రేపు'],
  today: ['ఈరోజు'],
  once: [],
  kinds: [
    ['eye_drops', [['కంటి'], ['ఐ', 'డ్రాప్స్']]],
    ['medicine', [['మాత్ర'], ['మందు'], ['టాబ్లెట్'], ['ఇన్సులిన్'], ['సిరప్'], ['విటమిన్']]],
    ['blood_pressure', [['బీపీ']]],
    ['sugar', [['షుగర్'], ['చక్కెర']]],
    ['water', [['నీళ్ళు'], ['నీళ్లు'], ['నీరు']]],
    ['walk', [['నడక'], ['వాకింగ్'], ['నడవ'], ['యోగా']]],
    ['appointment', [['డాక్టర్'], ['అపాయింట్']]],
    ['bill', [['బిల్లు'], ['బిల్'], ['అద్దె']]],
    ['call_family', [['ఫోన్'], ['కాల్']]],
  ],
  genericMedicine: ['మందు', 'మందులు', 'మాత్ర', 'మాత్రలు', 'టాబ్లెట్'],
  filler: [
    'నాకు',
    'గుర్తు',
    'చేయి',
    'చెయ్యి',
    'చేయండి',
    'చేయు',
    'వేసుకోవాలి',
    'వేసుకో',
    'వేసుకోవడం',
    'తీసుకో',
    'తీసుకోవాలి',
    'కి',
    'కు',
    'మరియు',
    'అమ్మ',
    'నాన్న',
    'తాగాలి',
    'తాగు',
    'కట్టాలి',
    'వెళ్ళాలి',
    'ప్రతి',
  ],
};

export const VOICE_LEXICONS: Record<VoiceLanguage, Lexicon> = { en, hi, es, te };

/**
 * Lower case; strips Latin accents, the Devanagari nukta and candrabindu differences, so that
 * "Miércoles", "miercoles", "रोज़" and "रोज" match. Applied to the speech and to every keyword.
 */
export function normalizeWord(s: string): string {
  return s.normalize('NFD').replace(/[̀-़ͯ]/g, '').replace(/ँ/g, 'ं').replace(/[’]/g, "'").toLowerCase();
}

function asciiDigits(s: string): string {
  return s
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[౦-౯]/g, (d) => String(d.charCodeAt(0) - 0x0c66));
}

const TOKEN = /\d{1,2}[:.]\d{2}|\d+|[\p{L}\p{M}\p{Cf}'’]+/gu; // Cf: Telugu ZWNJ inside words

interface Token {
  raw: string;
  word: string;
}

function tokenize(text: string, lang: VoiceLanguage): Token[] {
  const prepared = asciiDigits(text)
    .replace(/\b([ap])\.\s?m\.?/gi, '$1m')
    .replace(/(\d)\s?([ap]m)\b/gi, '$1 $2');
  const merged = lang === 'te' ? prepared.replace(/ఈ\s+రోజు/g, 'ఈరోజు') : prepared;
  const tokens = (merged.match(TOKEN) ?? []).map((raw) => ({ raw, word: normalizeWord(raw) }));
  if (lang === 'es') {
    // "la mañana" = the morning; "mañana" on its own = tomorrow.
    tokens.forEach((tok, i) => {
      if (tok.word === 'manana' && tokens[i - 1]?.word === 'la') tok.word = '@manana';
    });
  }
  return tokens;
}

interface Ctx {
  lex: Lexicon;
  tokens: Token[];
  used: boolean[];
}

function matches(ctx: Ctx, word: string | undefined, key: string, allowPrefix: boolean): boolean {
  if (word === undefined) return false;
  const k = normalizeWord(key);
  if (word === k) return true;
  return allowPrefix && ctx.lex.inflected && k.length >= 2 && word.startsWith(k);
}

/** Where the phrase starts at token i, the number of tokens it spans, else 0. */
function phraseAt(ctx: Ctx, i: number, phrase: Phrase, prefix: boolean): number {
  for (let j = 0; j < phrase.length; j += 1) {
    const key = phrase[j];
    if (key === undefined || ctx.used[i + j]) return 0;
    if (!matches(ctx, ctx.tokens[i + j]?.word, key, prefix)) return 0;
  }
  return phrase.length;
}

function consume(ctx: Ctx, from: number, count: number): void {
  for (let j = from; j < from + count; j += 1) ctx.used[j] = true;
}

function numberAt(ctx: Ctx, i: number): number | null {
  const tok = ctx.tokens[i];
  if (!tok || ctx.used[i]) return null;
  if (/^\d+$/.test(tok.word)) return Number(tok.word);
  const n = ctx.lex.numbers[tok.word];
  return n ?? null;
}

function anyKey(ctx: Ctx, word: string | undefined, keys: readonly string[]): boolean {
  return keys.some((k) => matches(ctx, word, k, true));
}

function daypartOf(ctx: Ctx, word: string | undefined): Daypart | null {
  if (word === undefined) return null;
  for (const [key, part] of Object.entries(ctx.lex.dayparts)) {
    if (matches(ctx, word, key, true)) return part;
  }
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');

function applyDaypart(hour: number, part: Daypart | null): number | null {
  if (hour >= 13 || hour === 0) return hour;
  switch (part) {
    case 'am':
      return hour === 12 ? 0 : hour;
    case 'pm':
    case 'noon':
      return hour === 12 ? 12 : hour + 12;
    case 'night':
      if (hour === 12) return 0;
      return hour <= 4 ? hour : hour + 12;
    case 'midnight':
      return hour === 12 ? 0 : hour;
    case null:
      return null;
  }
}

interface RepeatResult {
  repeat: ReminderRule['repeat'] | null;
  tomorrow: boolean;
  today: boolean;
}

function parseRepeat(ctx: Ctx): RepeatResult {
  const { lex, tokens } = ctx;
  let repeat: ReminderRule['repeat'] | null = null;
  let tomorrow = false;
  let today = false;
  const days = new Set<number>();

  for (let i = 0; i < tokens.length; i += 1) {
    if (ctx.used[i]) continue;
    // every N days
    if (anyKey(ctx, tokens[i]?.word, lex.every)) {
      const n = numberAt(ctx, i + 1);
      if (n !== null && anyKey(ctx, tokens[i + 2]?.word, lex.dayUnits)) {
        consume(ctx, i, 3);
        repeat = n <= 1 ? { type: 'daily' } : { type: 'interval', everyDays: Math.min(n, 365) };
        continue;
      }
    }
    // "every N days" in Telugu: ప్రతి 2 రోజులకు is covered above; "2 రోజులకు ఒకసారి" too:
    const n = numberAt(ctx, i);
    if (n !== null && lex.inflected && anyKey(ctx, tokens[i + 1]?.word, lex.dayUnits)) {
      const before = tokens[i - 1]?.word;
      if (before !== undefined && anyKey(ctx, before, lex.every)) {
        consume(ctx, i - 1, 3);
        repeat = n <= 1 ? { type: 'daily' } : { type: 'interval', everyDays: Math.min(n, 365) };
        continue;
      }
    }
    for (const phrase of lex.everyOther) {
      const len = phraseAt(ctx, i, phrase, true);
      if (len) {
        consume(ctx, i, len);
        repeat = { type: 'interval', everyDays: 2 };
      }
    }
    for (const [phrase, group] of lex.weekdayGroups) {
      const len = phraseAt(ctx, i, phrase, true);
      if (len) {
        consume(ctx, i, len);
        group.forEach((d) => days.add(d));
      }
    }
  }
  for (let i = 0; i < tokens.length; i += 1) {
    if (ctx.used[i]) continue;
    for (const phrase of lex.daily) {
      const len = phraseAt(ctx, i, phrase, false);
      if (len) {
        consume(ctx, i, len);
        repeat ??= { type: 'daily' };
        break;
      }
    }
    if (ctx.used[i]) continue;
    // "every night", "हर सुबह": daily; the daypart word stays for the time parser.
    if (anyKey(ctx, tokens[i]?.word, lex.every) && daypartOf(ctx, tokens[i + 1]?.word)) {
      ctx.used[i] = true;
      repeat ??= { type: 'daily' };
      continue;
    }
    for (const [name, day] of Object.entries(lex.weekdays)) {
      if (matches(ctx, tokens[i]?.word, name, true) || tokens[i]?.word.startsWith(name)) {
        days.add(day);
        ctx.used[i] = true;
        break;
      }
    }
    if (ctx.used[i]) continue;
    if (lex.tomorrow.some((k) => tokens[i]?.word === normalizeWord(k))) {
      tomorrow = true;
      ctx.used[i] = true;
    } else if (lex.today.some((k) => tokens[i]?.word === normalizeWord(k))) {
      today = true;
      ctx.used[i] = true;
    } else if (lex.once.some((k) => tokens[i]?.word === normalizeWord(k))) {
      repeat ??= { type: 'once' };
      ctx.used[i] = true;
    }
  }
  if (days.size > 0) {
    repeat = days.size === 7 ? { type: 'daily' } : { type: 'weekdays', days: [...days].sort() };
  }
  return { repeat, tomorrow, today };
}

interface TimeResult {
  times: string[];
  ambiguous: [string, string][];
}

function isCue(ctx: Ctx, i: number): boolean {
  return anyKey(ctx, ctx.tokens[i]?.word, ctx.lex.cues);
}
function isConnector(ctx: Ctx, i: number): boolean {
  const w = ctx.tokens[i]?.word;
  return w !== undefined && ctx.lex.connectors.some((c) => w === normalizeWord(c));
}

/** Walks out from the number over connector words; true when it reaches a cue or daypart. */
function hasClockContext(ctx: Ctx, i: number): boolean {
  for (const step of [-1, 1]) {
    for (let k = 1, j = i + step; k <= 3; k += 1, j += step) {
      if (j < 0 || j >= ctx.tokens.length) break;
      if (isCue(ctx, j) || daypartOf(ctx, ctx.tokens[j]?.word)) return true;
      if (!isConnector(ctx, j)) break;
    }
  }
  return false;
}

/** The nearest morning/evening word, walking over connectors, cues and minute words. */
function nearestDaypart(ctx: Ctx, i: number, span: number): Daypart | null {
  let best: { part: Daypart; dist: number } | null = null;
  for (const step of [1, -1]) {
    const start = step === 1 ? i + span - 1 : i;
    for (let k = 1, j = start + step; k <= 4; k += 1, j += step) {
      if (j < 0 || j >= ctx.tokens.length) break;
      const part = daypartOf(ctx, ctx.tokens[j]?.word);
      if (part) {
        if (!best || k < best.dist) best = { part, dist: k };
        break;
      }
      const passable =
        isConnector(ctx, j) ||
        isCue(ctx, j) ||
        anyKey(ctx, ctx.tokens[j]?.word, ctx.lex.minuteUnits) ||
        anyKey(ctx, ctx.tokens[j]?.word, ctx.lex.every) ||
        ctx.used[j] === true; // repeat words already read ("every weekday morning")
      if (!passable) break;
    }
  }
  return best?.part ?? null;
}

function parseTimes(ctx: Ctx): TimeResult {
  const { lex, tokens } = ctx;
  const times: string[] = [];
  const ambiguous: [string, string][] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    if (ctx.used[i]) continue;
    const tok = tokens[i];
    if (!tok) continue;

    let hour: number;
    let minute = 0;
    let span = 1;
    let offset = 0;
    let before = 0;

    const hm = /^(\d{1,2})[:.](\d{2})$/.exec(tok.word);
    if (hm) {
      hour = Number(hm[1]);
      minute = Number(hm[2]);
    } else {
      const n = numberAt(ctx, i);
      if (n === null) continue;
      for (const [phrase, delta] of lex.fractionsBefore) {
        const len = phrase.length;
        if (i - len >= 0 && phraseAt(ctx, i - len, phrase, true) === len) {
          before = len;
          offset = delta;
        }
      }
      for (const [phrase, delta] of lex.fractionsAfter) {
        const len = phraseAt(ctx, i + 1, phrase, true);
        if (len) {
          span += len;
          offset = delta;
        }
      }
      if (!before && span === 1 && !hasClockContext(ctx, i)) continue;
      hour = n;
      // "9 30 pm", "9 बजकर 30 मिनट"
      let j = i + span;
      if (anyKey(ctx, tokens[j]?.word, lex.minuteIntro)) j += 1;
      const mins = tokens[j];
      if (offset === 0 && mins && /^\d{2}$/.test(mins.word) && Number(mins.word) < 60) {
        minute = Number(mins.word);
        span = j - i + 1;
        if (anyKey(ctx, tokens[i + span]?.word, lex.minuteUnits)) span += 1;
      }
    }
    if (hour > 23 || minute > 59) continue;

    const hour24 = applyDaypart(hour, nearestDaypart(ctx, i, span));
    consume(ctx, i - before, span + before);
    if (isCue(ctx, i - 1)) ctx.used[i - 1] = true;
    if (isCue(ctx, i + span)) ctx.used[i + span] = true;
    if (hour24 === null) {
      const am = wrap((hour % 12) * 60 + minute + offset);
      ambiguous.push([clock(am), clock(wrap(am + 720))]);
    } else {
      times.push(clock(wrap(hour24 * 60 + minute + offset)));
    }
  }

  // "at noon", "a medianoche" with no number.
  tokens.forEach((tok, i) => {
    if (ctx.used[i]) return;
    const part = daypartOf(ctx, tok.word);
    if (part === 'noon' || part === 'midnight') {
      times.push(part === 'noon' ? '12:00' : '00:00');
      ctx.used[i] = true;
    }
  });
  // Daypart words have done their job.
  tokens.forEach((tok, i) => {
    if (!ctx.used[i] && daypartOf(ctx, tok.word)) ctx.used[i] = true;
    if (!ctx.used[i] && isCue(ctx, i)) ctx.used[i] = true;
  });
  return { times: [...new Set(times)].sort(), ambiguous };
}

function wrap(minutes: number): number {
  return ((minutes % 1440) + 1440) % 1440;
}

function clock(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

function detectKind(ctx: Ctx): ReminderKind {
  for (const [kind, phrases] of ctx.lex.kinds) {
    for (let i = 0; i < ctx.tokens.length; i += 1) {
      for (const phrase of phrases) {
        const ok = phrase.every((key, j) => {
          const w = ctx.tokens[i + j]?.word;
          return w !== undefined && (w === normalizeWord(key) || w.startsWith(normalizeWord(key)));
        });
        // Two-letter keys ("bp") only as whole words.
        const whole = phrase.every((k, j) => k.length > 2 || ctx.tokens[i + j]?.word === k);
        if (ok && whole) return kind;
      }
    }
  }
  return 'custom';
}

function kindWord(ctx: Ctx, word: string): boolean {
  return ctx.lex.kinds.some(([, phrases]) =>
    phrases.some((p) =>
      p.some((k) => word === normalizeWord(k) || word.startsWith(normalizeWord(k))),
    ),
  );
}

/** Parses dictated text into a reminder draft. Pure and deterministic. */
export function parseVoiceReminder(text: string, lang: VoiceLanguage): VoiceDraft {
  const tokens = tokenize(text, lang);
  const ctx: Ctx = { lex: VOICE_LEXICONS[lang], tokens, used: tokens.map(() => false) };

  const kind = detectKind(ctx);
  const rep = parseRepeat(ctx);
  const { times, ambiguous } = parseTimes(ctx);

  const filler = new Set(ctx.lex.filler.map(normalizeWord));
  const rest = tokens.filter((tok, i) => !ctx.used[i] && !filler.has(tok.word));
  const generic = new Set(ctx.lex.genericMedicine.map(normalizeWord));

  const issues: VoiceIssue[] = [];
  let title: string | null;
  if (kind === 'medicine') {
    const named = rest.some((tok) => !generic.has(tok.word));
    title = named ? rest.map((t) => t.raw).join(' ') : null;
    if (!named) issues.push({ type: 'no_name' });
  } else if (kind === 'custom') {
    title = rest.length ? rest.map((t) => t.raw).join(' ') : null;
  } else {
    title = rest.some((tok) => !kindWord(ctx, tok.word)) ? rest.map((t) => t.raw).join(' ') : null;
  }
  if (title) title = title.charAt(0).toUpperCase() + title.slice(1);

  for (const options of ambiguous) issues.push({ type: 'ambiguous_time', options });
  if (times.length === 0 && ambiguous.length === 0) issues.push({ type: 'no_time' });

  const oneOff = kind === 'appointment' || kind === 'bill';
  const repeat =
    rep.repeat ?? (rep.tomorrow || rep.today || oneOff ? { type: 'once' } : { type: 'daily' });
  return {
    heard: text,
    kind,
    title,
    times,
    repeat,
    startOffsetDays: rep.tomorrow ? 1 : 0,
    issues,
  };
}

/** The confirm screen's rule, or null while something is still unanswered. */
export function ruleFromVoiceDraft(draft: VoiceDraft, parentToday: string): ReminderRule | null {
  if (draft.issues.length > 0 || draft.times.length === 0) return null;
  const start = addDaysIso(parentToday, draft.startOffsetDays);
  return {
    version: 1,
    times: draft.times.slice(0, 12),
    repeat: draft.repeat,
    startDate: start,
    endDate: draft.repeat.type === 'once' ? start : null,
  };
}

/** Answers an ambiguous-time question with the option the person picked. */
export function resolveVoiceTime(draft: VoiceDraft, index: number, choice: string): VoiceDraft {
  let seen = -1;
  const issues = draft.issues.filter((issue) => {
    if (issue.type !== 'ambiguous_time') return true;
    seen += 1;
    return seen !== index;
  });
  return { ...draft, issues, times: [...new Set([...draft.times, choice])].sort() };
}

/** Supplies the medicine name the person typed (or spoke again) on the confirm screen. */
export function nameVoiceDraft(draft: VoiceDraft, title: string): VoiceDraft {
  const clean = title.trim();
  if (!clean) return draft;
  return { ...draft, title: clean, issues: draft.issues.filter((i) => i.type !== 'no_name') };
}

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
