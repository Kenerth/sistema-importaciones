import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native'
import { theme } from '../theme'

export function Card({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return <View style={[styles.card, style]}>{children}</View>
}

export function Boton({
  title,
  onPress,
  variant = 'default',
  disabled = false,
  busy = false,
}: {
  title: string
  onPress: () => void
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  busy?: boolean
}) {
  const isDisabled = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'ghost' && styles.buttonGhost,
        variant === 'danger' && styles.buttonDanger,
        isDisabled && styles.buttonDisabled,
        pressed && !isDisabled && styles.buttonPressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' || variant === 'danger' ? theme.colors.primaryText : theme.colors.primary}
        />
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'primary' && styles.buttonTextLight,
            variant === 'ghost' && styles.buttonTextGhost,
            variant === 'danger' && styles.buttonTextLight,
            isDisabled && styles.buttonTextDisabled,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  )
}

export function Campo({
  label,
  ...props
}: TextInputProps & { label?: string }) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={theme.colors.muted}
        style={[styles.input, props.multiline && styles.inputMultiline]}
        {...props}
      />
    </View>
  )
}

export function Aviso({
  text,
  tone = 'info',
}: {
  text: string | null | undefined
  tone?: 'info' | 'warning' | 'error' | 'success'
}) {
  if (!text) return null
  return (
    <View
      style={[
        styles.notice,
        tone === 'warning' && styles.noticeWarning,
        tone === 'error' && styles.noticeError,
        tone === 'success' && styles.noticeSuccess,
      ]}
    >
      <Text
        style={[
          styles.noticeText,
          tone === 'warning' && styles.noticeTextWarning,
          tone === 'error' && styles.noticeTextError,
          tone === 'success' && styles.noticeTextSuccess,
        ]}
      >
        {text}
      </Text>
    </View>
  )
}

export function Badge({
  text,
  tone = 'neutral',
}: {
  text: string
  tone?: 'neutral' | 'success' | 'danger' | 'info'
}) {
  return (
    <View
      style={[
        styles.badge,
        tone === 'success' && styles.badgeSuccess,
        tone === 'danger' && styles.badgeDanger,
        tone === 'info' && styles.badgeInfo,
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          tone === 'success' && styles.badgeTextSuccess,
          tone === 'danger' && styles.badgeTextDanger,
          tone === 'info' && styles.badgeTextInfo,
        ]}
      >
        {text}
      </Text>
    </View>
  )
}

export function ModalBox({
  visible,
  title,
  onClose,
  children,
  footer,
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Cerrar</Text>
            </Pressable>
          </View>
          <View style={styles.modalBody}>{children}</View>
          {footer ? <View style={styles.modalFooter}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  )
}

export const uiStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, gap: theme.spacing.md, paddingBottom: 48 },
  title: { fontSize: 22, fontWeight: '700', color: theme.colors.text },
  subtitle: { fontSize: 14, color: theme.colors.muted, lineHeight: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  bodyText: { fontSize: 14, color: theme.colors.text, lineHeight: 20 },
  muted: { fontSize: 13, color: theme.colors.muted, lineHeight: 18 },
  strong: { fontWeight: '700', color: theme.colors.text },
  right: { textAlign: 'right' },
  listRow: {
    paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
    gap: 4,
  },
  lastRow: { borderBottomWidth: 0 },
  emptyText: { fontSize: 14, color: theme.colors.muted, paddingVertical: theme.spacing.md },
  rowButton: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
})

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
  },
  button: {
    minHeight: 40,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  buttonGhost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  buttonDanger: { backgroundColor: theme.colors.errorText, borderColor: theme.colors.errorText },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.75 },
  buttonText: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  buttonTextLight: { color: theme.colors.primaryText },
  buttonTextGhost: { color: theme.colors.primary },
  buttonTextDisabled: { color: theme.colors.muted },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    fontSize: 15,
    color: theme.colors.text,
    backgroundColor: theme.colors.surface,
    minHeight: 42,
  },
  inputMultiline: { minHeight: 80, textAlignVertical: 'top' },
  notice: {
    padding: theme.spacing.md,
    borderRadius: 10,
    backgroundColor: theme.colors.infoBg,
  },
  noticeWarning: { backgroundColor: theme.colors.warningBg },
  noticeError: { backgroundColor: theme.colors.errorBg },
  noticeSuccess: { backgroundColor: theme.colors.successBg },
  noticeText: { fontSize: 13, color: theme.colors.infoText, lineHeight: 18 },
  noticeTextWarning: { color: theme.colors.warningText },
  noticeTextError: { color: theme.colors.errorText },
  noticeTextSuccess: { color: theme.colors.successText },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#eceee9',
  },
  badgeSuccess: { backgroundColor: theme.colors.successBg },
  badgeDanger: { backgroundColor: theme.colors.errorBg },
  badgeInfo: { backgroundColor: theme.colors.infoBg },
  badgeText: { fontSize: 11, fontWeight: '700', color: theme.colors.muted },
  badgeTextSuccess: { color: theme.colors.successText },
  badgeTextDanger: { color: theme.colors.errorText },
  badgeTextInfo: { color: theme.colors.infoText },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: theme.spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: theme.colors.text },
  closeBtn: { padding: theme.spacing.xs },
  closeBtnText: { color: theme.colors.primary, fontWeight: '600' },
  modalBody: { padding: theme.spacing.lg, gap: theme.spacing.md },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
    padding: theme.spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
  },
})
