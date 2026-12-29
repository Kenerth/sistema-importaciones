import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { cantidad, entero, fechaHora } from '@sistema/shared'
import { Boton, Card, uiStyles } from '../components/ui'
import { useApp } from '../context/AppContext'
import { tituloMovimiento } from '../lib/selectors'
import { theme } from '../theme'

export function InventarioScreen() {
  const { inventario } = useApp()
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null)

  const selected = selectedMaterialId
    ? inventario.find((row) => row.materialId === selectedMaterialId)
    : undefined

  if (selected) {
    return (
      <View style={uiStyles.content}>
        <Boton
          title="← Todos los materiales"
          variant="ghost"
          onPress={() => setSelectedMaterialId(null)}
        />
        <View>
          <Text style={uiStyles.title}>{selected.nombre}</Text>
          <Text style={uiStyles.subtitle}>
            Estado de cuenta del material: cada compra y cada venta, con su saldo.
          </Text>
        </View>

        <Card style={styles.summary}>
          <Text style={uiStyles.muted}>En bodega</Text>
          <Text style={styles.stock}>
            {selected.stock > 0 ? `${cantidad(selected.stock)} ${selected.unidad}` : '—'}
          </Text>
          <Text style={uiStyles.muted}>≈ {entero(selected.gramos)} g en el libro</Text>
        </Card>

        <Text style={uiStyles.sectionTitle}>Movimientos</Text>
        <Card>
          {selected.movimientos.length === 0 ? (
            <Text style={uiStyles.emptyText}>
              Todavía no hay movimientos de este material.
            </Text>
          ) : null}
          {selected.movimientos.map((movimiento, index) => {
            const positivo = movimiento.gramos > 0
            return (
              <View
                key={movimiento.id ?? `${movimiento.fecha}-${index}`}
                style={[
                  uiStyles.listRow,
                  styles.movementRow,
                  index === selected.movimientos.length - 1 ? uiStyles.lastRow : null,
                ]}
              >
                <View style={styles.movementInfo}>
                  <Text style={uiStyles.sectionTitle}>{tituloMovimiento(movimiento)}</Text>
                  <Text style={uiStyles.muted}>{fechaHora(movimiento.fecha)}</Text>
                  {movimiento.motivo && movimiento.clase !== 'inicial' ? (
                    <Text style={uiStyles.muted}>Motivo: {movimiento.motivo}</Text>
                  ) : null}
                </View>
                <View style={styles.movementAmounts}>
                  <Text style={[uiStyles.sectionTitle, positivo ? styles.positive : styles.negative]}>
                    {positivo ? '+' : '−'}
                    {cantidad(Math.abs(movimiento.cantidad))} {movimiento.unidad}
                  </Text>
                  <Text style={uiStyles.muted}>
                    Saldo {cantidad(movimiento.saldo)} {movimiento.unidad}
                  </Text>
                </View>
              </View>
            )
          })}
        </Card>
      </View>
    )
  }

  return (
    <View style={uiStyles.content}>
      <View>
        <Text style={uiStyles.title}>Inventario</Text>
        <Text style={uiStyles.subtitle}>
          Total en bodega de cada material. Tocar un material para ver su estado de cuenta.
        </Text>
      </View>
      <Card>
        {inventario.map((row, index) => (
          <Pressable
            key={row.materialId}
            accessibilityRole="button"
            onPress={() => setSelectedMaterialId(row.materialId)}
            style={[
              uiStyles.listRow,
              styles.materialRow,
              index === inventario.length - 1 ? uiStyles.lastRow : null,
            ]}
          >
            <View style={styles.materialInfo}>
              <Text style={uiStyles.sectionTitle}>{row.nombre}</Text>
              <Text style={uiStyles.muted}>Ver estado de cuenta</Text>
            </View>
            <Text style={styles.stock}>
              {row.stock > 0 ? `${cantidad(row.stock)} ${row.unidad}` : '—'}
            </Text>
          </Pressable>
        ))}
        {inventario.length === 0 ? (
          <Text style={uiStyles.emptyText}>No hay inventario cargado.</Text>
        ) : null}
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  summary: { gap: 4 },
  stock: { fontSize: 22, fontWeight: '700', color: theme.colors.text },
  materialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  materialInfo: { flex: 1, gap: 4 },
  movementRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  movementInfo: { flex: 1, gap: 4 },
  movementAmounts: { alignItems: 'flex-end', gap: 4 },
  positive: { color: theme.colors.primary },
  negative: { color: theme.colors.errorText },
})
