import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, TextInput, TouchableOpacity, View } from 'react-native';
import { Check, Download, Search, Trash2, Volume2, X } from 'lucide-react-native';
import { startActivityAsync } from 'expo-intent-launcher';
import * as Speech from 'expo-speech';
import { AppText as Text } from './AppText';
import { useTranslation } from '@/lib/i18n';
import { useSettings } from '@/lib/settings-context';
import { useToast } from '@/lib/toast-context';
import { useAlert } from '@/lib/alert-context';
import { VOICES, watchDownloads, downloadProgress, isVoiceInstalled, downloadVoice, removeVoice, voiceSizeMb, type VoiceDef } from '@/lib/tts/catalog';
import { readAloud, stopAndRelease } from '@/lib/tts/reader';
import { PHONE_PREFIX, READ_LANGS } from '@/lib/tts/languages';

export default function VoiceSettings() {
  const { t } = useTranslation();
  const { settings: globalSettings, updateSettings } = useSettings();
  const { showToast } = useToast();
  const { showAlert } = useAlert();
  const [source, setSource] = useState<'tts_models' | 'tts_installed' | 'tts_device'>('tts_models');
  const [phones, setPhones] = useState<Speech.Voice[]>([]);
  const [phoneLang, setPhoneLang] = useState('');
  const refreshPhone = () => Speech.getAvailableVoicesAsync().then(setPhones).catch(() => setPhones([]));
  const openEngineSettings = async () => {
    try {
      await stopAndRelease();
      await startActivityAsync('com.android.settings.TTS_SETTINGS');
      await refreshPhone();
      showToast(t('tts_restart'), 'info');
    } catch {
      showToast(t('tts_engine_error'), 'error');
    }
  };
  useEffect(() => {
    if (source === 'tts_device') refreshPhone();
  }, [source]);
  // Voix téléchargeables : installées ? Téléchargement en cours : 0…1.
  const [installedVoices, setInstalledVoices] = useState<Record<string, boolean>>({});
  const [, refreshProgress] = React.useReducer(n => n + 1, 0);
  const [voiceQuery, setVoiceQuery] = useState('');
  const refreshVoices = async () => {
    const entries = await Promise.all(VOICES.map(async (v) => [v.id, await isVoiceInstalled(v.id)] as const));
    setInstalledVoices(Object.fromEntries(entries));
  };
  useEffect(() => {
    refreshVoices();
    return watchDownloads(id => {
      if (downloadProgress(id) === undefined) refreshVoices();
      refreshProgress();
    });
  }, []);
  const isBusy = (id: string) => downloadProgress(id) !== undefined;
  const selectVoice = (lang: string, id: string, speaker = globalSettings.mgVoice ?? 0) => {
    updateSettings({ mgVoice: speaker, ttsVoiceByLang: { ...globalSettings.ttsVoiceByLang, [lang]: id } });
    const sample = READ_LANGS.find(l => l.id === lang)?.sample;
    readAloud([sample || id.slice(PHONE_PREFIX.length)], {
      lang, voiceId: id, speaker,
      onError: () => showToast(t('tts_read_error'), 'error'),
    });
  };
  const onVoiceTap = (voice: VoiceDef) => {
    if (isBusy(voice.id)) return;
    if (installedVoices[voice.id]) {
      selectVoice(voice.lang, voice.id);
      return;
    }
    downloadVoice(voice.id)
      .then(() => showToast(t('tts_installed') + ' · ' + t(voice.labelKey as any), 'success'))
      .catch((err) => showToast(`${t('tts_download_failed')} : ${String(err?.message || err)}`, 'error'));
  };
  const onVoiceDelete = (voice: VoiceDef) => {
    if (isBusy(voice.id)) return;
    showAlert({
      title: t(voice.labelKey as any),
      message: t('tts_voice_remove_msg'),
      type: 'error',
      confirmText: t('delete'),
      cancelText: t('cancel'),
      onConfirm: async () => {
        await stopAndRelease();
        await removeVoice(voice.id);
        const prefs = { ...(globalSettings.ttsVoiceByLang || {}) };
        if (prefs[voice.lang] === voice.id) {
          delete prefs[voice.lang];
          await updateSettings({ ttsVoiceByLang: prefs });
        }
        await refreshVoices();
        showToast(t('tts_voice_removed'), 'success');
      },
    });
  };
  const isSelectedVoice = (voice: VoiceDef) => {
    const pref = globalSettings.ttsVoiceByLang?.[voice.lang];
    if (pref && (installedVoices[pref] || pref.startsWith(PHONE_PREFIX))) return pref === voice.id;
    // Sans préférence enregistrée : la première voix installée de la langue
    // (MG-Voca pour le malgache) est celle utilisée par la lecture.
    const firstInstalled = VOICES.find((v) => v.lang === voice.lang && installedVoices[v.id]);
    return firstInstalled?.id === voice.id;
  };

  const query = voiceQuery.trim().toLowerCase();
  const installed = VOICES.filter(v => installedVoices[v.id]);
  const size = installed.reduce((sum, v) => sum + v.bytes, 0) / 1048576;
  const models = source === 'tts_device' ? [] : (source === 'tts_installed' ? installed : VOICES)
    .filter(v => `${t(v.labelKey as any)} ${v.lang} ${v.kind} ${v.repo}`.toLowerCase().includes(query));
  const groups = new Map<string, Speech.Voice[]>();
  for (const voice of phones) {
    const lang = voice.language.split(/[-_]/)[0].toLowerCase();
    const label = READ_LANGS.find(l => l.id === lang)?.label ?? lang;
    if (!`${label} ${voice.language} ${voice.name}`.toLowerCase().includes(query)) continue;
    if (!groups.has(lang)) groups.set(lang, []);
    groups.get(lang)!.push(voice);
  }
  const chip = (label: string, active: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} accessibilityRole="button" accessibilityState={{ selected: active }}
      className={`flex-1 justify-center rounded-xl py-3 px-1 ${active ? 'bg-primary/20' : 'bg-slate-950'}`} onPress={onPress}>
      <Text className={`text-center text-xs font-bold ${active ? 'text-primary' : 'text-slate-300'}`}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <View>
      <View className="px-4 pt-4 gap-3">
        <Text className="text-slate-200 text-sm">{t('tts_speed')}</Text>
        <View className="flex-row gap-2">
          {[0.75, 1, 1.25, 1.5].map(speed => chip(speed + '×', (globalSettings.ttsSpeed || 1) === speed,
            () => updateSettings({ ttsSpeed: speed })))}
        </View>
        <Text className="text-slate-200 text-sm">{t('tts_storage')} · {installed.length} / {VOICES.length} · {size.toFixed(1)} MB</Text>
        <View className="flex-row gap-1">
          {(['tts_models', 'tts_installed', 'tts_device'] as const).map(key => chip(t(key), source === key, () => {
            setSource(key);
            setVoiceQuery('');
          }))}
        </View>
        {source === 'tts_device' && Platform.OS === 'android' && (
          <TouchableOpacity className="py-2" onPress={openEngineSettings}>
            <Text className="text-primary text-sm font-bold">{t('tts_engine_settings')} ↗</Text>
          </TouchableOpacity>
        )}
        <Text className="text-slate-400 text-xs leading-5">{t(source === 'tts_device' ? 'tts_phone_fallback' : 'tts_offline_note')}</Text>
      </View>
      <View className="px-4 py-3 border-b border-slate-800/20 bg-slate-900">
        <View className="flex-row items-center bg-slate-950 border border-slate-800 rounded-xl px-3">
          <Search size={15} color="#64748b" />
          <TextInput
            className="flex-1 text-white text-sm py-2 px-2"
            value={voiceQuery}
            onChangeText={setVoiceQuery}
            placeholder={t('tts_voice_search')}
            placeholderTextColor="#64748b"
          />
          {voiceQuery.length > 0 && (
            <TouchableOpacity onPress={() => setVoiceQuery('')}>
              <X size={15} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>
      </View>
      {models.map((voice) => {
        const installed = !!installedVoices[voice.id];
        const busy = isBusy(voice.id);
        const selected = installed && isSelectedVoice(voice);
        const progress = Math.round((downloadProgress(voice.id) || 0) * 100);
        return (
          <View key={voice.id}>
            <View className="px-4 py-3 border-b border-slate-800/20 flex-row items-center bg-slate-900">
              <View className="w-8 items-center mr-3">
                {busy ? (
                  <ActivityIndicator size="small" color="#3b82f6" />
                ) : installed ? (
                  <Volume2 size={18} color={selected ? '#ec4899' : '#64748b'} />
                ) : (
                  <Download size={18} color="#3b82f6" />
                )}
              </View>
              <TouchableOpacity className="flex-1" onPress={() => onVoiceTap(voice)} disabled={busy}>
                <Text className="text-slate-200 font-medium text-sm">{t(voice.labelKey as any)}</Text>
                <Text className="text-slate-400 text-[11px] mt-0.5">
                  {busy
                    ? `${t('tts_downloading')} ${progress} %`
                    : installed
                      ? `${selected ? t('tts_voice_selected') : t('tts_voice_select_hint')} • ${voiceSizeMb(voice)} Mo`
                      : t('tts_voice_download_size').replace('{{size}}', String(voiceSizeMb(voice)))}
                </Text>
              </TouchableOpacity>
              {installed && !busy && (
                <View className="flex-row items-center gap-2 ml-2">
                  {selected && <Check size={16} color="#ec4899" />}
                  <TouchableOpacity
                    accessibilityLabel={t('delete') + ' ' + t(voice.labelKey as any)}
                    onPress={() => onVoiceDelete(voice)}
                    className="w-8 h-8 rounded-full bg-red-500/10 items-center justify-center"
                  >
                    <Trash2 size={15} color="#f87171" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
            {selected && voice.kind === 'mgvoca' && (
              <View className="flex-row px-4 pb-3 gap-2">
                {([0, 1] as const).map(speaker => chip(
                  t(speaker ? 'tts_voice_male' : 'tts_voice_female'),
                  (globalSettings.mgVoice ?? 0) === speaker,
                  () => selectVoice('mg', voice.id, speaker),
                ))}
              </View>
            )}
          </View>
        );
      })}
      {source === 'tts_device' && [...groups.keys()].sort().map(lang => {
        const voices = groups.get(lang)!;
        const expanded = phoneLang === lang || groups.size === 1;
        const label = READ_LANGS.find(l => l.id === lang)?.label ?? lang.toUpperCase();
        const selected = globalSettings.ttsVoiceByLang?.[lang];
        return (
          <View key={lang} className="border-t border-slate-800">
            <TouchableOpacity onPress={() => setPhoneLang(expanded ? '' : lang)} className="px-4 py-4 flex-row items-center">
              <Text className="flex-1 text-white text-sm">{label} · {voices.length}</Text>
              {selected?.startsWith(PHONE_PREFIX) && <Check size={16} color="#ec4899" />}
              <Text className="ml-3 text-slate-400">{expanded ? '−' : '+'}</Text>
            </TouchableOpacity>
            {expanded && voices.map(v => (
              <TouchableOpacity key={v.identifier} className="flex-row items-center py-3 px-5 bg-slate-950"
                onPress={() => selectVoice(lang, PHONE_PREFIX + v.identifier)}>
                <Text className="text-slate-300 text-sm flex-1">{v.language} · {v.name}</Text>
                {selected === PHONE_PREFIX + v.identifier && <Check size={16} color="#ec4899" />}
              </TouchableOpacity>
            ))}
          </View>
        );
      })}
      {(source === 'tts_device' ? groups.size === 0 : !models.length) && (
        <Text className="text-slate-400 p-4 text-center text-xs">{t('tts_voice_no_result')}</Text>
      )}
    </View>
  );
}
