import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/Screen';
import { Heading, Card } from '@/components/UI';
import { languageOptions, setAppLanguage } from '@/i18n/language';
import { colors } from '@/theme/colors';

export default function LanguageScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const selected = i18n.language;
  const choose = async (code: (typeof languageOptions)[number]['code']) => {
    await setAppLanguage(code);
    router.back();
  };
  return (
    <Screen>
      <Heading title={t('language')} subtitle="Choose the language used throughout Ledger." />
      <Card>
        {languageOptions.map((language) => (
          <Pressable key={language.code} onPress={() => void choose(language.code)} style={styles.item}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.native}>{language.nativeName}</Text>
              <Text style={styles.english}>{language.label}</Text>
            </View>
            <Text style={styles.check}>{selected === language.code ? '✓' : ''}</Text>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
const styles = StyleSheet.create({
  item: { minHeight: 54, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 8 },
  native: { fontSize: 15, fontWeight: '700', color: colors.ink },
  english: { fontSize: 11, color: colors.muted },
  check: { color: '#9A7400', fontWeight: '900', fontSize: 20, width: 24, textAlign: 'center' },
  note: { fontSize: 11, color: colors.muted, lineHeight: 17 },
});
