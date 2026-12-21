// Doctor: photos of a visit's paper prescription, kept with the visit. Used
// on the visit screen (a past visit) and on the Prescribe screen (during the
// consultation). The camera button takes one, the gallery button picks one
// already on the phone; the card shows them; a tap opens one full screen,
// where the doctor who added it can delete it.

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
import { Camera, Images, Trash2, X } from 'lucide-react-native';
import {
  deleteVisitPhoto,
  listVisitPhotos,
  photoSource,
  uploadVisitPhoto,
  type VisitPhoto,
} from '../../api/visitPhotos';
import { Card } from '../../components/FormControls';
import { colors } from '../../theme/colors';
import { choosePhoto, takePhoto } from '../../utils/camera';
import { userMessage } from '../../utils/errors';
import { formatDayTime } from '../../utils/format';

/** Where a new photo comes from. */
export type PhotoSource = 'camera' | 'gallery';

export type Photos =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: VisitPhoto[] };

/**
 * The photos of one visit and what the doctor does with them. Nothing loads
 * until both ids are known (the Prescribe screen learns them as it opens).
 */
export function useVisitPhotos(
  patientId: number | null,
  visitId: number | null,
) {
  const [photos, setPhotos] = useState<Photos>({ status: 'loading' });
  /** The photo being uploaded (its local file), shown with a spinner. */
  const [uploading, setUploading] = useState<string | null>(null);
  /** Which button it came from (that one shows the spinner). */
  const [uploadingFrom, setUploadingFrom] = useState<PhotoSource | null>(null);
  /** The photo open full screen. */
  const [viewing, setViewing] = useState<VisitPhoto | null>(null);
  /** Bumped to load the images again (with a fresh sign-in token). */
  const [imageKey, setImageKey] = useState(0);
  const imagesRetried = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** quiet: keeps what is shown if it fails. */
  const fetchPhotos = useCallback(
    async (quiet = false) => {
      if (patientId == null || visitId == null) {
        return;
      }
      if (!quiet) {
        setPhotos({ status: 'loading' });
      }
      try {
        const items = await listVisitPhotos(patientId, visitId);
        if (mounted.current) {
          setPhotos({ status: 'ready', items });
        }
      } catch (e) {
        if (mounted.current && !quiet) {
          setPhotos({
            status: 'error',
            message: userMessage(e, 'Could not load the photos.'),
          });
        }
      }
    },
    [patientId, visitId],
  );

  useEffect(() => {
    fetchPhotos();
  }, [fetchPhotos]);

  /**
   * Camera or gallery → upload; the photo shows with a spinner until it is
   * saved.
   */
  const addPhoto = async (source: PhotoSource = 'camera') => {
    if (uploading || patientId == null || visitId == null) {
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
    if (!photo) {
      return; // backed out of the camera or the gallery
    }
    setUploading(photo.uri);
    setUploadingFrom(source);
    try {
      const added = await uploadVisitPhoto(patientId, visitId, photo.base64);
      if (mounted.current) {
        // A list that was shown stays shown (refreshes are quiet), so add to
        // it; otherwise load the list, which now has the photo.
        if (photos.status === 'ready') {
          setPhotos(prev =>
            prev.status === 'ready'
              ? { status: 'ready', items: [...prev.items, added] }
              : prev,
          );
        } else {
          await fetchPhotos(true);
        }
      }
    } catch (e) {
      Alert.alert(
        'Photo not saved',
        userMessage(e, 'Could not upload the photo. Please try again.'),
      );
    } finally {
      if (mounted.current) {
        setUploading(null);
        setUploadingFrom(null);
      }
    }
  };

  const removePhoto = async (photo: VisitPhoto) => {
    try {
      await deleteVisitPhoto(photo);
      if (mounted.current) {
        setViewing(null);
        setPhotos(prev =>
          prev.status === 'ready'
            ? {
                status: 'ready',
                items: prev.items.filter(p => p.id !== photo.id),
              }
            : prev,
        );
      }
    } catch (e) {
      Alert.alert(
        'Photo not deleted',
        userMessage(e, 'Could not delete the photo.'),
      );
    }
  };

  const confirmRemove = (photo: VisitPhoto) =>
    Alert.alert('Delete this photo?', 'It will be removed from this visit.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removePhoto(photo);
        },
      },
    ]);

  /**
   * An image failed to load, most likely because the sign-in token ran out
   * (images don't renew it). Loading the list renews it; then reload once.
   */
  const onImageError = async () => {
    if (imagesRetried.current) {
      return;
    }
    imagesRetried.current = true;
    await fetchPhotos(true);
    if (mounted.current) {
      setImageKey(k => k + 1);
    }
  };

  return {
    photos,
    uploading,
    uploadingFrom,
    viewing,
    setViewing,
    imageKey,
    fetchPhotos,
    addPhoto,
    confirmRemove,
    onImageError,
  };
}

const SOURCE_BUTTON = {
  camera: {
    testID: 'add-photo',
    label: 'Take a photo of the prescription',
    Icon: Camera,
  },
  gallery: {
    testID: 'add-photo-gallery',
    label: 'Choose a photo of the prescription from the gallery',
    Icon: Images,
  },
} as const;

/**
 * A round button at the top right: the camera, or the gallery. While a
 * photo uploads both wait, and the one it came from shows a spinner.
 */
function SourceButton({
  source,
  uploadingFrom,
  onPress,
}: {
  source: PhotoSource;
  uploadingFrom: PhotoSource | null;
  onPress: () => void;
}) {
  const { testID, label, Icon } = SOURCE_BUTTON[source];
  const busy = uploadingFrom !== null;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={busy}
      hitSlop={8}
      style={({ pressed }) => [
        styles.cameraButton,
        (pressed || busy) && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy: uploadingFrom === source }}
    >
      {uploadingFrom === source ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Icon size={22} color={colors.primary} />
      )}
    </Pressable>
  );
}

export function CameraButton(props: {
  uploadingFrom: PhotoSource | null;
  onPress: () => void;
}) {
  return <SourceButton source="camera" {...props} />;
}

export function GalleryButton(props: {
  uploadingFrom: PhotoSource | null;
  onPress: () => void;
}) {
  return <SourceButton source="gallery" {...props} />;
}

/** "1 photo", "3 photos" */
const photosCount = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;

/** Photos of the paper prescription; tap one to see it full screen. */
export function PhotosCard({
  photos,
  uploadingUri,
  imageKey,
  onOpen,
  onRetry,
  onImageError,
  emptyText = 'No photos yet. Tap the camera at the top to photograph the paper prescription.',
}: {
  photos: Photos;
  uploadingUri: string | null;
  imageKey: number;
  onOpen: (photo: VisitPhoto) => void;
  onRetry: () => void;
  onImageError: () => void;
  /** What to say before the first photo (which buttons there are). */
  emptyText?: string;
}) {
  const items = photos.status === 'ready' ? photos.items : [];
  const count = items.length + (uploadingUri ? 1 : 0);
  return (
    <Card
      title="Prescription photos"
      subtitle={count ? photosCount(count) : undefined}
    >
      <View testID="visit-photos" style={styles.rows}>
        {photos.status === 'loading' && !uploadingUri ? (
          <Text style={styles.mutedSmall}>Loading photos…</Text>
        ) : photos.status === 'error' ? (
          <View style={styles.errorRow}>
            <Text style={styles.mutedSmall}>{photos.message}</Text>
            <Pressable
              testID="photos-retry"
              onPress={onRetry}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.link}>Try again</Text>
            </Pressable>
          </View>
        ) : count === 0 ? (
          <Text testID="photos-empty" style={styles.mutedSmall}>
            {emptyText}
          </Text>
        ) : null}

        {count ? (
          <View style={styles.photoGrid}>
            {items.map((p, i) => (
              <Pressable
                key={`${p.id}-${imageKey}`}
                testID={`photo-${p.id}`}
                onPress={() => onOpen(p)}
                style={({ pressed }) => [
                  styles.thumb,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Prescription photo ${i + 1}`}
                accessibilityHint="Opens it full screen"
              >
                <Image
                  source={photoSource(p)}
                  style={styles.thumbImage}
                  resizeMode="cover"
                  onError={onImageError}
                />
              </Pressable>
            ))}
            {uploadingUri ? (
              <View testID="photo-uploading" style={styles.thumb}>
                <Image
                  source={{ uri: uploadingUri }}
                  style={styles.thumbImage}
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
      </View>
    </Card>
  );
}

/** One photo, full screen, on black. Its doctor can delete it. */
export function PhotoViewer({
  photo,
  topInset,
  onClose,
  onDelete,
}: {
  photo: VisitPhoto | null;
  topInset: number;
  onClose: () => void;
  onDelete: (photo: VisitPhoto) => void;
}) {
  return (
    <Modal
      visible={photo !== null}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {photo ? (
        <View testID="photo-viewer" style={styles.viewer}>
          <View style={[styles.viewerBar, { paddingTop: topInset + 10 }]}>
            <Pressable
              testID="viewer-close"
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={24} color={colors.white} />
            </Pressable>
            <View style={styles.flex}>
              <Text style={styles.viewerTitle} numberOfLines={1}>
                {photo.byPatient
                  ? `${
                      photo.uploadedBy?.fullName ?? 'Patient'
                    } · added by the patient`
                  : photo.uploadedBy?.fullName ?? 'Prescription photo'}
              </Text>
              <Text style={styles.viewerSubtitle}>
                {formatDayTime(new Date(photo.uploadedAt))}
              </Text>
            </View>
            {photo.mine ? (
              <Pressable
                testID="viewer-delete"
                onPress={() => onDelete(photo)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Delete this photo"
              >
                <Trash2 size={22} color={colors.white} />
              </Pressable>
            ) : null}
          </View>
          <Image
            testID="viewer-image"
            source={photoSource(photo)}
            style={styles.viewerImage}
            resizeMode="contain"
          />
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rows: { gap: 12 },
  mutedSmall: { fontSize: 13, color: colors.muted },
  pressed: { opacity: 0.6 },
  link: { fontSize: 14, fontWeight: '600', color: colors.primary },
  errorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  // Camera + photos
  cameraButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.neutralSoft,
  },
  thumbImage: { width: '100%', height: '100%' },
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

  // Full-screen photo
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
});
