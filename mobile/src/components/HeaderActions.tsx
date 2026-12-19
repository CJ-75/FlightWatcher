import React from 'react'
import { StyleSheet, View } from 'react-native'
import { AccountAvatarButton } from './AccountAvatarButton'
import { LanguageSwitcher } from './LanguageSwitcher'

/** Switch langue + avatar compte, aligné à droite comme le header web. */
export function HeaderActions({
  showAvatar = true,
  languageTone = 'light',
}: {
  showAvatar?: boolean
  languageTone?: 'light' | 'dark'
}) {
  return (
    <View style={styles.row}>
      <LanguageSwitcher tone={languageTone} />
      {showAvatar ? <AccountAvatarButton /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
})
