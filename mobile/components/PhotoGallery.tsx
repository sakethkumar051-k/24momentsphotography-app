import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';

import { OutlineButton } from './ui';
import { COLORS, FONTS } from '../constants';
import { downloadMediaFile, removeMediaFile } from '../lib/media-files';
import { log } from '../lib/log';
import { userErrorMessage } from '../lib/callFn';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DEFAULT_PREVIEW = 12;

interface Props {
  urls: string[];
  /** How many small tiles to show inline before "See all". */
  previewCount?: number;
  /** Album-selection mode: taps toggle instead of opening the viewer. */
  selectMode?: boolean;
  selected?: Set<string>;
  /** Small album badge on tiles already sent for the album. */
  badged?: Set<string>;
  onToggle?: (url: string) => void;
  onLongPress?: (url: string) => void;
  /** Rendered at the bottom of the "all photos" sheet while selecting. */
  selectionFooter?: React.ReactNode;
  disabled?: boolean;
}

/**
 * Delivered photos as small tiles. The inline preview is capped so the page
 * stays light; the full set opens in its own virtualized 3-column list, and
 * each photo opens full screen with Share and Save.
 */
export default function PhotoGallery({
  urls,
  previewCount = DEFAULT_PREVIEW,
  selectMode = false,
  selected,
  badged,
  onToggle,
  onLongPress,
  selectionFooter,
  disabled,
}: Props) {
  const [allOpen, setAllOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [sharing, setSharing] = useState(false);
  const savingRef = useRef(false);
  const sharingRef = useRef(false);

  const savePhotos = async (list: string[]) => {
    if (!list.length || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status !== 'granted') {
        Alert.alert('Photo access needed', 'Allow photo access in phone settings to save your photos.');
        return;
      }
      let succeeded = 0;
      for (let index = 0; index < list.length; index++) {
        let uri: string | undefined;
        try {
          setProgress(`Saving ${index + 1} of ${list.length}…`);
          uri = await downloadMediaFile(list[index], `photo_${Date.now()}_${index}.jpg`);
          await MediaLibrary.saveToLibraryAsync(uri);
          succeeded++;
        } catch (error) {
          log.warn('Photo save failed', error);
        } finally {
          if (uri) await removeMediaFile(uri);
        }
      }
      Alert.alert(
        succeeded === list.length ? 'Photos saved' : 'Some photos could not save',
        `Saved ${succeeded} of ${list.length} photo${list.length === 1 ? '' : 's'} to your gallery.${succeeded < list.length ? ' Check your connection and try the remaining photos again.' : ''}`,
      );
    } catch (error) {
      Alert.alert('Could not save photos', userErrorMessage(error, 'Please try again.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
      setProgress('');
    }
  };

  const sharePhoto = async (url: string) => {
    if (sharingRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    let uri: string | undefined;
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing not available', 'Use Save to keep this photo, then share it from your gallery.');
        return;
      }
      uri = await downloadMediaFile(url, `share_${Date.now()}.jpg`);
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg' });
    } catch (error) {
      log.warn('Share photo failed', error);
      Alert.alert('Could not share', userErrorMessage(error, 'Please check your connection and try again.'));
    } finally {
      if (uri) await removeMediaFile(uri);
      sharingRef.current = false;
      setSharing(false);
    }
  };

  if (urls.length === 0) return null;

  const pressTile = (url: string, index: number) => {
    if (selectMode) onToggle?.(url);
    else setViewerIndex(index);
  };

  const renderTile = ({ item, index }: { item: string; index: number }) => {
    const inDraft = !!selected?.has(item);
    return (
      <TouchableOpacity
        style={styles.tile}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${selectMode ? (inDraft ? 'Deselect' : 'Select') : 'View'} photo ${index + 1}`}
        accessibilityState={{ selected: selectMode && inDraft, disabled: !!disabled }}
        activeOpacity={0.85}
        onPress={() => pressTile(item, index)}
        onLongPress={onLongPress ? () => onLongPress(item) : undefined}
      >
        <Image source={{ uri: item }} style={styles.tileImage} />
        {selectMode && (
          <View style={[styles.check, inDraft && styles.checkActive]}>
            {inDraft && <Ionicons name="checkmark" size={14} color="#0A0A0F" />}
          </View>
        )}
        {!selectMode && badged?.has(item) && (
          <View style={styles.badge}>
            <Ionicons name="book" size={10} color="#0A0A0F" />
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const current = viewerIndex !== null ? urls[viewerIndex] : undefined;
  const viewer = (
    <View style={styles.viewerWrap}>
      <SafeAreaView edges={['top']} style={styles.viewerHeader}>
        <TouchableOpacity
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => setViewerIndex(null)}
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          style={styles.viewerClose}
        >
          <Ionicons name="close" size={24} color="white" />
        </TouchableOpacity>
        <Text style={styles.viewerCount}>
          {viewerIndex !== null ? `${viewerIndex + 1} / ${urls.length}` : ''}
        </Text>
        <View style={{ width: 44 }} />
      </SafeAreaView>
      {viewerIndex !== null && (
        <FlatList
          data={urls}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={viewerIndex}
          initialNumToRender={3}
          windowSize={3}
          getItemLayout={(_, i) => ({ length: SCREEN_WIDTH, offset: SCREEN_WIDTH * i, index: i })}
          onMomentumScrollEnd={(e) =>
            setViewerIndex(Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH))
          }
          renderItem={({ item }) => (
            <View style={styles.viewerPage}>
              <Image source={{ uri: item }} style={styles.viewerImage} resizeMode="contain" />
            </View>
          )}
          keyExtractor={(_, i) => String(i)}
        />
      )}
      <SafeAreaView edges={['bottom']} style={styles.viewerFooter}>
        <TouchableOpacity
          style={styles.viewerBtn}
          disabled={sharing || !current}
          onPress={() => current && sharePhoto(current)}
          accessibilityRole="button"
          accessibilityLabel="Share this photo"
        >
          {sharing ? <ActivityIndicator color="white" /> : <Ionicons name="share-outline" size={24} color="white" />}
          <Text style={styles.viewerBtnText}>Share</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.viewerBtn}
          disabled={saving || !current}
          onPress={() => current && savePhotos([current])}
          accessibilityRole="button"
          accessibilityLabel="Save this photo"
        >
          <Ionicons name="download-outline" size={24} color="white" />
          <Text style={styles.viewerBtnText}>{saving ? 'Saving…' : 'Save'}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  );

  const preview = urls.slice(0, previewCount);

  return (
    <View>
      <FlatList
        data={preview}
        numColumns={3}
        scrollEnabled={false}
        renderItem={renderTile}
        keyExtractor={(item, i) => `${i}:${item}`}
        extraData={[selectMode, selected, badged]}
      />
      {urls.length > preview.length && (
        <OutlineButton
          title={`See all ${urls.length} photos`}
          icon="images-outline"
          onPress={() => setAllOpen(true)}
          style={{ marginTop: 12 }}
        />
      )}
      {!selectMode && (
        <OutlineButton
          title={saving ? progress || 'Saving…' : `Save all ${urls.length} photo${urls.length === 1 ? '' : 's'}`}
          icon="download-outline"
          onPress={() => savePhotos(urls)}
          disabled={saving}
          style={{ marginTop: 12 }}
        />
      )}

      <Modal
        visible={viewerIndex !== null && !allOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerIndex(null)}
      >
        <SafeAreaProvider>{viewer}</SafeAreaProvider>
      </Modal>

      <Modal
        visible={allOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => {
          if (viewerIndex !== null) setViewerIndex(null);
          else setAllOpen(false);
        }}
      >
        <SafeAreaProvider>
        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>
              {selectMode ? `Selected ${selected?.size ?? 0}` : `${urls.length} photos`}
            </Text>
            <TouchableOpacity
              onPress={() => setAllOpen(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Close all photos"
              style={styles.sheetClose}
            >
              <Ionicons name="close" size={22} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <FlatList
            data={urls}
            numColumns={3}
            renderItem={renderTile}
            keyExtractor={(item, i) => `${i}:${item}`}
            extraData={[selectMode, selected, badged]}
            initialNumToRender={24}
            maxToRenderPerBatch={24}
            windowSize={7}
            removeClippedSubviews
            contentContainerStyle={{ padding: 2 }}
          />
          {selectMode ? selectionFooter : null}
          {viewerIndex !== null && <View style={StyleSheet.absoluteFill}>{viewer}</View>}
        </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: '33.333%', aspectRatio: 1, padding: 1.5 },
  tileImage: { flex: 1, borderRadius: 10, backgroundColor: COLORS.bgElevated },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  checkActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accent,
  },
  sheet: { flex: 1, backgroundColor: COLORS.bg },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  sheetTitle: { fontFamily: FONTS.headingMedium, fontSize: 21, color: COLORS.textPrimary },
  sheetClose: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerClose: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerWrap: { flex: 1, backgroundColor: '#000' },
  viewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  viewerCount: { color: 'white', fontFamily: FONTS.bodySemiBold, fontSize: 15 },
  viewerPage: { width: SCREEN_WIDTH, flex: 1, justifyContent: 'center', alignItems: 'center' },
  viewerImage: { width: SCREEN_WIDTH, height: '100%' },
  viewerFooter: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 12 },
  viewerBtn: { alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8, minWidth: 88, minHeight: 56 },
  viewerBtnText: { color: 'white', fontFamily: FONTS.bodyMedium, fontSize: 13.5 },
});
