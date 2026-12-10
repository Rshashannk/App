import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  ageOf,
  deviceHealth,
  dosesForDay,
  dualTime,
  type Age,
  type ParentDevice,
  type AlertRow,
  type CircleSummary,
  type DayDose,
  type TodayStatus,
} from '@family-checkin/core';
import { alertApi, api, reminderApi } from '../lib/supabase';
import { DoseList } from './DoseList';
import { RemindersScreen } from './RemindersScreen';
import { AlertCard } from './AlertCard';
import { deviceTimeZone, formatTime } from '../lib/device';
import { errorMessage } from '../lib/messages';
import {
  Banner,
  Button,
  Card,
  Heading,
  Icon,
  IconButton,
  NavGroup,
  NavRow,
  Screen,
  Small,
  StatusHero,
  Title,
  colors,
  type IconName,
} from '../ui';
import { space, type Tone } from '../theme';
import { InviteCard } from './InviteCard';
import { SettingsScreen } from './SettingsScreen';
import { currentLanguage, t } from '../strings';

export function FamilyHome({
  circle,
  myUserId,
  onLeft,
}: {
  circle: CircleSummary;
  myUserId: string;
  onLeft: () => void;
}) {
  const [today, setToday] = useState<TodayStatus | null>(null);
  const [alert, setAlert] = useState<AlertRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doses, setDoses] = useState<DayDose[]>([]);
  const [device, setDevice] = useState<ParentDevice | null>(null);
  const [managing, setManaging] = useState(false);
  const [settings, setSettings] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [status, open] = await Promise.all([
        api.today(circle.id),
        alertApi.openAlert(circle.id),
      ]);
      setToday(status);
      setAlert(open);
      setDevice(status.parentName ? await api.parentDevice(circle.id) : null);
      if (status.parentTimeZone) {
        const [reminders, events] = await Promise.all([
          reminderApi.list(circle.id),
          reminderApi.doseEvents(circle.id, new Date(Date.now() - 30 * 3_600_000)),
        ]);
        setDoses(dosesForDay(reminders, events, status.parentTimeZone, new Date()));
      } else {
        setDoses([]);
      }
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

  const name = today?.parentName ?? circle.name;
  let status = '';
  if (today) {
    if (!today.parentName) status = t.notJoined(circle.name);
    else if (today.checkedInAt) {
      // The parent's clock first, the viewer's alongside when the two homes differ.
      const at = new Date(today.checkedInAt);
      const zone = today.parentTimeZone;
      const times = zone ? dualTime(at, zone, deviceTimeZone(), currentLanguage()) : null;
      status = t.checkedIn(name, times ? times.parent : formatTime(today.checkedInAt));
      if (times?.viewer) status += ` (${t.yourTime(times.viewer)})`;
    } else status = t.notYet(name);
  }

  const canManage = circle.role === 'owner' || circle.role === 'family';
  if (settings)
    return (
      <SettingsScreen
        circle={circle}
        parentName={name}
        onBack={() => setSettings(false)}
        onLeft={onLeft}
      />
    );
  if (managing && today?.today) {
    return (
      <RemindersScreen
        circleId={circle.id}
        parentToday={today.today}
        onBack={() => {
          setManaging(false);
          void load();
        }}
      />
    );
  }

  const joined = today?.parentName != null;
  const hero: { tone: Tone; icon: IconName } =
    !today || !joined
      ? { tone: 'info', icon: 'phone-portrait-outline' }
      : today.checkedInAt
        ? { tone: 'ok', icon: 'checkmark' }
        : { tone: 'warn', icon: 'time-outline' };

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <View style={styles.header}>
        <View style={styles.flex}>
          <Small>{t.todayTitle}</Small>
          <Title>{circle.name}</Title>
        </View>
        <IconButton
          testID="settings"
          icon="settings-outline"
          label={t.settingsTitle}
          onPress={() => setSettings(true)}
        />
      </View>
      {alert && (
        <AlertCard
          alert={alert}
          parentName={name}
          myUserId={myUserId}
          onChange={() => void load()}
        />
      )}
      {today && (
        <StatusHero
          tone={hero.tone}
          icon={hero.icon}
          testID="todayStatus"
          detail={joined ? <DeviceLine name={name} device={device} /> : undefined}
        >
          {status}
        </StatusHero>
      )}
      {today && !joined && canManage && <InviteCard circleId={circle.id} parentName={name} />}
      {today?.parentTimeZone && (
        <>
          <Heading>{t.todayDoses}</Heading>
          <Card>
            <DoseList doses={doses} />
          </Card>
        </>
      )}
      {error && (
        <Banner tone="error" testID="error">
          {error}
        </Banner>
      )}
      <NavGroup>
        {canManage && today?.today && (
          <NavRow
            testID="manageReminders"
            icon="alarm-outline"
            label={t.remindersTitle}
            detail={t.manageRemindersHint}
            onPress={() => setManaging(true)}
          />
        )}
        <NavRow
          testID="openSettings"
          icon="settings-outline"
          label={t.settingsTitle}
          detail={t.settingsHint}
          onPress={() => setSettings(true)}
        />
      </NavGroup>
      <Button
        testID="refresh"
        icon="refresh"
        label={t.refresh}
        onPress={() => void load()}
        kind="quiet"
      />
    </Screen>
  );
}

function agoText(age: Age): string {
  switch (age.unit) {
    case 'now':
      return t.agoNow;
    case 'minutes':
      return t.agoMinutes(age.n);
    case 'hours':
      return t.agoHours(age.n);
    case 'days':
      return t.agoDays(age.n);
  }
}

/** "Phone last seen 5 min ago · Battery 73%", plus a calm note when it looks off or low. */
function DeviceLine({ name, device }: { name: string; device: ParentDevice | null }) {
  if (!device) return <Small testID="neverSeen">{t.neverSeen(name)}</Small>;
  const now = new Date();
  const seen = new Date(device.lastSeenAt);
  const health = deviceHealth(seen, device.battery, now);
  const battery =
    device.battery === null ? t.batteryUnknown : t.battery(Math.round(device.battery * 100));
  return (
    <>
      <Small testID="lastSeen">{`${t.lastSeen(agoText(ageOf(seen, now)))} · ${battery}`}</Small>
      {health.stale && (
        <Note icon="warning" testID="stalePhone">
          {t.stalePhone(name)}
        </Note>
      )}
      {!health.stale && health.lowBattery && (
        <Note icon="battery-dead" testID="lowBattery">
          {t.lowBattery(name)}
        </Note>
      )}
    </>
  );
}

/** A calm warning line inside the status card. */
function Note({ icon, children, testID }: { icon: IconName; children: string; testID: string }) {
  return (
    <View style={styles.note}>
      <Icon name={icon} color={colors.warn} size={20} />
      <View style={styles.flex}>
        <Small tone="warn" testID={testID}>
          {children}
        </Small>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', marginTop: space.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, gap: 2 },
});
