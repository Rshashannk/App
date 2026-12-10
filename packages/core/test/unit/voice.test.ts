import { describe, expect, it } from 'vitest';
import { reminderRule } from '@family-checkin/contracts';
import {
  nameVoiceDraft,
  parseVoiceReminder,
  resolveVoiceTime,
  ruleFromVoiceDraft,
  type VoiceDraft,
  type VoiceIssue,
  type VoiceLanguage,
} from '../../src/voice';

interface Case {
  said: string;
  kind: VoiceDraft['kind'];
  title: string | null;
  times: string[];
  repeat: VoiceDraft['repeat'];
  issues?: VoiceIssue[];
  tomorrow?: boolean;
}

const daily = { type: 'daily' } as const;
const once = { type: 'once' } as const;
const every = (n: number) => ({ type: 'interval', everyDays: n }) as const;
const on = (...days: number[]) => ({ type: 'weekdays', days }) as const;
const noName: VoiceIssue = { type: 'no_name' };
const noTime: VoiceIssue = { type: 'no_time' };
const either = (a: string, b: string): VoiceIssue => ({ type: 'ambiguous_time', options: [a, b] });

const TABLES: Record<VoiceLanguage, Case[]> = {
  en: [
    {
      said: 'BP tablet every night at 9',
      kind: 'medicine',
      title: 'BP tablet',
      times: ['21:00'],
      repeat: daily,
    },
    {
      said: 'Metformin 500 at 8 am and 8 pm',
      kind: 'custom',
      title: 'Metformin 500',
      times: ['08:00', '20:00'],
      repeat: daily,
    },
    {
      said: 'Remind me to take my medicine at 8 a.m.',
      kind: 'medicine',
      title: null,
      times: ['08:00'],
      repeat: daily,
      issues: [noName],
    },
    {
      said: 'Vitamin D tablet every Monday and Thursday at 9:30 am',
      kind: 'medicine',
      title: 'Vitamin D tablet',
      times: ['09:30'],
      repeat: on(1, 4),
    },
    {
      said: 'Walk every day at 7 in the morning',
      kind: 'walk',
      title: null,
      times: ['07:00'],
      repeat: daily,
    },
    {
      said: 'Drink water at 10 am, 1 pm and 4 pm',
      kind: 'water',
      title: null,
      times: ['10:00', '13:00', '16:00'],
      repeat: daily,
    },
    {
      said: 'Check sugar every 2 days at 7:30 am',
      kind: 'sugar',
      title: null,
      times: ['07:30'],
      repeat: every(2),
    },
    {
      said: 'Eye drops every other day at 9pm',
      kind: 'eye_drops',
      title: null,
      times: ['21:00'],
      repeat: every(2),
    },
    {
      said: 'Call Ravi on Sundays at 6 pm',
      kind: 'call_family',
      title: 'Call Ravi',
      times: ['18:00'],
      repeat: on(7),
    },
    {
      said: 'Doctor appointment tomorrow at 10 am',
      kind: 'appointment',
      title: null,
      times: ['10:00'],
      repeat: once,
      tomorrow: true,
    },
    {
      said: 'Insulin at half past 8 in the evening',
      kind: 'medicine',
      title: 'Insulin',
      times: ['20:30'],
      repeat: daily,
    },
    {
      said: 'Insulin at quarter to 9 pm',
      kind: 'medicine',
      title: 'Insulin',
      times: ['20:45'],
      repeat: daily,
    },
    {
      said: 'Thyroid pill at 6 every weekday morning',
      kind: 'medicine',
      title: 'Thyroid pill',
      times: ['06:00'],
      repeat: on(1, 2, 3, 4, 5),
    },
    {
      said: 'Yoga at 17:45 on weekends',
      kind: 'walk',
      title: null,
      times: ['17:45'],
      repeat: on(6, 7),
    },
    {
      said: 'Blood pressure at noon',
      kind: 'blood_pressure',
      title: null,
      times: ['12:00'],
      repeat: daily,
    },
    {
      said: 'BP tablet at 9',
      kind: 'medicine',
      title: 'BP tablet',
      times: [],
      repeat: daily,
      issues: [either('09:00', '21:00')],
    },
    {
      said: 'BP tablet every night',
      kind: 'medicine',
      title: 'BP tablet',
      times: [],
      repeat: daily,
      issues: [noTime],
    },
    {
      said: 'take 2 tablets of Dolo at 9 pm',
      kind: 'medicine',
      title: '2 tablets Dolo',
      times: ['21:00'],
      repeat: daily,
    },
  ],
  hi: [
    {
      said: 'रोज़ रात 9 बजे बीपी की गोली',
      kind: 'medicine',
      title: 'बीपी गोली',
      times: ['21:00'],
      repeat: daily,
    },
    {
      said: 'सुबह 8 बजे और रात 8 बजे दवा लेनी है',
      kind: 'medicine',
      title: null,
      times: ['08:00', '20:00'],
      repeat: daily,
      issues: [noName],
    },
    {
      said: 'थायरॉइड की गोली सुबह ६ बजे',
      kind: 'medicine',
      title: 'थायरॉइड गोली',
      times: ['06:00'],
      repeat: daily,
    },
    {
      said: 'साढ़े 9 बजे रात को इंसुलिन',
      kind: 'medicine',
      title: 'इंसुलिन',
      times: ['21:30'],
      repeat: daily,
    },
    {
      said: 'सवा सात बजे सुबह शुगर चेक',
      kind: 'sugar',
      title: 'शुगर चेक',
      times: ['07:15'],
      repeat: daily,
    },
    {
      said: 'पौने नौ बजे रात आंख की दवा',
      kind: 'eye_drops',
      title: null,
      times: ['20:45'],
      repeat: daily,
    },
    {
      said: 'हर 2 दिन सुबह 7 बजे टहलना',
      kind: 'walk',
      title: null,
      times: ['07:00'],
      repeat: every(2),
    },
    {
      said: 'हर दूसरे दिन शाम 5 बजे बीपी',
      kind: 'blood_pressure',
      title: null,
      times: ['17:00'],
      repeat: every(2),
    },
    {
      said: 'सोमवार और गुरुवार को शाम 6 बजे फोन करना',
      kind: 'call_family',
      title: null,
      times: ['18:00'],
      repeat: on(1, 4),
    },
    {
      said: 'कल सुबह 10 बजे डॉक्टर',
      kind: 'appointment',
      title: null,
      times: ['10:00'],
      repeat: once,
      tomorrow: true,
    },
    {
      said: 'हर सुबह 9 बजकर 30 मिनट पर विटामिन की गोली',
      kind: 'medicine',
      title: 'विटामिन गोली',
      times: ['09:30'],
      repeat: daily,
    },
    {
      said: '9 बजे बीपी की गोली',
      kind: 'medicine',
      title: 'बीपी गोली',
      times: [],
      repeat: daily,
      issues: [either('09:00', '21:00')],
    },
  ],
  es: [
    {
      said: 'Pastilla de la presión todas las noches a las 9',
      kind: 'medicine',
      title: 'Pastilla presión',
      times: ['21:00'],
      repeat: daily,
    },
    {
      said: 'Recuérdame tomar la medicina a las 8 de la mañana',
      kind: 'medicine',
      title: null,
      times: ['08:00'],
      repeat: daily,
      issues: [noName],
    },
    {
      said: 'Insulina a las 9 y media de la noche',
      kind: 'medicine',
      title: 'Insulina',
      times: ['21:30'],
      repeat: daily,
    },
    {
      said: 'Metformina a las 7 y cuarto de la mañana todos los días',
      kind: 'custom',
      title: 'Metformina',
      times: ['07:15'],
      repeat: daily,
    },
    {
      said: 'Gotas para los ojos a las 9 menos cuarto de la noche',
      kind: 'eye_drops',
      title: 'Gotas ojos',
      times: ['20:45'],
      repeat: daily,
    },
    {
      said: 'Caminar cada 2 días a las 7 de la mañana',
      kind: 'walk',
      title: null,
      times: ['07:00'],
      repeat: every(2),
    },
    {
      said: 'Medir el azúcar cada dos días a las 8 de la mañana',
      kind: 'sugar',
      title: null,
      times: ['08:00'],
      repeat: every(2),
    },
    {
      said: 'Llamar a Rosa los lunes y jueves a las 6 de la tarde',
      kind: 'call_family',
      title: 'Llamar Rosa',
      times: ['18:00'],
      repeat: on(1, 4),
    },
    {
      said: 'Cita con el médico mañana a las 10 de la mañana',
      kind: 'appointment',
      title: 'Cita con médico',
      times: ['10:00'],
      repeat: once,
      tomorrow: true,
    },
    { said: 'Beber agua a mediodía', kind: 'water', title: null, times: ['12:00'], repeat: daily },
    {
      said: 'Pastilla de la tiroides a las 21:00 los miércoles',
      kind: 'medicine',
      title: 'Pastilla tiroides',
      times: ['21:00'],
      repeat: on(3),
    },
    {
      said: 'Pastilla de la presión a las 9',
      kind: 'medicine',
      title: 'Pastilla presión',
      times: [],
      repeat: daily,
      issues: [either('09:00', '21:00')],
    },
  ],
  te: [
    {
      said: 'ప్రతిరోజు రాత్రి 9 గంటలకు బీపీ మాత్ర',
      kind: 'medicine',
      title: 'బీపీ మాత్ర',
      times: ['21:00'],
      repeat: daily,
    },
    {
      said: 'ఉదయం 8 గంటలకు మందు వేసుకోవాలి',
      kind: 'medicine',
      title: null,
      times: ['08:00'],
      repeat: daily,
      issues: [noName],
    },
    {
      said: 'ఉదయం ౭ గంటలకు థైరాయిడ్ మాత్ర',
      kind: 'medicine',
      title: 'థైరాయిడ్ మాత్ర',
      times: ['07:00'],
      repeat: daily,
    },
    {
      said: 'రాత్రి 9:30 కి ఇన్సులిన్',
      kind: 'medicine',
      title: 'ఇన్సులిన్',
      times: ['21:30'],
      repeat: daily,
    },
    {
      said: 'ప్రతి 2 రోజులకు సాయంత్రం 5 గంటలకు షుగర్',
      kind: 'sugar',
      title: null,
      times: ['17:00'],
      repeat: every(2),
    },
    {
      said: 'రోజు విడిచి రోజు ఉదయం 6 గంటలకు నడక',
      kind: 'walk',
      title: null,
      times: ['06:00'],
      repeat: every(2),
    },
    {
      said: 'సోమవారం గురువారం సాయంత్రం 6 గంటలకు ఫోన్',
      kind: 'call_family',
      title: null,
      times: ['18:00'],
      repeat: on(1, 4),
    },
    {
      said: 'రేపు ఉదయం 10 గంటలకు డాక్టర్',
      kind: 'appointment',
      title: null,
      times: ['10:00'],
      repeat: once,
      tomorrow: true,
    },
    {
      said: 'ఈ రోజు సాయంత్రం 7 గంటలకు బిల్లు',
      kind: 'bill',
      title: null,
      times: ['19:00'],
      repeat: once,
    },
    {
      said: 'రోజూ మధ్యాహ్నం 1 గంటకు నీళ్ళు',
      kind: 'water',
      title: null,
      times: ['13:00'],
      repeat: daily,
    },
    {
      said: 'తొమ్మిది గంటలకు బీపీ మాత్ర',
      kind: 'medicine',
      title: 'బీపీ మాత్ర',
      times: [],
      repeat: daily,
      issues: [either('09:00', '21:00')],
    },
  ],
};

for (const [lang, cases] of Object.entries(TABLES)) {
  describe(`voice parser: ${lang}`, () => {
    it.each(cases)('$said', (c) => {
      const d = parseVoiceReminder(c.said, lang as VoiceLanguage);
      expect({
        kind: d.kind,
        title: d.title,
        times: d.times,
        repeat: d.repeat,
        issues: d.issues,
        tomorrow: d.startOffsetDays === 1,
      }).toEqual({
        kind: c.kind,
        title: c.title,
        times: c.times,
        repeat: c.repeat,
        issues: c.issues ?? [],
        tomorrow: c.tomorrow ?? false,
      });
    });
  });
}

describe('voice draft to rule', () => {
  it('gives a valid rule once nothing is left to ask', () => {
    const rule = ruleFromVoiceDraft(
      parseVoiceReminder('BP tablet every night at 9', 'en'),
      '2026-12-10',
    );
    expect(rule).toEqual({
      version: 1,
      times: ['21:00'],
      repeat: { type: 'daily' },
      startDate: '2026-12-10',
      endDate: null,
    });
    expect(reminderRule.safeParse(rule).success).toBe(true);
  });

  it('starts tomorrow and ends the same day for a one-off', () => {
    const rule = ruleFromVoiceDraft(
      parseVoiceReminder('Doctor appointment tomorrow at 10 am', 'en'),
      '2026-12-31',
    );
    expect(rule).toMatchObject({ startDate: '2027-01-01', endDate: '2027-01-01', repeat: once });
    expect(reminderRule.safeParse(rule).success).toBe(true);
  });

  it('refuses while a question is open, and accepts the answers', () => {
    let draft = parseVoiceReminder('Remind me to take my medicine at 9', 'en');
    expect(draft.issues).toEqual([noName, either('09:00', '21:00')]);
    expect(ruleFromVoiceDraft(draft, '2026-12-10')).toBeNull();

    draft = resolveVoiceTime(draft, 0, '21:00');
    expect(ruleFromVoiceDraft(draft, '2026-12-10')).toBeNull(); // the name is still missing
    expect(nameVoiceDraft(draft, '   ').issues).toEqual([noName]); // blank is not a name
    draft = nameVoiceDraft(draft, 'Amlodipine 5 mg');
    expect(draft.title).toBe('Amlodipine 5 mg');
    expect(ruleFromVoiceDraft(draft, '2026-12-10')?.times).toEqual(['21:00']);
  });

  it('never makes up a medicine name from nothing', () => {
    for (const said of [
      'medicine at 9 pm',
      'दवा रात 9 बजे',
      'medicina a las 9 de la noche',
      'రాత్రి 9 గంటలకు మందు',
    ]) {
      const lang: VoiceLanguage = /[a-z]/i.test(said)
        ? said.startsWith('medicina')
          ? 'es'
          : 'en'
        : /[ऀ-ॿ]/.test(said)
          ? 'hi'
          : 'te';
      const d = parseVoiceReminder(said, lang);
      expect(d.title).toBeNull();
      expect(d.issues).toContainEqual(noName);
    }
  });

  it('is deterministic', () => {
    const a = parseVoiceReminder('Vitamin D tablet every Monday and Thursday at 9:30 am', 'en');
    const b = parseVoiceReminder('Vitamin D tablet every Monday and Thursday at 9:30 am', 'en');
    expect(a).toEqual(b);
  });
});
