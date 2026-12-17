import React, { createContext, useContext, useEffect, useState } from 'react';
import { getDefaultBibleForLanguage } from './bible';
import { getSetting, setSetting, migrateFromAsyncStorage } from './user-storage';
import { initSecurity } from './security';

type AppSettings = {
  userName: string;
  locationCity: string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  scalingFactor: number;
  bibleVersion: string;
  language: string;
  darkMode: boolean;
  notifications: boolean;
  downloadOverWifiOnly: boolean;
  updateCheckIntervalMonths: number;
  studyReminderEnabled: boolean;
  studyReminderTime: string;
  studyReminderLeadMinutes: number;
  profile_eds_class?: string;
  /** Voix malgache MG-Voca : 0 = femme (Vehivavy), 1 = homme (Lehilahy). */
  mgVoice: 0 | 1;
  /** Vitesse de lecture à voix haute (0,5 à 2). */
  ttsSpeed: number;
  /** Voix choisie par langue, par identifiant du catalogue (ex. { mg: 'mgvoca' }). */
  ttsVoiceByLang: Record<string, string>;
};

type SettingsContextType = {
  settings: AppSettings;
  updateSettings: (updates: Partial<AppSettings>) => Promise<void>;
  isLoading: boolean;
};

const DEFAULT_SETTINGS: AppSettings = {
  userName: '',
  locationCity: '',
  fontFamily: 'System',
  fontSize: 18,
  lineHeight: 1.5,
  letterSpacing: 0,
  scalingFactor: 1,
  bibleVersion: 'MG',
  language: 'Français',
  darkMode: true,
  notifications: true,
  downloadOverWifiOnly: true, // Default to Wi-Fi only for safety
  updateCheckIntervalMonths: 1, // Default to 1 month
  studyReminderEnabled: false,
  studyReminderTime: '07:00',
  studyReminderLeadMinutes: 0,
  mgVoice: 0,
  ttsSpeed: 1,
  ttsVoiceByLang: {},
};

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const init = async () => {
        // Load the per-device encryption key BEFORE any data encryption/decryption.
        await initSecurity();
        await migrateFromAsyncStorage();
        await loadSettings();
    };
    init();
  }, []);

  const loadSettings = async () => {
    try {
      const stored = await getSetting<AppSettings | null>('app_global_settings', null);
      if (stored) {
        setSettings({ ...DEFAULT_SETTINGS, ...stored });
      }
    } catch (e) {
      console.error('Failed to load global settings', e);
    } finally {
      setIsLoading(false);
    }
  };

  const updateSettings = async (updates: Partial<AppSettings>) => {
    try {
      // Automatic detection: if language changes, match the bible version
      const finalUpdates = { ...updates };
      if (updates.language && !updates.bibleVersion) {
        finalUpdates.bibleVersion = getDefaultBibleForLanguage(updates.language);
      }
      const newSettings = { ...settings, ...finalUpdates };
      setSettings(newSettings);
      await setSetting('app_global_settings', newSettings);
    } catch (e) {
      console.error('Failed to save global settings', e);
    }
  };

  return (
    <SettingsContext.Provider value={{ settings, updateSettings, isLoading }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (context === undefined) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}
