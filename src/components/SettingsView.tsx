import React, { useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { AppConfig } from "../services/config";

interface Props {
  config: AppConfig;
  onSave: (config: AppConfig) => void;
  onBack: () => void;
}

const CAPABILITIES = [
  { value: "chat", label: "Chat（普通对话）" },
  { value: "deep_solve", label: "Deep Solve（深度解题）" },
  { value: "deep_research", label: "Deep Research（深度研究）" },
  { value: "deep_question", label: "Deep Question（深度提问）" },
];

export function SettingsView({ config, onSave, onBack }: Props) {
  const [draft, setDraft] = useState<AppConfig>({ ...config });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.back}>← 返回</Text>
        </TouchableOpacity>
        <Text style={styles.title}>连接设置</Text>
        <View style={{ width: 60 }} />
      </View>

      <Text style={styles.label}>服务器地址</Text>
      <TextInput
        style={styles.input}
        value={draft.serverUrl}
        onChangeText={(serverUrl) => setDraft({ ...draft, serverUrl })}
        placeholder="http://192.168.1.10:8000"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={styles.hint}>
        电脑上运行 deeptutor serve 后，填它的局域网 IP:8000；安卓模拟器用 10.0.2.2:8000
      </Text>

      <Text style={styles.label}>访问 Token（可选）</Text>
      <TextInput
        style={styles.input}
        value={draft.token}
        onChangeText={(token) => setDraft({ ...draft, token })}
        placeholder="服务端开启鉴权时填写 JWT"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />

      <Text style={styles.label}>默认能力</Text>
      <View style={styles.chips}>
        {CAPABILITIES.map((c) => (
          <TouchableOpacity
            key={c.value}
            style={[styles.chip, draft.capability === c.value && styles.chipActive]}
            onPress={() => setDraft({ ...draft, capability: c.value })}
          >
            <Text style={[styles.chipText, draft.capability === c.value && styles.chipTextActive]}>
              {c.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={styles.save} onPress={() => onSave(draft)}>
        <Text style={styles.saveText}>保存并返回</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { padding: 16, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24 },
  back: { color: "#2563EB", fontSize: 15 },
  title: { fontSize: 18, fontWeight: "600", color: "#0F172A" },
  label: { fontSize: 14, fontWeight: "600", color: "#334155", marginTop: 20, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
  },
  hint: { fontSize: 12, color: "#64748B", marginTop: 6, lineHeight: 18 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 18, paddingVertical: 8, paddingHorizontal: 12 },
  chipActive: { backgroundColor: "#2563EB", borderColor: "#2563EB" },
  chipText: { fontSize: 13, color: "#334155" },
  chipTextActive: { color: "#FFFFFF" },
  save: { backgroundColor: "#2563EB", borderRadius: 10, paddingVertical: 14, alignItems: "center", marginTop: 28 },
  saveText: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
});
