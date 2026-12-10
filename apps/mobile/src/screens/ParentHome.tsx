import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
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
import {
  Banner,
  Body,
  Button,
  Card,
  Heading,
  NavGroup,
  NavRow,
  Screen,
  Small,
  StatusHero,
  Title,
} from '../ui';
import { DoseList } from './DoseList';
import { currentLanguage, t } from '../strings';
import { SettingsScreen } from './SettingsScreen';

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
  const [settings, setSettings] = useState(false);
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
    // A felt 'done' confirms the tap even for someone who cannot read the screen well.
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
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

  if (settings)
    return (
      <SettingsScreen circle={circle} large onBack={() => setSettings(false)} onLeft={onLeft} />
    );

  return (
    <Screen large>
      <View style={styles.header}>
        <Small>{todayLong()}</Small>
        <Title>{t.todayTitle}</Title>
      </View>
      {status === 'replaced' ? (
        <Banner tone="error" testID="deviceReplaced">
          {t.deviceReplaced}
        </Banner>
      ) : status === 'sent' ? (
        <StatusHero tone="ok" icon="checkmark" testID="checkinSent">
          {t.thanks}
        </StatusHero>
      ) : (
        <>
          <Button
            testID="imOkay"
            icon="checkmark-circle"
            label={t.imOkay}
            onPress={() => void tap()}
            kind="huge"
          />
          {status === 'queued' ? (
            <Banner tone="info" testID="checkinQueued">
              {t.savedOffline}
            </Banner>
          ) : (
            <Body muted center>
              {t.tapHint}
            </Body>
          )}
        </>
      )}
      {doses.length > 0 && (
        <>
          <Heading>{t.todayDoses}</Heading>
          <Card>
            <DoseList doses={doses} onTick={(d) => void tick(d)} />
          </Card>
        </>
      )}
      <NavGroup>
        <NavRow
          testID="settings"
          icon="settings-outline"
          label={t.settingsTitle}
          detail={`${t.language} · ${t.privacyTitle}`}
          onPress={() => setSettings(true)}
        />
      </NavGroup>
    </Screen>
  );
}

/** "Thursday, 10 December" in the app's language, so the parent knows which day the tap is for. */
function todayLong(): string {
  try {
    return new Date().toLocaleDateString(currentLanguage(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  } catch {
    return new Date().toDateString();
  }
}

const styles = StyleSheet.create({ header: { gap: 2 } });
