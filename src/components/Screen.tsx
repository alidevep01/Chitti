import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Appbar, Badge, Button, Text, useTheme } from 'react-native-paper';
import { router, type Href } from 'expo-router';

import { useApp } from '@/data/AppProvider';
import { UserAvatar } from '@/components/UserAvatar';
import { brandColors } from '@/theme';

type Props = {
  title: string;
  children: ReactNode;
  back?: boolean;
  backHref?: Href;
  scroll?: boolean;
  action?: ReactNode;
  titleHomeLink?: boolean;
};

export function Screen({ title, children, back = false, backHref, scroll = true, action, titleHomeLink = false }: Props) {
  const theme = useTheme();
  const { currentUser, notifications } = useApp();
  const unread = notifications.filter((item) => !item.read).length;
  const content = <View style={styles.content}>
    {!titleHomeLink && title !== 'Chitti' ? <Text accessibilityRole="header" variant="headlineSmall" style={styles.title}>{title}</Text> : null}
    {children}
  </View>;
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(backHref ?? (currentUser ? '/dashboard' : '/sign-in'));
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <Appbar.Header elevated={false} style={styles.header}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Go to Chitti home"
          onPress={() => router.replace(currentUser ? '/dashboard' : '/sign-in')}
          style={({ pressed }) => [styles.homeTitle, pressed && styles.titlePressed]}
        >
          <Text variant="titleLarge" style={[styles.title, styles.headerTitle]}>Chitti</Text>
        </Pressable>
        {action}
        {currentUser ? (
          <View>
            <Appbar.Action icon="bell-outline" color={brandColors.black} accessibilityLabel={`${unread} unread notifications`} onPress={() => router.push('/notifications')} />
            {unread > 0 ? <Badge size={17} style={styles.badge}>{unread}</Badge> : null}
          </View>
        ) : null}
        {currentUser ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            hitSlop={6}
            onPress={() => router.push('/profile')}
            style={({ pressed }) => [styles.avatarButton, pressed && styles.avatarPressed]}
          >
            <UserAvatar name={currentUser.name} uri={currentUser.avatarUri} size={36} style={styles.avatar} />
          </Pressable>
        ) : null}
      </Appbar.Header>
      {back ? <View style={styles.backBar}>
        <Button icon="arrow-left" mode="text" textColor={brandColors.black} accessibilityLabel="Go back" onPress={goBack} contentStyle={styles.backButton}>Back</Button>
      </View> : null}
      {scroll ? <ScrollView contentContainerStyle={styles.scroll}>{content}</ScrollView> : content}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { backgroundColor: brandColors.lightGold, borderBottomWidth: 1, borderBottomColor: brandColors.gold, position: 'sticky' as unknown as 'relative', top: 0, zIndex: 10 },
  content: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: 20, gap: 16 },
  scroll: { paddingBottom: 48 },
  backBar: { alignItems: 'flex-start', paddingHorizontal: 12, paddingVertical: 4 },
  backButton: { minHeight: 44 },
  title: { fontWeight: '700' },
  headerTitle: { color: brandColors.black },
  homeTitle: { flex: 1, minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  titlePressed: { opacity: 0.65 },
  badge: { position: 'absolute', right: 3, top: 5 },
  avatarButton: { width: 48, height: 48, marginRight: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  avatarPressed: { opacity: 0.65 },
  avatar: { backgroundColor: '#F5EDDB' },
});
