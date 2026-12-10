import { useState } from 'react';
import type { CircleSummary } from '@family-checkin/core';
import { supabase } from '../lib/supabase';
import { Button, NavGroup, NavRow, Screen } from '../ui';
import { t } from '../strings';
import { InviteCard } from './InviteCard';
import { LanguagePicker } from './LanguagePicker';
import { PrivacyScreen } from './PrivacyScreen';
import { TestAlert } from './TestAlert';

/**
 * Everything that is not daily use, kept off the home screens: language, a new code for the
 * parent's phone, the test alert, privacy and data, and signing out (family only: the parent's
 * phone has no account to sign back in to).
 */
export function SettingsScreen(props: {
  circle: CircleSummary;
  parentName?: string;
  large?: boolean;
  onBack: () => void;
  onLeft: () => void;
}) {
  const [privacy, setPrivacy] = useState(false);
  const family = props.circle.role === 'owner' || props.circle.role === 'family';

  if (privacy)
    return (
      <PrivacyScreen
        circle={props.circle}
        large={props.large === true}
        onBack={() => setPrivacy(false)}
        onGone={props.onLeft}
      />
    );

  return (
    <Screen title={t.settingsTitle} onBack={props.onBack} large={props.large === true}>
      <LanguagePicker />
      {family && (
        <InviteCard circleId={props.circle.id} parentName={props.parentName ?? props.circle.name} />
      )}
      {family && <TestAlert circleId={props.circle.id} />}
      <NavGroup>
        <NavRow
          testID="privacy"
          icon="shield-checkmark-outline"
          label={t.privacyTitle}
          onPress={() => setPrivacy(true)}
        />
      </NavGroup>
      {family && (
        <Button
          testID="signOut"
          icon="log-out-outline"
          label={t.signOut}
          onPress={() => void supabase.auth.signOut()}
          kind="quiet"
        />
      )}
    </Screen>
  );
}
