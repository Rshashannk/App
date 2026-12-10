import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { randomUUID } from 'expo-crypto';
import {
  CheckinQueue,
  DoseQueue,
  dosesForDay,
  type CircleSummary,
  type DayDose,
  type DoseEventLike,
} from '@family-checkin/core';
import { api, reminderApi } from '../lib/supabase';
import { SqlitePendingStore } from '../lib/pending-store';
import { batteryLevel, sendHeartbeat } from '../lib/heartbeat';
import { SqliteDoseStore, type CachedReminders } from '../lib/reminder-store';
import { findPushPayload, registerBackgroundResync, syncReminders } from '../lib/reminder-sync';
import { Body, Button, Screen, Title } from '../ui';
import { DoseList } from './DoseList';
import { t } from '../strings';
import { LanguagePicker } from './LanguagePicker';
import { PrivacyScreen } from './PrivacyScreen';

const RETRY_MS = 30_000;

type Status = 'idle' | 'sent' | 'queued' | 'replaced';

/**
 * One big button, then today's medicines. Taps and ticks are saved on the phone first, then
 * sent; they retry until they land. Reminders are scheduled locally so they fire offline.
 */
export function ParentHome({ circle, onLeft }: { circle: CircleSummary; onLeft: () => void }) {
  const queue = useMemo(
    () => new CheckinQueue(new SqlitePendingStore(), (item) => api.checkIn(item), randomUUID),
    [],
  );
  const doseQueue = useMemo(
    () => new DoseQueue(new SqliteDoseStore(), (d) => reminderApi.recordDose(d), randomUUID),
    [],
  );
  const [status, setStatus] = useState<Status>('idle');
  const [privacy, setPrivacy] = useState(false);
  const [plan, setPlan] = useState<CachedReminders | null>(null);
  const [events, setEvents] = useState<DoseEventLike[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshDoses = useCallback(async () => {
    const synced = await syncReminders(circle.id);
    setPlan(synced);
    const server = await reminderApi
      .doseEvents(circle.id, new Date(Date.now() - 30 * 3_600_000))
      .catch((): DoseEventLike[] => []);
    const local = (await doseQueue.pending()).map((p): DoseEventLike => ({
      reminderId: p.reminderId,
      scheduledFor: p.scheduledFor,
      status: 'taken',
    }));
    setEvents([...server, ...local]);
  }, [circle.id, doseQueue]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const [result, doses] = await Promise.all([queue.flush(), doseQueue.flush()]);
    if (result.dropped.some((d) => d.error.kind === 'not_allowed')) setStatus('replaced');
    else if (result.remaining > 0 || doses.remaining > 0) {
      if (result.remaining > 0) setStatus('queued');
      timer.current = setTimeout(() => void flush(), RETRY_MS);
    } else if (result.sent.length > 0) setStatus('sent');
  }, [queue, doseQueue]);

  useEffect(() => {
    void flush();
    void refreshDoses();
    void sendHeartbeat(circle.id);
    registerBackgroundResync().catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void flush();
        void refreshDoses();
        void sendHeartbeat(circle.id);
      }
    });
    const pushed = Notifications.addNotificationReceivedListener((n) => {
      if (findPushPayload(n.request.content.data)?.type === 'reminders_changed')
        void refreshDoses();
    });
    return () => {
      sub.remove();
      pushed.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flush, refreshDoses, circle.id]);

  async function tap() {
    await queue.enqueue({ circleId: circle.id, battery: await batteryLevel() });
    setStatus('queued');
    await flush();
  }

  async function tick(dose: DayDose) {
    await doseQueue.enqueue(dose.reminderId, dose.at);
    await refreshDoses();
    await flush();
  }

  const doses: DayDose[] = plan
    ? dosesForDay(plan.reminders, events, plan.timeZone, new Date())
    : [];

  if (privacy)
    return <PrivacyScreen circle={circle} large onBack={() => setPrivacy(false)} onGone={onLeft} />;

  return (
    <Screen scroll large>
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
      {doses.length > 0 && (
        <>
          <Title>{t.todayDoses}</Title>
          <DoseList doses={doses} onTick={(d) => void tick(d)} />
        </>
      )}
      <LanguagePicker />
      <Button
        testID="privacy"
        label={t.privacyTitle}
        onPress={() => setPrivacy(true)}
        kind="secondary"
      />
    </Screen>
  );
}
