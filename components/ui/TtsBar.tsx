import { Pause, Play, Square, Volume2 } from 'lucide-react-native';
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText as Text } from '@/components/ui/AppText';
import { useTranslation } from '@/lib/i18n';
import { stopReading, togglePause, useReadState } from '@/lib/tts/reader';

// Petite barre flottante, visible seulement pendant une lecture. Elle reste
// discrète et laisse l'écran lisible ; l'arrêt est immédiat.
export default function TtsBar() {
  const state = useReadState();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  if (!state.active) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 10, zIndex: 999 } as any}
    >
      <View className="flex-row items-center bg-slate-900/95 border border-slate-700 rounded-2xl px-3 py-2 shadow-2xl">
        <View className="w-9 h-9 rounded-xl bg-pink-500/15 items-center justify-center mr-3">
          <Volume2 size={16} color="#ec4899" />
        </View>
        <View className="flex-1 mr-2">
          <Text className="text-white text-xs font-bold" numberOfLines={1}>
            {state.title || t('tts_now_reading')}
          </Text>
          <Text className="text-slate-400 text-[10px] font-medium" numberOfLines={1}>
            {t('tts_now_reading')} • {Math.min(state.current + 1, state.total)} / {state.total}
          </Text>
        </View>
        <TouchableOpacity
          onPress={togglePause}
          accessibilityLabel={state.paused ? t('play') : t('pause')}
          className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 items-center justify-center mr-1.5"
        >
          {state.paused ? <Play size={16} color="#f8fafc" fill="#f8fafc" /> : <Pause size={16} color="#f8fafc" fill="#f8fafc" />}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={stopReading}
          accessibilityLabel={t('end')}
          className="w-9 h-9 rounded-xl bg-pink-500/15 border border-pink-500/30 items-center justify-center"
        >
          <Square size={14} color="#ec4899" fill="#ec4899" />
        </TouchableOpacity>
      </View>
    </View>
  );
}
