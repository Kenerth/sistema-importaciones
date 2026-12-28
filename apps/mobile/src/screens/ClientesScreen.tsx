import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { ProveedorDto } from '../api/types'
import { Aviso, Badge, Boton, Campo, Card, ModalBox, uiStyles } from '../components/ui'
import { useApp } from '../context/AppContext'
import { formatListaPrecios } from '../lib/notices'
import { filterClientes, getBranchProvider, saldoDeCliente } from '../lib/selectors'
import { monto } from '@sistema/shared'
import { theme } from '../theme'

export function ClientesScreen({
  onOpenCliente,
}: {
  onOpenCliente: (clienteId: string, readOnly?: boolean) => void
}) {
  const { proveedores, precios, anticipos, addProvider } = useApp()
  const [query, setQuery] = useState('')
  const [modalNuevo, setModalNuevo] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [creando, setCreando] = useState(false)

  const clientes = filterClientes(proveedores, query)
  const sucursal = getBranchProvider(proveedores)

  async function crearCliente() {
    if (nombreNuevo.trim() === '' || creando) return
    setCreando(true)
    try {
      await addProvider(nombreNuevo)
      setModalNuevo(false)
      setNombreNuevo('')
    } finally {
      setCreando(false)
    }
  }

  function subtituloCliente(proveedor: ProveedorDto): string {
    const lista = formatListaPrecios(proveedor, precios)
    const saldo = saldoDeCliente(anticipos, proveedor.id)
    if (saldo > 0) return `${lista} · Anticipo ${monto(saldo)}`
    if (saldo < 0) return `${lista} · A favor ${monto(-saldo)}`
    return lista
  }

  return (
    <View style={uiStyles.content}>
      <View>
        <Text style={uiStyles.title}>Clientes</Text>
        <Text style={uiStyles.subtitle}>
          Elegí un cliente para ver y cambiar sus precios de compra.
        </Text>
      </View>

      <Boton title="＋ Nuevo cliente" variant="primary" onPress={() => setModalNuevo(true)} />

      <Campo
        placeholder="Buscar cliente…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      <Card>
        {clientes.map((proveedor, index) => (
          <Pressable
            key={proveedor.id}
            accessibilityRole="button"
            onPress={() => onOpenCliente(proveedor.id)}
            style={[
              uiStyles.listRow,
              index === clientes.length - 1 ? uiStyles.lastRow : null,
            ]}
          >
            <Text style={uiStyles.sectionTitle}>{proveedor.nombre}</Text>
            <Text style={uiStyles.muted}>{subtituloCliente(proveedor)}</Text>
          </Pressable>
        ))}
        {clientes.length === 0 ? (
          <Text style={uiStyles.emptyText}>Ningún cliente coincide con la búsqueda.</Text>
        ) : null}
      </Card>

      {sucursal ? (
        <Card style={styles.branchCard}>
          <View style={uiStyles.rowBetween}>
            <Text style={uiStyles.sectionTitle}>Sucursal</Text>
            <Badge text="Solo lectura" tone="info" />
          </View>
          <Text style={uiStyles.muted}>
            Lista de precios propia de {sucursal.nombre}. No es un cliente: no aparece en la lista
            de clientes ni en facturas.
          </Text>
          <Boton
            title={`Ver lista de ${sucursal.nombre}`}
            onPress={() => onOpenCliente(sucursal.id, true)}
          />
        </Card>
      ) : null}

      <Aviso
        text={
          creando
            ? 'Guardando cliente en la cola de sincronización…'
            : null
        }
      />

      <ModalBox
        visible={modalNuevo}
        title="Nuevo cliente"
        onClose={() => {
          setModalNuevo(false)
          setNombreNuevo('')
        }}
        footer={
          <>
            <Boton
              title="Cancelar"
              onPress={() => {
                setModalNuevo(false)
                setNombreNuevo('')
              }}
            />
            <Boton
              title="Crear cliente"
              variant="primary"
              disabled={nombreNuevo.trim() === ''}
              busy={creando}
              onPress={() => void crearCliente()}
            />
          </>
        }
      >
        <Campo
          label="Nombre"
          autoFocus
          placeholder="Ej.: Rosa Pérez"
          value={nombreNuevo}
          onChangeText={setNombreNuevo}
        />
        <Text style={uiStyles.muted}>
          Solo el nombre es obligatorio. El cliente arranca con los precios generales.
        </Text>
      </ModalBox>
    </View>
  )
}

const styles = StyleSheet.create({
  branchCard: { gap: theme.spacing.sm },
})
