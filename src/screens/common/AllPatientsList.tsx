import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { listClinicPatients, PATIENTS_PAGE } from '../../api/patientHistory';
import type { RegisteredPatient } from '../../api/patients';
import Avatar from '../../components/Avatar';
import { ErrorView, LoadingView } from '../../components/LoadStates';
import { avatarPalette, colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { formatIsoDate } from './patientListModel';

/** Pause after typing before asking the server. */
export const ALL_PATIENTS_SEARCH_DELAY_MS = 350;

/** Same person → same colour, so avatars don't shuffle as the list changes. */
export function avatarColorsFor(name: string, seen = false) {
  if (seen) {
    return { bg: colors.neutralSoft, fg: colors.neutralText };
  }
  const hash = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return avatarPalette[hash % avatarPalette.length];
}

/** A registered patient: name, PT code, visits. Pressable opens the record. */
export function RegisteredCard({
  patient: p,
  onPress,
}: {
  patient: RegisteredPatient;
  onPress?: () => void;
}) {
  const avatar = avatarColorsFor(p.fullName);
  const visits =
    p.visitCount > 0
      ? [
          `${p.visitCount} ${p.visitCount === 1 ? 'visit' : 'visits'}`,
          p.lastVisitDate ? `last ${formatIsoDate(p.lastVisitDate)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : 'No visits yet';
  const body = (
    <>
      <Avatar
        name={p.fullName}
        size={40}
        background={avatar.bg}
        color={avatar.fg}
      />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {p.fullName}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[p.ageGender, p.patientCode].filter(Boolean).join(' · ')}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {visits}
        </Text>
      </View>
      {onPress ? <ChevronRight size={20} color={colors.muted} /> : null}
    </>
  );
  return onPress ? (
    <Pressable
      testID={`registered-${p.id}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Open the record of ${p.fullName}`}
    >
      {body}
    </Pressable>
  ) : (
    <View testID={`registered-${p.id}`} style={styles.card}>
      {body}
    </View>
  );
}

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready' };

/**
 * Doctor · Patients → "All patients": everyone registered at the clinic
 * (GET /patients, most recently updated first), page by page; the search
 * box asks the server.
 */
export default function AllPatientsList({
  query,
  onOpenPatient,
}: {
  query: string;
  onOpenPatient: (patientId: number) => void;
}) {
  const search = query.trim();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [items, setItems] = useState<RegisteredPatient[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const page = useRef(1);
  const mounted = useRef(true);
  /** Only the newest list (search) may update the screen. */
  const latest = useRef(0);
  const firstRun = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadFirst = useCallback(
    async (quiet: boolean) => {
      const request = ++latest.current;
      if (!quiet) {
        setLoad({ status: 'loading' });
      }
      try {
        const list = await listClinicPatients(1, search);
        if (!mounted.current || request !== latest.current) {
          return;
        }
        page.current = 1;
        setItems(list);
        setHasMore(list.length >= PATIENTS_PAGE);
        setMoreFailed(false);
        setLoad({ status: 'ready' });
      } catch (e) {
        if (mounted.current && request === latest.current && !quiet) {
          setLoad({
            status: 'error',
            message: userMessage(e, 'Could not load the patients.'),
          });
        }
      }
    },
    [search],
  );

  // At once the first time; after a pause in typing for a new search.
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      loadFirst(false);
      return;
    }
    const timer = setTimeout(
      () => loadFirst(false),
      ALL_PATIENTS_SEARCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [loadFirst]);

  const loadMore = async () => {
    if (!hasMore || loadingMore || load.status !== 'ready') {
      return;
    }
    const request = latest.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const next = await listClinicPatients(page.current + 1, search);
      if (!mounted.current || request !== latest.current) {
        return;
      }
      page.current += 1;
      setItems(prev => [
        ...prev,
        ...next.filter(n => !prev.some(p => p.id === n.id)),
      ]);
      setHasMore(next.length >= PATIENTS_PAGE);
    } catch {
      if (mounted.current && request === latest.current) {
        setMoreFailed(true);
      }
    } finally {
      if (mounted.current) {
        setLoadingMore(false);
      }
    }
  };

  const pullToRefresh = async () => {
    setRefreshing(true);
    await loadFirst(true);
    if (mounted.current) {
      setRefreshing(false);
    }
  };

  if (load.status === 'loading') {
    return <LoadingView testID="all-loading" label="Loading patients…" />;
  }
  if (load.status === 'error') {
    return (
      <ErrorView
        testID="all-error"
        message={load.message}
        onRetry={() => loadFirst(false)}
      />
    );
  }
  return (
    <FlatList
      data={items}
      keyExtractor={p => String(p.id)}
      renderItem={({ item }) => (
        <RegisteredCard patient={item} onPress={() => onOpenPatient(item.id)} />
      )}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={pullToRefresh}
          colors={[colors.primary]}
        />
      }
      ListEmptyComponent={
        <Text testID="all-empty" style={styles.empty}>
          {search
            ? `No patients match "${search}".`
            : 'No patients registered yet.'}
        </Text>
      }
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator color={colors.primary} style={styles.footer} />
        ) : moreFailed ? (
          <Pressable
            testID="all-load-more"
            onPress={loadMore}
            style={styles.footer}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Couldn't load more. Try again</Text>
          </Pressable>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  list: { padding: 16, gap: 12, paddingBottom: 24 },
  empty: {
    marginTop: 32,
    textAlign: 'center',
    fontSize: 14,
    color: colors.muted,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { marginTop: 1, fontSize: 13, color: colors.muted },
  footer: { paddingVertical: 16, alignItems: 'center' },
  link: { fontSize: 14, fontWeight: '600', color: colors.primary },
});
