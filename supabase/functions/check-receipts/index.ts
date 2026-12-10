// Reads Expo push receipts and marks tokens that are no longer registered. Every 15 minutes.
import { checkReceiptsOnce } from '../_shared/receipts.ts';
import { receiptDeps } from '../_shared/db-deps.ts';
import { isAuthorized, json, serverDeps } from '../_shared/server.ts';

Deno.serve(async (req: Request): Promise<Response> => {
  const { db, expo, keys } = serverDeps();
  if (!isAuthorized(req, keys)) return json(401, { error: 'unauthorized' });
  try {
    return json(200, await checkReceiptsOnce({ ...receiptDeps(db), expo }));
  } catch (e) {
    console.error('check-receipts failed', e instanceof Error ? e.message : e);
    return json(500, { error: 'receipts_failed' });
  }
});
