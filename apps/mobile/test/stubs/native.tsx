// Minimal stand-ins for native modules so screens can render under react-test-renderer (unit tests only).
import React from 'react';
const host = (name: string) => (props: Record<string, unknown>) => React.createElement(name, props, props.children as React.ReactNode);
export const View = host('View');
export const Text = host('Text');
export const Pressable = host('Pressable');
export const ScrollView = host('ScrollView');
export const StyleSheet = { create: <T,>(s: T) => s };
export const Platform = { OS: 'android', Version: 34, select: (o: Record<string, unknown>) => o.android ?? o.default };
export const PermissionsAndroid = {};
export const AppState = { addEventListener: () => ({ remove() {} }) };
export const Linking = { openSettings: async () => undefined };
export const doc = () => ({}); export const getDoc = async () => ({ exists: () => false }); export const setDoc = async () => undefined;
export const useAudioPlayer = () => ({ play() {}, pause() {} });
export default {};
// expo-notifications (0.6 local reminders)
export const setNotificationHandler = () => undefined;
export const getPermissionsAsync = async () => ({ granted: false, canAskAgain: true });
export const requestPermissionsAsync = getPermissionsAsync;
export const setNotificationChannelAsync = async () => undefined;
export const getAllScheduledNotificationsAsync = async () => [];
export const cancelScheduledNotificationAsync = async () => undefined;
export const cancelAllScheduledNotificationsAsync = async () => undefined;
export const scheduleNotificationAsync = async () => '';
export const AndroidImportance = { DEFAULT: 3 };
export const SchedulableTriggerInputTypes = { DATE: 'date' };
