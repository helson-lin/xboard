import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SPACE, TYPE } from '../design/tokens';
import { DEFAULT_SORT, SORT_OPTIONS, SYSTEM_TAGS } from '../format';
import type { Palette } from '../theme';
import type { Filters, SortKey, Tag } from '../types';
import {
  BottomSheet,
  Button,
  Chip,
  IconButton,
  SectionHeader,
  SegmentedControl,
  TextField,
} from './ui';

const MEDIA_KINDS: { value: string | null; label: string }[] = [
  { value: null, label: '全部' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
];

export function FilterSheet({
  visible,
  palette,
  filters,
  tags,
  onClose,
  onApply,
  onRandom,
}: {
  visible: boolean;
  palette: Palette;
  filters: Filters;
  tags: Tag[];
  onClose: () => void;
  onApply: (next: Filters) => void;
  onRandom: () => void;
}) {
  const [draft, setDraft] = useState<Filters>(filters);

  useEffect(() => {
    if (visible) setDraft(filters);
  }, [visible, filters]);

  const topicTags = tags.filter(
    (t) => !SYSTEM_TAGS.has(t.name) && (t.count > 0 || draft.tag === t.name),
  );

  const reset = () => {
    setDraft({
      tag: null,
      kind: null,
      q: '',
      author: null,
      sort: DEFAULT_SORT,
    });
  };

  return (
    <BottomSheet
      visible={visible}
      palette={palette}
      onClose={onClose}
      maxHeight="82%"
      header={
        <View style={styles.headerRow}>
          <Text style={[TYPE.headline, { color: palette.text }]}>
            筛选与搜索
          </Text>
          <View style={styles.headerRight}>
            <Button
              label="随机"
              icon="shuffle"
              palette={palette}
              variant="secondary"
              size="sm"
              onPress={() => {
                onClose();
                onRandom();
              }}
            />
            <IconButton
              icon="close"
              variant="surface"
              palette={palette}
              color={palette.muted}
              size={32}
              iconSize={16}
              accessibilityLabel="关闭筛选"
              onPress={onClose}
            />
          </View>
        </View>
      }
      footer={
        <>
          <Button
            label="重置筛选"
            palette={palette}
            variant="secondary"
            size="lg"
            onPress={reset}
          />
          <Button
            label="应用"
            palette={palette}
            variant="primary"
            size="lg"
            flex
            onPress={() => {
              onApply(draft);
              onClose();
            }}
          />
        </>
      }
    >
      {/* Search */}
      <View style={styles.section}>
        <SectionHeader title="关键词" palette={palette} />
        <TextField
          palette={palette}
          leadingIcon="search"
          clearable
          value={draft.q}
          onChangeText={(q) => setDraft((d) => ({ ...d, q }))}
          placeholder="搜索文案、作者名或 @handle"
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>

      {/* Author filter chip if active */}
      {draft.author ? (
        <View style={styles.section}>
          <SectionHeader title="当前作者" palette={palette} />
          <View style={styles.chipWrap}>
            <Chip
              label={`@${draft.author.replace(/^@/, '')}`}
              palette={palette}
              trailingIcon="close"
              onPress={() => setDraft((d) => ({ ...d, author: null }))}
            />
          </View>
        </View>
      ) : null}

      {/* Media type segmented */}
      <View style={styles.section}>
        <SectionHeader title="媒体类型" palette={palette} />
        <SegmentedControl
          options={MEDIA_KINDS}
          value={draft.kind}
          onChange={(kind) => setDraft((d) => ({ ...d, kind }))}
          palette={palette}
          size="md"
        />
      </View>

      {/* Sort */}
      <View style={styles.section}>
        <SectionHeader title="排序方式" palette={palette} />
        <View style={styles.chipGrid}>
          {SORT_OPTIONS.map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              palette={palette}
              selected={draft.sort === opt.value}
              selectedTone="solid"
              onPress={() =>
                setDraft((d) => ({ ...d, sort: opt.value as SortKey }))
              }
            />
          ))}
        </View>
      </View>

      {/* Topic Tags */}
      <View style={styles.section}>
        <SectionHeader
          title={`主题标签${topicTags.length ? ` (${topicTags.length})` : ''}`}
          palette={palette}
        />
        <View style={styles.chipGrid}>
          <Chip
            label="全部主题"
            palette={palette}
            selected={draft.tag === null}
            selectedTone="solid"
            onPress={() => setDraft((d) => ({ ...d, tag: null }))}
          />
          {topicTags.map((t) => {
            const active = draft.tag === t.name;
            return (
              <Chip
                key={t.name}
                label={t.name}
                count={t.count}
                dotColor={t.color}
                palette={palette}
                selected={active}
                selectedTone="solid"
                onPress={() =>
                  setDraft((d) => ({
                    ...d,
                    tag: active ? null : t.name,
                  }))
                }
              />
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.md,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
  },
  section: {
    gap: SPACE.sm,
  },
  chipWrap: {
    alignSelf: 'flex-start',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACE.sm,
  },
});
