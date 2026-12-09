import { StyleSheet } from 'react-native'

/** Elderly-friendly: large text, high contrast, 48+ dp touch targets. Colours match the web app's blue system. */
export const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F8FC' },
  screen: { padding: 20, gap: 12, flexGrow: 1 },
  h1: { fontSize: 28, fontWeight: '700', color: '#0B3558' },
  p: { fontSize: 18, lineHeight: 26, color: '#1C2B39' },
  hint: { fontSize: 16, color: '#3D5368' },
  label: { fontSize: 18, fontWeight: '600', color: '#0B3558' },
  input: { minHeight: 52, borderWidth: 1, borderColor: '#8BA3B8', borderRadius: 12, paddingHorizontal: 14, fontSize: 20, backgroundColor: '#fff' },
  error: { fontSize: 17, color: '#A3001B', fontWeight: '600' },
  button: { minHeight: 52, borderRadius: 14, backgroundColor: '#0057D9', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { color: '#fff', fontSize: 19, fontWeight: '700' },
  bubble: { alignSelf: 'flex-end', backgroundColor: '#DCEBFF', borderRadius: 14, padding: 12, fontSize: 18, maxWidth: '85%' },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#C8D5E2', backgroundColor: '#fff' },
  tab: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center' },
  tabOn: { borderTopWidth: 3, borderTopColor: '#0057D9' },
  tabText: { fontSize: 15, color: '#3D5368' },
  tabTextOn: { color: '#0057D9', fontWeight: '700' },
})
