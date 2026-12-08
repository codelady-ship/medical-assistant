import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { isValidFin, normalizeFin } from '../core/fin'
import { s } from '../theme'

/**
 * FIN identifies the account; it is NOT the proof of identity. Verified login (OTP → token, issue #2)
 * is not live yet, so this shell only offers the clearly labelled synthetic demo account.
 */
export function LoginScreen({ onDemo }: { onDemo: (fin: string) => void }) {
  const [fin, setFin] = useState('')
  const [err, setErr] = useState('')
  const go = () => {
    if (!isValidFin(fin)) return setErr('FİN 7 simvol olmalıdır (hərf və rəqəm)')
    onDemo(normalizeFin(fin))
  }
  return (
    <View style={s.screen}>
      <Text style={s.h1}>Medical Assistant</Text>
      <Text style={s.p}>Giriş: FİN + birdəfəlik kod (SMS). Kodla giriş hələ qoşulmayıb — yalnız sintetik demo hesab.</Text>
      <Text style={s.label} nativeID="finLabel">FİN kod</Text>
      <TextInput accessibilityLabelledBy="finLabel" style={s.input} value={fin} maxLength={7} autoCapitalize="characters"
        autoCorrect={false} onChangeText={(v) => { setFin(v); setErr('') }} placeholder="məs. 5ABC123 (demo)" />
      {err ? <Text style={s.error} accessibilityRole="alert">{err}</Text> : null}
      <Pressable style={s.button} accessibilityRole="button" onPress={go}><Text style={s.buttonText}>Demo hesabla daxil ol</Text></Pressable>
      <Text style={s.hint}>Real FİN və ya sağlamlıq məlumatı yazmayın.</Text>
    </View>
  )
}
