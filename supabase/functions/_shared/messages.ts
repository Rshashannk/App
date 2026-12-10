// Visible notification text per event. Payloads carry only the event type, ids and the parent's
// display name (packages/contracts/src/push.ts), so no text here can leak health data.
// English only until slice 4 (i18n).

export const URGENT = new Set([
  'checkin_nudge',
  'family_alert',
  'backup_check',
  'alert_claimed',
  'test_alert',
]);

/** Data-only events: the phone re-syncs and shows nothing. */
export const SILENT = new Set(['reminders_changed']);

export function notificationText(
  type: string,
  parentName: string | undefined,
): { title: string; body: string } {
  const name = parentName ?? 'Your parent';
  switch (type) {
    case 'checkin_nudge':
      return { title: 'Time to check in', body: "Tap I'm okay so your family knows you're fine." };
    case 'family_alert':
      return { title: `${name} hasn't checked in today`, body: 'Open the app to see what to do.' };
    case 'alert_claimed':
      return { title: `Someone is calling ${name}`, body: 'Open the app to see who.' };
    case 'backup_check':
      return { title: `Please check on ${name}`, body: "Their family hasn't reached them yet." };
    case 'alert_resolved':
      return { title: `Update about ${name}`, body: 'Open the app for details.' };
    case 'test_alert':
      return { title: 'Test alert', body: 'This is how an alert will look. Nothing is wrong.' };
    case 'reminders_changed':
      return { title: 'Reminders updated', body: 'Your family changed your reminders.' };
    default:
      return { title: 'Family Check-in', body: 'Open the app for details.' };
  }
}
