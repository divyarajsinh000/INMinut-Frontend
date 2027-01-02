import * as SecureStore from '@/utils/storage';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { router } from 'expo-router';
import { logger } from '@/utils/logger';
import { api } from '@/api';
import { getOrCreateDeviceId, getOrCreateGuestId } from '@/utils/installationIdentity';
import { useNotificationStore } from '@/store/notificationHistory';
export { getOrCreateDeviceId, getOrCreateGuestId } from '@/utils/installationIdentity';
const CITY_PREFERENCES_KEY = 'city_preferences';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let lastHandledNotificationIdentifier: string | null = null;

const handleNotificationTap = (
  response: Notifications.NotificationResponse | null | undefined
) => {
  if (!response) return;

  const identifier = response.notification.request.identifier;
  if (identifier && lastHandledNotificationIdentifier === identifier) return;

  const data = response.notification.request.content.data as {
    type?: unknown;
    newsId?: unknown;
    notificationId?: unknown;
  };

  const newsId = typeof data?.newsId === 'string' ? data.newsId.trim() : '';
  const type = typeof data?.type === 'string' ? data.type : '';

  logger('Notification clicked:', type);

  const isUpdate = Platform.OS === 'android' && type === 'app_update';
  if (!isUpdate && (type !== 'news' || !newsId)) {
    logger('Notification does not contain a valid newsId.');
    return;
  }

  lastHandledNotificationIdentifier = identifier || newsId;
  if (typeof data.notificationId === 'string' && /^[a-f0-9]{24}$/i.test(data.notificationId)) {
    void useNotificationStore.getState().markPushRead(data.notificationId);
  }
  void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);

  if (isUpdate) {
    // Only open our own Play listing, never a URL supplied by a push.
    void Linking.openURL('market://details?id=com.inminut')
      .catch(() => Linking.openURL('https://play.google.com/store/apps/details?id=com.inminut'))
      .catch((error) => logger('Unable to open Google Play:', error));
    return;
  }

  // Open Home and pass the exact news ID. Home fetches /api/news/:id.
  setTimeout(() => {
    router.replace({
      pathname: '/(tabs)',
      params: {
        newsId,
        newsSource: 'notification',
      },
    });
  }, 100);
};

export const setupNotificationResponseListener = () => {
  const responseSubscription =
    Notifications.addNotificationResponseReceivedListener(handleNotificationTap);

  const receivedSubscription =
    Notifications.addNotificationReceivedListener((notification) => {
      void useNotificationStore.getState().refreshUnread();
      logger(
        'Notification received:',
        JSON.stringify(notification, null, 2)
      );
    });

  // Handles a notification that launched the app from a fully closed state.
  Notifications.getLastNotificationResponseAsync()
    .then(handleNotificationTap)
    .catch((error) => logger('Unable to read last notification response:', error));

  return {
    remove: () => {
      responseSubscription.remove();
      receivedSubscription.remove();
    },
  };
};

export const setupAndroidNotificationChannel = async () => {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync('breaking_news', {
    name: 'Breaking News',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0EA5E9',
    sound: 'default',
  });

  await Notifications.setNotificationChannelAsync('default', {
    name: 'Default',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0EA5E9',
    sound: 'default',
  });
};

// Register an installation even if notification permissions are denied.
// A push token is an optional property, not proof that the app was installed.
let registeringGuest: Promise<string | null> | null = null;
let lastSuccessfulRegistrationAt = 0;
let lastRegisteredPermission: boolean | undefined;
let lastRegisteredToken: string | undefined;
let permissionRequestedThisSession = false;
export const registerGuestForPushNotifications = (): Promise<string | null> => {
  if (registeringGuest) return registeringGuest;
  registeringGuest = (async () => {
    const deviceId = await getOrCreateDeviceId();
    const guestId = await getOrCreateGuestId();
    let expoPushToken: string | undefined;
    let notificationsEnabled = false;
    try {
      await setupAndroidNotificationChannel();
      if (Device.isDevice) {
        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted && permission.canAskAgain && !permissionRequestedThisSession) {
          permissionRequestedThisSession = true;
          permission = await Notifications.requestPermissionsAsync();
        }
        notificationsEnabled = permission.granted;
        // Check permission before throttling; changes from system settings must sync immediately.
        if (lastRegisteredPermission === notificationsEnabled &&
            (!notificationsEnabled || lastRegisteredToken) &&
            Date.now() - lastSuccessfulRegistrationAt < 30 * 60 * 1000) {
          void useNotificationStore.getState().retryPendingReads();
          return lastRegisteredToken || null;
        }
        const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
        if (notificationsEnabled && projectId) {
          expoPushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
        }
      }
    } catch (error) {
      logger('Push token unavailable; registering installation without notifications:', error);
    }
    try {
      const saved = await SecureStore.getItemAsync(CITY_PREFERENCES_KEY);
      let cityPreferences: string[] = [];
      try {
        const parsed = saved ? JSON.parse(saved) : [];
        if (Array.isArray(parsed)) cityPreferences = parsed;
      } catch { /* ignore corrupt local preferences */ }
      await api.registerGuestUser({
        guestId, deviceId, expoPushToken,
        platform: Platform.OS,
        deviceName: Device.deviceName || undefined,
        appVersion: Application.nativeApplicationVersion || Constants.nativeAppVersion || Constants.expoConfig?.version,
        versionCode: Platform.OS === 'android' && Application.applicationId === 'com.inminut'
          ? Number(Application.nativeBuildVersion) || undefined : undefined,
        notificationsEnabled,
        cityPreferences,
      });
      lastSuccessfulRegistrationAt = Date.now();
      lastRegisteredPermission = notificationsEnabled;
      lastRegisteredToken = expoPushToken;
      void useNotificationStore.getState().retryPendingReads();
    } catch (error) {
      logger('Guest device registration failed:', error);
    }
    return expoPushToken || null;
  })().catch((error) => {
    logger('Guest registration initialization failed:', error);
    return null;
  }).finally(() => { registeringGuest = null; });
  return registeringGuest;
};

export const showLocalTestNotification = async () => {
  await setupAndroidNotificationChannel();

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const permissionResponse = await Notifications.requestPermissionsAsync();
    finalStatus = permissionResponse.status;
  }

  if (finalStatus !== 'granted') {
    logger('Notification permission not granted for local test.');
    return;
  }

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'INMinut Test Notification',
      body: 'Local notification is working.',
      sound: 'default',
    },
    trigger: null,
  });
};

