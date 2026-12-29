// Search box, filter chips and tags shared by list screens (Patients, Tokens).

import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Search, X } from 'lucide-react-native';
import { colors } from '../theme/colors';

/** How long each word of a rolling placeholder stays, and its roll (ms). */
const ROLL_EVERY_MS = 2200;
const ROLL_MS = 350;
/** One line of placeholder text (the rolling window's height). */
const LINE = 20;

export function SearchBox({
  value,
  onChangeText,
  placeholder,
  testID,
  rollingWords,
  rollingPrefix = 'Search for',
}: {
  value: string;
  onChangeText: (text: string) => void;
  /** Also what screen readers say, and the still text when motion is reduced. */
  placeholder: string;
  testID: string;
  /**
   * "Search for doctor" → "clinic" → "area": `rollingPrefix` stays, these
   * words roll up in turn while the box is empty.
   */
  rollingWords?: string[];
  rollingPrefix?: string;
}) {
  const rolling = !!rollingWords && rollingWords.length > 0;
  return (
    <View style={styles.searchBox}>
      <Search size={18} color={colors.muted} />
      <View style={styles.searchField}>
        <TextInput
          testID={testID}
          style={styles.searchInput}
          value={value}
          onChangeText={onChangeText}
          placeholder={rolling ? '' : placeholder}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={placeholder}
          autoCorrect={false}
          returnKeyType="search"
        />
        {rolling && !value ? (
          <RollingPlaceholder
            prefix={rollingPrefix}
            words={rollingWords}
            still={placeholder}
          />
        ) : null}
      </View>
      {value ? (
        <Pressable
          testID="clear-search"
          onPress={() => onChangeText('')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <X size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The placeholder that rolls: "Search for" stays, the word after it slides
 * up to the next one every couple of seconds (and round again). Drawn over
 * the empty box; taps go through to it. With "reduce motion" on, it stands
 * still: the plain placeholder.
 */
function RollingPlaceholder({
  prefix,
  words,
  still,
}: {
  prefix: string;
  words: string[];
  /** Shown instead when motion is reduced. */
  still: string;
}) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const offset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(on => alive && setReduceMotion(on))
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion || words.length < 2) {
      return;
    }
    // A short roll now and then (no animation runs in between). The first
    // word is repeated at the end, so the last roll lands on the same
    // picture as the start, and it jumps back there unseen.
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      const landed = step;
      Animated.timing(offset, {
        toValue: -landed * LINE,
        duration: ROLL_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && landed === words.length) {
          step = 0;
          offset.setValue(0);
        }
      });
    }, ROLL_EVERY_MS);
    return () => {
      clearInterval(timer);
      offset.stopAnimation();
      offset.setValue(0);
    };
  }, [reduceMotion, words.length, offset]);

  return (
    <View
      testID="rolling-placeholder"
      style={styles.rolling}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {reduceMotion ? (
        <Text style={styles.rollingText} numberOfLines={1}>
          {still}
        </Text>
      ) : (
        <>
          <Text style={styles.rollingText}>{`${prefix} `}</Text>
          <View style={styles.rollingWindow}>
            <Animated.View style={{ transform: [{ translateY: offset }] }}>
              {[...words, words[0]].map((word, i) => (
                <Text
                  key={i}
                  style={[styles.rollingText, styles.rollingWord]}
                  numberOfLines={1}
                >
                  {word}
                </Text>
              ))}
            </Animated.View>
          </View>
        </>
      )}
    </View>
  );
}

/**
 * Horizontally scrolling chips with counts. Bleeds into the parent's
 * horizontal padding (`inset`) so chips can scroll edge to edge. The selected
 * chip is scrolled into view (on a narrow phone, or when it was picked on
 * another screen, e.g. a stat card on the doctor's home).
 */
export function FilterChips<K extends string>({
  options,
  value,
  onChange,
  inset = 16,
}: {
  options: { key: K; label: string; count: number }[];
  value: K;
  onChange: (key: K) => void;
  inset?: number;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  /** Each chip's place in the row, and the part of the row on screen. */
  const chips = useRef(new Map<string, { x: number; width: number }>());
  const view = useRef({ offset: 0, width: 0 });

  /** Scrolls just enough to show the selected chip whole. */
  const reveal = () => {
    const chip = chips.current.get(value);
    const { offset, width } = view.current;
    if (!chip || !width) {
      return;
    }
    const left = chip.x - inset;
    const right = chip.x + chip.width + inset;
    if (left < offset) {
      scroll.current?.scrollTo({ x: Math.max(0, left), animated: true });
    } else if (right > offset + width) {
      scroll.current?.scrollTo({ x: right - width, animated: true });
    }
  };
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => revealRef.current(), [value]);

  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -inset }}
      contentContainerStyle={[styles.chipRow, { paddingHorizontal: inset }]}
      onLayout={e => {
        view.current.width = e.nativeEvent.layout.width;
        reveal();
      }}
      onScroll={e => {
        view.current.offset = e.nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={16}
    >
      {options.map(option => {
        const selected = option.key === value;
        return (
          <Pressable
            key={option.key}
            testID={`filter-${option.key}`}
            onLayout={e => {
              const { x, width } = e.nativeEvent.layout;
              chips.current.set(option.key, { x, width });
              if (selected) {
                reveal();
              }
            }}
            onPress={() => onChange(option.key)}
            style={[styles.chip, selected && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.chipText, selected && styles.chipTextOn]}>
              {option.label}
            </Text>
            <View style={[styles.count, selected && styles.countOn]}>
              <Text style={[styles.countText, selected && styles.chipTextOn]}>
                {option.count}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Grey track with a white pill on the selected option (doctor switch, tabs). */
export function SegmentedTabs<K extends string | number>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  /** Each option gets `{testIDPrefix}-{key}`. */
  testIDPrefix: string;
}) {
  return (
    <View style={styles.segmented}>
      {options.map(option => {
        const selected = option.key === value;
        return (
          <Pressable
            key={option.key}
            testID={`${testIDPrefix}-${option.key}`}
            onPress={() => onChange(option.key)}
            style={[styles.segment, selected && styles.segmentOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text
              style={[styles.segmentText, selected && styles.segmentTextOn]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
/** Small rounded label, e.g. "Online", "Waiting". */
export function Tag({
  text,
  bg,
  fg,
  border,
}: {
  text: string;
  bg: string;
  fg: string;
  border?: string;
}) {
  return (
    <View
      style={[styles.tag, { backgroundColor: bg, borderColor: border ?? bg }]}
    >
      <Text style={[styles.tagText, { color: fg }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 4,
  },
  segment: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentOn: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segmentText: { fontSize: 14, fontWeight: '500', color: colors.muted },
  segmentTextOn: { color: colors.navy, fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 14,
  },
  searchField: { flex: 1, height: '100%', justifyContent: 'center' },
  searchInput: {
    flex: 1,
    height: '100%',
    // No side padding: typed text starts where the rolling placeholder does.
    paddingHorizontal: 0,
    paddingVertical: 0,
    fontSize: 15,
    color: colors.text,
  },
  rolling: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rollingText: {
    fontSize: 15,
    lineHeight: LINE,
    color: colors.placeholder,
  },
  rollingWindow: { height: LINE, overflow: 'hidden' },
  rollingWord: { height: LINE, fontWeight: '600' },
  chipRow: { gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 14, fontWeight: '500', color: colors.text },
  chipTextOn: { color: colors.white, fontWeight: '700' },
  count: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: colors.neutralSoft,
    alignItems: 'center',
  },
  countOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  countText: { fontSize: 12, fontWeight: '600', color: colors.text },
  tag: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  tagText: { fontSize: 12, fontWeight: '600' },
});
