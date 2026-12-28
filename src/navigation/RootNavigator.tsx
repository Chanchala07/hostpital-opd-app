import React from 'react';
import { Alert } from 'react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { resetPassword } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import type { User } from '../auth/types';
import {
  NotificationsProvider,
  type OpenableNotification,
} from '../notifications/NotificationsContext';
import CreateAccountScreen from '../screens/auth/CreateAccountScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import AddPatientScreen from '../screens/common/AddPatientScreen';
import AddStaffScreen from '../screens/doctor/AddStaffScreen';
import DeskBookingScreen from '../screens/assistant/DeskBookingScreen';
import PatientRecordScreen from '../screens/doctor/PatientRecordScreen';
import VisitDetailScreen from '../screens/doctor/VisitDetailScreen';
import PrescribeScreen from '../screens/doctor/PrescribeScreen';
import VisitDoneScreen from '../screens/doctor/VisitDoneScreen';
import ProfileScreen from '../screens/common/ProfileScreen';
import BookAppointmentScreen from '../screens/patient/BookAppointmentScreen';
import MyAppointmentsScreen from '../screens/patient/MyAppointmentsScreen';
import PrescriptionScreen from '../screens/patient/PrescriptionScreen';
import MyTokenScreen from '../screens/patient/MyTokenScreen';
import { comingSoon } from '../utils/format';
import AssistantTabs from './AssistantTabs';
import DoctorTabs from './DoctorTabs';
import PatientTabs from './PatientTabs';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Queue news: today's token (patient), the tokens desk, the doctor's home. */
const QUEUE_TYPES = [
  'up_next',
  'queue_moved',
  'patient_called',
  'booking_confirmed',
  'appointment_booked',
  'consultation_completed',
  // A patient checked themself in from the app (to the doctor and the desk).
  'patient_arrived',
  // "Doctor is in OPD" (to the patient): opens that appointment's token.
  'doctor_in_opd',
];

/** A banner or push tapped: open the screen it is about. */
function openNotification(user: User | null, n: OpenableNotification) {
  if (!navigationRef.isReady() || !user) {
    return;
  }
  const queue = QUEUE_TYPES.includes(n.type);
  if (user.role === 'patient') {
    // Pushes carry data as strings, the server's list as numbers.
    const appointmentId = Number(n.data?.appointmentId);
    if (queue) {
      navigationRef.navigate(
        'TokenStatus',
        Number.isInteger(appointmentId) && appointmentId > 0
          ? { appointmentId }
          : undefined,
      );
    } else if (n.type === 'booking_declined') {
      navigationRef.navigate('MyAppointments');
    }
  } else if (user.role === 'assistant') {
    if (n.type === 'booking_request') {
      navigationRef.navigate('AssistantApp', { screen: 'Bookings' });
    } else if (queue) {
      navigationRef.navigate('AssistantApp', { screen: 'Tokens' });
    }
  } else if (queue || n.type === 'doctor_availability') {
    navigationRef.navigate('DoctorApp', { screen: 'Home' });
  }
}

function LoginRoute({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'Login'>) {
  const { signIn, setFirstPassword } = useAuth();
  return (
    <LoginScreen
      onSignIn={signIn}
      onSetFirstPassword={setFirstPassword}
      onForgotPassword={mobile =>
        navigation.navigate('ForgotPassword', mobile ? { mobile } : undefined)
      }
      onSignInWithOtp={() => comingSoon('Sign in with OTP')}
      onCreateAccount={() => navigation.navigate('CreateAccount')}
    />
  );
}

/** "Forgot password?": mobile number + new password, then back to Login. */
const ForgotPasswordRoute = ({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>) => (
  <ForgotPasswordScreen
    initialMobile={route.params?.mobile}
    onReset={resetPassword}
    onBack={() => navigation.goBack()}
  />
);

/** Once the account exists the user is signed in, so the patient app opens. */
function CreateAccountRoute({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'CreateAccount'>) {
  const { signUp } = useAuth();
  return (
    <CreateAccountScreen
      onSubmit={signUp}
      onBack={() => navigation.goBack()}
      onSignIn={() => navigation.goBack()}
      onOpenTerms={() => comingSoon('Terms')}
      onOpenPrivacy={() => comingSoon('Privacy Policy')}
    />
  );
}

/** Patient and assistant open Profile from their home screen's avatar. */
const ProfileRoute = ({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'Profile'>) => (
  <ProfileScreen onBack={() => navigation.goBack()} />
);

function AddPatientRoute({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'AddPatient'>) {
  return (
    <AddPatientScreen
      onClose={() => navigation.goBack()}
      onSaved={({ patient, appointment, linkedExisting }) => {
        navigation.goBack();
        const doctor = appointment?.doctor;
        Alert.alert(
          'Patient added',
          [
            `${patient.fullName} · ${patient.patientCode}`,
            appointment
              ? `Token ${appointment.token?.label ?? '—'} · waiting for ${
                  doctor?.fullName ?? 'the doctor'
                }${doctor?.opdRoom ? ` (${doctor.opdRoom})` : ''}.`
              : null,
            linkedExisting
              ? 'Already registered at another clinic, so that record was linked here.'
              : null,
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }}
    />
  );
}

/** Assistant: books stay on this screen; back returns to the desk (which refreshes). */
const DeskBookingRoute = ({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'DeskBooking'>) => (
  <DeskBookingScreen onClose={() => navigation.goBack()} />
);

function AddStaffRoute({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'AddStaff'>) {
  return (
    <AddStaffScreen
      onClose={() => navigation.goBack()}
      onSaved={({ staff, invite }, role, photoFailed) => {
        navigation.goBack();
        // With a default password nothing is sent: the account works at once.
        const via = invite?.channels
          .map(c => (c === 'sms' ? 'SMS' : 'email'))
          .join(' and ');
        Alert.alert(
          role === 'doctor' ? 'Doctor added' : 'Assistant added',
          (via
            ? `${staff.fullName} will get a link by ${via} to set a password, then sign in with their mobile number.`
            : `${staff.fullName} can sign in now with their mobile number and the password you set.`) +
            (photoFailed
              ? '\n\nThe photo could not be uploaded. They can add one from Profile.'
              : ''),
        );
      }}
    />
  );
}

/**
 * Signed out → login. Signed in → the screens for the user's role.
 * Each role gets its own navigator, so screens never mix between roles.
 */
export default function RootNavigator() {
  const { user } = useAuth();

  return (
    <NavigationContainer ref={navigationRef}>
      <NotificationsProvider
        enabled={user != null}
        onOpen={n => openNotification(user, n)}
      >
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {user == null ? (
            <>
              <Stack.Screen name="Login" component={LoginRoute} />
              <Stack.Screen
                name="CreateAccount"
                component={CreateAccountRoute}
              />
              <Stack.Screen
                name="ForgotPassword"
                component={ForgotPasswordRoute}
              />
            </>
          ) : (
            <>
              {user.role === 'doctor' ? (
                <>
                  <Stack.Screen name="DoctorApp" component={DoctorTabs} />
                  <Stack.Screen name="AddPatient" component={AddPatientRoute} />
                  <Stack.Screen name="AddStaff" component={AddStaffRoute} />
                  <Stack.Screen name="Prescribe" component={PrescribeScreen} />
                  <Stack.Screen name="VisitDone" component={VisitDoneScreen} />
                  <Stack.Screen
                    name="PatientRecord"
                    component={PatientRecordScreen}
                  />
                  <Stack.Screen
                    name="VisitDetail"
                    component={VisitDetailScreen}
                  />
                </>
              ) : user.role === 'assistant' ? (
                <>
                  <Stack.Screen name="AssistantApp" component={AssistantTabs} />
                  <Stack.Screen name="AddPatient" component={AddPatientRoute} />
                  <Stack.Screen
                    name="DeskBooking"
                    component={DeskBookingRoute}
                  />
                </>
              ) : (
                <>
                  <Stack.Screen name="PatientApp" component={PatientTabs} />
                  <Stack.Screen
                    name="BookAppointment"
                    component={BookAppointmentScreen}
                  />
                  <Stack.Screen name="TokenStatus" component={MyTokenScreen} />
                  <Stack.Screen
                    name="MyAppointments"
                    component={MyAppointmentsScreen}
                  />
                  <Stack.Screen
                    name="Prescription"
                    component={PrescriptionScreen}
                  />
                </>
              )}
              <Stack.Screen name="Profile" component={ProfileRoute} />
            </>
          )}
        </Stack.Navigator>
      </NotificationsProvider>
    </NavigationContainer>
  );
}
