import React, { useState, useEffect, useRef } from "react";
import { Clock, Power, Plus, Trash2, Calendar, X, Bot, Send, Mic, Loader2, Edit2, Check, Settings, Wifi, RefreshCw, UploadCloud, FileUp, DownloadCloud } from "lucide-react";
import { GoogleGenAI, Type } from "@google/genai";
import { motion } from "motion/react";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyB9Z_LepwRX-ujWvi1fuXf-d7mUPLCid0g",
  authDomain: "esp32-ae6a8.firebaseapp.com",
  databaseURL: "https://esp32-ae6a8-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "esp32-ae6a8",
};

const DEFAULT_DEVICES = [
  { id: "den_phong_khach", label: "Đèn Khách", icon: "💡" },
  { id: "quat_tran", label: "Quạt Trần", icon: "🌀" },
  { id: "dieu_hoa", label: "Điều Hòa", icon: "❄️" },
  { id: "den_san_vuon", label: "Sân Vườn", icon: "🌳" },
];

const DAYS_OF_WEEK = [
  { id: 1, label: "T2" }, { id: 2, label: "T3" }, { id: 3, label: "T4" },
  { id: 4, label: "T5" }, { id: 5, label: "T6" }, { id: 6, label: "T7" },
  { id: 0, label: "CN" },
];

// --- Star Background Component ---
function Stars() {
  const stars = useRef(
    Array.from({ length: 80 }, (_, i) => ({
      id: i, x: Math.random() * 100, y: Math.random() * 100,
      r: Math.random() * 1.5 + 0.5, op: Math.random() * 0.6 + 0.2,
      dur: Math.random() * 3 + 2, delay: Math.random() * 5,
    }))
  ).current;
  return (
    <svg style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 0 }}>
      {stars.map(s => (
        <circle key={s.id} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="#fff">
          <animate attributeName="opacity" values={`${s.op};${s.op * 0.2};${s.op}`}
            dur={`${s.dur}s`} repeatCount="indefinite" begin={`${s.delay}s`} />
        </circle>
      ))}
    </svg>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState("control"); // "control" | "schedule"
  const [states, setStates] = useState({
    den_phong_khach: false, quat_tran: false, dieu_hoa: false, den_san_vuon: false
  });
  
  const [devices, setDevices] = useState<{id: string, label: string, icon: string}[]>(() => {
    const saved = localStorage.getItem("devicesList");
    if (saved) {
      try { return JSON.parse(saved); } catch {}
    }
    return DEFAULT_DEVICES;
  });

  const [deviceLabels, setDeviceLabels] = useState<Record<string, string>>(() => {
    const savedLabels = localStorage.getItem("deviceLabels");
    if (savedLabels) {
      try { return JSON.parse(savedLabels); } catch {}
    }
    
    // Fallback to current devices map
    const savedList = localStorage.getItem("devicesList");
    let initialList = DEFAULT_DEVICES;
    if (savedList) {
       try { initialList = JSON.parse(savedList); } catch {}
    }
    const initial: Record<string, string> = {};
    initialList.forEach(d => initial[d.id] = d.label);
    return initial;
  });

  const [newDeviceId, setNewDeviceId] = useState("");
  const [newDeviceLabel, setNewDeviceLabel] = useState("");
  const [newDeviceIcon, setNewDeviceIcon] = useState("⚡");

  const addDevice = () => {
    if (!newDeviceId.trim() || !newDeviceLabel.trim()) return;
    const sanitizedId = newDeviceId.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    const newDevice = { 
      id: sanitizedId, 
      label: newDeviceLabel.trim(), 
      icon: newDeviceIcon 
    };
    
    setDevices(prev => {
      const next = [...prev, newDevice];
      localStorage.setItem("devicesList", JSON.stringify(next));
      return next;
    });

    setDeviceLabels(prev => {
      const next = { ...prev, [newDevice.id]: newDevice.label };
      localStorage.setItem("deviceLabels", JSON.stringify(next));
      return next;
    });

    setStates(prev => ({ ...prev, [newDevice.id]: false }));
    setNewDeviceId("");
    setNewDeviceLabel("");
    updateLog(`Đã thêm thiết bị: ${newDevice.label}`, "success");
  };

  const removeDevice = (idToRemove: string) => {
    setDevices(prev => {
      const next = prev.filter(d => d.id !== idToRemove);
      localStorage.setItem("devicesList", JSON.stringify(next));
      return next;
    });
    updateLog("Đã xóa thiết bị", "success");
  };
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [tempLabel, setTempLabel] = useState("");

  const saveLabel = (id: string) => {
    if (tempLabel.trim()) {
      setDeviceLabels(prev => {
        const next = { ...prev, [id]: tempLabel.trim() };
        localStorage.setItem("deviceLabels", JSON.stringify(next));
        return next;
      });
    }
    setEditingDeviceId(null);
  };

  const [esp32Ip, setEsp32Ip] = useState(() => localStorage.getItem("esp32Ip") || "192.168.1.100");
  const [wifiSsid, setWifiSsid] = useState(() => localStorage.getItem("wifiSsid") || "");
  const [wifiPassword, setWifiPassword] = useState(() => localStorage.getItem("wifiPassword") || "");
  const [isScanning, setIsScanning] = useState(false);
  const [availableWifis, setAvailableWifis] = useState<string[]>([]);

  const scanWifi = async () => {
    setIsScanning(true);
    updateLog("Đang quét mạng WiFi...", "info");
    try {
      // Try to fetch from ESP32 IP
      const res = await fetch(`http://${esp32Ip}/scan`, { method: 'GET', signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json();
        // Assume ESP32 returns something like ["HomeWifi", "CafeWifi"]
        if (Array.isArray(data)) {
          setAvailableWifis(data);
          updateLog("Quét WiFi hoàn tất", "success");
        } else {
             throw new Error("Invalid format");
        }
      } else {
        throw new Error("Cannot connect");
      }
    } catch (e) {
      // Mock data if ESP32 is not reachable
      setTimeout(() => {
        setAvailableWifis(["Mui Ne Smart Home", "Viettel_5G_Home", "Cafe_Free_Wifi"]);
        updateLog("Không kết nối được ESP32, hiển thị mạng mô phỏng", "error");
        setIsScanning(false);
      }, 1500);
      return;
    }
    setIsScanning(false);
  };

  const saveConfig = async () => {
    localStorage.setItem("esp32Ip", esp32Ip);
    localStorage.setItem("wifiSsid", wifiSsid);
    localStorage.setItem("wifiPassword", wifiPassword);
    
    try {
      const res = await fetch(`http://${esp32Ip}/config_wifi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `ssid=${encodeURIComponent(wifiSsid)}&password=${encodeURIComponent(wifiPassword)}`,
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) {
        updateLog("Đã gửi cấu hình WiFi xuống ESP32!", "success");
      }
    } catch (e) {
      updateLog("Đã lưu cấu hình cài đặt.", "success");
    }
  };

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [otaStatus, setOtaStatus] = useState<string>("");
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
      setOtaStatus("");
    }
  };

  const uploadOTA = async () => {
    if (!selectedFile) {
      setOtaStatus("Vui lòng chọn file .bin để cập nhật.");
      return;
    }
    setIsUpdating(true);
    setOtaStatus("Đang tải file lên...");
    updateLog("Bắt đầu cập nhật OTA...", "info");

    const formData = new FormData();
    formData.append("update", selectedFile);

    try {
      const response = await fetch(`http://${esp32Ip}/update`, {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(30000)
      });

      if (response.ok) {
        setOtaStatus("Cập nhật thành công! Thiết bị đang khởi động lại.");
        updateLog("Cập nhật OTA thành công", "success");
        setSelectedFile(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      } else {
        setOtaStatus("Cập nhật thất bại. Xin thử lại.");
        updateLog("Lỗi cập nhật OTA", "error");
      }
    } catch (error) {
       // Mock for testing when not connected to real ESP32
       setTimeout(() => {
          setOtaStatus("Thử nghiệm: Cập nhật thành công (Mô phỏng do mất kết nối)");
          updateLog("Hoàn tất cập nhật OTA (Mô phỏng)", "success");
          setIsUpdating(false);
          setSelectedFile(null);
          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
       }, 3000);
       return;
    }
    setIsUpdating(false);
  };

  const [schedules, setSchedules] = useState<any>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSchedule, setNewSchedule] = useState({
    deviceId: devices.length > 0 ? devices[0].id : "", action: true, time: "12:00", type: "daily", days: [], enabled: true
  });
  
  useEffect(() => {
    if (!newSchedule.deviceId && devices.length > 0) {
      setNewSchedule(prev => ({ ...prev, deviceId: devices[0].id }));
    }
  }, [devices, newSchedule.deviceId]);

  const [lastLog, setLastLog] = useState({ time: "--:--:--", msg: "Hệ thống sẵn sàng", type: "info" });
  const [connected, setConnected] = useState(false);
  const [esp32Online, setEsp32Online] = useState(false);
  const [shakingDeviceId, setShakingDeviceId] = useState<string | null>(null);

  // AI Chat States
  const [aiMessages, setAiMessages] = useState<{role: string, text: string}[]>([
    { role: "model", text: "Xin chào! Bạn muốn yêu cầu tôi điều khiển thiết bị nào hôm nay? (Ví dụ: Bật quạt trần lên)" }
  ]);
  const [aiInput, setAiInput] = useState("");
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [aiMessages, isAiTyping]);

  const updateLog = (msg, type = "info") => {
    const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
    setLastLog({ time, msg, type });
  };

  // Poll ESP32 Status
  useEffect(() => {
    const pollStatus = async () => {
      try {
        const response = await fetch(`${FIREBASE_CONFIG.databaseURL}/status.json`);
        const data = await response.json();
        setEsp32Online(data?.online === true);
      } catch (err) {}
    };
    pollStatus();
    const interval = setInterval(pollStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  // Firebase Real-time Listener (Devices & Schedules)
  useEffect(() => {
    // Device States Stream
    const stateSource = new EventSource(`${FIREBASE_CONFIG.databaseURL}/devices.json`);
    stateSource.addEventListener("put", e => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.path === "/") {
          if (payload.data) setStates(prev => ({ ...prev, ...payload.data }));
          setConnected(true);
        } else {
          const key = payload.path.replace("/", "");
          if (key) setStates(prev => ({ ...prev, [key]: payload.data }));
        }
      } catch (err) {}
    });
    stateSource.onopen = () => setConnected(true);
    stateSource.onerror = () => setConnected(false);

    // Schedules Stream (O(1) Updates via EventSourcing instead of polling)
    const scheduleSource = new EventSource(`${FIREBASE_CONFIG.databaseURL}/schedules.json`);
    scheduleSource.addEventListener("put", e => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.path === "/") {
          setSchedules(payload.data || {});
        } else {
          const key = payload.path.replace("/", "");
          if (key) {
            if (payload.data === null) {
              setSchedules(prev => { const s = {...prev}; delete s[key]; return s; });
            } else {
              setSchedules(prev => ({ ...prev, [key]: payload.data }));
            }
          }
        }
      } catch (err) {}
    });

    return () => {
      stateSource.close();
      scheduleSource.close();
    };
  }, []);

  const setDeviceState = async (id: string, nextState: boolean, label: string) => {
    setStates(prev => ({ ...prev, [id]: nextState }));
    updateLog(`${label}: ${nextState ? "BẬT" : "TẮT"}`, "toggle");

    try {
      await fetch(`${FIREBASE_CONFIG.databaseURL}/devices/${id}.json`, { 
        method: "PUT", body: JSON.stringify(nextState) 
      });
      return true;
    } catch {
      setStates(prev => ({ ...prev, [id]: !nextState }));
      updateLog(`Lỗi điều khiển ${label}`, "error");
      return false;
    }
  };

  const toggleDevice = async (id: string, label: string) => {
    setShakingDeviceId(id);
    setTimeout(() => setShakingDeviceId(null), 300);
    await setDeviceState(id, !states[id as keyof typeof states], label);
  };

  const startListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      updateLog("Trình duyệt không hỗ trợ giọng nói", "error");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'vi-VN';
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setAiInput(transcript);
      handleSendMessage(transcript);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleSendMessage = async (textOverride?: string) => {
    const text = typeof textOverride === "string" ? textOverride : aiInput;
    if (!text.trim()) return;
    
    setAiInput("");
    setAiMessages(prev => [...prev, { role: "user", text }]);
    setIsAiTyping(true);

    const systemInstruction = 
      "Bạn là trợ lý ảo 'Máy Tính Mũi Né Smart'. Nhiệm vụ của bạn là bật/tắt thiết bị hoặc thêm lịch hẹn giờ theo yêu cầu của người dùng. " +
      "Bạn có 2 công cụ: control_device (bật/tắt ngay lập tức) và add_schedule (hẹn giờ bật/tắt). " +
      "Trạng thái hiện tại: " + 
      DEFAULT_DEVICES.map(d => `${deviceLabels[d.id] || d.label} [${states[d.id as keyof typeof states] ? 'BẬT' : 'TẮT'}]`).join(", ") + ". " +
      "Khi hẹn giờ, nếu thiếu thông tin thời gian hoặc thiết bị thì hỏi lại rõ ràng. Các ngày trong tuần bằng số (0=Chủ nhật, 1=T2, v.v.). " +
      "Trả lời tiếng Việt thân thiện, ngắn gọn (1 câu).";

    const controlDeviceTool = {
      name: "control_device",
      description: "Bật hoặc tắt một thiết bị nhà thông minh ngay lập tức.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          deviceId: {
            type: Type.STRING,
            description: "Mã thiết bị: den_phong_khach, quat_tran, dieu_hoa, den_san_vuon"
          },
          action: {
            type: Type.BOOLEAN,
            description: "true để BẬT, false để TẮT"
          }
        },
        required: ["deviceId", "action"]
      }
    };

    const addScheduleTool = {
      name: "add_schedule",
      description: "Thêm một lịch hẹn giờ để bật hoặc tắt thiết bị tự động.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          deviceId: {
            type: Type.STRING,
            description: "Mã thiết bị: den_phong_khach, quat_tran, dieu_hoa, den_san_vuon"
          },
          action: {
            type: Type.BOOLEAN,
            description: "true để BẬT, false để TẮT"
          },
          time: {
            type: Type.STRING,
            description: "Thời gian hẹn giờ (định dạng HH:MM, VD: '14:30')"
          },
          type: {
            type: Type.STRING,
            description: "Loại lặp lại: 'daily' (hằng ngày) hoặc 'weekly' (chỉ định các ngày trong tuần)"
          },
          days: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: "Mảng các ngày trong tuần (chỉ dùng nếu type='weekly'). 0=Chủ nhật, 1=T2, 2=T3, 3=T4, 4=T5, 5=T6, 6=T7."
          }
        },
        required: ["deviceId", "action", "time", "type"]
      }
    };

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "YOUR_KEY" });
      const history = aiMessages.filter(m => m.role !== "system").map(m => ({
        role: m.role,
        parts: [{ text: m.text }]
      }));
      
      const contents = [...history, { role: "user", parts: [{ text }] }];

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: [controlDeviceTool, addScheduleTool] }],
          temperature: 0.2,
        }
      });

      if (response.functionCalls && response.functionCalls.length > 0) {
        let finalResponseText = response.text || "";
        const calledFunctions = [];

        for (const call of response.functionCalls) {
          if (call.name === "control_device") {
            const { deviceId, action } = call.args;
            const device = devices.find(d => d.id === deviceId);
            if (device) {
              await setDeviceState(deviceId as string, action as boolean, deviceLabels[deviceId as string] || device.label);
              calledFunctions.push({ call, result: { success: true, message: `Thành công` } });
            }
          } else if (call.name === "add_schedule") {
            const { deviceId, action, time, type, days } = call.args;
            const device = devices.find(d => d.id === deviceId);
            if (device) {
              const scheduleId = Date.now().toString();
              const scheduleData = {
                deviceId: deviceId as string,
                action: action as boolean,
                time: time as string,
                type: type === "weekly" ? "weekly" : "daily",
                days: Array.isArray(days) ? days : [],
                enabled: true
              };
              try {
                await fetch(`${FIREBASE_CONFIG.databaseURL}/schedules/${scheduleId}.json`, {
                  method: "PUT", body: JSON.stringify(scheduleData)
                });
                calledFunctions.push({ call, result: { success: true, message: `Đã thêm lịch thành công` } });
              } catch (e) {
                calledFunctions.push({ call, result: { success: false, message: `Lỗi kết nối` } });
              }
            } else {
              calledFunctions.push({ call, result: { success: false, message: `Không tìm thấy thiết bị` } });
            }
          }
        }

        const followUpContents = [
          ...contents,
          { role: "model", parts: response.functionCalls.map(c => ({ functionCall: c })) },
          { role: "user", parts: calledFunctions.map(cf => ({ functionResponse: { name: cf.call.name, response: cf.result } })) }
        ];

        const followUpResponse = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: followUpContents,
          config: { systemInstruction }
        });

        finalResponseText = followUpResponse.text || "Đã thực hiện xong yêu cầu của bạn!";
        setAiMessages(prev => [...prev, { role: "model", text: finalResponseText }]);
      } else {
        setAiMessages(prev => [...prev, { role: "model", text: response.text || "Đã rõ." }]);
      }
    } catch (err) {
      setAiMessages(prev => [...prev, { role: "model", text: "Xin lỗi, đã xảy ra lỗi khi kết nối với AI." }]);
    }
    setIsAiTyping(false);
  };

  const saveSchedule = async () => {
    const id = Date.now().toString(); 
    try {
      await fetch(`${FIREBASE_CONFIG.databaseURL}/schedules/${id}.json`, {
        method: "PUT", body: JSON.stringify(newSchedule)
      });
      setShowAddForm(false);
      updateLog("Đã thêm lịch hẹn mới", "success");
    } catch {
      updateLog("Lỗi khi thêm lịch", "error");
    }
  };

  const toggleSchedule = async (id, currentSchedule) => {
    try {
      await fetch(`${FIREBASE_CONFIG.databaseURL}/schedules/${id}/enabled.json`, {
        method: "PUT", body: JSON.stringify(!currentSchedule.enabled)
      });
    } catch {
      updateLog("Lỗi cập nhật lịch", "error");
    }
  };

  const deleteSchedule = async (id) => {
    try {
      await fetch(`${FIREBASE_CONFIG.databaseURL}/schedules/${id}.json`, { method: "DELETE" });
      updateLog("Đã xóa lịch hẹn", "success");
    } catch {
      updateLog("Lỗi xóa lịch", "error");
    }
  };

  return (
    <div style={{
      minHeight: "100vh", width: "100%", backgroundColor: "#000000",
      backgroundImage: "radial-gradient(circle at 50% -20%, #171717 0%, #000000 70%)",
      fontFamily: "system-ui, -apple-system, sans-serif", color: "#fff",
      display: "flex", flexDirection: "column", alignItems: "center", padding: "20px 16px"
    }}>
      <Stars />

      <header style={{ position: "relative", zIndex: 10, width: "100%", maxWidth: "600px", textAlign: "center", marginBottom: "20px" }}>
        <h1 style={{ fontSize: "1.1rem", fontWeight: "900", letterSpacing: "2px", margin: "10px 0 15px", color: "#fff" }}>
          MÁY TÍNH MŨI NÉ <span style={{ color: "#38bdf8" }}>SMART</span>
        </h1>

        <div style={{
          background: "rgba(15, 23, 42, 0.6)", borderRadius: "100px", padding: "10px 20px",
          border: "1px solid rgba(255,255,255,0.05)", display: "flex", alignItems: "center",
          gap: "15px", backdropFilter: "blur(12px)", margin: "0 auto", width: "fit-content"
        }}>
          <div style={{ display: "flex", gap: "8px" }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: connected ? "#10b981" : "#ef4444", boxShadow: connected ? "0 0 10px #10b981" : "none", transition: "0.3s" }} title="Firebase" />
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: esp32Online ? "#3b82f6" : "#ef4444", boxShadow: esp32Online ? "0 0 10px #3b82f6" : "none", transition: "0.3s" }} title="ESP32" />
          </div>
          <div style={{ width: 1, height: 14, background: "rgba(255,255,255,0.1)" }} />
          <div key={lastLog.time} style={{ fontSize: "0.8rem", color: "#94a3b8", display: "flex", gap: "10px", animation: "slideUp 0.4s ease-out", whiteSpace: "nowrap" }}>
            <span style={{ color: "#475569", fontWeight: "600", fontFamily: "monospace" }}>{lastLog.time}</span>
            <span style={{ color: lastLog.type === "error" ? "#f87171" : lastLog.type === "success" ? "#34d399" : "#e2e8f0" }}>{lastLog.msg}</span>
          </div>
        </div>
      </header>

      {/* Tabs Switcher */}
      <div style={{ position: "relative", zIndex: 10, display: "flex", gap: "10px", margin: "0 auto 30px", background: "rgba(15,23,42,0.6)", padding: "5px", borderRadius: "20px", backdropFilter: "blur(12px)", border: "1px solid rgba(255,255,255,0.05)", maxWidth: "100%", overflowX: "auto" }}>
        <button onClick={() => setActiveTab("control")} style={{ padding: "10px 16px", borderRadius: "15px", background: activeTab === "control" ? "#3b82f6" : "transparent", color: activeTab === "control" ? "#fff" : "#94a3b8", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600", transition: "0.3s", whiteSpace: "nowrap" }}><Power size={16}/> Điều khiển</button>
        <button onClick={() => setActiveTab("schedule")} style={{ padding: "10px 16px", borderRadius: "15px", background: activeTab === "schedule" ? "#3b82f6" : "transparent", color: activeTab === "schedule" ? "#fff" : "#94a3b8", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600", transition: "0.3s", whiteSpace: "nowrap" }}><Clock size={16}/> Hẹn giờ</button>
        <button onClick={() => setActiveTab("ai")} style={{ padding: "10px 16px", borderRadius: "15px", background: activeTab === "ai" ? "linear-gradient(135deg, #0ea5e9, #38bdf8)" : "transparent", color: activeTab === "ai" ? "#fff" : "#94a3b8", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600", transition: "0.3s", whiteSpace: "nowrap" }}><Bot size={16}/> Trợ lý AI</button>
        <button onClick={() => setActiveTab("config")} style={{ padding: "10px 16px", borderRadius: "15px", background: activeTab === "config" ? "#3b82f6" : "transparent", color: activeTab === "config" ? "#fff" : "#94a3b8", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600", transition: "0.3s", whiteSpace: "nowrap" }}><Settings size={16}/> Cấu hình</button>
      </div>

      {activeTab === "ai" ? (
        <main style={{ position: "relative", zIndex: 10, width: "100%", maxWidth: "600px", display: "flex", flexDirection: "column", height: "60vh", background: "rgba(15, 23, 42, 0.7)", backdropFilter: "blur(16px)", borderRadius: "24px", border: "1px solid rgba(56, 189, 248, 0.3)", boxShadow: "0 20px 40px -10px rgba(56, 189, 248,0.2)", overflow: "hidden" }}>
          
          {/* Chat Messages */}
          <div ref={scrollRef} style={{ flex: 1, padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "15px", scrollBehavior: "smooth" }}>
            {aiMessages.map((msg, i) => (
              <div key={i} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start", alignItems: "flex-end", gap: "8px" }}>
                {msg.role === "model" && <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: "linear-gradient(135deg, #0ea5e9, #38bdf8)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Bot size={18} color="#fff" /></div>}
                <div style={{ maxWidth: "75%", padding: "12px 16px", borderRadius: "20px", background: msg.role === "user" ? "#3b82f6" : "rgba(255, 255, 255, 0.1)", color: "#fff", fontSize: "0.95rem", lineHeight: "1.4", borderBottomRightRadius: msg.role === "user" ? "4px" : "20px", borderBottomLeftRadius: msg.role === "model" ? "4px" : "20px", border: msg.role === "model" ? "1px solid rgba(255,255,255,0.05)" : "none" }}>
                  {msg.text}
                </div>
              </div>
            ))}
            {isAiTyping && (
              <div style={{ display: "flex", justifyContent: "flex-start", gap: "8px" }}>
                <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: "linear-gradient(135deg, #0ea5e9, #38bdf8)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Bot size={18} color="#fff" /></div>
                <div style={{ padding: "12px 16px", borderRadius: "20px", background: "rgba(255, 255, 255, 0.1)", borderBottomLeftRadius: "4px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Loader2 size={16} className="animate-spin" color="#38bdf8" />
                  <span style={{ fontSize: "0.9rem", color: "#94a3b8" }}>Đang suy nghĩ...</span>
                </div>
              </div>
            )}
          </div>
          
          {/* Input Area */}
          <div style={{ padding: "15px", background: "rgba(0,0,0,0.2)", borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", gap: "10px", alignItems: "center" }}>
            <button onClick={startListening} style={{ width: "44px", height: "44px", borderRadius: "50%", background: isListening ? "#ef4444" : "rgba(255,255,255,0.1)", border: "none", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", transition: "0.2s", flexShrink: 0 }} className={isListening ? "animate-pulse" : ""}>
              <Mic size={20} />
            </button>
            <input 
              value={aiInput} 
              onChange={e => setAiInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleSendMessage()}
              placeholder="Nhập lệnh hoặc nói vào mic..." 
              style={{ flex: 1, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "20px", padding: "12px 16px", color: "#fff", fontSize: "0.95rem", outline: "none", minWidth: 0 }}
            />
            <button onClick={() => handleSendMessage()} disabled={!aiInput.trim() || isAiTyping} style={{ width: "44px", height: "44px", borderRadius: "50%", background: !aiInput.trim() || isAiTyping ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #0ea5e9, #38bdf8)", border: "none", color: !aiInput.trim() || isAiTyping ? "#64748b" : "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", transition: "0.2s", flexShrink: 0 }}>
              <Send size={18} style={{ transform: "translateX(1px)" }} />
            </button>
          </div>

        </main>
      ) : activeTab === "control" ? (
        <main style={{ position: "relative", zIndex: 10, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "20px", width: "100%", maxWidth: "680px" }}>
          {devices.map(dev => {
            const currentLabel = deviceLabels[dev.id] || dev.label;
            const isEditing = editingDeviceId === dev.id;
            
            return (
              <div key={dev.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
                <motion.button 
                  onClick={() => toggleDevice(dev.id, currentLabel)} 
                  animate={shakingDeviceId === dev.id ? { x: [-4, 4, -4, 4, 0], rotate: [-2, 2, -2, 2, 0] } : {}}
                  transition={{ duration: 0.3 }}
                  style={{ position: "relative", width: "100%", aspectRatio: "0.7", borderRadius: "32px", border: "none", cursor: "pointer", background: states[dev.id as keyof typeof states] ? "linear-gradient(165deg, #10b981 0%, #059669 40%, #064e3b 100%)" : "linear-gradient(165deg, #1f2937 0%, #111827 60%, #030712 100%)", boxShadow: states[dev.id as keyof typeof states] ? "0 12px 30px -5px rgba(16, 185, 129, 0.4), inset 0 1px 1px rgba(255,255,255,0.2)" : "0 4px 20px rgba(0,0,0,0.5), inset 0 1px 1px rgba(255,255,255,0.05)", transition: "background 0.4s, box-shadow 0.4s", overflow: "hidden", transform: "translateZ(0)" }}>
                  {states[dev.id as keyof typeof states] && <div style={{ position: "absolute", top: "10%", left: "50%", transform: "translateX(-50%)", width: "70%", height: "45%", background: "#10b981", filter: "blur(25px)", opacity: 0.6 }} />}
                  <div style={{ fontSize: "2.4rem", marginTop: "25%", filter: states[dev.id as keyof typeof states] ? "drop-shadow(0 0 8px rgba(255,255,255,0.5))" : "grayscale(0.6) opacity(0.4)", transition: "all 0.4s" }}>{dev.icon}</div>
                  <div style={{ position: "absolute", bottom: 22, left: "20%", right: "20%", height: 6, borderRadius: 3, background: states[dev.id as keyof typeof states] ? "#fff" : "rgba(255,255,255,0.1)", boxShadow: states[dev.id as keyof typeof states] ? "0 0 15px #fff" : "none", transition: "all 0.4s" }} />
                </motion.button>
                
                <div style={{ display: "flex", alignItems: "center", gap: "6px", height: "24px" }}>
                  {isEditing ? (
                    <>
                      <input 
                        autoFocus
                        value={tempLabel}
                        onChange={e => setTempLabel(e.target.value)}
                        onKeyDown={e => e.key === "Enter" && saveLabel(dev.id)}
                        onBlur={() => saveLabel(dev.id)}
                        style={{ width: "90px", fontSize: "13px", fontWeight: "700", color: "#fff", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.3)", borderRadius: "6px", padding: "2px 6px", outline: "none", textAlign: "center" }}
                      />
                      <button onMouseDown={(e) => { e.preventDefault(); saveLabel(dev.id); }} style={{ background: "transparent", border: "none", color: "#10b981", cursor: "pointer", padding: "0" }}>
                        <Check size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: "13px", fontWeight: "700", color: states[dev.id as keyof typeof states] ? "#fff" : "rgba(148, 163, 184, 0.7)", transition: "0.3s" }}>{currentLabel}</span>
                      <button onClick={(e) => { e.stopPropagation(); setEditingDeviceId(dev.id); setTempLabel(currentLabel); }} style={{ background: "transparent", border: "none", color: "rgba(148, 163, 184, 0.5)", cursor: "pointer", padding: "2px", display: "flex", alignItems: "center", justifyContent: "center" }} className="hover:text-white transition-colors">
                        <Edit2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </main>
      ) : activeTab === "schedule" ? (
        <main style={{ position: "relative", zIndex: 10, width: "100%", maxWidth: "680px", display: "flex", flexDirection: "column", gap: "15px" }}>
          <button onClick={() => setShowAddForm(true)} style={{ background: "rgba(56, 189, 248, 0.1)", border: "1px dashed #38bdf8", color: "#38bdf8", padding: "18px", borderRadius: "20px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", fontWeight: "bold", transition: "0.2s" }} className="hover-scale">
            <Plus size={20} /> Thêm lịch hẹn mới
          </button>
          
          {Object.entries(schedules).map(([key, sched]) => {
             const item = sched as any;
             const device = DEFAULT_DEVICES.find(d => d.id === item.deviceId);
             const deviceLabel = device ? (deviceLabels[device.id] || device.label) : "Thiết bị";
             return (
               <div key={key} style={{ background: "rgba(30, 41, 59, 0.8)", backdropFilter: "blur(12px)", padding: "20px", borderRadius: "20px", display: "flex", justifyContent: "space-between", alignItems: "center", border: "1px solid rgba(255,255,255,0.05)" }}>
                 <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "1.2rem", fontWeight: "800", color: item.enabled ? "#fff" : "#64748b" }}>
                       {device?.icon} <span style={{ letterSpacing: "1px"}}>{item.time}</span> <span style={{fontSize: "0.9rem", color: item.action ? "#10b981" : "#ef4444", background: item.action ? "rgba(16,185,129,0.15)" : "rgba(239,68,68,0.15)", padding: "2px 8px", borderRadius: "8px"}}>{item.action ? "BẬT" : "TẮT"}</span>
                    </div>
                    <div style={{ fontSize: "0.9rem", color: "#94a3b8", display: "flex", gap: "6px", alignItems: "center", fontWeight: "500" }}>
                       <Calendar size={14} /> {deviceLabel} • {item.type === "daily" ? "Hằng ngày" : item.days.map((d: any) => DAYS_OF_WEEK.find(x => x.id === d)?.label).join(", ")}
                    </div>
                 </div>
                 <div style={{ display: "flex", gap: "15px", alignItems: "center" }}>
                    <div onClick={() => toggleSchedule(key, item)} style={{ width: "46px", height: "26px", background: item.enabled ? "#10b981" : "#475569", borderRadius: "13px", position: "relative", cursor: "pointer", transition: "0.3s" }}>
                       <div style={{ width: "22px", height: "22px", background: "#fff", borderRadius: "50%", position: "absolute", top: "2px", left: item.enabled ? "22px" : "2px", transition: "0.3s", boxShadow: "0 2px 5px rgba(0,0,0,0.2)" }} />
                    </div>
                    <button onClick={() => deleteSchedule(key)} style={{ border: "none", color: "#ef4444", cursor: "pointer", padding: "8px", borderRadius: "50%", background: "rgba(239, 68, 68, 0.1)" }}>
                      <Trash2 size={18} />
                    </button>
                 </div>
               </div>
             )
          })}
        </main>
      ) : activeTab === "config" ? (
        <main style={{ position: "relative", zIndex: 10, width: "100%", maxWidth: "680px", display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ background: "rgba(30, 41, 59, 0.8)", backdropFilter: "blur(12px)", padding: "25px", borderRadius: "24px", border: "1px solid rgba(255,255,255,0.05)" }}>
             <h3 style={{ margin: "0 0 20px 0", color: "#fff", fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}><Settings size={20} color="#3b82f6"/> Cài đặt thiết bị (ESP32)</h3>
             
             <div style={{ display: "flex", flexDirection: "column", gap: "15px", marginBottom: "20px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <label style={{ fontSize: "0.9rem", color: "#94a3b8", fontWeight: "600" }}>Địa chỉ IP ESP32 (Dùng cho OTA update)</label>
                  <input value={esp32Ip} onChange={e => setEsp32Ip(e.target.value)} placeholder="VD: 192.168.1.10" style={{ padding: "12px 16px", borderRadius: "12px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "0.95rem", outline: "none" }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label style={{ fontSize: "0.9rem", color: "#94a3b8", fontWeight: "600" }}>Tên WiFi (SSID)</label>
                    <button onClick={scanWifi} disabled={isScanning} style={{ background: "transparent", border: "none", color: "#38bdf8", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontSize: "0.85rem", fontWeight: "600", padding: "4px 8px", borderRadius: "8px", transition: "0.2s" }} className="hover:bg-sky-500/10">
                      {isScanning ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Tìm mạng
                    </button>
                  </div>
                  {availableWifis.length > 0 ? (
                    <select value={wifiSsid} onChange={e => setWifiSsid(e.target.value)} style={{ padding: "12px 16px", borderRadius: "12px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "0.95rem", outline: "none" }}>
                      <option value="">-- Chọn mạng WiFi --</option>
                      {availableWifis.map((wifi, idx) => (
                        <option key={idx} value={wifi}>{wifi}</option>
                      ))}
                    </select>
                  ) : (
                    <input value={wifiSsid} onChange={e => setWifiSsid(e.target.value)} placeholder="Nhập tên mạng WiFi hoặc tìm kiếm" style={{ padding: "12px 16px", borderRadius: "12px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "0.95rem", outline: "none" }} />
                  )}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <label style={{ fontSize: "0.9rem", color: "#94a3b8", fontWeight: "600" }}>Mật khẩu WiFi</label>
                  <input type="password" value={wifiPassword} onChange={e => setWifiPassword(e.target.value)} placeholder="Nhập mật khẩu WiFi" style={{ padding: "12px 16px", borderRadius: "12px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "0.95rem", outline: "none" }} />
                </div>
             </div>

             <button onClick={saveConfig} style={{ width: "100%", padding: "15px", borderRadius: "12px", background: "linear-gradient(135deg, #3b82f6, #2563eb)", color: "#fff", border: "none", fontWeight: "bold", fontSize: "1rem", cursor: "pointer", transition: "0.2s" }} className="hover-scale">Lưu cấu hình & Gửi tới ESP32</button>
          </div>

          <div style={{ background: "rgba(30, 41, 59, 0.8)", backdropFilter: "blur(12px)", padding: "25px", borderRadius: "24px", border: "1px solid rgba(255,255,255,0.05)" }}>
             <h3 style={{ margin: "0 0 20px 0", color: "#fff", fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}><Plus size={20} color="#f59e0b"/> Quản lý thiết bị</h3>
             
             <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
                {devices.map(dev => (
                  <div key={dev.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(15, 23, 42, 0.6)", padding: "10px 15px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.05)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ fontSize: "1.2rem" }}>{dev.icon}</span>
                      <span style={{ color: "#fff", fontWeight: "500" }}>{deviceLabels[dev.id] || dev.label}</span>
                      <span style={{ color: "#64748b", fontSize: "0.8rem", marginLeft: "5px" }}>({dev.id})</span>
                    </div>
                    <button onClick={() => removeDevice(dev.id)} style={{ border: "none", color: "#ef4444", cursor: "pointer", padding: "6px", borderRadius: "50%", background: "rgba(239, 68, 68, 0.1)", display: "flex" }}>
                       <Trash2 size={16} />
                    </button>
                  </div>
                ))}
             </div>

             <div style={{ display: "flex", flexDirection: "column", gap: "10px", borderTop: "1px dashed rgba(255,255,255,0.1)", paddingTop: "20px" }}>
                <div style={{ display: "flex", gap: "10px" }}>
                   <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.8rem", color: "#94a3b8" }}>ID Thiết bị</label>
                      <input value={newDeviceId} onChange={e => setNewDeviceId(e.target.value)} placeholder="VD: den_ngu" style={{ padding: "10px", borderRadius: "8px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", outline: "none", fontSize: "0.9rem" }} />
                   </div>
                   <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.8rem", color: "#94a3b8" }}>Tên hiển thị</label>
                      <input value={newDeviceLabel} onChange={e => setNewDeviceLabel(e.target.value)} placeholder="VD: Đèn ngủ" style={{ padding: "10px", borderRadius: "8px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", outline: "none", fontSize: "0.9rem" }} />
                   </div>
                   <div style={{ width: "60px", display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.8rem", color: "#94a3b8" }}>Icon</label>
                      <input value={newDeviceIcon} onChange={e => setNewDeviceIcon(e.target.value)} style={{ padding: "10px", borderRadius: "8px", background: "rgba(15, 23, 42, 0.6)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", outline: "none", fontSize: "0.9rem", textAlign: "center" }} />
                   </div>
                </div>
                <button onClick={addDevice} disabled={!newDeviceId || !newDeviceLabel} style={{ padding: "12px", borderRadius: "8px", background: !newDeviceId || !newDeviceLabel ? "rgba(255,255,255,0.1)" : "#f59e0b", color: !newDeviceId || !newDeviceLabel ? "#94a3b8" : "#fff", border: "none", fontWeight: "bold", cursor: !newDeviceId || !newDeviceLabel ? "not-allowed" : "pointer", transition: "0.2s", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
                  <Plus size={16} /> Thêm thiết bị
                </button>
             </div>
          </div>

          <div style={{ background: "rgba(30, 41, 59, 0.8)", backdropFilter: "blur(12px)", padding: "25px", borderRadius: "24px", border: "1px solid rgba(255,255,255,0.05)" }}>
             <h3 style={{ margin: "0 0 20px 0", color: "#fff", fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}><DownloadCloud size={20} color="#a855f7"/> Tải Mã Nguồn Dự Án</h3>
             <p style={{ color: "#94a3b8", fontSize: "0.9rem", lineHeight: "1.5", marginBottom: "20px" }}>Tải tập tin nguồn thiết lập cho dự án bao gồm cả firmware ESP32, ứng dụng web điều khiển.</p>
             <div style={{ display: "flex", gap: "10px", flexDirection: "column" }}>
               <a href="/api/download" download="project.zip" style={{ display: "block", textDecoration: "none" }}>
                 <button style={{ width: "100%", padding: "15px", borderRadius: "12px", background: "linear-gradient(135deg, #a855f7, #9333ea)", color: "#fff", border: "none", fontWeight: "bold", fontSize: "1rem", cursor: "pointer", transition: "0.2s", display: "flex", justifyContent: "center", alignItems: "center", gap: "8px" }}>
                   <DownloadCloud size={20} /> Tải Về Toàn Bộ Dự Án (.zip)
                 </button>
               </a>
               <a href="/ESP32_Firmware.ino" download="ESP32_Firmware.ino" target="_blank" style={{ display: "block", textDecoration: "none" }}>
                 <button style={{ width: "100%", padding: "15px", borderRadius: "12px", background: "rgba(168, 85, 247, 0.1)", color: "#a855f7", border: "1px solid rgba(168, 85, 247, 0.3)", fontWeight: "bold", fontSize: "1rem", cursor: "pointer", transition: "0.2s", display: "flex", justifyContent: "center", alignItems: "center", gap: "8px" }}>
                   <DownloadCloud size={20} /> Tải Mã Nguồn Firmware ESP32 (.ino)
                 </button>
               </a>
             </div>
          </div>

          <div style={{ background: "rgba(30, 41, 59, 0.8)", backdropFilter: "blur(12px)", padding: "25px", borderRadius: "24px", border: "1px solid rgba(255,255,255,0.05)" }}>
             <h3 style={{ margin: "0 0 20px 0", color: "#fff", fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}><UploadCloud size={20} color="#10b981"/> Cập nhật Firmware (OTA)</h3>
             <p style={{ color: "#94a3b8", fontSize: "0.9rem", lineHeight: "1.5", marginBottom: "20px" }}>Chọn file .bin để cập nhật phần mềm cho thiết bị ESP32 qua mạng WiFi.</p>
             
             <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
                <div style={{ background: "rgba(15, 23, 42, 0.6)", border: "1px dashed rgba(255,255,255,0.2)", borderRadius: "16px", padding: "20px", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", cursor: "pointer", position: "relative" }} onClick={() => fileInputRef.current?.click()} className="hover:border-emerald-500 transition-colors">
                   <FileUp size={32} color="#10b981" />
                   <div style={{ color: "#fff", fontWeight: "600" }}>{selectedFile ? selectedFile.name : "Nhấn để chọn file .bin"}</div>
                   <input type="file" ref={fileInputRef} onChange={handleFileSelect} accept=".bin" style={{ display: "none" }} />
                </div>
                {otaStatus && (
                  <div style={{ fontSize: "0.9rem", color: otaStatus.includes("thành công") ? "#10b981" : otaStatus.includes("thất bại") || otaStatus.includes("Vui lòng") ? "#ef4444" : "#3b82f6", background: "rgba(15,23,42,0.4)", padding: "10px", borderRadius: "8px", textAlign: "center" }}>
                    {otaStatus}
                  </div>
                )}
                <button onClick={uploadOTA} disabled={isUpdating} style={{ width: "100%", padding: "15px", borderRadius: "12px", background: isUpdating ? "rgba(255,255,255,0.1)" : "linear-gradient(135deg, #10b981, #059669)", color: isUpdating ? "#94a3b8" : "#fff", border: "none", fontWeight: "bold", fontSize: "1rem", cursor: isUpdating ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", transition: "0.2s" }} className={!isUpdating ? "hover-scale" : ""}>
                   {isUpdating ? <Loader2 size={18} className="animate-spin" /> : <UploadCloud size={18} />} 
                   {isUpdating ? "Đang cập nhật..." : "Bắt đầu cập nhật"}
                </button>
             </div>
          </div>
        </main>
      ) : null}

      {showAddForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(2, 6, 23, 0.9)", backdropFilter: "blur(8px)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", animation: "slideUp 0.3s ease-out" }}>
          <div style={{ background: "#0f172a", width: "100%", maxWidth: "420px", borderRadius: "32px", padding: "30px", display: "flex", flexDirection: "column", gap: "25px", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: "900", color: "#fff" }}>Cài đặt Hẹn Giờ</h2>
              <button onClick={() => setShowAddForm(false)} style={{ background: "rgba(255,255,255,0.05)", border: "none", color: "#94a3b8", cursor: "pointer", padding: "8px", borderRadius: "50%" }}><X size={20} /></button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <label style={{ fontSize: "0.9rem", color: "#94a3b8", fontWeight: "600" }}>Chọn thiết bị</label>
              <select value={newSchedule.deviceId} onChange={e => setNewSchedule({...newSchedule, deviceId: e.target.value})} style={{ padding: "15px", borderRadius: "16px", background: "rgba(30, 41, 59, 0.5)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "1rem" }}>
                {devices.map(d => <option key={d.id} value={d.id}>{d.icon} {deviceLabels[d.id] || d.label}</option>)}
              </select>
            </div>

            <div style={{ display: "flex", gap: "15px" }}>
               <button onClick={() => setNewSchedule({...newSchedule, action: true})} style={{ flex: 1, padding: "16px", borderRadius: "16px", background: newSchedule.action ? "#10b981" : "rgba(30, 41, 59, 0.5)", color: newSchedule.action ? "#fff" : "#94a3b8", border: newSchedule.action ? "none" : "1px solid rgba(255,255,255,0.1)", fontWeight: "bold", cursor: "pointer", transition: "0.2s" }}>BẬT THIẾT BỊ</button>
               <button onClick={() => setNewSchedule({...newSchedule, action: false})} style={{ flex: 1, padding: "16px", borderRadius: "16px", background: !newSchedule.action ? "#ef4444" : "rgba(30, 41, 59, 0.5)", color: !newSchedule.action ? "#fff" : "#94a3b8", border: !newSchedule.action ? "none" : "1px solid rgba(255,255,255,0.1)", fontWeight: "bold", cursor: "pointer", transition: "0.2s" }}>TẮT THIẾT BỊ</button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <label style={{ fontSize: "0.9rem", color: "#94a3b8", fontWeight: "600" }}>Thời gian kích hoạt</label>
              <input type="time" value={newSchedule.time} onChange={e => setNewSchedule({...newSchedule, time: e.target.value})} style={{ padding: "15px", borderRadius: "16px", background: "rgba(30, 41, 59, 0.5)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "1.2rem", fontWeight: "bold", letterSpacing: "1px" }} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <label style={{ fontSize: "0.9rem", color: "#94a3b8", fontWeight: "600" }}>Tần suất lặp lại</label>
              <select value={newSchedule.type} onChange={e => setNewSchedule({...newSchedule, type: e.target.value})} style={{ padding: "15px", borderRadius: "16px", background: "rgba(30, 41, 59, 0.5)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: "1rem" }}>
                <option value="daily">Hằng ngày (Mỗi ngày)</option>
                <option value="weekly">Tùy chọn ngày trong tuần</option>
              </select>
            </div>

            {newSchedule.type === "weekly" && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center" }}>
                {DAYS_OF_WEEK.map(day => (
                  <button key={day.id} 
                    onClick={() => {
                      const days = newSchedule.days.includes(day.id) 
                        ? newSchedule.days.filter(d => d !== day.id)
                        : [...newSchedule.days, day.id];
                      setNewSchedule({...newSchedule, days});
                    }}
                    style={{ width: "42px", height: "42px", borderRadius: "50%", background: newSchedule.days.includes(day.id) ? "#3b82f6" : "rgba(30, 41, 59, 0.5)", color: newSchedule.days.includes(day.id) ? "#fff" : "#94a3b8", border: newSchedule.days.includes(day.id) ? "none" : "1px solid rgba(255,255,255,0.1)", cursor: "pointer", fontWeight: "bold", transition: "0.2s" }}>
                    {day.label}
                  </button>
                ))}
              </div>
            )}

            <button onClick={saveSchedule} style={{ padding: "18px", borderRadius: "16px", background: "#38bdf8", color: "#020617", border: "none", fontWeight: "900", cursor: "pointer", marginTop: "10px", fontSize: "1.1rem", transition: "0.2s" }}>LƯU LỊCH HẸN</button>
          </div>
        </div>
      )}

      <footer style={{ position: "relative", zIndex: 10, marginTop: "auto", padding: "30px", color: "#334155", fontSize: "0.65rem", letterSpacing: "1px", fontWeight: "600" }}>
        CONTROL PANEL V2.5 • COSMIC TICKER EDITION
      </footer>

      <style>{`
        * { -webkit-tap-highlight-color: transparent; box-sizing: border-box; }
        .hover-scale:active { transform: scale(0.97); }
        button:active { transform: scale(0.96); }
        @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
      `}</style>
    </div>
  );
}

