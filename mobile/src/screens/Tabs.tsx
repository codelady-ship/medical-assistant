import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import type { Api, ApiInfo } from '../core/api'
import { s } from '../theme'

export type Tab = 'health' | 'messenger' | 'family' | 'profile'
const TABS: { id: Tab; label: string }[] = [
  { id: 'health', label: 'Sağlamlıq' }, { id: 'messenger', label: 'Mesajlar' }, { id: 'family', label: 'Ailəm' }, { id: 'profile', label: 'Profil' },
]

export function TabBar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <View style={s.tabbar} accessibilityRole="tablist">
      {TABS.map((t) => (
        <Pressable key={t.id} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} onPress={() => onTab(t.id)}
          style={[s.tab, tab === t.id && s.tabOn]}>
          <Text style={[s.tabText, tab === t.id && s.tabTextOn]}>{t.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

export function HealthScreen({ api }: { api: Api | null }) {
  const [info, setInfo] = useState<ApiInfo | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!api) return
    api.info().then(setInfo).catch(() => setErr('Server əlçatan deyil'))
  }, [api])
  return (
    <ScrollView contentContainerStyle={s.screen}>
      <Text style={s.h1}>Sağlamlıq</Text>
      <Text style={s.p}>Dializ seansları, ölçmələr və xəbərdarlıqlar burada olacaq (veb tətbiqdəki API ilə eyni).</Text>
      <Text style={s.label}>Server</Text>
      <Text style={s.p}>{!api ? 'API ünvanı təyin edilməyib (EXPO_PUBLIC_API_URL)' : info ? `${info.service} ${info.apiVersion} · rejim: ${info.dataMode}` : err || 'yoxlanılır…'}</Text>
      <Text style={s.hint}>Xəbərdarlıqdır, diaqnoz deyil. Təcili halda 103.</Text>
    </ScrollView>
  )
}

/** Messenger shell: local only until #10 (notifications/messaging) — no AI, nothing sent anywhere. */
export function MessengerScreen() {
  const [msgs, setMsgs] = useState<string[]>([])
  const [text, setText] = useState('')
  return (
    <View style={s.screen}>
      <Text style={s.h1}>Mesajlar</Text>
      <Text style={s.hint}>Hələ heç yerə göndərilmir (demo).</Text>
      {msgs.map((m, i) => <Text key={i} style={s.bubble}>{m}</Text>)}
      <TextInput accessibilityLabel="Mesaj" style={s.input} value={text} maxLength={500} onChangeText={setText} placeholder="Mesaj yazın" />
      <Pressable style={s.button} accessibilityRole="button" onPress={() => { if (text.trim()) { setMsgs([...msgs, text.trim()]); setText('') } }}>
        <Text style={s.buttonText}>Göndər</Text>
      </Pressable>
    </View>
  )
}

export function FamilyScreen() {
  return (
    <View style={s.screen}>
      <Text style={s.h1}>Ailəm</Text>
      <Text style={s.p}>Ailə üzvlərinin paylaşdığı məlumat yalnız onların razılığı ilə görünür. Abunə başqasının məlumatına giriş vermir.</Text>
    </View>
  )
}

export function ProfileScreen({ finMasked, onLogout }: { finMasked: string; onLogout: () => void }) {
  return (
    <View style={s.screen}>
      <Text style={s.h1}>Profil</Text>
      <Text style={s.p}>FİN: {finMasked} (cihazda yalnız gizlədilmiş formada saxlanılır)</Text>
      <Pressable style={s.button} accessibilityRole="button" onPress={onLogout}><Text style={s.buttonText}>Çıxış</Text></Pressable>
    </View>
  )
}
