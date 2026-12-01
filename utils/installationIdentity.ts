import * as SecureStore from '@/utils/storage';
import uuid from 'react-native-uuid';
const GUEST_ID_KEY = 'guest_id';
const DEVICE_ID_KEY = 'device_id';

const createDeviceId = () => {
  return uuid.v4();
};

let pendingDeviceId: Promise<string> | null = null;
const loadDeviceId = async (): Promise<string> => {
  const existingDeviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);

  if (existingDeviceId) {
    return existingDeviceId;
  }

  const newDeviceId = createDeviceId();
  await SecureStore.setItemAsync(DEVICE_ID_KEY, newDeviceId);
  return newDeviceId;
};

export const getOrCreateDeviceId = (): Promise<string> => {
  if (!pendingDeviceId) pendingDeviceId = loadDeviceId().finally(() => { pendingDeviceId = null; });
  return pendingDeviceId;
};

export const getOrCreateGuestId = async () => {
  const deviceId = await getOrCreateDeviceId();
  const expectedGuestId = `guest_${deviceId}`;
  const existingGuestId = await SecureStore.getItemAsync(GUEST_ID_KEY);

  // Force device based guestId so every physical phone has a separate identity.
  // Old random guest ids can make tracking/registration confusing across clears.
  if (existingGuestId !== expectedGuestId) {
    await SecureStore.setItemAsync(GUEST_ID_KEY, expectedGuestId);
  }

  return expectedGuestId;
};

