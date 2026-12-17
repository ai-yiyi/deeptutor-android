import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { ChatMessage, Message } from "./src/components/ChatMessage";
import { SettingsView } from "./src/components/SettingsView";
import { TurnClient } from "./src/services/TurnClient";
import { AppConfig, loadConfig, saveConfig } from "./src/services/config";
import { buildCancelTurn, buildPing, buildStartTurn } from "./src/protocol/commands";
import {
  ConnectionState,
  ProtocolErrorEvent,
  ServerEvent,
  StreamEvent,
} from "./src/protocol/types";

const STATE_LABEL: Record<ConnectionState, string> = {
  idle: "空闲",
  connecting: "连接中…",
  connected: "已连接",
  recovering: "恢复中…",
  stopped: "已停止",
};

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [state, setState] = useState<ConnectionState>("idle");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const clientRef = useRef<TurnClient | null>(null);
  const assistantIdRef = useRef<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  const appendStreamText = useCallback((text: string) => {
    const id = assistantIdRef.current;
    if (!id) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, text: m.text + text } : m)),
    );
  }, []);

  const handleEvent = useCallback(
    (event: ServerEvent) => {
      if (event.type === "content" || event.type === "result") {
        const stream = event as StreamEvent;
        if (stream.session_id) setSessionId(stream.session_id);
        if (stream.type === "result") {
          const payload = typeof stream.content === "string" ? stream.content : "";
          // `result` may repeat the full answer; only append when incremental.
          if (payload && assistantIdRef.current) {
            const id = assistantIdRef.current;
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, text: payload, streaming: false } : m)),
            );
          }
          return;
        }
        appendStreamText(stream.content ?? "");
        return;
      }
      if (event.type === "done") {
        const stream = event as StreamEvent;
        if (stream.session_id) setSessionId(stream.session_id);
        const id = assistantIdRef.current;
        if (id) {
          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, streaming: false } : m)));
        }
        assistantIdRef.current = null;
        setBusy(false);
        return;
      }
      if (event.type === "error") {
        const stream = event as StreamEvent;
        const detail =
          (stream.metadata?.message as string) || stream.content || "服务端返回错误";
        appendStreamText(`\n\n[错误] ${detail}`);
        const id = assistantIdRef.current;
        if (id) {
          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, streaming: false, error: true } : m)));
        }
        assistantIdRef.current = null;
        setBusy(false);
        return;
      }
      if (event.type === "protocol_error") {
        const err = event as ProtocolErrorEvent;
        setNotice(`协议错误: ${err.message}`);
        setBusy(false);
        return;
      }
      if (event.type === "command_ack" && !event.accepted) {
        setNotice(`命令被拒绝: ${event.message || event.error_code || "未知原因"}`);
        return;
      }
      // session / session_meta / stage events may also carry the session id.
      const maybeSession = (event as StreamEvent).session_id;
      if (maybeSession) setSessionId(maybeSession);
    },
    [appendStreamText],
  );

  // Load config and (re)create the client whenever connection settings change.
  useEffect(() => {
    let active = true;
    (async () => {
      const cfg = await loadConfig();
      if (!active) return;
      setConfig(cfg);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!config) return;
    const client = new TurnClient({
      serverUrl: config.serverUrl,
      token: config.token || undefined,
      onEvent: handleEvent,
      onStateChange: setState,
      onDiagnostic: (msg) => setNotice(msg),
    });
    clientRef.current = client;
    client.connect();
    const ping = setInterval(() => {
      if (client.connectionState === "connected") client.send(buildPing());
    }, 30_000);
    return () => {
      clearInterval(ping);
      client.stop();
      clientRef.current = null;
    };
  }, [config, handleEvent]);

  useEffect(() => {
    const id = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(id);
  }, [messages]);

  const send = useCallback(() => {
    const text = input.trim();
    const client = clientRef.current;
    if (!text || !client || busy) return;

    const userMessage: Message = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
    };
    const assistantId = `a_${Date.now()}`;
    assistantIdRef.current = assistantId;

    setMessages((prev) => [
      ...prev,
      userMessage,
      { id: assistantId, role: "assistant", text: "", streaming: true },
    ]);
    setInput("");
    setBusy(true);
    setNotice("");

    client.send(
      buildStartTurn({
        content: text,
        capability: config?.capability ?? "chat",
        sessionId,
        language: null,
      }),
    );
  }, [input, busy, config, sessionId]);

  const stop = useCallback(() => {
    const client = clientRef.current;
    const turnId = client?.cursor.turnId;
    if (client && turnId) client.send(buildCancelTurn(turnId));
    client?.cancelCurrentTurn();
    const id = assistantIdRef.current;
    if (id) {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, streaming: false } : m)),
      );
    }
    assistantIdRef.current = null;
    setBusy(false);
  }, []);

  const newChat = useCallback(() => {
    stop();
    clientRef.current?.resetCursor();
    setMessages([]);
    setSessionId(null);
    setNotice("");
  }, [stop]);

  const handleSaveSettings = useCallback(async (next: AppConfig) => {
    setConfig(next);
    await saveConfig(next);
    setShowSettings(false);
  }, []);

  if (!config) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator color="#2563EB" />
      </View>
    );
  }

  if (showSettings) {
    return (
      <SettingsView
        config={config}
        onSave={handleSaveSettings}
        onBack={() => setShowSettings(false)}
      />
    );
  }

  const connected = state === "connected";

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.appName}>DeepTutor</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity onPress={newChat} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>新对话</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowSettings(true)} style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>设置</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.statusBar}>
        <View style={[styles.dot, connected ? styles.dotOn : styles.dotOff]} />
        <Text style={styles.statusText}>
          {STATE_LABEL[state]} · {config.capability}
        </Text>
        {state !== "connected" && (
          <TouchableOpacity onPress={() => clientRef.current?.manualRetry()}>
            <Text style={styles.retry}>重试</Text>
          </TouchableOpacity>
        )}
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <FlatList
        ref={listRef}
        style={styles.list}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ChatMessage message={item} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>DeepTutor</Text>
            <Text style={styles.emptyHint}>
              连接后输入问题，像在 Web 端一样与学习助手对话。
            </Text>
          </View>
        }
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.composer}
      >
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="输入你的问题…"
          multiline
          maxLength={8000}
        />
        {busy ? (
          <TouchableOpacity style={styles.stopBtn} onPress={stop}>
            <Text style={styles.btnText}>停止</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.sendBtn, (!connected || !input.trim()) && styles.btnDisabled]}
            onPress={send}
            disabled={!connected || !input.trim()}
          >
            <Text style={styles.btnText}>发送</Text>
          </TouchableOpacity>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  centered: { justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  appName: { fontSize: 18, fontWeight: "700", color: "#0F172A" },
  headerRight: { flexDirection: "row", gap: 8 },
  headerBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  headerBtnText: { color: "#2563EB", fontSize: 14 },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: "#F1F5F9",
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  dotOn: { backgroundColor: "#16A34A" },
  dotOff: { backgroundColor: "#94A3B8" },
  statusText: { fontSize: 12, color: "#475569" },
  retry: { marginLeft: 12, color: "#2563EB", fontSize: 12 },
  notice: { paddingHorizontal: 16, paddingVertical: 6, fontSize: 12, color: "#B91C1C" },
  list: { flex: 1 },
  empty: { flex: 1, justifyContent: "center", alignItems: "center", padding: 32, marginTop: 120 },
  emptyTitle: { fontSize: 24, fontWeight: "700", color: "#0F172A", marginBottom: 8 },
  emptyHint: { fontSize: 14, color: "#64748B", textAlign: "center", lineHeight: 20 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    padding: 12,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxHeight: 120,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
  },
  sendBtn: {
    marginLeft: 8,
    backgroundColor: "#2563EB",
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  stopBtn: {
    marginLeft: 8,
    backgroundColor: "#DC2626",
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  btnDisabled: { backgroundColor: "#94A3B8" },
  btnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
});
