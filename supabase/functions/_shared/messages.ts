// Visible notification text per event and language. Payloads carry only the event type, ids and
// the parent's display name (packages/contracts/src/push.ts), so no text here can leak health
// data. Each person gets the language they picked in the app (profiles.locale, via outbox_claim).

export const URGENT = new Set([
  'checkin_nudge',
  'family_alert',
  'backup_check',
  'alert_claimed',
  'test_alert',
]);

/** Data-only events: the phone re-syncs and shows nothing. */
export const SILENT = new Set(['reminders_changed']);

export const LOCALES = ['en', 'hi', 'es', 'te'] as const;
export type Locale = (typeof LOCALES)[number];

type Text = { title: string; body: string };
export interface Catalog {
  parentFallback: string;
  checkin_nudge: Text;
  family_alert: (name: string) => Text;
  alert_claimed: (name: string) => Text;
  backup_check: (name: string) => Text;
  alert_resolved: (name: string) => Text;
  test_alert: Text;
  reminders_changed: Text;
  other: Text;
}

// Every locale must implement every key: a missing translation fails `deno check` in CI.
export const CATALOGS: Record<Locale, Catalog> = {
  en: {
    parentFallback: 'Your parent',
    checkin_nudge: {
      title: 'Time to check in',
      body: "Tap I'm okay so your family knows you're fine.",
    },
    family_alert: (n) => ({
      title: `${n} hasn't checked in today`,
      body: 'Open the app to see what to do.',
    }),
    alert_claimed: (n) => ({ title: `Someone is calling ${n}`, body: 'Open the app to see who.' }),
    backup_check: (n) => ({
      title: `Please check on ${n}`,
      body: "Their family hasn't reached them yet.",
    }),
    alert_resolved: (n) => ({ title: `Update about ${n}`, body: 'Open the app for details.' }),
    test_alert: { title: 'Test alert', body: 'This is how an alert will look. Nothing is wrong.' },
    reminders_changed: { title: 'Reminders updated', body: 'Your family changed your reminders.' },
    other: { title: 'Family Check-in', body: 'Open the app for details.' },
  },
  hi: {
    parentFallback: 'आपके माता-पिता',
    checkin_nudge: {
      title: 'हाल बताने का समय',
      body: '"मैं ठीक हूँ" दबाइए, ताकि परिवार को पता रहे कि आप ठीक हैं।',
    },
    family_alert: (n) => ({
      title: `${n} ने आज अभी तक हाल नहीं बताया`,
      body: 'क्या करना है, देखने के लिए ऐप खोलें।',
    }),
    alert_claimed: (n) => ({
      title: `कोई ${n} को फ़ोन कर रहा है`,
      body: 'कौन, यह देखने के लिए ऐप खोलें।',
    }),
    backup_check: (n) => ({
      title: `कृपया ${n} का हाल लें`,
      body: 'उनका परिवार अभी तक उनसे बात नहीं कर पाया है।',
    }),
    alert_resolved: (n) => ({ title: `${n} के बारे में जानकारी`, body: 'पूरी जानकारी के लिए ऐप खोलें।' }),
    test_alert: { title: 'टेस्ट अलर्ट', body: 'अलर्ट ऐसा दिखेगा। सब ठीक है।' },
    reminders_changed: { title: 'रिमाइंडर बदले गए', body: 'आपके परिवार ने आपके रिमाइंडर बदले हैं।' },
    other: { title: 'Family Check-in', body: 'जानकारी के लिए ऐप खोलें।' },
  },
  es: {
    parentFallback: 'Tu familiar',
    checkin_nudge: {
      title: 'Hora de avisar',
      body: 'Toca "Estoy bien" para que tu familia sepa que estás bien.',
    },
    family_alert: (n) => ({
      title: `${n} no ha avisado hoy`,
      body: 'Abre la app para ver qué hacer.',
    }),
    alert_claimed: (n) => ({
      title: `Alguien está llamando a ${n}`,
      body: 'Abre la app para ver quién.',
    }),
    backup_check: (n) => ({
      title: `Por favor, ve cómo está ${n}`,
      body: 'Su familia aún no ha podido contactarle.',
    }),
    alert_resolved: (n) => ({
      title: `Novedades sobre ${n}`,
      body: 'Abre la app para ver los detalles.',
    }),
    test_alert: { title: 'Alerta de prueba', body: 'Así se verá una alerta. No pasa nada.' },
    reminders_changed: {
      title: 'Recordatorios actualizados',
      body: 'Tu familia cambió tus recordatorios.',
    },
    other: { title: 'Family Check-in', body: 'Abre la app para ver los detalles.' },
  },
  te: {
    parentFallback: 'మీ అమ్మ/నాన్న',
    checkin_nudge: {
      title: 'క్షేమం చెప్పే సమయం',
      body: '"నేను బాగున్నాను" నొక్కండి, మీరు బాగున్నారని కుటుంబానికి తెలుస్తుంది.',
    },
    family_alert: (n) => ({ title: `${n} ఈరోజు ఇంకా క్షేమం చెప్పలేదు`, body: 'ఏం చేయాలో చూడటానికి యాప్ తెరవండి.' }),
    alert_claimed: (n) => ({ title: `ఎవరో ${n} కి ఫోన్ చేస్తున్నారు`, body: 'ఎవరో చూడటానికి యాప్ తెరవండి.' }),
    backup_check: (n) => ({
      title: `దయచేసి ${n} ని ఒకసారి చూడండి`,
      body: 'వారి కుటుంబం ఇంకా వారిని సంప్రదించలేకపోయింది.',
    }),
    alert_resolved: (n) => ({ title: `${n} గురించి సమాచారం`, body: 'వివరాల కోసం యాప్ తెరవండి.' }),
    test_alert: { title: 'టెస్ట్ అలర్ట్', body: 'అలర్ట్ ఇలా కనిపిస్తుంది. అంతా బాగానే ఉంది.' },
    reminders_changed: { title: 'రిమైండర్లు మారాయి', body: 'మీ కుటుంబం మీ రిమైండర్లను మార్చింది.' },
    other: { title: 'Family Check-in', body: 'వివరాల కోసం యాప్ తెరవండి.' },
  },
};

export function toLocale(value: unknown): Locale {
  return LOCALES.find((l) => l === value) ?? 'en';
}

export function notificationText(
  type: string,
  parentName: string | undefined,
  locale: Locale = 'en',
): Text {
  const c = CATALOGS[locale];
  const name = parentName ?? c.parentFallback;
  switch (type) {
    case 'checkin_nudge':
      return c.checkin_nudge;
    case 'family_alert':
      return c.family_alert(name);
    case 'alert_claimed':
      return c.alert_claimed(name);
    case 'backup_check':
      return c.backup_check(name);
    case 'alert_resolved':
      return c.alert_resolved(name);
    case 'test_alert':
      return c.test_alert;
    case 'reminders_changed':
      return c.reminders_changed;
    default:
      return c.other;
  }
}
