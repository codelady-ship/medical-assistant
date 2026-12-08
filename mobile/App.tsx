import { StatusBar } from 'expo-status-bar'
import { useEffect, useMemo, useState } from 'react'
import { SafeAreaView, View } from 'react-native'
import { Api } from './src/core/api'
import { clearSession, loadSession, newSession, saveSession, type Session } from './src/core/session'
import { secureStore } from './src/core/secureStore'
import { LoginScreen } from './src/screens/LoginScreen'
import { FamilyScreen, HealthScreen, MessengerScreen, ProfileScreen, TabBar, type Tab } from './src/screens/Tabs'
import { s } from './src/theme'

/** #24 patient mobile app shell (Expo). Same API and security rules as the web app. */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? ''

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [tab, setTab] = useState<Tab>('health')
  const api = useMemo(() => (API_URL ? new Api(API_URL, secureStore, fetch) : null), [])

  useEffect(() => { loadSession(secureStore).then(setSession) }, [])

  const demoLogin = async (fin: string) => {
    // Demo only: a local placeholder token, valid 1 hour. Replaced by the server token from #2 (OTP).
    const s1 = newSession('demo-local-token', fin, 'patient', new Date(Date.now() + 3_600_000).toISOString())
    await saveSession(secureStore, s1)
    setSession(s1)
  }
  const logout = async () => { await clearSession(secureStore); setSession(null); setTab('health') }

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="dark" />
      {!session ? <LoginScreen onDemo={demoLogin} /> : (
        <View style={{ flex: 1 }}>
          <View style={{ flex: 1 }}>
            {tab === 'health' && <HealthScreen api={api} />}
            {tab === 'messenger' && <MessengerScreen />}
            {tab === 'family' && <FamilyScreen />}
            {tab === 'profile' && <ProfileScreen finMasked={session.finMasked} onLogout={logout} />}
          </View>
          <TabBar tab={tab} onTab={setTab} />
        </View>
      )}
    </SafeAreaView>
  )
}
