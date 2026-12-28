import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Aviso, Boton, Campo, Card, uiStyles } from '../components/ui'
import { useApp } from '../context/AppContext'
import { theme } from '../theme'

export function LoginScreen() {
  const { login } = useApp()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (busy) return
    if (identifier.trim() === '' || password === '') {
      setError('Ingrese su correo o usuario y su contraseña.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await login(identifier, password)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudo iniciar sesión'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={[uiStyles.screen, styles.root]}>
      <Card style={styles.card}>
        <Text style={uiStyles.title}>Ingreso</Text>
        <Text style={uiStyles.subtitle}>
          App del socio. Use su correo o usuario y contraseña.
        </Text>
        <Aviso text={error} tone="error" />
        <Campo
          label="Correo o usuario"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          value={identifier}
          onChangeText={setIdentifier}
          placeholder="socio@ejemplo.com"
        />
        <Campo
          label="Contraseña"
          secureTextEntry
          autoCapitalize="none"
          value={password}
          onChangeText={setPassword}
          placeholder="Contraseña"
        />
        <Boton title="Ingresar" variant="primary" busy={busy} onPress={() => void submit()} />
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { justifyContent: 'center', padding: theme.spacing.lg },
  card: { gap: theme.spacing.md },
})
