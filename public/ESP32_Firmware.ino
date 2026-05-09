#include <WiFi.h>
#include <WebServer.h>
#include <Update.h>
#include <Firebase_ESP_Client.h>
#include <addons/RTDBHelper.h>
#include <Preferences.h>

Preferences preferences;

// ==========================================
// CẤU HÌNH FIREBASE (Khớp với Web App)
// ==========================================
#define API_KEY "AIzaSyB9Z_LepwRX-ujWvi1fuXf-d7mUPLCid0g"
#define DATABASE_URL "https://esp32-ae6a8-default-rtdb.asia-southeast1.firebasedatabase.app"

FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;
bool signupOK = false;

// ==========================================
// KHỞI TẠO WEB SERVER (Cho Config & OTA)
// ==========================================
WebServer server(80);

// ==========================================
// KHAI BÁO CHÂN GPIO CHO THIẾT BỊ
// ==========================================
const int PIN_LIGHT_1 = 2; // Đèn phòng khách
const int PIN_LIGHT_2 = 4; // Đèn ngủ
const int PIN_FAN = 5;     // Quạt

unsigned long sendDataPrevMillis = 0;
bool isAPMode = false;

// Cho phép CORS để Web App tải được API
void enableCORS() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

void handleOptions() {
  enableCORS();
  server.send(204);
}

// Hàm hỗ trợ quét WiFi từ App
void handleScan() {
  enableCORS();
  int n = WiFi.scanNetworks();
  String json = "[";
  for (int i = 0; i < n; ++i) {
    if (i > 0) json += ",";
    json += "\"" + WiFi.SSID(i) + "\"";
  }
  json += "]";
  server.send(200, "application/json", json);
  WiFi.scanDelete();
}

void handleConfigWifi() {
  enableCORS();
  if (server.hasArg("ssid") && server.hasArg("password")) {
    String newSsid = server.arg("ssid");
    String newPass = server.arg("password");
    
    preferences.begin("wifi_config", false);
    preferences.putString("ssid", newSsid);
    preferences.putString("password", newPass);
    preferences.end();
    
    server.send(200, "text/plain", "OK");
    delay(1000);
    ESP.restart(); // Khởi động lại để kết nối WiFi mới
  } else {
    server.send(400, "text/plain", "Missing ssid or password");
  }
}

void setup() {
  Serial.begin(115200);
  
  pinMode(PIN_LIGHT_1, OUTPUT);
  pinMode(PIN_LIGHT_2, OUTPUT);
  pinMode(PIN_FAN, OUTPUT);

  // Đọc cấu hình WiFi từ bộ nhớ
  preferences.begin("wifi_config", true);
  String savedSsid = preferences.getString("ssid", "");
  String savedPass = preferences.getString("password", "");
  preferences.end();

  if (savedSsid == "") {
    // Nếu chưa có WiFi, phát AP Name "ESP32_SmartHome"
    Serial.println("Chưa có cấu hình WiFi, đang phát AP...");
    WiFi.softAP("ESP32_SmartHome", "12345678");
    Serial.print("AP IP Address: ");
    Serial.println(WiFi.softAPIP());
    isAPMode = true;
  } else {
    // Kết nối WiFi đã lưu
    WiFi.begin(savedSsid.c_str(), savedPass.c_str());
    Serial.print("Đang kết nối WiFi: ");
    Serial.println(savedSsid);
    
    int retries = 0;
    while (WiFi.status() != WL_CONNECTED && retries < 20) {
      Serial.print(".");
      delay(500);
      retries++;
    }
    
    if (WiFi.status() == WL_CONNECTED) {
      Serial.println("\nKết nối thành công!");
      Serial.println("IP Address (Dùng địa chỉ này nhập vào App): " + WiFi.localIP().toString());
    } else {
      Serial.println("\nLỗi kết nối WiFi. Sẽ phát AP để cài lại!");
      WiFi.softAP("ESP32_SmartHome", "12345678");
      isAPMode = true;
    }
  }

  // Thiết lập Firebase (Chỉ khi đã kết nối Internet)
  if (!isAPMode) {
    config.api_key = API_KEY;
    config.database_url = DATABASE_URL;
    
    if (Firebase.signUp(&config, &auth, "", "")) {
      Serial.println("Firebase Auth OK");
      signupOK = true;
    } else {
      Serial.printf("%s\n", config.signer.signupError.message.c_str());
    }
    config.token_status_callback = tokenStatusCallback;
    Firebase.begin(&config, &auth);
    Firebase.reconnectWiFi(true);
  }

  // Thiết lập các route
  server.on("/scan", HTTP_GET, handleScan);
  server.on("/config_wifi", HTTP_POST, handleConfigWifi);
  server.on("/config_wifi", HTTP_OPTIONS, handleOptions);
  server.on("/scan", HTTP_OPTIONS, handleOptions);
  
  server.on("/update", HTTP_POST, []() {
    enableCORS();
    server.sendHeader("Connection", "close");
    server.send(200, "text/plain", (Update.hasError()) ? "FAIL" : "OK");
    ESP.restart();
  }, []() {
    HTTPUpload& upload = server.upload();
    if (upload.status == UPLOAD_FILE_START) {
      Serial.printf("Bắt đầu cập nhật OTA: %s\n", upload.filename.c_str());
      if (!Update.begin(UPDATE_SIZE_UNKNOWN)) { 
        Update.printError(Serial);
      }
    } else if (upload.status == UPLOAD_FILE_WRITE) {
      if (Update.write(upload.buf, upload.currentSize) != upload.currentSize) {
        Update.printError(Serial);
      }
    } else if (upload.status == UPLOAD_FILE_END) {
      if (Update.end(true)) {
        Serial.printf("Cập nhật thành công: %uB\n", upload.totalSize);
      } else {
        Update.printError(Serial);
      }
    }
  });

  server.onNotFound([]() {
    enableCORS();
    server.send(404, "text/plain", "Not found");
  });

  server.begin();
}

void loop() {
  server.handleClient();

  // Đọc từ Firebase mỗi 2 giây nếu không ở chế độ AP
  if (!isAPMode && Firebase.ready() && signupOK && (millis() - sendDataPrevMillis > 2000 || sendDataPrevMillis == 0)) {
    sendDataPrevMillis = millis();
    
    Firebase.RTDB.setBool(&fbdo, "/status/online", true);

    if (Firebase.RTDB.getBool(&fbdo, "/devices/light1")) {
      digitalWrite(PIN_LIGHT_1, fbdo.boolData() ? HIGH : LOW);
    }
    if (Firebase.RTDB.getBool(&fbdo, "/devices/light2")) {
      digitalWrite(PIN_LIGHT_2, fbdo.boolData() ? HIGH : LOW);
    }
    if (Firebase.RTDB.getBool(&fbdo, "/devices/fan")) {
      digitalWrite(PIN_FAN, fbdo.boolData() ? HIGH : LOW);
    }
  }
}
