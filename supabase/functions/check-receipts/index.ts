// Slice 0 stub. Implemented in slice 2 (escalation, issue #5).
// Rejects every request until then so nothing can depend on it by accident.
Deno.serve(
  (_req: Request): Response =>
    new Response(JSON.stringify({ error: 'not_implemented', fn: 'check-receipts' }), {
      status: 501,
      headers: { 'content-type': 'application/json' },
    }),
);
