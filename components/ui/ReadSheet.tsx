import { Play, Volume2, X } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, TouchableOpacity, View } from 'react-native';
import { AppText as Text } from '@/components/ui/AppText';
import { useSettings } from '@/lib/settings-context';
import { useToast } from '@/lib/toast-context';
import { useTranslation } from '@/lib/i18n';
import { isVoiceInstalled, voicesForLang } from '@/lib/tts/catalog';
import { PHONE_PREFIX, READ_LANGS } from '@/lib/tts/languages';
import { readAloud } from '@/lib/tts/reader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface ReadScope {
  id: string;
  label: string;
  items: string[];
  /**
   * Choix précis à l'intérieur de la portée (ex. les numéros de versets).
   * Quand `choices` est présent, un seul élément est lu : celui choisi.
   */
  choices?: string[];
  /** Index du choix sélectionné à l'ouverture. */
  initialChoice?: number;
  /** Chargement différé (ex. tout un livre de la Bible) : appelé au moment de lire. */
  loadItems?: () => Promise<string[]>;
}

interface ReadSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  lang: string;
  scopes: ReadScope[];
  defaultScopeId?: string;
}

const SPEEDS = [0.75, 1, 1.25, 1.5];

// Feuille discrète pour lancer la lecture : portée (verset, chapitre, livre…),
// langue, vitesse et voix. Elle n'apparaît que quand on l'ouvre.
export default function ReadSheet({ visible, onClose, title, lang, scopes, defaultScopeId }: ReadSheetProps) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const [scopeId, setScopeId] = useState('');
  const [langSel, setLangSel] = useState(lang);
  const [speed, setSpeed] = useState(settings.ttsSpeed || 1);
  const [selection, setSelection] = useState<{ lang: string; id: string } | null>(null);
  const [choice, setChoice] = useState(0);
  const [loading, setLoading] = useState(false);
  const languages = [
    ...READ_LANGS,
    ...Object.entries(settings.ttsVoiceByLang || {})
      .filter(([id, voice]) => voice.startsWith(PHONE_PREFIX) && !READ_LANGS.some(l => l.id === id))
      .map(([id]) => ({ id, label: id.toUpperCase() })),
  ];
  const selectedId = selection?.lang === langSel ? selection.id : undefined;
  const localVoice = voicesForLang(langSel).find(v => v.id === selectedId);
  const phoneVoice = selectedId?.startsWith(PHONE_PREFIX) ? selectedId.slice(PHONE_PREFIX.length) : '';

  const usableScopes = useMemo(
    () =>
      scopes
        .map((s) => {
          const raw = (s.items || []).map((x) => String(x || '').trim());
          // Avec des choix (numéros de versets), on garde l'alignement des index.
          return { ...s, items: s.choices?.length ? raw : raw.filter(Boolean) };
        })
        .filter((s) => s.items.length > 0 || !!s.loadItems),
    [scopes],
  );

  useEffect(() => {
    if (!visible) return;
    setLangSel(lang);
    setSpeed(settings.ttsSpeed || 1);
    const preferred = defaultScopeId && usableScopes.some((s) => s.id === defaultScopeId) ? defaultScopeId : usableScopes[0]?.id || '';
    setScopeId(preferred);
  }, [visible, lang, defaultScopeId, usableScopes.length, settings.ttsSpeed]);

  const activeScope = usableScopes.find((s) => s.id === scopeId) || usableScopes[0];

  useEffect(() => {
    if (!visible) return;
    setChoice(Math.max(0, activeScope?.initialChoice ?? 0));
  }, [visible, scopeId, activeScope?.initialChoice]);

  // Voix installée pour la langue choisie (sinon : voix du téléphone).
  useEffect(() => {
    let cancelled = false;
    setSelection(null);
    const check = async () => {
      const preferred = settings.ttsVoiceByLang?.[langSel];
      let id = preferred || PHONE_PREFIX;
      if (!preferred) {
        for (const voice of voicesForLang(langSel)) {
          if (await isVoiceInstalled(voice.id)) {
            id = voice.id;
            break;
          }
        }
      }
      if (!cancelled) setSelection({ lang: langSel, id });
    };
    if (visible) check().catch(() => {
      if (!cancelled) showToast(t('tts_read_error'), 'error');
    });
    return () => {
      cancelled = true;
    };
  }, [visible, langSel, settings.ttsVoiceByLang]);

  const startReading = async () => {
    if (!activeScope || !selectedId || loading) return;
    setLoading(true);
    try {
      let items = activeScope.items;
      if (!items.length && activeScope.loadItems) {
        items = (await activeScope.loadItems()).map((x) => String(x || '').trim()).filter(Boolean);
      }
      if (!items.length) return;
      const toRead = activeScope.choices?.length
        ? [items[Math.min(Math.max(choice, 0), items.length - 1)]].filter(Boolean)
        : items;
      updateSettings({ ttsSpeed: speed });
      readAloud(toRead, {
        voiceId: selectedId,
        lang: langSel,
        rate: speed,
        title,
        onError: (message) => showToast(`${t('tts_read_error')} : ${message}`, 'error'),
      });
      onClose();
    } catch (err) {
      showToast(`${t('tts_read_error')} : ${String((err as Error)?.message || err)}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/60">
        <Pressable className="flex-1" onPress={onClose} />
        <View
          className="bg-slate-900 border-t border-slate-800 rounded-t-[28px] px-6 pt-5"
          style={{ paddingBottom: insets.bottom + 20 }}
        >
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center flex-1">
              <View className="w-9 h-9 rounded-xl bg-pink-500/15 items-center justify-center mr-3">
                <Volume2 size={18} color="#ec4899" />
              </View>
              <Text className="text-white font-bold text-base flex-1" numberOfLines={1} style={{ fontFamily: 'Lexend_700Bold' }}>
                {t('tts_read_title')}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} className="w-9 h-9 rounded-full bg-white/5 items-center justify-center">
              <X size={18} color="#94a3b8" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460 }}>
            {usableScopes.length > 1 && (
              <>
                <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-2">{title}</Text>
                <View className="flex-row flex-wrap gap-2 mb-4">
                  {usableScopes.map((s) => {
                    const active = s.id === activeScope?.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        onPress={() => setScopeId(s.id)}
                        className={`px-4 py-2 rounded-xl border ${active ? 'bg-primary/20 border-primary/50' : 'bg-slate-950 border-slate-800'}`}
                      >
                        <Text className={`text-xs font-bold ${active ? 'text-primary' : 'text-slate-300'}`}>{s.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {!!activeScope?.choices?.length && (
              <>
                <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-2">
                  {activeScope.label}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
                  className="mb-4"
                >
                  {activeScope.choices.map((label, idx) => {
                    const active = idx === choice;
                    return (
                      <TouchableOpacity
                        key={`${label}-${idx}`}
                        onPress={() => setChoice(idx)}
                        className={`min-w-[44px] px-3 py-2 rounded-xl border items-center ${active ? 'bg-primary/20 border-primary/50' : 'bg-slate-950 border-slate-800'}`}
                      >
                        <Text className={`text-xs font-bold ${active ? 'text-primary' : 'text-slate-300'}`}>{label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-2">{t('tts_lang_reading')}</Text>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {languages.map((l) => {
                const active = l.id === langSel;
                return (
                  <TouchableOpacity
                    key={l.id}
                    onPress={() => setLangSel(l.id)}
                    className={`px-3 py-1.5 rounded-xl border ${active ? 'bg-primary/20 border-primary/50' : 'bg-slate-950 border-slate-800'}`}
                  >
                    <Text className={`text-[11px] font-bold ${active ? 'text-primary' : 'text-slate-400'}`}>{l.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-2">{t('tts_speed')}</Text>
            <View className="flex-row gap-2 mb-4">
              {SPEEDS.map((s) => {
                const active = s === speed;
                return (
                  <TouchableOpacity
                    key={s}
                    onPress={() => setSpeed(s)}
                    className={`flex-1 py-2 rounded-xl border items-center ${active ? 'bg-primary/20 border-primary/50' : 'bg-slate-950 border-slate-800'}`}
                  >
                    <Text className={`text-[11px] font-bold ${active ? 'text-primary' : 'text-slate-400'}`}>{s}×</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View className="flex-row items-start bg-slate-950 border border-slate-800 rounded-2xl px-3 py-2.5 mb-4">
              <Text className="text-slate-400 text-[11px] leading-4 flex-1">
                {!selectedId ? t('loading') : localVoice
                  ? t('tts_voice_ready_offline').replace('{{name}}', t(localVoice.labelKey as any))
                  : [t('tts_phone_voice'), phoneVoice, t('tts_phone_fallback')].filter(Boolean).join(' · ')}
              </Text>
            </View>

            <TouchableOpacity
              onPress={startReading}
              disabled={!activeScope || !selectedId || loading}
              className={`flex-row items-center justify-center py-4 rounded-2xl ${activeScope && selectedId && !loading ? 'bg-primary' : 'bg-slate-800 opacity-50'}`}
            >
              {loading ? (
                <ActivityIndicator size="small" color="white" />
              ) : (
                <Play size={18} color="white" fill="white" />
              )}
              <Text className="text-white font-bold ml-2">{t('tts_read_button')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
