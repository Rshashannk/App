import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { CheckinQueue, type CircleSummary } from '@family-checkin/core';
import { api } from '../lib/supabase';
import { SqlitePendingStore } from '../lib/pending-store';
import { Body, Button, Screen, Title } from '../ui';
import { t } from '../strings';

const RETRY_MS = 30_000;

type Status = 'idle' | 'sent' | 'queued' | 'replaced';

/** One big button. The tap is saved on the phone first, then sent; it retries until it lands. */
export function ParentHome({ circle }: { circle: CircleSummary }) {
  const queue = useMemo(
    () => new CheckinQueue(new SqlitePendingStore(), (item) => api.checkIn(item), randomUUID),
    [],
  );
  const [status, setStatus] = useState<Status>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const result = await queue.flush();
    if (result.dropped.some((d) => d.error.kind === 'not_allowed')) setStatus('replaced');
    else if (result.remaining > 0) {
      setStatus('queued');
      timer.current = setTimeout(() => void flush(), RETRY_MS);
    } else if (result.sent.length > 0) setStatus('sent');
  }, [queue]);

  useEffect(() => {
    void flush();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void flush();
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flush]);

  async function tap() {
    await queue.enqueue({ circleId: circle.id });
    setStatus('queued');
    await flush();
  }

  return (
    <Screen>
      <Title>{circle.name}</Title>
      {status === 'replaced' ? (
        <Body tone="error" testID="deviceReplaced">
          {t.deviceReplaced}
        </Body>
      ) : (
        <Button testID="imOkay" label={t.imOkay} onPress={() => void tap()} kind="huge" />
      )}
      {status === 'sent' && (
        <Body tone="ok" testID="checkinSent">
          {t.thanks}
        </Body>
      )}
      {status === 'queued' && <Body testID="checkinQueued">{t.savedOffline}</Body>}
    </Screen>
  );
}
