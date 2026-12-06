import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { AlertRow, CircleSummary, TodayStatus } from '@family-checkin/core';
import { alertApi, api, supabase } from '../lib/supabase';
import { AlertCard } from './AlertCard';
import { TestAlert } from './TestAlert';
import { formatTime } from '../lib/device';
import { errorMessage } from '../lib/messages';
import { Body, Button, Screen, Title } from '../ui';
import { t } from '../strings';

export function FamilyHome({ circle, myUserId }: { circle: CircleSummary; myUserId: string }) {
  const [today, setToday] = useState<TodayStatus | null>(null);
  const [alert, setAlert] = useState<AlertRow | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [status, open] = await Promise.all([
        api.today(circle.id),
        alertApi.openAlert(circle.id),
      ]);
      setToday(status);
      setAlert(open);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [circle.id]);

  // Reload when the app comes back to the foreground or a push arrives (alert, claim, resolve).
  useEffect(() => {
    void load();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    const received = Notifications.addNotificationReceivedListener(() => void load());
    const opened = Notifications.addNotificationResponseReceivedListener(() => void load());
    return () => {
      app.remove();
      received.remove();
      opened.remove();
    };
  }, [load]);

  async function getCode() {
    setBusy(true);
    setError(null);
    try {
      setCode(await api.createInvite(circle.id, 'parent'));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const name = today?.parentName ?? circle.name;
  let status = '';
  if (today) {
    if (!today.parentName) status = t.notJoined(circle.name);
    else if (today.checkedInAt) status = t.checkedIn(name, formatTime(today.checkedInAt));
    else status = t.notYet(name);
  }

  return (
    <Screen>
      <Title>{circle.name}</Title>
      {alert && (
        <AlertCard
          alert={alert}
          parentName={name}
          myUserId={myUserId}
          onChange={() => void load()}
        />
      )}
      <Body>{t.todayTitle}</Body>
      <Body testID="todayStatus" tone={today?.checkedInAt ? 'ok' : undefined}>
        {status}
      </Body>
      <Button testID="refresh" label={t.refresh} onPress={() => void load()} kind="secondary" />
      {(circle.role === 'owner' || circle.role === 'family') && (
        <Button testID="getCode" label={t.getCode} onPress={() => void getCode()} busy={busy} />
      )}
      {code && (
        <>
          <Body testID="inviteCode">{code}</Body>
          <Body>{t.codeHelp}</Body>
        </>
      )}
      {error && (
        <Body tone="error" testID="error">
          {error}
        </Body>
      )}
      {(circle.role === 'owner' || circle.role === 'family') && <TestAlert circleId={circle.id} />}
      <Button
        testID="signOut"
        label={t.signOut}
        onPress={() => void supabase.auth.signOut()}
        kind="secondary"
      />
    </Screen>
  );
}
