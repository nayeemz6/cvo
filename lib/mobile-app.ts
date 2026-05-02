export interface MobileAppSettings {
  appEnabled: boolean
  maintenanceMode: boolean
  pushNotificationsEnabled: boolean
  forceUpdateEnabled: boolean
  androidMinimumVersion: string
  androidLatestVersion: string
  iosMinimumVersion: string
  iosLatestVersion: string
  androidPackageName: string
  iosBundleId: string
  playStoreLink: string
  appStoreLink: string
  updateMessage: string
  maintenanceMessage: string
  supportEmail: string
}

export const DEFAULT_MOBILE_APP_SETTINGS: MobileAppSettings = {
  appEnabled: true,
  maintenanceMode: false,
  pushNotificationsEnabled: true,
  forceUpdateEnabled: false,
  androidMinimumVersion: '1.0.0',
  androidLatestVersion: '1.0.0',
  iosMinimumVersion: '1.0.0',
  iosLatestVersion: '1.0.0',
  androidPackageName: 'com.cvoptimizer',
  iosBundleId: 'com.cvoptimizer.ios',
  playStoreLink: '',
  appStoreLink: '',
  updateMessage: 'A new version of the CVOPTIMIZER app is available. Please update to continue.',
  maintenanceMessage: 'The mobile app is currently under maintenance. Please try again shortly.',
  supportEmail: 'support@cvoptimizer.com',
}

export function mergeMobileAppSettings(
  incoming?: Partial<MobileAppSettings> | null
): MobileAppSettings {
  return {
    ...DEFAULT_MOBILE_APP_SETTINGS,
    ...(incoming || {}),
  }
}
