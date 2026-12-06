import { useCallback, useEffect, useState } from 'react';
import type { CircleSummary, TodayStatus } from '@family-checkin/core';
import { api, supabase } from '../lib/supabase';
import { formatTime } from '../lib/device';
import { errorMessage } from '../lib/messages';
import { Body, Button, Screen, Title } from '../ui';
import { t } from '../strings';

export function FamilyHome({ circle }: { circle: CircleSummary }) {
  const [today, setToday] = useState<TodayStatus | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setToday(await api.today(circle.id));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [circle.id]);

  useEffect(() => {
    void load();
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
      <Button
        testID="signOut"
        label={t.signOut}
        onPress={() => void supabase.auth.signOut()}
        kind="secondary"
      />
    </Screen>
  );
}
