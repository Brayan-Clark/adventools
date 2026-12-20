import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { AppText as Text } from '@/components/ui/AppText';
import { useTranslation } from '@/lib/i18n';
import { changeNotePin } from '@/lib/note-pin';

interface Props {
  hasPin: boolean;
  onCancel: () => void;
  onSaved: () => void;
}

// Monter uniquement pendant la saisie pour oublier les trois champs à la fermeture.
export default function NotePinForm({ hasPin, onCancel, onSaved }: Props) {
  const { t } = useTranslation();
  const [previous, setPrevious] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const confirmInput = useRef<TextInput>(null);

  const save = async () => {
    if (saving.current) return;
    if (!/^\d{4,8}$/.test(next)) {
      setError(t('note_pin_format'));
      return;
    }
    if (next !== confirmation) {
      setError(t('note_pin_mismatch'));
      setConfirmation('');
      confirmInput.current?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const saved = await changeNotePin(previous, next, confirmation);
      if (!saved) {
        setError(t(hasPin ? 'note_pin_wrong' : 'note_pin_error'));
        setPrevious('');
        return;
      }
      onSaved();
    } catch {
      setError(t('note_pin_error'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const field = (label: string, value: string, onChange: (input: string) => void, first: boolean, confirm = false) => (
    <View className="mt-4">
      <Text className="text-slate-300 text-sm mb-1.5">{label}</Text>
      <TextInput
        ref={confirm ? confirmInput : undefined}
        accessibilityLabel={label}
        autoFocus={first}
        editable={!busy}
        keyboardType="number-pad"
        secureTextEntry
        autoComplete="off"
        importantForAutofill="no"
        maxLength={8}
        value={value}
        onChangeText={input => {
          setError('');
          onChange(input);
        }}
        className="bg-slate-800 border border-slate-700 rounded-xl text-white text-center text-xl tracking-widest py-3"
      />
    </View>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { if (!saving.current) onCancel(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-black/70">
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}>
          <View className="w-full max-w-sm self-center bg-slate-900 border border-slate-800 rounded-3xl p-5">
            <Text className="text-white text-lg font-bold">{t('note_pin_title')}</Text>
            <Text className="text-slate-400 text-sm mt-1">{t('note_pin_format')}</Text>
            {hasPin && field(t('note_pin_previous'), previous, setPrevious, true)}
            {field(t('note_pin_new'), next, value => {
              setNext(value);
              setConfirmation('');
            }, !hasPin)}
            {field(t('note_pin_confirm'), confirmation, setConfirmation, false, true)}
            {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="mt-3 text-red-300 text-sm">{error}</Text>}
            <View className="flex-row gap-3 mt-5">
              <TouchableOpacity disabled={busy} onPress={onCancel} className="flex-1 p-3 rounded-xl border border-slate-700 items-center">
                <Text className="text-slate-300 font-bold">{t('cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={busy} onPress={save} className="flex-1 p-3 rounded-xl bg-amber-500 items-center">
                <Text className="text-slate-950 font-bold">{t('save')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
