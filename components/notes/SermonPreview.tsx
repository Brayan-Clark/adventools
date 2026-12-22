import React, { useMemo, useState } from "react";
import { Alert, Modal, ScrollView, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText as Text } from "@/components/ui/AppText";
import { sermonPart, sermonSlides } from "@/lib/sermon";
import type { Part } from "@/lib/projector";

type Props = {
  title: string; content: string;
  close: () => void; add: (part: Part) => Promise<void>;
};

export default function SermonPreview({ title, content, close, add }: Props) {
  const slides = useMemo(() => sermonSlides(content), [content]);
  const [index, move] = useState(0);
  const [hidden, hide] = useState(new Set<number>());
  const [busy, wait] = useState(false);
  const count = slides.length - hidden.size;
  const part = count ? sermonPart(title, slides.filter((_, i) => !hidden.has(i))) : null;
  async function send(file: boolean) {
    if (!part || busy) return;
    wait(true);
    try {
      if (file) await (await import("@/lib/shareAgenda")).shareAgenda([part], true);
      else await add(part);
    } catch (e) { Alert.alert("MyProjector", String(e)); }
    finally { wait(false); }
  }
  function confirm(file: boolean) {
    if (!part) return;
    Alert.alert(file ? "Partager le sermon seul ?" : "Ajouter au programme ?",
      part.title + " · " + count + " diapo(s)\n" +
      (file ? "Le fichier contient les diapositives retenues. Sur le PC, ouvrez-le dans Agenda. Sauvegardez d’abord le programme en cours."
        : "Une copie des diapositives retenues restera dans le programme du téléphone, sans verrouillage. Vous pourrez ensuite l’envoyer au PC."),
      [{ text: "Annuler", style: "cancel" }, { text: "Continuer", onPress: () => void send(file) }]);
  }
  return <Modal visible animationType="slide" onRequestClose={close}>
    <SafeAreaView className="flex-1 bg-slate-950">
      <View className="px-5 py-4 flex-row items-center justify-between">
        <Text className="font-bold text-indigo-200">MYPROJECTOR</Text>
        <TouchableOpacity onPress={close}><Text className="text-white p-2">Retour à la note</Text></TouchableOpacity>
      </View>
      <ScrollView className="px-5">
        <Text className="text-white text-xl font-bold">{part?.title || "Prédication"}</Text>
        <Text className="text-slate-300 my-3">Une ligne vide sépare les écrans. Commencez chaque ligne privée par // pour la garder dans la note. Vérifiez le titre et le texte avant le partage.</Text>
        {slides.length ? <>
          <View className="bg-indigo-950 border border-indigo-800 rounded-2xl min-h-[190px] justify-center px-3 py-6">
            <Text className="text-center text-white text-lg font-bold">{slides[index]}</Text>
          </View>
          <View className="flex-row justify-between items-center my-3">
            <TouchableOpacity disabled={!index} onPress={() => move(index-1)} className="p-3 bg-slate-800 rounded-xl">
              <Text style={{color:index ? "white" : "#94a3b8"}}>‹ Précédent</Text>
            </TouchableOpacity>
            <Text className="text-indigo-200">{index+1} / {slides.length}</Text>
            <TouchableOpacity disabled={index+1===slides.length} onPress={() => move(index+1)} className="p-3 bg-slate-800 rounded-xl">
              <Text style={{color:index+1===slides.length ? "#94a3b8" : "white"}}>Suivant ›</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked: !hidden.has(index)}}
            onPress={() => {const next = new Set(hidden); if (next.has(index)) next.delete(index); else next.add(index); hide(next);}}>
            <Text className="text-center text-teal-200 py-3">{hidden.has(index) ? "Exclue · réintégrer cette diapo" : "✓ Incluse · retirer cette diapo"}</Text>
          </TouchableOpacity>
          {slides[index+1] && <Text numberOfLines={3} className="text-slate-400 my-3">Ensuite · {slides[index+1]}</Text>}
        </> : <Text className="text-amber-200">Aucun texte public à projeter. Ajoutez un paragraphe dans la note.</Text>}
      </ScrollView>
      <View className="p-5 gap-2">
        <TouchableOpacity disabled={!count || busy} onPress={() => confirm(false)} className="rounded-xl bg-indigo-600 p-4">
          <Text className="text-center text-white font-bold">Ajouter au programme · {count} diapo(s)</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={!count || busy} onPress={() => confirm(true)} className="rounded-xl bg-slate-800 p-4">
          <Text className="text-center text-indigo-100 font-bold">Partager le fichier avec la régie</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  </Modal>;
}
