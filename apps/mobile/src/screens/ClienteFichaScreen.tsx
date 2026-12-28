import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { limpiarTextoPrecio, monto, parsearPrecio, precioATexto } from '@sistema/shared'
import { Aviso, Badge, Boton, Campo, Card, ModalBox, uiStyles } from '../components/ui'
import { useApp } from '../context/AppContext'
import { formatAnticipoEstado, formatOrigenPrecio } from '../lib/notices'
import { getGeneralProvider, precioVigente, saldoDeCliente } from '../lib/selectors'
import { theme } from '../theme'

export function ClienteFichaScreen({
  clienteId,
  readOnly = false,
  onBack,
}: {
  clienteId: string
  readOnly?: boolean
  onBack: () => void
}) {
  const { proveedores, materiales, precios, anticipos, changePrice } = useApp()
  const [editandoMaterialId, setEditandoMaterialId] = useState<string | null>(null)
  const [textoPrecio, setTextoPrecio] = useState('')
  const [guardando, setGuardando] = useState(false)

  const proveedor = proveedores.find((candidate) => candidate.id === clienteId)
  const general = getGeneralProvider(proveedores)

  if (!proveedor) {
    return (
      <View style={uiStyles.content}>
        <Boton title="← Volver" variant="ghost" onPress={onBack} />
        <Text style={uiStyles.title}>Cliente</Text>
        <Text style={uiStyles.subtitle}>No se encontró el cliente en los datos disponibles.</Text>
      </View>
    )
  }

  const proveedorId = proveedor.id
  const saldo = saldoDeCliente(anticipos, proveedorId)
  const estadoSaldo = formatAnticipoEstado(saldo)
  const materialEnEdicion =
    editandoMaterialId === null
      ? undefined
      : materiales.find((material) => material.id === editandoMaterialId)
  const precioActualEdicion =
    materialEnEdicion && general
      ? precioVigente(precios, proveedor, materialEnEdicion.id, general.id).precioCentavos
      : null
  const centavosNuevos = parsearPrecio(textoPrecio)
  const puedeGuardar = textoPrecio.trim() !== '' && centavosNuevos > 0 && !guardando

  function abrirCambio(materialId: string, precioActual: number | null) {
    setEditandoMaterialId(materialId)
    setTextoPrecio(precioActual === null ? '' : precioATexto(precioActual))
  }

  async function guardarCambio() {
    if (!materialEnEdicion || !puedeGuardar) return
    setGuardando(true)
    try {
      await changePrice({
        clienteId: proveedorId,
        materialId: materialEnEdicion.id,
        precioCentavos: centavosNuevos,
      })
      setEditandoMaterialId(null)
      setTextoPrecio('')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <View style={uiStyles.content}>
      <Boton
        title={readOnly ? '← Clientes' : '← Volver a clientes'}
        variant="ghost"
        onPress={onBack}
      />

      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={uiStyles.title}>{proveedor.nombre}</Text>
          {proveedor.telefono ? (
            <Text style={uiStyles.muted}>Teléfono: {proveedor.telefono}</Text>
          ) : null}
          {proveedor.notas ? <Text style={uiStyles.muted}>{proveedor.notas}</Text> : null}
        </View>
        {readOnly ? <Badge text="Solo lectura" tone="info" /> : null}
        {proveedor.esGeneral ? <Badge text="Lista general" tone="info" /> : null}
      </View>

      <Card style={styles.balanceCard}>
        <Text style={uiStyles.muted}>
          {proveedor.esSucursal ? 'Cuenta de la sucursal' : 'Saldo de anticipo'}
        </Text>
        <Text style={styles.balance}>{monto(saldo)}</Text>
        <Text style={uiStyles.muted}>{estadoSaldo}</Text>
        {proveedor.esSucursal ? (
          <Text style={uiStyles.muted}>La sucursal se muestra en modo lectura.</Text>
        ) : null}
      </Card>

      <Text style={uiStyles.sectionTitle}>Precios por material</Text>

      <Card>
        {materiales.map((material, index) => {
          const generalId = general?.id ?? ''
          const precio = precioVigente(precios, proveedor, material.id, generalId)
          return (
            <View
              key={material.id}
              style={[
                uiStyles.listRow,
                index === materiales.length - 1 ? uiStyles.lastRow : null,
                styles.priceRow,
              ]}
            >
              <View style={styles.priceInfo}>
                <Text style={uiStyles.sectionTitle}>{material.nombre}</Text>
                <Text style={uiStyles.bodyText}>
                  {precio.precioCentavos === null
                    ? 'Sin precio'
                    : `${monto(precio.precioCentavos)} por ${material.unidad}`}
                </Text>
                {precio.origen ? (
                  <Badge
                    text={formatOrigenPrecio(precio.origen)}
                    tone={precio.origen === 'propio' ? 'success' : 'neutral'}
                  />
                ) : null}
              </View>
              {!readOnly ? (
                <Boton
                  title="Cambiar precio"
                  onPress={() => abrirCambio(material.id, precio.precioCentavos)}
                />
              ) : null}
            </View>
          )
        })}
        {materiales.length === 0 ? (
          <Text style={uiStyles.emptyText}>No hay materiales cargados.</Text>
        ) : null}
      </Card>

      <Aviso text={guardando ? 'Guardando precio en la cola de sincronización…' : null} />

      <ModalBox
        visible={editandoMaterialId !== null && materialEnEdicion !== undefined}
        title="Cambiar precio"
        onClose={() => {
          setEditandoMaterialId(null)
          setTextoPrecio('')
        }}
        footer={
          <>
            <Boton
              title="Cancelar"
              onPress={() => {
                setEditandoMaterialId(null)
                setTextoPrecio('')
              }}
            />
            <Boton
              title="Guardar nuevo precio"
              variant="primary"
              disabled={!puedeGuardar}
              busy={guardando}
              onPress={() => void guardarCambio()}
            />
          </>
        }
      >
        {materialEnEdicion ? (
          <>
            <Text style={uiStyles.bodyText}>
              <Text style={uiStyles.strong}>{materialEnEdicion.nombre}</Text> para{' '}
              <Text style={uiStyles.strong}>{proveedor.nombre}</Text>
            </Text>
            <Campo
              label={`Precio actual: ${
                precioActualEdicion === null ? 'sin precio' : monto(precioActualEdicion)
              } — nuevo precio (C$)`}
              autoFocus
              keyboardType="decimal-pad"
              value={textoPrecio}
              onChangeText={(text) => setTextoPrecio(limpiarTextoPrecio(text))}
            />
            <Text style={uiStyles.muted}>
              Se le dará este precio a {proveedor.nombre} desde ahora; las facturas ya emitidas no
              cambian.
            </Text>
          </>
        ) : null}
      </ModalBox>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { gap: theme.spacing.sm },
  headerText: { gap: 4 },
  balanceCard: { gap: 4 },
  balance: { fontSize: 24, fontWeight: '700', color: theme.colors.text },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  priceInfo: { flex: 1, gap: 4 },
})
