import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Info, X } from 'lucide-react-native';
import { ApiError } from '../../api/client';
import { updateMyProfile, type StaffMe } from '../../api/profile';
import {
  removeStaffPhoto,
  staffPhotoUri,
  uploadStaffPhoto,
} from '../../api/staffPhotos';
import { Field, Input } from '../../components/FormControls';
import ProfilePhotoField from '../../components/ProfilePhotoField';
import { colors } from '../../theme/colors';
import type { CameraPhoto } from '../../utils/camera';
import { experienceInput } from '../../utils/experience';
import {
  PROFILE_LIMITS,
  formFromMe,
  profileChanges,
  validateEditProfile,
  type EditProfileErrors,
  type EditProfileForm,
} from './editProfileForm';
import { formatMobile } from './profileDetails';

/**
 * Doctor / assistant: edit your own name and email (doctors also their
 * specialization, qualification and registration no.). Always the signed-in
 * account; the mobile, employee ID and clinic settings stay with the admin.
 * The photo is saved as soon as it is picked (`onPhoto`), apart from Save.
 */
export default function EditProfileSheet({
  visible,
  me,
  onClose,
  onSaved,
  onPhoto,
}: {
  visible: boolean;
  me: StaffMe;
  onClose: () => void;
  onSaved: (me: StaffMe) => void;
  onPhoto: (photoPath: string | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const isDoctor = me.role === 'doctor';
  const [form, setForm] = useState<EditProfileForm>(() => formFromMe(me));
  const [errors, setErrors] = useState<EditProfileErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The picked photo, shown while it uploads.
  const [uploading, setUploading] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Start from the saved details every time the sheet opens.
  useEffect(() => {
    if (visible) {
      setForm(formFromMe(me));
      setErrors({});
      setFailure(null);
    }
  }, [visible, me]);

  const set = (key: keyof EditProfileForm) => (value: string) => {
    setForm(f => ({ ...f, [key]: value }));
    setErrors(e => ({ ...e, [key]: undefined }));
    setFailure(null);
  };

  const close = () => {
    if (!saving && !photoBusy) {
      onClose();
    }
  };

  const changePhoto = async (photo: CameraPhoto) => {
    setUploading(photo.uri);
    setPhotoBusy(true);
    try {
      onPhoto((await uploadStaffPhoto(me.id, photo.base64)).photoPath);
    } catch (e) {
      Alert.alert(
        'Photo not saved',
        e instanceof Error ? e.message : 'Please try again.',
      );
    }
    setUploading(null);
    setPhotoBusy(false);
  };
  const removePhoto = () =>
    Alert.alert('Remove your photo?', 'Your initials are shown instead.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setPhotoBusy(true);
          try {
            await removeStaffPhoto(me.id);
            onPhoto(null);
          } catch (e) {
            Alert.alert(
              'Photo not removed',
              e instanceof Error ? e.message : 'Please try again.',
            );
          }
          setPhotoBusy(false);
        },
      },
    ]);

  const save = async () => {
    const found = validateEditProfile(form, isDoctor);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const changes = profileChanges(formFromMe(me), form, isDoctor);
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      onSaved(await updateMyProfile(changes));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'EMAIL_TAKEN') {
        setErrors({ email: e.message });
      } else {
        setFailure(
          e instanceof Error ? e.message : 'Could not save your profile.',
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const field = (
    key: keyof EditProfileForm,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field label={label} error={errors[key]} id={key}>
      <Input
        testID={`edit-${key}`}
        value={form[key]}
        onChangeText={set(key)}
        maxLength={PROFILE_LIMITS[key]}
        invalid={!!errors[key]}
        editable={!saving}
        {...props}
      />
    </Field>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={styles.flex} onPress={close} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>Edit profile</Text>
            <Pressable
              testID="edit-close"
              onPress={close}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={22} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            <ProfilePhotoField
              uri={
                uploading ?? (me.photoPath ? staffPhotoUri(me.photoPath) : null)
              }
              onPick={changePhoto}
              onRemove={removePhoto}
              hint={
                isDoctor
                  ? 'Patients see it when they book. Saved at once.'
                  : 'Saved at once.'
              }
              busy={photoBusy || saving}
            />
            {field('fullName', 'Full name', {
              autoCapitalize: 'words',
              autoComplete: 'name',
              placeholder: isDoctor ? 'Dr. Meera Shah' : 'Neha Patil',
            })}
            {field('email', 'Email (optional)', {
              autoCapitalize: 'none',
              autoComplete: 'email',
              keyboardType: 'email-address',
              placeholder: 'name@clinic.com',
            })}
            {isDoctor ? (
              <>
                {field('specialization', 'Specialisation', {
                  placeholder: 'e.g. Paediatric cardiology',
                })}
                {field('qualification', 'Qualification', {
                  placeholder: 'e.g. MBBS, MD',
                })}
                {field('registrationNo', 'Registration no.', {
                  autoCapitalize: 'characters',
                  placeholder: 'Medical council registration no.',
                })}
                {field('experience', 'Experience (years)', {
                  keyboardType: 'number-pad',
                  placeholder: 'e.g. 12',
                  onChangeText: t => set('experience')(experienceInput(t)),
                })}
              </>
            ) : null}

            <View style={styles.note} testID="edit-note">
              <Info size={16} color={colors.muted} />
              <Text style={styles.noteText}>
                {`Mobile ${formatMobile(
                  me.phone,
                )} is how you sign in, so only your facility admin can change it, along with your employee ID and clinic settings${
                  isDoctor
                    ? ' (room, token, fee and timings)'
                    : ' (desk and doctors)'
                }.`}
              </Text>
            </View>

            {failure ? (
              <Text testID="edit-failure" style={styles.failure}>
                {failure}
              </Text>
            ) : null}
          </ScrollView>

          <View style={styles.buttons}>
            <Pressable
              testID="edit-cancel"
              onPress={close}
              disabled={saving}
              style={({ pressed }) => [
                styles.button,
                styles.outline,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.outlineText}>Cancel</Text>
            </Pressable>
            <Pressable
              testID="edit-save"
              onPress={save}
              disabled={saving}
              style={({ pressed }) => [
                styles.button,
                styles.solid,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ busy: saving }}
            >
              {saving ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.solidText}>Save changes</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.4)' },
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 18,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.navy },
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 16 },
  note: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.neutralSoft,
  },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.muted },
  failure: { fontSize: 13, fontWeight: '600', color: colors.alertLabel },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: { borderWidth: 1.5, borderColor: colors.border },
  outlineText: { fontSize: 15, fontWeight: '600', color: colors.text },
  solid: { backgroundColor: colors.primary },
  solidText: { fontSize: 15, fontWeight: '700', color: colors.white },
});
