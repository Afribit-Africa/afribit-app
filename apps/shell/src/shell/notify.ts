import * as Notifications from 'expo-notifications';
import { notificationData, type NotificationTarget } from './notificationRoutesCore';

// Show feature notifications while the shell is open too; without a handler the OS drops them.
Notifications.setNotificationHandler({
  // A notification plays a sound only when it asked for one (Profile → Sounds decides that).
  handleNotification: async (n) => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: Boolean(n.request.content.sound), shouldSetBadge: false }),
});

export type LocalNotifyResult = 'shown' | 'no-permission';

/**
 * Shows one local notification now. The sender's registered name always leads the title, so
 * a feature can't pass its notification off as the shell's or the Wallet's. A target, when
 * given, names where tapping the notification opens.
 */
export async function showLocalNotification(
  sender: string,
  title: string,
  body: string,
  target?: NotificationTarget,
  sound = false,
): Promise<LocalNotifyResult> {
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return 'no-permission';
  await Notifications.scheduleNotificationAsync({
    content: { title: `${sender} · ${title}`, body, sound: sound ? 'default' : false, ...(target ? { data: notificationData(target) } : {}) },
    trigger: null,
  });
  return 'shown';
}
