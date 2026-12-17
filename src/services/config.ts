/** Persisted connection settings. */
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface AppConfig {
  serverUrl: string;
  token: string;
  capability: string;
}

export const DEFAULT_CONFIG: AppConfig = {
  serverUrl: "http://10.0.2.2:8000",
  token: "",
  capability: "chat",
};

const KEY = "deeptutor.config.v1";

export async function loadConfig(): Promise<AppConfig> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      serverUrl: typeof parsed.serverUrl === "string" ? parsed.serverUrl : DEFAULT_CONFIG.serverUrl,
      token: typeof parsed.token === "string" ? parsed.token : "",
      capability: typeof parsed.capability === "string" ? parsed.capability : "chat",
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    // Storage unavailable — settings remain in memory only this session.
  }
}
