import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Card, Icon, Snackbar, Text, useTheme } from 'react-native-paper';

import { useApp } from '@/data/AppProvider';

export default function SignInScreen() {
  const theme = useTheme();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { signInGoogle } = useApp();
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<void>) => {
    try { await fn(); router.replace(token ? `/invite?token=${encodeURIComponent(token)}` : '/dashboard'); }
    catch (value) { setError(value instanceof Error ? value.message : 'Could not sign in'); }
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <View style={styles.hero}>
        <Image source={require('../assets/branding/chitti-community-mascot.png')} style={styles.logo} accessibilityLabel="Chitti community savings mascot" />
        <Text variant="displaySmall" style={styles.title}>Chitti</Text>
        <Text variant="titleMedium" style={styles.subtitle}>Save together. Plan with confidence.</Text>
      </View>
      <Card mode="elevated" style={styles.card}>
        <Card.Content style={styles.cardContent}>
          <Text variant="headlineSmall" style={styles.center}>Welcome</Text>
          <Text variant="bodyLarge" style={styles.center}>Use the Google account that received your private invitation.</Text>
          <Button icon="google" mode="contained" contentStyle={styles.button} onPress={() => void run(() => signInGoogle(token))}>
            Continue with Google
          </Button>
          <View style={styles.safety}><Icon source="shield-check-outline" size={22} color={theme.colors.tertiary} /><Text variant="bodySmall" style={styles.safetyText}>Chitti records payments made outside the app. It never holds your money.</Text></View>
        </Card.Content>
      </Card>
      <Text variant="bodySmall" style={styles.footer}>Private family prototype · English</Text>
      <Snackbar visible={Boolean(error)} onDismiss={() => setError('')}>{error}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 26 },
  hero: { alignItems: 'center', gap: 8 },
  logo: { width: 150, height: 150, resizeMode: 'contain' },
  title: { fontWeight: '800', color: '#111111' },
  subtitle: { color: '#5A4A27', textAlign: 'center' },
  card: { width: '100%', maxWidth: 460 },
  cardContent: { padding: 12, gap: 18 },
  center: { textAlign: 'center' },
  button: { minHeight: 50 },
  safety: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  safetyText: { flex: 1, color: '#5A4A27' },
  footer: { color: '#5A4A27' },
});
