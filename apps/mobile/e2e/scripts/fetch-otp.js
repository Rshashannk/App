// Reads the newest sign-in code emailed to EMAIL from the local Mailpit, then deletes that email
// so the next sign-in in the same flow cannot pick up a stale code. Throws (so `retry` re-runs it)
// until the email has arrived.
const base = typeof MAILPIT_URL !== 'undefined' ? MAILPIT_URL : 'http://localhost:54324';
const list = json(
  http.get(base + '/api/v1/search?query=' + encodeURIComponent('to:' + EMAIL)).body,
);
if (!list.messages || list.messages.length === 0) throw new Error('no email for ' + EMAIL + ' yet');
const id = list.messages[0].ID;
const message = json(http.get(base + '/api/v1/message/' + id).body);
const match = message.Text.match(/\b(\d{6})\b/);
if (!match) throw new Error('email has no 6-digit code');
output.otp = match[1];
http.request(base + '/api/v1/messages', {
  method: 'DELETE',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ IDs: [id] }),
});
