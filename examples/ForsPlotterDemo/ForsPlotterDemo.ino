// Prints two signals the way Fors Plotter Serie and the Arduino Serial Plotter read them.
// Send "b" followed by a new line from the app to get 500 packets at once.

unsigned long packet = 0;

void printPacket() {
  float angle = packet * 0.05;
  Serial.print("Sine:");
  Serial.print(sin(angle) * 100);
  Serial.print(",Sensor:");
  Serial.println(analogRead(A0));
  packet++;
}

void setup() {
  Serial.begin(115200);
}

void loop() {
  if (Serial.available() && Serial.read() == 'b') {
    Serial.println("# 500 packets");
    for (int i = 0; i < 500; i++) printPacket();
  }
  printPacket();
  delay(20);
}
