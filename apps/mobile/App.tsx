import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { Locale } from '@family-checkin/contracts';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
// Per-weight imports so only the two weights we use are bundled (not the italics).
import { AtkinsonHyperlegible_400Regular } from '@expo-google-fonts/atkinson-hyperlegible/400Regular';
import { AtkinsonHyperlegible_700Bold } from '@expo-google-fonts/atkinson-hyperlegible/700Bold';
import type { Session } from '@supabase/supabase-js';
import type { CircleSummary } from '@family-checkin/core';
import { api, supabase } from './src/lib/supabase';
import { setUpPush } from './src/lib/push';
import { clearLocalReminders } from './src/lib/reminder-sync';
import { Welcome } from './src/screens/Welcome';
import { EmailSignIn } from './src/screens/EmailSignIn';
import { CreateCircle } from './src/screens/CreateCircle';
import { FamilyHome } from './src/screens/FamilyHome';
import { JoinWithCode } from './src/screens/JoinWithCode';
import { ParentHome } from './src/screens/ParentHome';
import { Banner, Button, Screen, colors, setFontsLoaded } from './src/ui';
import { currentLanguage, initLanguage, setLanguage, t } from './src/strings';
import { LanguageContext } from './src/screens/LanguagePicker';

type Path = 'welcome' | 'family' | 'parent';

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [circles, setCircles] = useState<CircleSummary[] | null>(null);
  const [path, setPath] = useState<Path>('welcome');
  const [loadError, setLoadError] = useState(false);
  const [lang, setLang] = useState<Locale>(() => initLanguage());
  // A font that fails to load is not fatal: the system font is used instead.
  const [fontsReady, fontError] = useFonts({
    AtkinsonHyperlegible_400Regular,
    AtkinsonHyperlegible_700Bold,
  });
  setFontsLoaded(fontsReady && !fontError);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // A signed-out phone must not keep ringing another person's reminders.
      if (event === 'SIGNED_OUT') void clearLocalReminders().catch(() => undefined);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const loadCircles = useCallback(async () => {
    setLoadError(false);
    try {
      setCircles(await api.myCircles());
    } catch {
      setLoadError(true);
    }
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    setCircles(null);
    if (userId) void loadCircles();
    else setPath('welcome');
  }, [userId, loadCircles]);

  // Once the user belongs to a circle, register this phone for pushes (nudges and alerts).
  const inCircle = (circles?.length ?? 0) > 0;
  useEffect(() => {
    if (userId && inCircle) {
      setUpPush().catch(() => undefined); // push is best effort; the feed still works without it
      // Keep the server's copy of this person's language in step, for pushes in their language.
      api.setMyLocale(currentLanguage()).catch(() => undefined);
    }
  }, [userId, inCircle]);

  const language = useMemo(
    () => ({
      lang,
      pick: (next: Locale) => {
        setLanguage(next);
        setLang(next);
        if (userId && inCircle) api.setMyLocale(next).catch(() => undefined);
      },
    }),
    [lang, userId, inCircle],
  );

  if (!fontsReady && !fontError) return <Loading />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <LanguageContext.Provider value={language}>
        {/* Keyed by language so every screen re-renders in the new language at once. */}
        <Fragment key={lang}>{render()}</Fragment>
      </LanguageContext.Provider>
    </SafeAreaProvider>
  );

  function render() {
    if (session === undefined) return <Loading />;

    if (!session) {
      if (path === 'family') return <EmailSignIn onBack={() => setPath('welcome')} />;
      if (path === 'parent')
        return (
          <JoinWithCode onJoined={() => void loadCircles()} onBack={() => setPath('welcome')} />
        );
      return <Welcome onFamily={() => setPath('family')} onParent={() => setPath('parent')} />;
    }

    if (loadError) {
      return (
        <Screen>
          <Banner tone="error">{t.networkError}</Banner>
          <Button
            testID="retry"
            icon="refresh"
            label={t.refresh}
            onPress={() => void loadCircles()}
          />
        </Screen>
      );
    }
    if (circles === null) return <Loading />;

    const isAnonymous = session.user.is_anonymous === true;
    const parentCircle = circles.find((c) => c.role === 'parent');
    if (parentCircle) return <ParentHome circle={parentCircle} onLeft={() => void loadCircles()} />;
    if (isAnonymous) {
      // A parent device that is not (or no longer) in a circle: join with a new code.
      return (
        <JoinWithCode
          onJoined={() => void loadCircles()}
          onBack={() => void supabase.auth.signOut()}
        />
      );
    }
    const first = circles[0];
    if (!first) return <CreateCircle onCreated={() => void loadCircles()} />;
    return (
      <FamilyHome circle={first} myUserId={session.user.id} onLeft={() => void loadCircles()} />
    );
  }
}

function Loading() {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.bg,
      }}
    >
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}
