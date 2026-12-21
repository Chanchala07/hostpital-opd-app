import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  deleteMyVisitPhoto,
  listMyVisitPhotos,
  uploadMyVisitPhoto,
  type MyVisitPhoto,
  type MyVisitPhotos,
} from '../../api/myVisitPhotos';
import { photoSource } from '../../api/visitPhotos';
import { colors } from '../../theme/colors';
import { choosePhoto, takePhoto } from '../../utils/camera';
import { userMessage } from '../../utils/errors';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: MyVisitPhotos };

const withPhotos = (data: MyVisitPhotos, photos: MyVisitPhoto[]) => ({
  ...data,
  photos,
  canAdd: photos.length < data.maxPhotos,
});

/**
 * The photos of a visit's paper prescription: the doctor's and the ones I
 * added. "Add photo" takes one with the camera or picks one from the
 * gallery; a tap opens one full screen, where I can delete one I added.
 */
export default function PrescriptionPhotos({
  visitId,
  initialPhotos,
}: {
  visitId: number;
  /** Shown while the list loads (the prescription already has them). */
  initialPhotos?: MyVisitPhoto[];
}) {
  const insets = useSafeAreaInsets();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  /** Local file of the photo being uploaded. */
  const [uploading, setUploading] = useState<string | null>(null);
  /** Index of the photo open full screen. */
  const [open, setOpen] = useState<number | null>(null);
  const [imageKey, setImageKey] = useState(0);
  const retried = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** `quiet`: keep what is shown if it fails. */
  const fetchPhotos = useCallback(
    async (quiet = false) => {
      try {
        const data = await listMyVisitPhotos(visitId);
        if (mounted.current) {
          setLoad({ status: 'ready', data });
        }
      } catch (e) {
        if (mounted.current) {
          setLoad(cur =>
            quiet && cur.status === 'ready'
              ? cur
              : {
                  status: 'error',
                  message: userMessage(e, 'Could not load the photos.'),
                },
          );
        }
      }
    },
    [visitId],
  );

  useEffect(() => {
    setLoad({ status: 'loading' });
    fetchPhotos();
  }, [fetchPhotos]);

  const addFrom = async (source: 'camera' | 'gallery') => {
    if (uploading) {
      return;
    }
    let photo;
    try {
      photo = source === 'camera' ? await takePhoto() : await choosePhoto();
    } catch (e) {
      Alert.alert(
        source === 'camera' ? 'Camera' : 'Photos',
        e instanceof Error ? e.message : 'Could not get the photo.',
      );
      return;
    }
    if (!photo || !mounted.current) {
      return; // backed out
    }
    setUploading(photo.uri);
    try {
      const added = await uploadMyVisitPhoto(visitId, photo.base64);
      if (mounted.current) {
        setLoad(cur =>
          cur.status === 'ready'
            ? {
                status: 'ready',
                data: withPhotos(cur.data, [...cur.data.photos, added]),
              }
            : cur,
        );
      }
    } catch (e) {
      Alert.alert(
        'Photo not saved',
        userMessage(e, 'Could not upload the photo. Please try again.'),
      );
      fetchPhotos(true); // e.g. the doctor filled the visit meanwhile
    } finally {
      if (mounted.current) {
        setUploading(null);
      }
    }
  };

  const askAdd = () =>
    Alert.alert('Add a photo of your prescription', undefined, [
      { text: 'Take photo', onPress: () => addFrom('camera') },
      { text: 'Choose from gallery', onPress: () => addFrom('gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const remove = async (photo: MyVisitPhoto) => {
    try {
      await deleteMyVisitPhoto(photo);
      if (mounted.current) {
        setOpen(null);
        setLoad(cur =>
          cur.status === 'ready'
            ? {
                status: 'ready',
                data: withPhotos(
                  cur.data,
                  cur.data.photos.filter(p => p.id !== photo.id),
                ),
              }
            : cur,
        );
      }
    } catch (e) {
      Alert.alert(
        'Photo not deleted',
        userMessage(e, 'Could not delete the photo. Please try again.'),
      );
    }
  };

  const confirmRemove = (photo: MyVisitPhoto) =>
    Alert.alert('Delete this photo?', 'The photo you added will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove(photo) },
    ]);

  /**
   * An image failed to load, most likely because the sign-in token ran out
   * (images don't renew it). Loading the list renews it; then reload once.
   */
  const onImageError = async () => {
    if (retried.current) {
      return;
    }
    retried.current = true;
    await fetchPhotos(true);
    if (mounted.current) {
      setImageKey(k => k + 1);
    }
  };

  const data = load.status === 'ready' ? load.data : null;
  const photos = data?.photos ?? initialPhotos ?? [];
  const count = photos.length;
  const canAdd = !!data?.canAdd && !uploading;
  const index = open ?? 0;
  const viewing = open !== null ? photos[open] ?? null : null;

  return (
    <View testID="rx-photos" style={styles.card}>
      <View style={styles.titleRow}>
        <Camera size={18} color={colors.primary} />
        <Text style={styles.title}>
          {count ? `Prescription photos (${count})` : 'Prescription photos'}
        </Text>
        {canAdd ? (
          <Pressable
            testID="rx-photo-add"
            onPress={askAdd}
            hitSlop={8}
            style={({ pressed }) => [
              styles.addButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Add a photo of your prescription"
          >
            <Plus size={16} color={colors.primary} />
            <Text style={styles.addText}>Add photo</Text>
          </Pressable>
        ) : null}
      </View>

      {load.status === 'loading' && count === 0 ? (
        <Text style={styles.hint}>Loading photos…</Text>
      ) : load.status === 'error' && count === 0 ? (
        <View style={styles.errorRow}>
          <Text style={styles.hint}>{load.message}</Text>
          <Pressable
            testID="rx-photos-retry"
            onPress={() => {
              setLoad({ status: 'loading' });
              fetchPhotos();
            }}
            hitSlop={8}
            accessibilityRole="button"
          >
            <Text style={styles.link}>Try again</Text>
          </Pressable>
        </View>
      ) : count === 0 && !uploading ? (
        <Text testID="rx-photos-empty" style={styles.hint}>
          No photos yet. Add a photo of the paper prescription you were given,
          so it is always with you.
        </Text>
      ) : (
        <Text style={styles.hint}>Tap a photo to see it full size.</Text>
      )}

      {count || uploading ? (
        <View style={styles.grid}>
          {photos.map((p, i) => (
            <Pressable
              key={`${p.id}-${imageKey}`}
              testID={`rx-photo-${p.id}`}
              onPress={() => setOpen(i)}
              style={({ pressed }) => [styles.thumb, pressed && styles.pressed]}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Prescription photo ${i + 1} of ${count}`}
              accessibilityHint="Opens it full screen"
            >
              <Image
                source={photoSource(p)}
                style={styles.fill}
                resizeMode="cover"
                onError={onImageError}
              />
            </Pressable>
          ))}
          {uploading ? (
            <View testID="rx-photo-uploading" style={styles.thumb}>
              <Image
                source={{ uri: uploading }}
                style={styles.fill}
                resizeMode="cover"
              />
              <View style={styles.thumbOverlay}>
                <ActivityIndicator color={colors.white} />
                <Text style={styles.thumbOverlayText}>Uploading…</Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {data && !data.canAdd ? (
        <Text testID="rx-photos-full" style={styles.full}>
          {`This visit has ${data.maxPhotos} photos, the most allowed.${
            photos.some(p => p.mine)
              ? ' Delete one you added to add another.'
              : ''
          }`}
        </Text>
      ) : null}

      <Modal
        visible={viewing !== null}
        animationType="fade"
        onRequestClose={() => setOpen(null)}
        statusBarTranslucent
      >
        {viewing ? (
          <View testID="rx-photo-viewer" style={styles.viewer}>
            <View style={[styles.viewerBar, { paddingTop: insets.top + 10 }]}>
              <Pressable
                testID="rx-photo-close"
                onPress={() => setOpen(null)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <X size={24} color={colors.white} />
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.viewerTitle}>
                  {`Photo ${index + 1} of ${count}`}
                </Text>
                <Text style={styles.viewerSubtitle} numberOfLines={1}>
                  {viewing.mine
                    ? 'Added by you'
                    : viewing.uploadedBy?.fullName ?? 'From the clinic'}
                </Text>
              </View>
              {viewing.mine ? (
                <Pressable
                  testID="rx-photo-delete"
                  onPress={() => confirmRemove(viewing)}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Delete this photo"
                >
                  <Trash2 size={22} color={colors.white} />
                </Pressable>
              ) : null}
            </View>
            <Image
              key={`${viewing.id}-${imageKey}`}
              testID="rx-photo-image"
              source={photoSource(viewing)}
              style={styles.viewerImage}
              resizeMode="contain"
              onError={onImageError}
            />
            {count > 1 ? (
              <View
                style={[styles.pager, { paddingBottom: insets.bottom + 16 }]}
              >
                <PagerButton
                  testID="rx-photo-previous"
                  label="Previous"
                  disabled={index === 0}
                  onPress={() => setOpen(index - 1)}
                  icon="left"
                />
                <PagerButton
                  testID="rx-photo-next"
                  label="Next"
                  disabled={index === count - 1}
                  onPress={() => setOpen(index + 1)}
                  icon="right"
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

function PagerButton({
  testID,
  label,
  disabled,
  onPress,
  icon,
}: {
  testID: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
  icon: 'left' | 'right';
}) {
  const color = disabled ? colors.muted : colors.white;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={({ pressed }) => [styles.pagerButton, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label} photo`}
      accessibilityState={{ disabled }}
    >
      {icon === 'left' ? <ChevronLeft size={20} color={color} /> : null}
      <Text style={[styles.pagerText, { color }]}>{label}</Text>
      {icon === 'right' ? <ChevronRight size={20} color={color} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  fill: { width: '100%', height: '100%' },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.navy },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.primarySoft,
  },
  addText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  hint: { marginTop: 4, marginBottom: 12, fontSize: 13, color: colors.muted },
  errorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  full: { marginTop: 10, fontSize: 13, color: colors.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.neutralSoft,
  },
  thumbOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
  },
  thumbOverlayText: { fontSize: 12, fontWeight: '600', color: colors.white },

  // Full screen, on black
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  viewerTitle: { fontSize: 16, fontWeight: '700', color: colors.white },
  viewerSubtitle: { marginTop: 1, fontSize: 13, color: '#D1D5DB' },
  viewerImage: { flex: 1, width: '100%' },
  pager: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  pagerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pagerText: { fontSize: 15, fontWeight: '600' },
});
