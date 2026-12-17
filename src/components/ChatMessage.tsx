import React from "react";
import { StyleSheet, Text, View } from "react-native";

export interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  streaming?: boolean;
  error?: boolean;
}

export function ChatMessage({ message }: { message: Message }) {
  const isUser = message.role === "user";
  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}>
      <View
        style={[
          styles.bubble,
          isUser ? styles.bubbleUser : styles.bubbleAssistant,
          message.error ? styles.bubbleError : null,
        ]}
      >
        <Text style={[styles.text, isUser ? styles.textUser : styles.textAssistant]}>
          {message.text || (message.streaming ? "…" : "")}
          {message.streaming ? "▍" : ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", marginVertical: 6, paddingHorizontal: 12 },
  rowUser: { justifyContent: "flex-end" },
  rowAssistant: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "86%",
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  bubbleUser: { backgroundColor: "#2563EB", borderBottomRightRadius: 4 },
  bubbleAssistant: { backgroundColor: "#F1F5F9", borderBottomLeftRadius: 4 },
  bubbleError: { backgroundColor: "#FEE2E2" },
  text: { fontSize: 15, lineHeight: 22 },
  textUser: { color: "#FFFFFF" },
  textAssistant: { color: "#0F172A" },
});
