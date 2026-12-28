import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import {
  fechaHora,
  fechaLarga,
  horaCorta,
  monto,
} from '@sistema/shared'
import { Badge, Boton, Campo, Card, uiStyles } from '../components/ui'
import { useApp } from '../context/AppContext'
import {
  formatEstadoComprobante,
  formatTipoComprobante,
} from '../lib/notices'
import {
  codigoFactura,
  facturasVisibles,
  filasFactura,
  numeroDocumentoFactura,
} from '../lib/selectors'
import { theme } from '../theme'

export function FacturasScreen({
  initialFacturaId,
  onOpenDocumento,
}: {
  initialFacturaId?: string
  onOpenDocumento: (facturaId: string) => void
}) {
  const { facturas, materiales } = useApp()
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(initialFacturaId ?? null)

  const visible = facturasVisibles(facturas, query)
  const selected = selectedId ? facturas.find((factura) => factura.id === selectedId) : undefined

  if (selected) {
    const filas = filasFactura(selected, materiales)
    const anticipo = selected.anticipoAplicadoCentavos ?? 0
    return (
      <View style={uiStyles.content}>
        <Boton title="← Facturas" variant="ghost" onPress={() => setSelectedId(null)} />

        <Text style={uiStyles.title}>{codigoFactura(selected)}</Text>
        <View style={uiStyles.row}>
          <Badge
            text={formatEstadoComprobante(selected.estado)}
            tone={selected.estado === 'vigente' ? 'success' : 'danger'}
          />
          <Badge
            text={formatTipoComprobante(selected.tipo)}
            tone={selected.tipo === 'compra' ? 'info' : 'neutral'}
          />
        </View>

        <Card style={styles.detailCard}>
          <Text style={uiStyles.bodyText}>
            <Text style={uiStyles.strong}>Fecha: </Text>
            {fechaHora(selected.fecha)}
          </Text>
          {selected.tipo === 'compra' ? (
            <Text style={uiStyles.bodyText}>
              <Text style={uiStyles.strong}>Proveedor: </Text>
              {selected.proveedorNombre ?? '—'}
            </Text>
          ) : null}
          {selected.estado === 'anulada' ? (
            <Text style={uiStyles.bodyText}>
              <Text style={uiStyles.strong}>Motivo de anulación: </Text>
              {selected.motivoAnulacion ?? '—'}
              {selected.anuladoEn ? ` (${fechaHora(selected.anuladoEn)})` : ''}
            </Text>
          ) : null}
          {selected.tipo === 'compra' && anticipo > 0 ? (
            <Text style={uiStyles.bodyText}>
              <Text style={uiStyles.strong}>Pago: </Text>
              anticipo {monto(anticipo)} + efectivo {monto(selected.totalCentavos - anticipo)}
            </Text>
          ) : null}
        </Card>

        <Card>
          {filas.map((fila, index) => (
            <View
              key={`${fila.nombre}-${index}`}
              style={[
                uiStyles.listRow,
                styles.itemRow,
                index === filas.length - 1 ? uiStyles.lastRow : null,
              ]}
            >
              <View style={styles.itemInfo}>
                <Text style={uiStyles.sectionTitle}>{fila.nombre}</Text>
                <Text style={uiStyles.muted}>
                  {fila.cantidad} {fila.unidad} × {monto(fila.precioCentavos)}
                </Text>
              </View>
              <Text style={uiStyles.sectionTitle}>{monto(fila.subtotalCentavos)}</Text>
            </View>
          ))}
          {filas.length === 0 ? (
            <Text style={uiStyles.emptyText}>Este comprobante no tiene renglones.</Text>
          ) : null}
          <View style={[styles.totalRow, styles.itemRow]}>
            <Text style={uiStyles.sectionTitle}>Total</Text>
            <Text style={uiStyles.sectionTitle}>{monto(selected.totalCentavos)}</Text>
          </View>
        </Card>

        <Boton title="Ver documento" variant="primary" onPress={() => onOpenDocumento(selected.id)} />

        {/*
          TODO(adjuntos): keep these buttons visibly disabled until the API exposes the
          missing POST/GET /adjuntos endpoint and the mobile PDF/Excel generator + sharing
          flow exist. Never simulate a download, file or share sheet here.
        */}
        <Card style={styles.pendingCard}>
          <View style={styles.pendingButtons}>
            <Boton title="Descargar PDF" disabled onPress={() => undefined} />
            <Boton title="Descargar Excel" disabled onPress={() => undefined} />
            <Boton title="Compartir" disabled onPress={() => undefined} />
          </View>
          <Text style={uiStyles.muted}>
            Pendiente: la API todavía no expone /adjuntos; PDF, Excel y Compartir se habilitan
            cuando exista ese endpoint.
          </Text>
        </Card>
      </View>
    )
  }

  return (
    <View style={uiStyles.content}>
      <View>
        <Text style={uiStyles.title}>Facturas</Text>
        <Text style={uiStyles.subtitle}>
          Compras y ventas de la empresa. Buscá por número, proveedor o material.
        </Text>
      </View>

      <Campo
        placeholder="Buscar por número (00007), proveedor o material…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      <Card>
        {visible.map((factura, index) => (
          <Pressable
            key={factura.id}
            accessibilityRole="button"
            onPress={() => setSelectedId(factura.id)}
            style={[
              uiStyles.listRow,
              index === visible.length - 1 ? uiStyles.lastRow : null,
            ]}
          >
            <View style={uiStyles.rowBetween}>
              <Text style={uiStyles.sectionTitle}>{numeroDocumentoFactura(factura)}</Text>
              <Badge
                text={formatEstadoComprobante(factura.estado)}
                tone={factura.estado === 'vigente' ? 'success' : 'danger'}
              />
            </View>
            <Text style={uiStyles.bodyText}>
              {formatTipoComprobante(factura.tipo)} ·{' '}
              {factura.tipo === 'compra' ? (factura.proveedorNombre ?? '—') : '—'}
            </Text>
            <View style={uiStyles.rowBetween}>
              <Text style={uiStyles.muted}>
                {fechaLarga(factura.fecha)} · {horaCorta(factura.fecha)}
              </Text>
              <Text style={uiStyles.sectionTitle}>{monto(factura.totalCentavos)}</Text>
            </View>
          </Pressable>
        ))}
        {visible.length === 0 ? (
          <Text style={uiStyles.emptyText}>Sin resultados para «{query}».</Text>
        ) : null}
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  detailCard: { gap: 6 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  itemInfo: { flex: 1, gap: 4 },
  totalRow: { paddingTop: theme.spacing.md },
  pendingCard: { gap: theme.spacing.sm },
  pendingButtons: { gap: theme.spacing.sm },
})
