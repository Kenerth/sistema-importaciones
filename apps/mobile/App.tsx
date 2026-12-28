import { useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { Aviso, Boton } from './src/components/ui'
import { AppProvider, useApp } from './src/context/AppContext'
import { ClienteFichaScreen } from './src/screens/ClienteFichaScreen'
import { ClientesScreen } from './src/screens/ClientesScreen'
import { FacturasScreen } from './src/screens/FacturasScreen'
import { InventarioScreen } from './src/screens/InventarioScreen'
import { LoginScreen } from './src/screens/LoginScreen'
import { VerDocumentoScreen } from './src/screens/VerDocumentoScreen'
import { theme } from './src/theme'

type Route =
  | { name: 'clientes' }
  | { name: 'cliente'; clienteId: string; readOnly?: boolean }
  | { name: 'inventario' }
  | { name: 'facturas'; selectedId?: string }
  | { name: 'documento'; facturaId: string }

type TabName = 'clientes' | 'inventario' | 'facturas'

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  )
}

function AppShell() {
  const { ready, session, online, syncing, banner, outboxWarning, logout, syncNow } = useApp()
  const [route, setRoute] = useState<Route>({ name: 'clientes' })

  if (!ready) {
    return (
      <SafeAreaView style={[styles.root, styles.center]}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.loadingText}>Cargando datos locales…</Text>
      </SafeAreaView>
    )
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <LoginScreen />
      </SafeAreaView>
    )
  }

  const activeTab: TabName =
    route.name === 'cliente' ? 'clientes' : route.name === 'documento' ? 'facturas' : route.name

  function openTab(tab: TabName) {
    if (tab === 'clientes') setRoute({ name: 'clientes' })
    else if (tab === 'inventario') setRoute({ name: 'inventario' })
    else setRoute({ name: 'facturas' })
  }

  function renderRoute() {
    if (route.name === 'clientes') {
      return (
        <ClientesScreen
          onOpenCliente={(clienteId, readOnly) =>
            setRoute({ name: 'cliente', clienteId, ...(readOnly ? { readOnly: true } : {}) })
          }
        />
      )
    }
    if (route.name === 'cliente') {
      return (
        <ClienteFichaScreen
          clienteId={route.clienteId}
          {...(route.readOnly ? { readOnly: true } : {})}
          onBack={() => setRoute({ name: 'clientes' })}
        />
      )
    }
    if (route.name === 'inventario') return <InventarioScreen />
    if (route.name === 'facturas') {
      return (
        <FacturasScreen
          {...(route.selectedId ? { initialFacturaId: route.selectedId } : {})}
          onOpenDocumento={(facturaId) => setRoute({ name: 'documento', facturaId })}
        />
      )
    }
    return (
      <VerDocumentoScreen
        facturaId={route.facturaId}
        onBack={() => setRoute({ name: 'facturas', selectedId: route.facturaId })}
      />
    )
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Text style={styles.appTitle}>Sistema Móvil</Text>
          <Text style={styles.userText}>
            {session.usuario.nombre || session.usuario.usuario}
            {session.usuario.email ? ` · ${session.usuario.email}` : ''}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Boton title="Actualizar" busy={syncing} onPress={() => void syncNow()} />
          <Boton title="Cerrar sesión" variant="ghost" onPress={() => void logout()} />
        </View>
      </View>

      <View style={styles.notices}>
        <Aviso text={banner} tone={online ? 'error' : 'warning'} />
        <Aviso text={outboxWarning} tone="warning" />
      </View>

      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
        {renderRoute()}
      </ScrollView>

      <View style={styles.tabs}>
        {(
          [
            ['clientes', 'Clientes'],
            ['inventario', 'Inventario'],
            ['facturas', 'Facturas'],
          ] as const
        ).map(([tab, label]) => (
          <Pressable
            key={tab}
            accessibilityRole="button"
            onPress={() => openTab(tab)}
            style={[styles.tab, activeTab === tab ? styles.tabActive : null]}
          >
            <Text style={[styles.tabText, activeTab === tab ? styles.tabTextActive : null]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  center: { alignItems: 'center', justifyContent: 'center', gap: theme.spacing.md },
  loadingText: { color: theme.colors.muted },
  header: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    gap: theme.spacing.sm,
  },
  headerTitle: { gap: 2 },
  appTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  userText: { fontSize: 12, color: theme.colors.muted },
  headerActions: { flexDirection: 'row', gap: theme.spacing.sm },
  notices: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  scroll: { flex: 1 },
  tabs: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  tab: { flex: 1, paddingVertical: theme.spacing.md, alignItems: 'center' },
  tabActive: {
    borderTopWidth: 2,
    borderTopColor: theme.colors.primary,
  },
  tabText: { fontSize: 14, fontWeight: '600', color: theme.colors.muted },
  tabTextActive: { color: theme.colors.primary },
})
