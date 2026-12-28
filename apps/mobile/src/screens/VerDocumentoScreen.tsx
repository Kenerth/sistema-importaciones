import { StyleSheet, Text, View } from 'react-native'
import { fechaHora, monto } from '@sistema/shared'
import { Boton, Card, uiStyles } from '../components/ui'
import { EMPRESA } from '../constants/empresa'
import { useApp } from '../context/AppContext'
import { codigoFactura, filasFactura, numeroDocumentoFactura } from '../lib/selectors'
import { theme } from '../theme'

export function VerDocumentoScreen({
  facturaId,
  onBack,
}: {
  facturaId: string
  onBack: () => void
}) {
  const { facturas, materiales } = useApp()
  const factura = facturas.find((candidate) => candidate.id === facturaId)

  if (!factura) {
    return (
      <View style={uiStyles.content}>
        <Boton title="← Regresar" variant="ghost" onPress={onBack} />
        <Text style={uiStyles.title}>Ver documento</Text>
        <Text style={uiStyles.subtitle}>
          No se encontró el comprobante en los datos disponibles.
        </Text>
      </View>
    )
  }

  const filas = filasFactura(factura, materiales)
  const anticipo = factura.anticipoAplicadoCentavos ?? 0

  return (
    <View style={uiStyles.content}>
      <Boton title="← Regresar" variant="ghost" onPress={onBack} />
      <Text style={uiStyles.title}>{codigoFactura(factura)}</Text>
      <Text style={uiStyles.subtitle}>Vista previa del comprobante adaptada a pantalla.</Text>

      <Card style={styles.sheet}>
        {factura.estado === 'anulada' ? (
          <View style={styles.cancelledStamp}>
            <Text style={styles.cancelledText}>ANULADA</Text>
          </View>
        ) : null}

        <View style={styles.sheetHeader}>
          <Text style={styles.companyName}>{EMPRESA.nombre}</Text>
          <Text style={uiStyles.muted}>{EMPRESA.linea}</Text>
          <Text style={uiStyles.muted}>{EMPRESA.direccion}</Text>
          <Text style={uiStyles.muted}>Cel.: {EMPRESA.telefonos}</Text>
        </View>

        <View style={styles.docHeader}>
          <Text style={styles.docTitle}>{EMPRESA.tituloDocumento}</Text>
          <Text style={styles.docNumber}>N° {numeroDocumentoFactura(factura)}</Text>
          <Text style={uiStyles.muted}>{fechaHora(factura.fecha)}</Text>
        </View>

        <Text style={uiStyles.bodyText}>
          <Text style={uiStyles.muted}>Nombre Proveedor: </Text>
          <Text style={uiStyles.strong}>
            {factura.tipo === 'compra' ? (factura.proveedorNombre ?? '—') : '—'}
          </Text>
        </Text>

        <View style={styles.tableHeader}>
          <Text style={[styles.colMaterial, styles.tableHeadText]}>MATERIALES</Text>
          <Text style={[styles.colQty, styles.tableHeadText]}>CANT.</Text>
          <Text style={[styles.colPrice, styles.tableHeadText]}>PRECIO</Text>
          <Text style={[styles.colTotal, styles.tableHeadText]}>TOTAL</Text>
        </View>
        {filas.map((fila, index) => (
          <View key={`${fila.nombre}-${index}`} style={styles.tableRow}>
            <Text style={styles.colMaterial}>{fila.nombre}</Text>
            <Text style={styles.colQty}>
              {fila.cantidad} {fila.unidad}
            </Text>
            <Text style={styles.colPrice}>{monto(fila.precioCentavos)}</Text>
            <Text style={styles.colTotal}>{monto(fila.subtotalCentavos)}</Text>
          </View>
        ))}
        <View style={[styles.tableRow, styles.totalRow]}>
          <Text style={[styles.colMaterial, uiStyles.strong]}>TOTAL</Text>
          <Text style={styles.colQty} />
          <Text style={styles.colPrice} />
          <Text style={[styles.colTotal, uiStyles.strong]}>{monto(factura.totalCentavos)}</Text>
        </View>

        <Text style={uiStyles.bodyText}>
          <Text style={uiStyles.muted}>Pago: </Text>
          <Text style={uiStyles.strong}>
            {anticipo > 0
              ? `anticipo ${monto(anticipo)} + efectivo ${monto(factura.totalCentavos - anticipo)}`
              : 'efectivo'}
          </Text>
        </Text>

        <View style={styles.signature}>
          <View style={styles.signatureLine} />
          <Text style={uiStyles.muted}>Firma del proveedor</Text>
        </View>
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { gap: theme.spacing.md, borderWidth: 1.5, borderColor: '#8f9c88' },
  cancelledStamp: {
    alignSelf: 'center',
    borderWidth: 2,
    borderColor: theme.colors.errorText,
    borderRadius: 6,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 4,
    transform: [{ rotate: '-6deg' }],
  },
  cancelledText: { color: theme.colors.errorText, fontWeight: '800', letterSpacing: 2 },
  sheetHeader: { gap: 2 },
  companyName: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  docHeader: { gap: 2, borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.colors.border, paddingVertical: theme.spacing.sm },
  docTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  docNumber: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  tableHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    paddingBottom: 4,
  },
  tableHeadText: { fontSize: 11, fontWeight: '700', color: theme.colors.muted },
  tableRow: {
    flexDirection: 'row',
    gap: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  colMaterial: { flex: 1.6, fontSize: 12, color: theme.colors.text },
  colQty: { flex: 0.9, fontSize: 12, color: theme.colors.text, textAlign: 'right' },
  colPrice: { flex: 0.9, fontSize: 12, color: theme.colors.text, textAlign: 'right' },
  colTotal: { flex: 1, fontSize: 12, color: theme.colors.text, textAlign: 'right' },
  totalRow: { borderBottomWidth: 0, paddingTop: theme.spacing.sm },
  signature: { marginTop: theme.spacing.xl, gap: 4 },
  signatureLine: { width: 180, height: 1, backgroundColor: theme.colors.text },
})
