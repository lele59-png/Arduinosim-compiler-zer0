import type { LearningCategory, LearningDifficulty, LearningLesson } from '../types/models';

export const LEARNING_LEVEL_META: Record<
  LearningDifficulty,
  { labelMs: string; labelEn: string; badgeClass: string }
> = {
  BEGINNER: {
    labelMs: 'Beginner (Asas)',
    labelEn: 'Beginner',
    badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35',
  },
  INTERMEDIATE: {
    labelMs: 'Intermediate (Pertengahan)',
    labelEn: 'Intermediate',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
  },
  ADVANCED: {
    labelMs: 'Advanced (Lanjutan)',
    labelEn: 'Advanced',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/35',
  },
};

export const LEARNING_CATEGORY_META: Record<
  LearningCategory,
  { labelMs: string; labelEn: string }
> = {
  CPP_BASICS: { labelMs: 'Asas C/C++', labelEn: 'C/C++ Basics' },
  STRUCTURE_CONTROL: { labelMs: 'Kawalan & Fungsi', labelEn: 'Control & Functions' },
  COMPONENTS_SENSORS: { labelMs: 'Sensor & Komponen', labelEn: 'Sensors & Parts' },
  LIBRARIES_PROTOCOLS: { labelMs: 'Library & Protokol', labelEn: 'Libraries & Buses' },
  IOT_ESP32: { labelMs: 'IoT & ESP32', labelEn: 'IoT & ESP32' },
  PROJECTS: { labelMs: 'Projek Langkah-demi-Langkah', labelEn: 'Step-by-Step Projects' },
};

export const LEARNING_CURRICULUM: LearningLesson[] = [
  // =========================================================================
  // 1. BEGINNER — setup(), loop() & Digital Output Blink
  // =========================================================================
  {
    id: 'beg_setup_loop_blink',
    level: 'BEGINNER',
    category: 'CPP_BASICS',
    order: 1,
    boardId: 'uno',
    titleMs: 'Struktur Asas Arduino: setup(), loop() & Blink LED',
    titleEn: 'Arduino Core Structure: setup(), loop() & LED Blink',
    summaryMs:
      'Fahami dua fungsi wajib dalam setiap lakaran Arduino C++ dan cara menyalakan LED pada pin digital D13 menggunakan pinMode(), digitalWrite(), dan delay().',
    summaryEn:
      'Master the two mandatory functions in every Arduino C++ sketch and drive an LED on digital pin D13 using pinMode(), digitalWrite(), and delay().',
    conceptsMs: [
      'setup() berjalan 1 kali semasa boot',
      'loop() berulang tanpa henti',
      'pinMode(pin, OUTPUT)',
      'digitalWrite(HIGH / LOW)',
    ],
    conceptsEn: [
      'setup() runs once on startup',
      'loop() repeats forever',
      'pinMode(pin, OUTPUT)',
      'digitalWrite(HIGH / LOW)',
    ],
    componentsNeeded: ['Arduino Uno', 'LED Merah', 'Perintang 220Ω'],
    librariesNeeded: [],
    exampleId: 'blink',
    sketchFileName: 'Lesson01_Blink.ino',
    code: `// Pelajaran 1: Asas setup(), loop() dan LED Blink
const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Blink dimulakan!");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED ON");
  delay(500);

  digitalWrite(LED_PIN, LOW);
  Serial.println("LED OFF");
  delay(500);
}`,
    lineExplanations: {
      2: {
        ms: 'Simpan nombor pin 13 ke dalam pemalar tetap "LED_PIN" supaya mudah diubah kemudian.',
        en: 'Store pin 13 in a read-only constant named LED_PIN so pin changes only happen in one place.',
      },
      4: {
        ms: 'void setup() dijalankan SEKALI sahaja sebaik Arduino menerima kuasa atau di-reset.',
        en: 'void setup() executes ONCE on power-up or board reset.',
      },
      5: {
        ms: 'Menetapkan pin 13 sebagai OUTPUT supaya Arduino boleh membekalkan arus 5V kepada LED.',
        en: 'Configures pin 13 as OUTPUT so the MCU can drive 5V current to the LED.',
      },
      10: {
        ms: 'void loop() akan terus berulang dari baris pertama ke baris akhir tanpa henti.',
        en: 'void loop() repeats continuously from top to bottom as long as the board has power.',
      },
      11: {
        ms: 'Menghantar logik HIGH (5V) ke pin 13 — LED menyala.',
        en: 'Drives pin 13 HIGH (5V) — turns the LED on.',
      },
      13: {
        ms: 'Menunggu selama 500 milisaat (0.5 saat) sebelum ke arahan seterusnya.',
        en: 'Pauses execution for 500 milliseconds (0.5 seconds).',
      },
      15: {
        ms: 'Menghantar logik LOW (0V / GND) ke pin 13 — LED padam.',
        en: 'Drives pin 13 LOW (0V) — turns the LED off.',
      },
    },
    wiringSteps: [
      {
        step: 1,
        fromLabel: 'Arduino Pin 13',
        toLabel: 'Perintang 220Ω (Kaki 1)',
        wireColor: '#ef4444',
        noteMs: 'Sambung isyarat digital D13 melalui perintang menghadkan arus LED.',
        noteEn: 'Connect digital signal D13 through a current-limiting 220Ω resistor.',
      },
      {
        step: 2,
        fromLabel: 'Perintang 220Ω (Kaki 2)',
        toLabel: 'Anod LED (+ kaki panjang)',
        wireColor: '#f59e0b',
        noteMs: 'Arus mengalir ke kaki positif (+) LED.',
        noteEn: 'Current flows into the LED positive anode (+).',
      },
      {
        step: 3,
        fromLabel: 'Katod LED (-)',
        toLabel: 'Arduino GND',
        wireColor: '#1e293b',
        noteMs: 'Lengkapkan litar ke Ground (0V).',
        noteEn: 'Complete the circuit back to board Ground (0V).',
      },
    ],
    quiz: [
      {
        id: 'q1_1',
        questionMs: 'Berapa kalikah fungsi setup() dijalankan apabila Arduino dihidupkan?',
        questionEn: 'How many times does setup() run when an Arduino boots up?',
        optionsMs: ['Setiap 1 saat', 'Sekali sahaja', 'Tanpa henti', 'Hanya bila butang ditekan'],
        optionsEn: ['Every 1 second', 'Only once', 'Continuously', 'Only when a button is pressed'],
        correctIndex: 1,
        explanationMs: 'setup() hanya dijalankan sekali selepas kuasa dihidupkan atau butang Reset ditekan.',
        explanationEn: 'setup() executes exactly once after power-on or reset.',
      },
      {
        id: 'q1_2',
        questionMs: 'Apakah fungsi arahan digitalWrite(13, HIGH); ?',
        questionEn: 'What does digitalWrite(13, HIGH); do?',
        optionsMs: [
          'Membaca nilai analog pin 13',
          'Menghentikan program selama 13 ms',
          'Menghantar voltan logik HIGH (5V/3.3V) ke pin 13',
          'Memulakan Serial Monitor',
        ],
        optionsEn: [
          'Reads analog voltage on pin 13',
          'Pauses the sketch for 13 ms',
          'Outputs logic HIGH (5V/3.3V) on pin 13',
          'Starts the Serial Monitor',
        ],
        correctIndex: 2,
        explanationMs: 'digitalWrite(pin, HIGH) menukar output digital pin tersebut kepada tahap voltan aktif.',
        explanationEn: 'digitalWrite(pin, HIGH) drives the configured output pin to logic HIGH.',
      },
    ],
    challenge: {
      promptMs:
        'Tulis kod Arduino lengkap yang menetapkan pin 8 sebagai OUTPUT di dalam setup(), kemudian di dalam loop() menyalakan pin 8 selama 250ms dan mematikannya selama 250ms.',
      promptEn:
        'Write a complete Arduino sketch configuring pin 8 as OUTPUT inside setup(), then turning pin 8 HIGH for 250ms and LOW for 250ms inside loop().',
      starterCode: `const int LAMP_PIN = 8;

void setup() {
  // TODO: Tetapkan LAMP_PIN sebagai OUTPUT
}

void loop() {
  // TODO: Nyalakan pin 8, delay(250), matikan pin 8, delay(250)
}`,
      solutionCode: `const int LAMP_PIN = 8;

void setup() {
  pinMode(LAMP_PIN, OUTPUT);
}

void loop() {
  digitalWrite(LAMP_PIN, HIGH);
  delay(250);
  digitalWrite(LAMP_PIN, LOW);
  delay(250);
}`,
      hintMs: 'Gunakan pinMode(LAMP_PIN, OUTPUT); di dalam setup() dan digitalWrite(LAMP_PIN, HIGH/LOW); di dalam loop().',
      hintEn: 'Use pinMode(LAMP_PIN, OUTPUT); in setup() and digitalWrite(LAMP_PIN, HIGH/LOW); in loop().',
      requiredPatterns: [
        {
          regexSource: 'pinMode\\s*\\(\\s*(?:LAMP_PIN|8)\\s*,\\s*OUTPUT\\s*\\)',
          descriptionMs: 'Sertakan pinMode(LAMP_PIN, OUTPUT) di dalam setup()',
          descriptionEn: 'Include pinMode(LAMP_PIN, OUTPUT) inside setup()',
        },
        {
          regexSource: 'digitalWrite\\s*\\(\\s*(?:LAMP_PIN|8)\\s*,\\s*HIGH\\s*\\)',
          descriptionMs: 'Nyalakan pin 8 dengan digitalWrite(..., HIGH)',
          descriptionEn: 'Set pin 8 HIGH with digitalWrite(..., HIGH)',
        },
        {
          regexSource: 'digitalWrite\\s*\\(\\s*(?:LAMP_PIN|8)\\s*,\\s*LOW\\s*\\)',
          descriptionMs: 'Matikan pin 8 dengan digitalWrite(..., LOW)',
          descriptionEn: 'Set pin 8 LOW with digitalWrite(..., LOW)',
        },
        {
          regexSource: 'delay\\s*\\(\\s*250\\s*\\)',
          descriptionMs: 'Gunakan delay(250) untuk sela masa 250ms',
          descriptionEn: 'Use delay(250) for the 250ms timing interval',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 2. BEGINNER — Variables, Data Types & Serial Monitor
  // =========================================================================
  {
    id: 'beg_variables_serial',
    level: 'BEGINNER',
    category: 'CPP_BASICS',
    order: 2,
    boardId: 'uno',
    titleMs: 'Pembolehubah, Jenis Data C++ & Serial Monitor',
    titleEn: 'Variables, C++ Data Types & Serial Monitor',
    summaryMs:
      'Pelajari cara menyimpan nombor bulat (int), perpuluhan (float), logik (bool) dan teks (String) serta menghantar laporan ke Serial Monitor.',
    summaryEn:
      'Learn how to store integers (int), decimals (float), booleans (bool), and text (String), and stream diagnostics to the Serial Monitor.',
    conceptsMs: ['int, float, bool, String', 'Serial.begin(9600)', 'Serial.print / println', 'Pengiraan aritmetik'],
    conceptsEn: ['int, float, bool, String', 'Serial.begin(9600)', 'Serial.print / println', 'Arithmetic math'],
    componentsNeeded: ['Arduino Uno', 'Sambungan USB Serial'],
    librariesNeeded: [],
    sketchFileName: 'Lesson02_VariablesSerial.ino',
    code: `// Pelajaran 2: Jenis Data & Serial Telemetry
int counter = 0;
float voltage = 5.0;
bool systemReady = true;
String deviceName = "Node_Uno_01";

void setup() {
  Serial.begin(9600);
  Serial.print("Peranti: ");
  Serial.println(deviceName);
}

void loop() {
  counter = counter + 1;
  float sensorVolts = voltage * 0.65;

  Serial.print("Kiraan=");
  Serial.print(counter);
  Serial.print(" | Voltan=");
  Serial.print(sensorVolts);
  Serial.print("V | Sedia=");
  Serial.println(systemReady);
  delay(1000);
}`,
    lineExplanations: {
      2: {
        ms: 'int menyimpan nombor bulat bertanda (-32768 hingga 32767 pada Uno).',
        en: 'int stores whole numbers (-32,768 to 32,767 on AVR Uno).',
      },
      3: {
        ms: 'float menyimpan nilai perpuluhan seperti 5.0V atau 27.35°C.',
        en: 'float stores decimal floating-point values like 5.0V or 27.35°C.',
      },
      4: {
        ms: 'bool menyimpan keadaan benar (true) atau palsu (false) — jimat RAM.',
        en: 'bool holds a single true/false flag.',
      },
      5: {
        ms: 'String menyimpan teks perkataan di dalam tanda petikan berganda.',
        en: 'String stores text wrapped in double quotes.',
      },
      8: {
        ms: 'Membuka komunikasi Serial UART pada 9600 bps (mesti sepadan dengan baud Serial Monitor).',
        en: 'Opens UART Serial at 9600 bps (must match Serial Monitor baud rate).',
      },
      19: {
        ms: 'Serial.print() mencetak tanpa baris baharu; Serial.println() memulakan baris baharu selepas nilai.',
        en: 'Serial.print() stays on the same line; Serial.println() appends a newline.',
      },
    },
    quiz: [
      {
        id: 'q2_1',
        questionMs: 'Jenis data manakah paling sesuai untuk menyimpan bacaan suhu 27.85 °C?',
        questionEn: 'Which data type best stores a decimal temperature like 27.85 °C?',
        optionsMs: ['int', 'bool', 'float', 'void'],
        optionsEn: ['int', 'bool', 'float', 'void'],
        correctIndex: 2,
        explanationMs: 'int membuang titik perpuluhan; float menyimpan angka perpuluhan dengan tepat.',
        explanationEn: 'int truncates decimals; float preserves fractional numbers.',
      },
      {
        id: 'q2_2',
        questionMs: 'Apakah tujuan Serial.begin(9600); di dalam setup()?',
        questionEn: 'Why do we call Serial.begin(9600); inside setup()?',
        optionsMs: [
          'Menetapkan pin 9 sebagai output',
          'Memulakan komunikasi Serial pada kelajuan 9600 baud',
          'Memadam skrin Serial Monitor',
          'Mengulang loop sebanyak 9600 kali',
        ],
        optionsEn: [
          'Sets pin 9 as output',
          'Initializes Serial communication at 9600 baud',
          'Clears Serial Monitor',
          'Loops 9600 times',
        ],
        correctIndex: 1,
        explanationMs: 'Serial.begin(baud) mengkonfigurasi perkakasan UART untuk menghantar data teks.',
        explanationEn: 'Serial.begin(baud) initializes UART hardware for Serial Monitor output.',
      },
    ],
    challenge: {
      promptMs:
        'Isytiharkan pemboleh ubah float bernama "celsius" bernilai 30.5, mulakan Serial pada 9600 baud, dan cetak nilai "celsius" menggunakan Serial.println().',
      promptEn:
        'Declare a float variable named "celsius" initialized to 30.5, start Serial at 9600 baud, and print "celsius" using Serial.println().',
      starterCode: `// TODO: Isytiharkan float celsius = 30.5;

void setup() {
  // TODO: Mulakan Serial pada 9600
}

void loop() {
  // TODO: Cetak celsius dengan Serial.println
  delay(1000);
}`,
      solutionCode: `float celsius = 30.5;

void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.println(celsius);
  delay(1000);
}`,
      hintMs: 'Taip "float celsius = 30.5;" di atas setup(), "Serial.begin(9600);" dalam setup(), dan "Serial.println(celsius);" dalam loop().',
      hintEn: 'Add "float celsius = 30.5;" globally, "Serial.begin(9600);" in setup(), and "Serial.println(celsius);" in loop().',
      requiredPatterns: [
        {
          regexSource: '\\bfloat\\s+celsius\\s*=',
          descriptionMs: 'Isytiharkan pemboleh ubah float celsius',
          descriptionEn: 'Declare float celsius variable',
        },
        {
          regexSource: 'Serial\\s*\\.\\s*begin\\s*\\(\\s*9600\\s*\\)',
          descriptionMs: 'Panggil Serial.begin(9600)',
          descriptionEn: 'Call Serial.begin(9600)',
        },
        {
          regexSource: 'Serial\\s*\\.\\s*println\\s*\\(\\s*celsius\\s*\\)',
          descriptionMs: 'Cetak nilai celsius dengan Serial.println(celsius)',
          descriptionEn: 'Print celsius with Serial.println(celsius)',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 3. BEGINNER — Conditions (if/else) & Button Input
  // =========================================================================
  {
    id: 'beg_conditions_button',
    level: 'BEGINNER',
    category: 'STRUCTURE_CONTROL',
    order: 3,
    boardId: 'uno',
    titleMs: 'Syarat if / else & Input Butang (INPUT_PULLUP)',
    titleEn: 'if / else Conditions & Pushbutton INPUT_PULLUP',
    summaryMs:
      'Gunakan digitalRead() bersama struktur syarat if/else untuk mengesan tekanan butang dan mengawal LED tanpa perintang luar melalui INPUT_PULLUP.',
    summaryEn:
      'Use digitalRead() with if/else branches to detect button presses cleanly using Arduino internal pull-up resistors (INPUT_PULLUP).',
    conceptsMs: ['if / else', 'digitalRead()', 'INPUT_PULLUP (logik songsang LOW)', 'Operator perbandingan =='],
    conceptsEn: ['if / else', 'digitalRead()', 'INPUT_PULLUP active-LOW logic', 'Equality operator =='],
    componentsNeeded: ['Arduino Uno', 'Pushbutton', 'LED Merah'],
    librariesNeeded: [],
    exampleId: 'button_debounce',
    sketchFileName: 'Lesson03_ButtonIfElse.ino',
    code: `// Pelajaran 3: Kawalan Syarat & Butang
const int BTN_PIN = 2;
const int LED_PIN = 13;

void setup() {
  pinMode(BTN_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int btnState = digitalRead(BTN_PIN);

  if (btnState == LOW) {
    digitalWrite(LED_PIN, HIGH);
    Serial.println("Butang DITEKAN -> LED ON");
  } else {
    digitalWrite(LED_PIN, LOW);
  }
  delay(40);
}`,
    lineExplanations: {
      6: {
        ms: 'INPUT_PULLUP mengaktifkan perintang dalaman ke 5V. Pin membaca HIGH bila lepas, dan LOW bila ditekan ke GND.',
        en: 'INPUT_PULLUP enables an internal 5V resistor: pin reads HIGH idle and LOW when pressed to GND.',
      },
      12: {
        ms: 'Membaca keadaan voltan semasa pada pin 2 (HIGH atau LOW).',
        en: 'Reads the live voltage level on pin 2 (HIGH or LOW).',
      },
      14: {
        ms: '== menyemak persamaan. Bila butang ditekan ke GND, btnState == LOW adalah benar.',
        en: '== tests equality. With INPUT_PULLUP, pressed equals LOW.',
      },
      17: {
        ms: 'Blok else dijalankan apabila butang tidak ditekan (btnState == HIGH).',
        en: 'else runs when the button is released (btnState == HIGH).',
      },
    },
    wiringSteps: [
      {
        step: 1,
        fromLabel: 'Pushbutton Kaki A',
        toLabel: 'Arduino Pin 2',
        wireColor: '#0ea5e9',
        noteMs: 'Pin 2 ditetapkan sebagai INPUT_PULLUP di dalam kod.',
        noteEn: 'Pin 2 is configured as INPUT_PULLUP in code.',
      },
      {
        step: 2,
        fromLabel: 'Pushbutton Kaki B',
        toLabel: 'Arduino GND',
        wireColor: '#1e293b',
        noteMs: 'Apabila ditekan, pin 2 bersambung terus ke GND (LOW).',
        noteEn: 'Pressing pulls pin 2 straight to GND (LOW).',
      },
    ],
    quiz: [
      {
        id: 'q3_1',
        questionMs: 'Jika pin butang menggunakan INPUT_PULLUP dan disambung ke GND, apakah nilai digitalRead() ketika butang DITEKAN?',
        questionEn: 'When using INPUT_PULLUP wired to GND, what does digitalRead() return while PRESSED?',
        optionsMs: ['HIGH (1)', 'LOW (0)', '255', '-1'],
        optionsEn: ['HIGH (1)', 'LOW (0)', '255', '-1'],
        correctIndex: 1,
        explanationMs: 'INPUT_PULLUP menarik pin ke 5V semasa rehat, dan ditarik ke 0V (LOW) apabila suis ditutup ke GND.',
        explanationEn: 'INPUT_PULLUP idles HIGH and drops to LOW when shorted to GND.',
      },
    ],
    challenge: {
      promptMs:
        'Lengkapkan syarat if/else supaya jika digitalRead(2) == LOW, nyalakan LED pada pin 13; sebaliknya padamkan pin 13.',
      promptEn:
        'Complete the if/else condition so when digitalRead(2) == LOW, pin 13 turns HIGH; otherwise pin 13 turns LOW.',
      starterCode: `void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() {
  int val = digitalRead(2);
  // TODO: Tulis blok if (val == LOW) ... else ...
}`,
      solutionCode: `void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() {
  int val = digitalRead(2);
  if (val == LOW) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
}`,
      hintMs: 'Gunakan if (val == LOW) { digitalWrite(13, HIGH); } else { digitalWrite(13, LOW); }',
      hintEn: 'Use if (val == LOW) { digitalWrite(13, HIGH); } else { digitalWrite(13, LOW); }',
      requiredPatterns: [
        {
          regexSource: 'if\\s*\\([^)]*==\\s*LOW\\s*\\)',
          descriptionMs: 'Uji syarat == LOW menggunakan penyata if',
          descriptionEn: 'Check == LOW condition inside an if statement',
        },
        {
          regexSource: 'else\\s*\\{',
          descriptionMs: 'Sertakan cabang else untuk mematikan LED',
          descriptionEn: 'Include an else branch to turn the LED off',
        },
        {
          regexSource: 'digitalWrite\\s*\\(\\s*13\\s*,\\s*HIGH\\s*\\)',
          descriptionMs: 'Nyalakan LED pin 13 dalam blok if',
          descriptionEn: 'Set pin 13 HIGH inside the if block',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 4. BEGINNER — Loops (for/while) & PWM Fade
  // =========================================================================
  {
    id: 'beg_loops_pwm_fade',
    level: 'BEGINNER',
    category: 'STRUCTURE_CONTROL',
    order: 4,
    boardId: 'uno',
    titleMs: 'Gelung (for & while) dan Kawalan Kecerahan PWM',
    titleEn: 'for / while Loops & PWM Brightness Dimming',
    summaryMs:
      'Gunakan gelung for untuk menaikkan dan menurunkan kecerahan LED secara licin (0–255) melalui pin PWM (~) dan analogWrite().',
    summaryEn:
      'Use for loops to smoothly ramp LED brightness from 0 to 255 and back using ~PWM pins and analogWrite().',
    conceptsMs: ['Gelung for (init; syarat; langkah)', 'Gelung while', 'PWM analogWrite(0..255)', 'Pin PWM Uno (3,5,6,9,10,11)'],
    conceptsEn: ['for (init; cond; step)', 'while loops', 'analogWrite(0..255) PWM', 'Uno ~PWM pins (3,5,6,9,10,11)'],
    componentsNeeded: ['Arduino Uno', 'LED Biru / Merah', 'Perintang 220Ω'],
    librariesNeeded: [],
    exampleId: 'fade',
    sketchFileName: 'Lesson04_ForLoopPWM.ino',
    code: `// Pelajaran 4: Gelung for & PWM Fade pada Pin 9 (~PWM)
const int PWM_LED = 9;

void setup() {
  pinMode(PWM_LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  // Naikkan kecerahan dari 0 hingga 255
  for (int duty = 0; duty <= 255; duty += 15) {
    analogWrite(PWM_LED, duty);
    Serial.println(duty);
    delay(40);
  }

  // Turunkan kecerahan dari 255 ke 0
  for (int duty = 255; duty >= 0; duty -= 15) {
    analogWrite(PWM_LED, duty);
    delay(40);
  }
}`,
    lineExplanations: {
      2: {
        ms: 'Pin 9 bertanda "~" pada Arduino Uno, bermaksud ia menyokong isyarat PWM perkakasan.',
        en: 'Pin 9 is marked "~" on Arduino Uno, supporting hardware PWM output.',
      },
      11: {
        ms: 'Gelung for bermula dengan duty = 0, berulang selagi duty <= 255, dan menambah 15 setiap pusingan.',
        en: 'for loop starts duty at 0, continues while duty <= 255, and increments by 15 per step.',
      },
      12: {
        ms: 'analogWrite(9, duty) menghantar denyut PWM berkadar 0 (0%) hingga 255 (100%).',
        en: 'analogWrite(9, duty) generates a duty cycle from 0 (0%) to 255 (100%).',
      },
      18: {
        ms: 'Gelung kedua mengira turun daripada 255 ke 0 untuk memalapkan LED.',
        en: 'Second loop decrements duty back down from 255 to 0.',
      },
    },
    quiz: [
      {
        id: 'q4_1',
        questionMs: 'Apakah julat nilai kedua bagi analogWrite(pin, nilai) pada Arduino Uno?',
        questionEn: 'What is the valid duty cycle range for analogWrite(pin, value) on Arduino Uno?',
        optionsMs: ['0 hingga 100', '0 hingga 255', '0 hingga 1023', '0 hingga 4095'],
        optionsEn: ['0 to 100', '0 to 255', '0 to 1023', '0 to 4095'],
        correctIndex: 1,
        explanationMs: 'PWM 8-bit standard Arduino menggunakan nilai 0 (sentiasa LOW) hingga 255 (sentiasa HIGH).',
        explanationEn: 'Standard 8-bit Arduino PWM spans 0 (always off) to 255 (full on).',
      },
    ],
    challenge: {
      promptMs:
        'Tulis gelung for daripada i = 0 hingga i <= 255 (bertambah 5 setiap langkah) yang memanggil analogWrite(9, i) dan delay(20).',
      promptEn:
        'Write a for loop from i = 0 to i <= 255 (step +5) calling analogWrite(9, i) and delay(20).',
      starterCode: `void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  // TODO: Tulis gelung for untuk kecerahan PWM pada pin 9
}`,
      solutionCode: `void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  for (int i = 0; i <= 255; i += 5) {
    analogWrite(9, i);
    delay(20);
  }
}`,
      hintMs: 'Gunakan for (int i = 0; i <= 255; i += 5) { analogWrite(9, i); delay(20); }',
      hintEn: 'Use for (int i = 0; i <= 255; i += 5) { analogWrite(9, i); delay(20); }',
      requiredPatterns: [
        {
          regexSource: 'for\\s*\\([^;]+;[^;]+;[^)]+\\)',
          descriptionMs: 'Sertakan struktur gelung for (init; syarat; langkah)',
          descriptionEn: 'Include a valid for (init; cond; step) loop',
        },
        {
          regexSource: 'analogWrite\\s*\\(\\s*9\\s*,',
          descriptionMs: 'Panggil analogWrite(9, ...) di dalam gelung',
          descriptionEn: 'Call analogWrite(9, ...) inside the loop',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 5. INTERMEDIATE — Custom Functions & Non-Blocking millis()
  // =========================================================================
  {
    id: 'int_functions_millis',
    level: 'INTERMEDIATE',
    category: 'STRUCTURE_CONTROL',
    order: 5,
    boardId: 'uno',
    titleMs: 'Fungsi Rekaan Sendiri (Functions) & Pemasaan Non-Blocking millis()',
    titleEn: 'Custom C++ Functions & Non-Blocking millis() Timing',
    summaryMs:
      'Susun kod menjadi fungsi modular dengan parameter dan nilai pulangan, serta kawal LED bergilir tanpa membekukan program menggunakan millis().',
    summaryEn:
      'Modularize sketches with custom functions (parameters + return values) and build responsive multitasking timers with millis() instead of blocking delay().',
    conceptsMs: ['Fungsi void & return type', 'Parameter fungsi', 'millis() vs delay()', 'Pembolehubah status (bool)'],
    conceptsEn: ['Custom void & return functions', 'Function parameters', 'millis() vs delay()', 'State toggling'],
    componentsNeeded: ['Arduino Uno', '2x LED'],
    librariesNeeded: [],
    sketchFileName: 'Lesson05_FunctionsMillis.ino',
    code: `// Pelajaran 5: Fungsi Modular + Non-Blocking millis()
const int LED_A = 12;
const int LED_B = 13;

unsigned long lastToggleMs = 0;
bool ledState = false;

int hitungSelaMasa(int lajuMode) {
  if (lajuMode == 1) return 200;
  return 600;
}

void tukarLedBerkembar(bool aktif) {
  digitalWrite(LED_A, aktif ? HIGH : LOW);
  digitalWrite(LED_B, aktif ? LOW : HIGH);
}

void setup() {
  pinMode(LED_A, OUTPUT);
  pinMode(LED_B, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  unsigned long sekarang = millis();
  int selang = hitungSelaMasa(1);

  if (sekarang - lastToggleMs >= (unsigned long)selang) {
    lastToggleMs = sekarang;
    ledState = !ledState;
    tukarLedBerkembar(ledState);
    Serial.print("Tukar pada ms=");
    Serial.println(sekarang);
  }
}`,
    lineExplanations: {
      5: {
        ms: 'unsigned long digunakan untuk pemasa millis() kerana nilai millis() membesar sehingga ~49 hari.',
        en: 'unsigned long stores millis() timestamps safely up to ~49.7 days without overflow issues.',
      },
      8: {
        ms: 'Fungsi ini menerima parameter "lajuMode" dan memulangkan (return) integer tempoh milisaat.',
        en: 'Custom function taking parameter "lajuMode" and returning an integer interval.',
      },
      13: {
        ms: 'Fungsi "void" melaksanakan tindakan (menghidupkan/mematikan dua LED berselang-seli) tanpa memulangkan nilai.',
        en: 'A void function performs an action (alternating two LEDs) without returning a value.',
      },
      28: {
        ms: 'Teknik millis() menyemak perbezaan masa tanpa menghentikan loop() — sesuai apabila butang atau sensor perlu dipantau serentak!',
        en: 'Subtraction (now - prev >= interval) creates a non-blocking timer so buttons/sensors remain responsive.',
      },
    },
    quiz: [
      {
        id: 'q5_1',
        questionMs: 'Mengapa jurutera lebih memilih millis() berbanding delay(2000) apabila projek mempunyai butang kecemasan?',
        questionEn: 'Why prefer millis() over delay(2000) when a project also reads an emergency button?',
        optionsMs: [
          'delay() merosakkan pin PWM',
          'delay() membekukan CPU selama 2 saat sehingga tekanan butang terlepas',
          'millis() hanya berfungsi pada ESP32',
          'delay() tidak boleh digunakan dalam loop()',
        ],
        optionsEn: [
          'delay() breaks PWM pins',
          'delay() freezes execution for 2s, missing button presses',
          'millis() only works on ESP32',
          'delay() cannot run in loop()',
        ],
        correctIndex: 1,
        explanationMs: 'Semasa delay(), mikropengawal tidak membaca input; millis() membolehkan loop() terus responsif.',
        explanationEn: 'During delay(), inputs are ignored; millis() keeps loop() spinning smoothly.',
      },
    ],
    challenge: {
      promptMs:
        'Cipta satu fungsi bernama "kelipSekali" yang menerima parameter "int pin" dan menyalakan pin itu 100ms lalu memadamkannya, kemudian panggil "kelipSekali(13);" di dalam loop().',
      promptEn:
        'Create a custom function named "kelipSekali(int pin)" that pulses the pin HIGH for 100ms then LOW, and call "kelipSekali(13);" inside loop().',
      starterCode: `// TODO: Takrifkan fungsi void kelipSekali(int pin)

void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  // TODO: Panggil kelipSekali(13);
  delay(400);
}`,
      solutionCode: `void kelipSekali(int pin) {
  digitalWrite(pin, HIGH);
  delay(100);
  digitalWrite(pin, LOW);
}

void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  kelipSekali(13);
  delay(400);
}`,
      hintMs: 'Tulis "void kelipSekali(int pin) { digitalWrite(pin, HIGH); delay(100); digitalWrite(pin, LOW); }" di atas setup().',
      hintEn: 'Define "void kelipSekali(int pin) { digitalWrite(pin, HIGH); delay(100); digitalWrite(pin, LOW); }" above setup().',
      requiredPatterns: [
        {
          regexSource: 'void\\s+kelipSekali\\s*\\(\\s*int\\s+\\w+\\s*\\)',
          descriptionMs: 'Takrifkan fungsi void kelipSekali(int pin)',
          descriptionEn: 'Define function void kelipSekali(int pin)',
        },
        {
          regexSource: 'kelipSekali\\s*\\(\\s*13\\s*\\)',
          descriptionMs: 'Panggil kelipSekali(13) di dalam loop()',
          descriptionEn: 'Call kelipSekali(13) inside loop()',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 6. INTERMEDIATE — Analog ADC (analogRead) & map()
  // =========================================================================
  {
    id: 'int_analog_adc_map',
    level: 'INTERMEDIATE',
    category: 'COMPONENTS_SENSORS',
    order: 6,
    boardId: 'uno',
    titleMs: 'Bacaan Analog ADC (analogRead) & Pemetaan Skala map()',
    titleEn: 'Analog ADC (analogRead) & Scaling with map()',
    summaryMs:
      'Baca voltan berterusan daripada potentiometer (0–5V → 0–1023) melalui ADC pin A0 dan tukarkan kepada kawalan PWM LED (0–255) dengan fungsi map().',
    summaryEn:
      'Sample continuous analog voltage from a potentiometer (0–5V → 0–1023) on pin A0 and scale it to LED PWM brightness (0–255) via map().',
    conceptsMs: ['analogRead(A0)', 'Resolusi ADC 10-bit (0–1023)', 'map(val, 0, 1023, 0, 255)', 'Serial Plotter'],
    conceptsEn: ['analogRead(A0)', '10-bit ADC (0–1023)', 'map(val, 0, 1023, 0, 255)', 'Serial Plotter'],
    componentsNeeded: ['Arduino Uno', 'Potentiometer 10kΩ', 'LED Hijau'],
    librariesNeeded: [],
    exampleId: 'read_analog',
    sketchFileName: 'Lesson06_PotentiometerADC.ino',
    code: `// Pelajaran 6: ADC Analog A0 + map() ke PWM Pin 9
const int POT_PIN = A0;
const int LED_PWM = 9;

void setup() {
  pinMode(LED_PWM, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int rawAdc = analogRead(POT_PIN);
  int pwmValue = map(rawAdc, 0, 1023, 0, 255);
  float volt = rawAdc * (5.0 / 1023.0);

  analogWrite(LED_PWM, pwmValue);

  Serial.print("ADC=");
  Serial.print(rawAdc);
  Serial.print(" | PWM=");
  Serial.print(pwmValue);
  Serial.print(" | V=");
  Serial.println(volt);
  delay(80);
}`,
    lineExplanations: {
      11: {
        ms: 'analogRead(A0) menukar isyarat analog kepada nombor bulat antara 0 (0V) hingga 1023 (5V).',
        en: 'analogRead(A0) digitizes input voltage into an integer from 0 (0V) to 1023 (5V).',
      },
      12: {
        ms: 'map() menukar skala 0–1023 secara berkadar terus kepada 0–255 untuk analogWrite().',
        en: 'map() linearly scales 0–1023 into 0–255 for PWM output.',
      },
      13: {
        ms: 'Formula penukaran nilai mentah ADC kepada voltan sebenar (Volt).',
        en: 'Converts the raw ADC count back into physical Volts.',
      },
    },
    wiringSteps: [
      {
        step: 1,
        fromLabel: 'Potentiometer Pin Kiri (VCC)',
        toLabel: 'Arduino 5V',
        wireColor: '#ef4444',
        noteMs: 'Membekalkan rujukan voltan tinggi 5V.',
        noteEn: 'Supplies upper 5V reference.',
      },
      {
        step: 2,
        fromLabel: 'Potentiometer Pin Tengah (Wiper)',
        toLabel: 'Arduino A0',
        wireColor: '#0ea5e9',
        noteMs: 'Menghantar voltan berubah 0–5V ke ADC A0.',
        noteEn: 'Feeds variable 0–5V wiper voltage to A0.',
      },
      {
        step: 3,
        fromLabel: 'Potentiometer Pin Kanan (GND)',
        toLabel: 'Arduino GND',
        wireColor: '#1e293b',
        noteMs: 'Rujukan 0V pada hujung bawah potentiometer.',
        noteEn: 'Connects lower leg to 0V GND.',
      },
    ],
    quiz: [
      {
        id: 'q6_1',
        questionMs: 'Jika analogRead(A0) memulangkan 511, berapakah anggaran hasil map(511, 0, 1023, 0, 255)?',
        questionEn: 'If analogRead(A0) returns 511, what does map(511, 0, 1023, 0, 255) produce?',
        optionsMs: ['0', '~127', '255', '511'],
        optionsEn: ['0', '~127', '255', '511'],
        correctIndex: 1,
        explanationMs: '511 ialah separuh daripada 1023, maka hasil pemetaan ialah separuh daripada 255 (~127).',
        explanationEn: '511 is halfway across 0–1023, mapping to ~127 in 0–255.',
      },
    ],
    challenge: {
      promptMs:
        'Baca pin analog A0 menggunakan analogRead(A0), petakan julatnya dari 0–1023 kepada sudut 0–180 menggunakan map(), dan cetak ke Serial.',
      promptEn:
        'Read pin A0 with analogRead(A0), scale 0–1023 to 0–180 degrees with map(), and print the mapped value to Serial.',
      starterCode: `void setup() {
  Serial.begin(9600);
}

void loop() {
  // TODO: int raw = analogRead(A0); int angle = map(...); Serial.println(angle);
  delay(100);
}`,
      solutionCode: `void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);
  int angle = map(raw, 0, 1023, 0, 180);
  Serial.println(angle);
  delay(100);
}`,
      hintMs: 'Gunakan int angle = map(raw, 0, 1023, 0, 180); dan Serial.println(angle);',
      hintEn: 'Write int angle = map(raw, 0, 1023, 0, 180); and Serial.println(angle);',
      requiredPatterns: [
        {
          regexSource: 'analogRead\\s*\\(\\s*A0\\s*\\)',
          descriptionMs: 'Baca voltan analog pada pin A0 dengan analogRead(A0)',
          descriptionEn: 'Sample analog pin A0 using analogRead(A0)',
        },
        {
          regexSource: 'map\\s*\\([^,]+,\\s*0\\s*,\\s*1023\\s*,\\s*0\\s*,\\s*180\\s*\\)',
          descriptionMs: 'Gunakan map(..., 0, 1023, 0, 180) untuk menukar skala sudut',
          descriptionEn: 'Use map(..., 0, 1023, 0, 180) to scale to degrees',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 7. INTERMEDIATE — Ultrasonic HC-SR04 Sensor & Threshold Alarm
  // =========================================================================
  {
    id: 'int_ultrasonic_hcsr04',
    level: 'INTERMEDIATE',
    category: 'COMPONENTS_SENSORS',
    order: 7,
    boardId: 'uno',
    titleMs: 'Sensor Jarak Ultrasonik HC-SR04 & Penggera Halangan',
    titleEn: 'HC-SR04 Ultrasonic Distance Sensor & Obstacle Alert',
    summaryMs:
      'Hantar denyut ultrabunyi 10µs melalui pin TRIG, ukur pantulan gema ECHO dengan pulseIn(), kira jarak (cm), dan aktifkan amaran apabila objek terlalu dekat.',
    summaryEn:
      'Trigger a 10µs ultrasonic burst, measure echo return time with pulseIn(), compute centimeter distance, and trigger an alert below threshold.',
    conceptsMs: ['delayMicroseconds(10)', 'pulseIn(ECHO, HIGH)', 'Formula jarak = masa * 0.034 / 2', 'Ambang amaran if'],
    conceptsEn: ['delayMicroseconds(10)', 'pulseIn(ECHO, HIGH)', 'Distance math = duration * 0.034 / 2', 'Threshold alert'],
    componentsNeeded: ['Arduino Uno', 'Sensor HC-SR04', 'LED Merah'],
    librariesNeeded: [],
    exampleId: 'ultrasonic_distance',
    sketchFileName: 'Lesson07_Ultrasonic.ino',
    code: `// Pelajaran 7: Sensor Jarak Ultrasonik HC-SR04
const int TRIG_PIN = 9;
const int ECHO_PIN = 10;
const int LED_WARN = 13;

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_WARN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  float distanceCm = duration * 0.034 / 2.0;

  Serial.print("Jarak: ");
  Serial.print(distanceCm);
  Serial.println(" cm");

  if (distanceCm > 0 && distanceCm < 25.0) {
    digitalWrite(LED_WARN, HIGH);
  } else {
    digitalWrite(LED_WARN, LOW);
  }
  delay(200);
}`,
    lineExplanations: {
      16: {
        ms: 'Denyut HIGH selama tepat 10 mikrosaat pada pin TRIG mengarahkan HC-SR04 memancar 8 gelombang bunyi 40kHz.',
        en: 'A 10µs HIGH pulse on TRIG commands the HC-SR04 to transmit an 8-cycle 40kHz ultrasonic burst.',
      },
      20: {
        ms: 'pulseIn() mengukur tempoh pin ECHO berada dalam keadaan HIGH (pergi & balik gelombang bunyi) dalam mikrosaat.',
        en: 'pulseIn() times the round-trip echo duration in microseconds.',
      },
      21: {
        ms: 'Kelajuan bunyi = 0.034 cm/µs. Bahagi 2 kerana bunyi bergerak pergi ke objek dan pantul balik.',
        en: 'Speed of sound is 0.034 cm/µs; divide by 2 for one-way distance.',
      },
    },
    wiringSteps: [
      { step: 1, fromLabel: 'HC-SR04 VCC', toLabel: 'Arduino 5V', wireColor: '#ef4444', noteMs: 'Kuasa 5V untuk pemancar ultrasonik.', noteEn: '5V power supply.' },
      { step: 2, fromLabel: 'HC-SR04 TRIG', toLabel: 'Arduino Pin 9', wireColor: '#22c55e', noteMs: 'Pin output denyut pencetus 10µs.', noteEn: '10µs trigger output pin.' },
      { step: 3, fromLabel: 'HC-SR04 ECHO', toLabel: 'Arduino Pin 10', wireColor: '#eab308', noteMs: 'Pin input masa gema.', noteEn: 'Echo pulse input pin.' },
      { step: 4, fromLabel: 'HC-SR04 GND', toLabel: 'Arduino GND', wireColor: '#1e293b', noteMs: 'Ground rujukan.', noteEn: 'Common ground.' },
    ],
    quiz: [
      {
        id: 'q7_1',
        questionMs: 'Mengapakah formula jarak HC-SR04 perlu dibahagikan dengan 2?',
        questionEn: 'Why must the HC-SR04 duration * 0.034 calculation be divided by 2?',
        optionsMs: [
          'Kerana sensor mempunyai 2 pin kuasa',
          'Kerana gelombang bunyi bergerak pergi dan kembali semula (2 kali jarak)',
          'Kerana kelajuan cahaya adalah separuh',
          'Supaya bacaan menjadi unit inci',
        ],
        optionsEn: [
          'Because the sensor has 2 power pins',
          'Because sound travels to the target and back (round trip)',
          'Speed of light is halved',
          'To convert into inches',
        ],
        correctIndex: 1,
        explanationMs: 'Masa yang diukur oleh pulseIn adalah masa pergi + pulang, jadi jarak sehala ialah separuh daripadanya.',
        explanationEn: 'pulseIn measures round-trip travel time, so one-way distance is half.',
      },
    ],
    challenge: {
      promptMs:
        'Lengkapkan pengiraan jarak daripada pemboleh ubah "duration" dan nyalakan pin 13 jika "dist < 20".',
      promptEn:
        'Compute distanceCm from "duration" using pulseIn(10, HIGH) and turn pin 13 HIGH whenever distanceCm < 20.',
      starterCode: `void setup() {
  pinMode(9, OUTPUT);
  pinMode(10, INPUT);
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(9, LOW);
  delayMicroseconds(2);
  digitalWrite(9, HIGH);
  delayMicroseconds(10);
  digitalWrite(9, LOW);

  long duration = pulseIn(10, HIGH);
  // TODO: Kira float dist = duration * 0.034 / 2; dan uji if (dist < 20)
}`,
      solutionCode: `void setup() {
  pinMode(9, OUTPUT);
  pinMode(10, INPUT);
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(9, LOW);
  delayMicroseconds(2);
  digitalWrite(9, HIGH);
  delayMicroseconds(10);
  digitalWrite(9, LOW);

  long duration = pulseIn(10, HIGH);
  float dist = duration * 0.034 / 2;
  if (dist < 20) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
}`,
      hintMs: 'Taip: float dist = duration * 0.034 / 2; diikuti if (dist < 20) { digitalWrite(13, HIGH); }',
      hintEn: 'Compute float dist = duration * 0.034 / 2; then check if (dist < 20) { digitalWrite(13, HIGH); }',
      requiredPatterns: [
        {
          regexSource: 'pulseIn\\s*\\(\\s*10\\s*,\\s*HIGH',
          descriptionMs: 'Kekalkan pulseIn(10, HIGH) untuk membaca masa gema',
          descriptionEn: 'Keep pulseIn(10, HIGH) to read echo timing',
        },
        {
          regexSource: '0\\.034',
          descriptionMs: 'Gunakan pemalar kelajuan bunyi 0.034 dalam formula jarak',
          descriptionEn: 'Use speed of sound constant 0.034 in distance math',
        },
        {
          regexSource: 'if\\s*\\([^)]*<\\s*20',
          descriptionMs: 'Uji syarat jarak < 20 cm dengan if',
          descriptionEn: 'Check distance < 20 condition with if',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 8. INTERMEDIATE — Libraries: Servo.h
  // =========================================================================
  {
    id: 'int_servo_library',
    level: 'INTERMEDIATE',
    category: 'LIBRARIES_PROTOCOLS',
    order: 8,
    boardId: 'uno',
    titleMs: 'Penggunaan Library C++ (#include <Servo.h>) & Motor Servo',
    titleEn: 'Using C++ Libraries (#include <Servo.h>) & Servo Control',
    summaryMs:
      'Fahami bagaimana arahan #include mengimport kelas C++ daripada Library Manager, membina objek Servo, dan menggerakkan sudut 0° hingga 180°.',
    summaryEn:
      'Understand how #include imports C++ classes from libraries, instantiates a Servo object, and commands shaft angles from 0° to 180°.',
    conceptsMs: ['#include <Servo.h>', 'Objek & kaedah (.attach, .write)', 'Sudut 0°–180°', 'Bekalan kuasa servo'],
    conceptsEn: ['#include <Servo.h>', 'Object methods (.attach, .write)', '0°–180° angles', 'Servo power'],
    componentsNeeded: ['Arduino Uno', 'Motor Servo SG90'],
    librariesNeeded: ['Servo'],
    exampleId: 'servo_sweep',
    sketchFileName: 'Lesson08_ServoControl.ino',
    code: `// Pelajaran 8: Library Servo.h & Pengaturcaraan Berorientasikan Objek
#include <Servo.h>

Servo gateServo;
const int SERVO_PIN = 9;

void setup() {
  gateServo.attach(SERVO_PIN);
  Serial.begin(9600);
  gateServo.write(0);
  Serial.println("Servo di sudut 0 darjah");
}

void loop() {
  for (int pos = 0; pos <= 180; pos += 15) {
    gateServo.write(pos);
    Serial.print("Sudut: ");
    Serial.println(pos);
    delay(120);
  }
  delay(400);
  for (int pos = 180; pos >= 0; pos -= 15) {
    gateServo.write(pos);
    delay(120);
  }
}`,
    lineExplanations: {
      2: {
        ms: 'Arahan #include <Servo.h> membawa masuk pustaka rasmi Servo daripada folder Libraries.',
        en: '#include <Servo.h> imports the Servo class definitions from your installed libraries.',
      },
      4: {
        ms: 'Mencipta satu objek bernama "gateServo" daripada kelas Servo.',
        en: 'Instantiates a Servo object named "gateServo".',
      },
      8: {
        ms: 'Mengikat objek gateServo ke pin kawalan isyarat 9.',
        en: 'Attaches the Servo controller to digital pin 9.',
      },
      16: {
        ms: 'Kaedah .write(pos) memutarkan lengan servo ke sudut pos (0°–180°).',
        en: '.write(pos) commands the servo horn to rotate to angle pos (0°–180°).',
      },
    },
    wiringSteps: [
      { step: 1, fromLabel: 'Servo Signal (Oren/Kuning)', toLabel: 'Arduino Pin 9', wireColor: '#f97316', noteMs: 'Wayar isyarat PWM ke pin 9.', noteEn: 'PWM control signal wire to pin 9.' },
      { step: 2, fromLabel: 'Servo VCC (Merah)', toLabel: 'Arduino 5V', wireColor: '#ef4444', noteMs: 'Kuasa 5V (guna bekalan luar jika >1 servo besar).', noteEn: '5V power (use external 5V for multiple servos).' },
      { step: 3, fromLabel: 'Servo GND (Coklat/Hitam)', toLabel: 'Arduino GND', wireColor: '#1e293b', noteMs: 'Ground bersama.', noteEn: 'Common GND.' },
    ],
    quiz: [
      {
        id: 'q8_1',
        questionMs: 'Apakah tujuan arahan gateServo.attach(9); di dalam setup()?',
        questionEn: 'What is the purpose of gateServo.attach(9); inside setup()?',
        optionsMs: [
          'Menetapkan baud rate kepada 9',
          'Menyambungkan objek gateServo ke pin isyarat 9',
          'Memutarkan servo 9 pusingan penuh',
          'Menutup library Servo.h',
        ],
        optionsEn: [
          'Sets baud rate to 9',
          'Binds the gateServo object to signal pin 9',
          'Rotates 9 full turns',
          'Unloads Servo.h',
        ],
        correctIndex: 1,
        explanationMs: '.attach(pin) memberitahu library Servo pin mana yang mengeluarkan denyut kawalan.',
        explanationEn: '.attach(pin) tells the Servo driver which pin outputs control pulses.',
      },
    ],
    challenge: {
      promptMs:
        'Import <Servo.h>, cipta objek Servo bernama "arm", ikat ke pin 6 dalam setup(), dan gerakkan ke sudut 90 darjah dalam loop().',
      promptEn:
        'Include <Servo.h>, create a Servo object named "arm", attach it to pin 6 in setup(), and call arm.write(90) in loop().',
      starterCode: `// TODO: #include <Servo.h> dan cipta Servo arm;

void setup() {
  // TODO: arm.attach(6);
}

void loop() {
  // TODO: arm.write(90);
  delay(500);
}`,
      solutionCode: `#include <Servo.h>

Servo arm;

void setup() {
  arm.attach(6);
}

void loop() {
  arm.write(90);
  delay(500);
}`,
      hintMs: 'Pastikan #include <Servo.h> berada di baris paling atas, diikuti Servo arm;',
      hintEn: 'Place #include <Servo.h> at top, declare Servo arm;, call arm.attach(6); and arm.write(90);',
      requiredPatterns: [
        {
          regexSource: '#\\s*include\\s*<Servo\\.h>',
          descriptionMs: 'Sertakan #include <Servo.h>',
          descriptionEn: 'Include <Servo.h>',
        },
        {
          regexSource: 'Servo\\s+arm\\b',
          descriptionMs: 'Isytiharkan objek Servo arm',
          descriptionEn: 'Declare Servo object named arm',
        },
        {
          regexSource: 'arm\\s*\\.\\s*attach\\s*\\(\\s*6\\s*\\)',
          descriptionMs: 'Ikat objek arm ke pin 6 dengan arm.attach(6)',
          descriptionEn: 'Call arm.attach(6)',
        },
        {
          regexSource: 'arm\\s*\\.\\s*write\\s*\\(\\s*90\\s*\\)',
          descriptionMs: 'Gerakkan servo ke 90 darjah dengan arm.write(90)',
          descriptionEn: 'Call arm.write(90)',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 9. INTERMEDIATE PROJECT — Step-by-Step Weather Station (OLED I2C + DHT11)
  // =========================================================================
  {
    id: 'proj_oled_dht11_weather',
    level: 'INTERMEDIATE',
    category: 'PROJECTS',
    order: 9,
    boardId: 'uno',
    titleMs: 'Projek 1: Stesen Cuaca OLED SSD1306 (I2C) + Sensor DHT11',
    titleEn: 'Project 1: I2C OLED SSD1306 + DHT11 Weather Station',
    summaryMs:
      'Projek langkah demi langkah menggabungkan bas komunikasi I2C (Wire.h), skrin OLED grafik (Adafruit_SSD1306.h) dan sensor digital DHT11 daripada pendawaian hingga kod penuh.',
    summaryEn:
      'Step-by-step project combining the I2C bus (Wire.h), SSD1306 OLED graphics display, and DHT11 temperature/humidity sensor from wiring to working firmware.',
    conceptsMs: ['Bas I2C (SDA A4 / SCL A5)', 'Alamat I2C 0x3C', 'Gabungan berbilang library', 'display.clearDisplay() & display.println()'],
    conceptsEn: ['I2C bus (A4 SDA / A5 SCL)', 'I2C address 0x3C', 'Multi-library integration', 'OLED drawing cycle'],
    componentsNeeded: ['Arduino Uno / Nano', 'OLED SSD1306 128x64 (I2C)', 'Sensor DHT11'],
    librariesNeeded: ['Wire', 'Adafruit SSD1306', 'DHT sensor library'],
    exampleId: 'arduino_nano_oled_dht',
    sketchFileName: 'Project01_WeatherOLED.ino',
    code: `// Projek 1: Stesen Cuaca I2C OLED + DHT11
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

#define DHTPIN 2
#define DHTTYPE DHT11
Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(9600);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("Stesen Cuaca Sedia");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("=== STESEN CUACA ===");
  display.setCursor(0, 14);
  display.print("Suhu: ");
  display.print(t);
  display.println(" C");
  display.setCursor(0, 28);
  display.print("Lembap: ");
  display.print(h);
  display.println(" %");

  Serial.print("Suhu=");
  Serial.print(t);
  Serial.print("C | Lembap=");
  Serial.print(h);
  Serial.println("%");
  delay(1000);
}`,
    lineExplanations: {
      2: {
        ms: 'Wire.h ialah library teras protokol I2C yang berkongsi hanya 2 wayar data: SDA (A4) & SCL (A5).',
        en: 'Wire.h implements the 2-wire I2C protocol (SDA on A4, SCL on A5 on Uno/Nano).',
      },
      8: {
        ms: 'Membina objek OLED bersaiz 128x64 piksel menggunakan bas &Wire tanpa pin reset khas (-1).',
        en: 'Configures a 128x64 SSD1306 OLED object using &Wire I2C.',
      },
      14: {
        ms: 'Memulakan komunikasi OLED pada alamat heksadesimal standard 0x3C.',
        en: 'Initializes the OLED panel at its standard I2C address 0x3C.',
      },
      21: {
        ms: 'Membaca suhu (°C) dan kelembapan (%) daripada sensor DHT11 pada pin 2.',
        en: 'Fetches live Celsius temperature and relative humidity from DHT11.',
      },
    },
    wiringSteps: [
      { step: 1, fromLabel: 'OLED VCC & DHT11 VCC', toLabel: 'Arduino 5V', wireColor: '#ef4444', noteMs: 'Bekalan kuasa 5V untuk kedua-dua modul.', noteEn: '5V rail for both OLED and DHT11.' },
      { step: 2, fromLabel: 'OLED GND & DHT11 GND', toLabel: 'Arduino GND', wireColor: '#1e293b', noteMs: 'Semua Ground mesti disambung bersama.', noteEn: 'Common GND across all parts.' },
      { step: 3, fromLabel: 'OLED SDA', toLabel: 'Arduino A4', wireColor: '#22c55e', noteMs: 'Talian Data I2C (SDA) pada Uno/Nano ialah A4.', noteEn: 'I2C Data line (SDA = A4 on Uno/Nano).' },
      { step: 4, fromLabel: 'OLED SCL', toLabel: 'Arduino A5', wireColor: '#eab308', noteMs: 'Talian Jam I2C (SCL) pada Uno/Nano ialah A5.', noteEn: 'I2C Clock line (SCL = A5 on Uno/Nano).' },
      { step: 5, fromLabel: 'DHT11 DATA', toLabel: 'Arduino Pin 2', wireColor: '#0ea5e9', noteMs: 'Wayar data digital 1-wayar DHT11 ke pin D2.', noteEn: 'DHT11 single-wire digital data pin to D2.' },
    ],
    quiz: [
      {
        id: 'q9_1',
        questionMs: 'Pin manakah pada Arduino Uno/Nano yang berfungsi sebagai bas I2C (SDA dan SCL)?',
        questionEn: 'Which pins act as the hardware I2C bus (SDA and SCL) on Arduino Uno/Nano?',
        optionsMs: ['Pin 0 dan 1', 'Pin A4 (SDA) dan A5 (SCL)', 'Pin 9 dan 10', 'Pin A0 dan A1'],
        optionsEn: ['Pins 0 and 1', 'Pins A4 (SDA) and A5 (SCL)', 'Pins 9 and 10', 'Pins A0 and A1'],
        correctIndex: 1,
        explanationMs: 'Pada mikropengawal ATmega328P (Uno/Nano), SDA berada di A4 dan SCL berada di A5.',
        explanationEn: 'On ATmega328P boards (Uno/Nano), SDA is A4 and SCL is A5.',
      },
    ],
    challenge: {
      promptMs:
        'Lengkapkan bacaan sensor DHT11 pada pin 2 dengan memanggil dht.readTemperature() dan mencetak hasilnya ke Serial Monitor.',
      promptEn:
        'Complete the DHT11 sketch on pin 2 by calling dht.begin() in setup(), reading dht.readTemperature(), and printing it via Serial.println().',
      starterCode: `#include <DHT.h>
DHT dht(2, DHT11);

void setup() {
  Serial.begin(9600);
  // TODO: Mulakan sensor dengan dht.begin();
}

void loop() {
  // TODO: float temp = dht.readTemperature(); Serial.println(temp);
  delay(1000);
}`,
      solutionCode: `#include <DHT.h>
DHT dht(2, DHT11);

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  float temp = dht.readTemperature();
  Serial.println(temp);
  delay(1000);
}`,
      hintMs: 'Panggil dht.begin(); dalam setup() dan float temp = dht.readTemperature(); dalam loop().',
      hintEn: 'Call dht.begin(); inside setup() and float temp = dht.readTemperature(); in loop().',
      requiredPatterns: [
        {
          regexSource: '#\\s*include\\s*<DHT\\.h>',
          descriptionMs: 'Kekalkan #include <DHT.h>',
          descriptionEn: 'Keep #include <DHT.h>',
        },
        {
          regexSource: 'dht\\s*\\.\\s*begin\\s*\\(',
          descriptionMs: 'Mulakan sensor dengan dht.begin()',
          descriptionEn: 'Initialize sensor via dht.begin()',
        },
        {
          regexSource: 'dht\\s*\\.\\s*readTemperature\\s*\\(',
          descriptionMs: 'Baca suhu menggunakan dht.readTemperature()',
          descriptionEn: 'Read temperature with dht.readTemperature()',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 10. ADVANCED — ESP32 Architecture, GPIO, 12-bit ADC & PWM LEDC
  // =========================================================================
  {
    id: 'adv_esp32_gpio_pwm',
    level: 'ADVANCED',
    category: 'IOT_ESP32',
    order: 10,
    boardId: 'esp32',
    titleMs: 'Asas ESP32: GPIO 3.3V, LED Terbina & Kawalan PWM LEDC',
    titleEn: 'ESP32 Fundamentals: 3.3V GPIO, Built-in LED & PWM',
    summaryMs:
      'Kenali perbezaan utama ESP32 berbanding Arduino Uno: logik 3.3V (bukan 5V), baud rate 115200, ADC 12-bit (0–4095), dan saluran PWM beresolusi tinggi.',
    summaryEn:
      'Understand key ESP32 differences from AVR Uno: 3.3V GPIO logic, 115200 UART baud, 12-bit ADC (0–4095), and hardware PWM output.',
    conceptsMs: ['Logik 3.3V ESP32 (jangan beri 5V pada GPIO!)', 'GPIO 2 LED_BUILTIN', 'Baud 115200', 'PWM LED pada GPIO 4'],
    conceptsEn: ['3.3V logic safety', 'GPIO 2 built-in LED', '115200 serial baud', 'GPIO 4 PWM dimming'],
    componentsNeeded: ['ESP32 DevKit V1', 'LED Biru', 'LED Merah'],
    librariesNeeded: [],
    exampleId: 'esp32_devkit_pwm_blink',
    sketchFileName: 'Lesson10_ESP32_PWM.ino',
    code: `// Pelajaran 10: ESP32 GPIO 2 & PWM GPIO 4
const int BUILTIN_PIN = 2;
const int PWM_PIN = 4;
int level = 0;
int stepDir = 15;

void setup() {
  pinMode(BUILTIN_PIN, OUTPUT);
  pinMode(PWM_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println("ESP32 PWM & GPIO Sedia!");
}

void loop() {
  analogWrite(PWM_PIN, level);
  if (level >= 128) {
    digitalWrite(BUILTIN_PIN, HIGH);
  } else {
    digitalWrite(BUILTIN_PIN, LOW);
  }

  Serial.println(level);
  level += stepDir;
  if (level <= 0 || level >= 255) {
    stepDir = -stepDir;
  }
  delay(70);
}`,
    lineExplanations: {
      2: {
        ms: 'Kebanyakan papan ESP32 DevKit menggunakan GPIO 2 sebagai LED biru terbina di atas papan.',
        en: 'Most ESP32 DevKit boards wire the onboard blue LED to GPIO 2.',
      },
      10: {
        ms: 'ESP32 menggunakan kelajuan standard Serial 115200 bps (lebih pantas berbanding 9600 pada Uno).',
        en: 'ESP32 defaults to 115200 baud for bootloader & Serial Monitor logs.',
      },
      24: {
        ms: 'Operator logik || (ATAU) membalikkan arah perubahan kecerahan apabila mencapai had 0 atau 255.',
        en: 'Logical OR (||) reverses ramp direction upon hitting 0 or 255 limits.',
      },
    },
    quiz: [
      {
        id: 'q10_1',
        questionMs: 'Berapakah voltan logik selamat bagi pin GPIO input pada ESP32?',
        questionEn: 'What is the safe GPIO input voltage level for an ESP32?',
        optionsMs: ['12V', '5V terus', '3.3V maksimum', '9V'],
        optionsEn: ['12V', '5V direct', '3.3V maximum', '9V'],
        correctIndex: 2,
        explanationMs: 'ESP32 ialah cip 3.3V; menyambung isyarat 5V terus ke pin GPIO boleh merosakkan cip.',
        explanationEn: 'ESP32 is strictly a 3.3V MCU; 5V signals on GPIOs risk permanent damage.',
      },
    ],
    challenge: {
      promptMs:
        'Tulis lakaran ESP32 yang memulakan Serial pada 115200 baud, menetapkan GPIO 2 sebagai OUTPUT, dan menyalakan GPIO 2 di dalam loop().',
      promptEn:
        'Write an ESP32 sketch opening Serial at 115200 baud, setting GPIO 2 as OUTPUT, and driving GPIO 2 HIGH in loop().',
      starterCode: `void setup() {
  // TODO: Serial.begin(115200); pinMode(2, OUTPUT);
}

void loop() {
  // TODO: digitalWrite(2, HIGH); delay(500);
}`,
      solutionCode: `void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
}

void loop() {
  digitalWrite(2, HIGH);
  delay(500);
  digitalWrite(2, LOW);
  delay(500);
}`,
      hintMs: 'Gunakan Serial.begin(115200); dan pinMode(2, OUTPUT); dalam setup().',
      hintEn: 'Use Serial.begin(115200); and pinMode(2, OUTPUT); in setup().',
      requiredPatterns: [
        {
          regexSource: 'Serial\\s*\\.\\s*begin\\s*\\(\\s*115200\\s*\\)',
          descriptionMs: 'Mulakan Serial pada 115200 baud',
          descriptionEn: 'Initialize Serial at 115200 baud',
        },
        {
          regexSource: 'pinMode\\s*\\(\\s*2\\s*,\\s*OUTPUT\\s*\\)',
          descriptionMs: 'Tetapkan GPIO 2 sebagai OUTPUT',
          descriptionEn: 'Configure GPIO 2 as OUTPUT',
        },
        {
          regexSource: 'digitalWrite\\s*\\(\\s*2\\s*,\\s*HIGH\\s*\\)',
          descriptionMs: 'Nyalakan GPIO 2 dengan digitalWrite(2, HIGH)',
          descriptionEn: 'Set GPIO 2 HIGH',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 11. ADVANCED — ESP32 IoT Wi-Fi, MQTT & BLE
  // =========================================================================
  {
    id: 'adv_esp32_wifi_mqtt_iot',
    level: 'ADVANCED',
    category: 'IOT_ESP32',
    order: 11,
    boardId: 'esp32',
    titleMs: 'ESP32 IoT: Rangkaian Wi-Fi, Protokol MQTT & Bluetooth BLE',
    titleEn: 'ESP32 IoT: Wi-Fi Networking, MQTT Telemetry & Bluetooth',
    summaryMs:
      'Sambungkan ESP32 ke rangkaian Wi-Fi (WiFi.h), hantar bacaan suhu sensor DHT11 secara masa nyata ke broker MQTT (PubSubClient.h) serta Bluetooth Serial — boleh diuji terus dalam Simulator Tanpa Wayar.',
    summaryEn:
      'Connect ESP32 to Wi-Fi (WiFi.h), publish live DHT11 readings to an MQTT broker (PubSubClient.h), and broadcast over Bluetooth — fully testable in the Wireless Simulator.',
    conceptsMs: ['WiFi.begin(ssid, pass)', 'WiFiClient & PubSubClient', 'mqtt.publish("topic", data)', 'BluetoothSerial'],
    conceptsEn: ['WiFi.begin(ssid, pass)', 'WiFiClient & PubSubClient', 'mqtt.publish("topic", data)', 'BluetoothSerial'],
    componentsNeeded: ['ESP32 DevKit V1', 'Sensor DHT11', 'LED Status Biru'],
    librariesNeeded: ['WiFi / ESP32-ESP8266 Networking', 'PubSubClient', 'ESP32 Bluetooth / BLE', 'DHT sensor library'],
    exampleId: 'esp32_wifi_mqtt_sim',
    sketchFileName: 'Lesson11_ESP32_MQTT_IoT.ino',
    code: `// Pelajaran 11: ESP32 IoT Wi-Fi + MQTT + BLE
#include <WiFi.h>
#include <PubSubClient.h>
#include <BluetoothSerial.h>
#include <DHT.h>

DHT dht(4, DHT11);
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
BluetoothSerial SerialBT;

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  dht.begin();

  WiFi.begin("StudioSim_WiFi", "12345678");
  SerialBT.begin("ESP32_IoT_Node");
  mqtt.setServer("broker.virtual.local", 1883);
  mqtt.connect("esp32-node-1");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  digitalWrite(2, HIGH);
  mqtt.publish("iot/node1/temp", t);
  mqtt.publish("iot/node1/hum", h);
  SerialBT.println("BLE Telemetry Sent");

  Serial.print("WiFi IP=");
  Serial.print(WiFi.localIP());
  Serial.print(" | Temp=");
  Serial.println(t);
  delay(500);
  digitalWrite(2, LOW);
  delay(500);
}`,
    lineExplanations: {
      2: { ms: 'Mengimport tindanan Wi-Fi ESP32.', en: 'Imports the ESP32 Wi-Fi networking stack.' },
      3: { ms: 'PubSubClient menyediakan fungsi klien MQTT (setServer, connect, publish, subscribe).', en: 'PubSubClient provides MQTT broker publish/subscribe support.' },
      17: { ms: 'Menyambung ke penghala Wi-Fi menggunakan SSID & kata laluan.', en: 'Connects to the target Wi-Fi SSID and password.' },
      28: {
        ms: 'Menghantar bacaan suhu ke topik MQTT "iot/node1/temp" supaya dashboard atau telefon dapat memantaunya.',
        en: 'Publishes sensor telemetry to MQTT topic "iot/node1/temp".',
      },
    },
    wiringSteps: [
      { step: 1, fromLabel: 'DHT11 VCC', toLabel: 'ESP32 3.3V', wireColor: '#ef4444', noteMs: 'Guna rel kuasa 3.3V untuk keserasian logik ESP32.', noteEn: 'Power DHT11 from 3.3V for safe ESP32 logic.' },
      { step: 2, fromLabel: 'DHT11 DATA', toLabel: 'ESP32 GPIO 4', wireColor: '#0ea5e9', noteMs: 'Sambung data DHT11 ke GPIO 4.', noteEn: 'Connect DHT11 data pin to GPIO 4.' },
      { step: 3, fromLabel: 'LED (+) & DHT11 GND', toLabel: 'GPIO 2 / GND', wireColor: '#3b82f6', noteMs: 'LED penunjuk status pada GPIO 2 ke GND.', noteEn: 'Status LED on GPIO 2 returning to GND.' },
    ],
    quiz: [
      {
        id: 'q11_1',
        questionMs: 'Apakah peranan kaedah mqtt.publish("iot/node1/temp", t); dalam sistem IoT?',
        questionEn: 'What does mqtt.publish("iot/node1/temp", t); accomplish in an IoT system?',
        optionsMs: [
          'Memformat kad SD',
          'Menghantar data bacaan suhu ke topik broker MQTT',
          'Menutup sambungan Wi-Fi',
          'Menukar alamat MAC ESP32',
        ],
        optionsEn: [
          'Formats an SD card',
          'Sends temperature telemetry to an MQTT broker topic',
          'Disconnects Wi-Fi',
          'Changes ESP32 MAC address',
        ],
        correctIndex: 1,
        explanationMs: 'Dalam seni bina MQTT pub/sub, peranti menerbitkan (publish) data ke topik tertentu pada broker.',
        explanationEn: 'In MQTT pub/sub architecture, nodes publish telemetry payloads to named broker topics.',
      },
    ],
    challenge: {
      promptMs:
        'Lengkapkan lakaran IoT ESP32 dengan menyambung WiFi.begin(...) dalam setup() dan menghantar data ke topik "lab/suhu" menggunakan mqtt.publish(...) dalam loop().',
      promptEn:
        'Complete the ESP32 IoT sketch by calling WiFi.begin(...) in setup() and publishing to topic "lab/suhu" with mqtt.publish(...) inside loop().',
      starterCode: `#include <WiFi.h>
#include <PubSubClient.h>

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

void setup() {
  Serial.begin(115200);
  // TODO: Sambung WiFi.begin("LabWiFi", "12345678");
  mqtt.setServer("broker.hivemq.com", 1883);
  mqtt.connect("esp32-pelajar");
}

void loop() {
  // TODO: Hantar data dengan mqtt.publish("lab/suhu", "28.5");
  delay(2000);
}`,
      solutionCode: `#include <WiFi.h>
#include <PubSubClient.h>

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

void setup() {
  Serial.begin(115200);
  WiFi.begin("LabWiFi", "12345678");
  mqtt.setServer("broker.hivemq.com", 1883);
  mqtt.connect("esp32-pelajar");
}

void loop() {
  mqtt.publish("lab/suhu", "28.5");
  delay(2000);
}`,
      hintMs: 'Tambah WiFi.begin("LabWiFi", "12345678"); dan mqtt.publish("lab/suhu", "28.5");',
      hintEn: 'Call WiFi.begin("LabWiFi", "12345678"); and mqtt.publish("lab/suhu", "28.5");',
      requiredPatterns: [
        {
          regexSource: 'WiFi\\s*\\.\\s*begin\\s*\\(',
          descriptionMs: 'Mulakan sambungan Wi-Fi dengan WiFi.begin(...)',
          descriptionEn: 'Call WiFi.begin(...)',
        },
        {
          regexSource: 'mqtt\\s*\\.\\s*publish\\s*\\(\\s*"lab/suhu"',
          descriptionMs: 'Terbitkan mesej ke topik "lab/suhu" dengan mqtt.publish("lab/suhu", ...)',
          descriptionEn: 'Publish to topic "lab/suhu" via mqtt.publish',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 12. ADVANCED PROJECT — RFID RC522 (SPI Bus) Smart Access System
  // =========================================================================
  {
    id: 'proj_rfid_spi_access',
    level: 'ADVANCED',
    category: 'PROJECTS',
    order: 12,
    boardId: 'uno',
    titleMs: 'Projek 2: Sistem Akses Pintar RFID RC522 (Bas SPI 4-Wayar)',
    titleEn: 'Project 2: RFID RC522 Smart Access Control (SPI Bus)',
    summaryMs:
      'Pelajari pendawaian dan pengaturcaraan bas komunikasi SPI berkelajuan tinggi (MOSI, MISO, SCK, SS) dengan modul RFID RC522 untuk mengimbas UID kad dan mengawal LED akses.',
    summaryEn:
      'Master high-speed 4-wire SPI bus wiring (MOSI, MISO, SCK, SS) with the MFRC522 RFID reader to authenticate card UIDs and drive access indicators.',
    conceptsMs: ['Bas SPI (Pin 10–13 Uno)', 'Kuasa 3.3V RC522!', 'MFRC522 PCD_Init()', 'PICC_IsNewCardPresent()'],
    conceptsEn: ['SPI pins (10–13 on Uno)', 'RC522 3.3V supply rule!', 'PCD_Init()', 'Card UID polling'],
    componentsNeeded: ['Arduino Uno', 'Modul RFID RC522', 'LED Hijau'],
    librariesNeeded: ['SPI', 'MFRC522'],
    exampleId: 'rfid_basic',
    sketchFileName: 'Project02_RFID_Access.ino',
    code: `// Projek 2: Sistem Akses RFID RC522 melalui SPI
#include <SPI.h>
#include <MFRC522.h>

#define SS_PIN 10
#define RST_PIN 9
MFRC522 rfid(SS_PIN, RST_PIN);

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  pinMode(7, OUTPUT);
  Serial.println("Sentuh kad RFID pada modul RC522...");
}

void loop() {
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.print("Kad UID Dikesan: ");
    Serial.println(rfid.getUidString());
    digitalWrite(7, HIGH);
    delay(600);
    digitalWrite(7, LOW);
  }
  delay(150);
}`,
    lineExplanations: {
      2: { ms: 'Mengimport pemacu bas SPI perkakasan (Pin 11 MOSI, 12 MISO, 13 SCK pada Uno).', en: 'Includes hardware SPI driver (Uno pins 11 MOSI, 12 MISO, 13 SCK).' },
      3: { ms: 'Mengimport library MFRC522 untuk berkomunikasi dengan cip pembaca RFID 13.56MHz.', en: 'Imports MFRC522 driver for 13.56MHz RFID reader tags.' },
      11: { ms: 'SPI.begin() mengaktifkan isyarat jam dan data SPI pada mikropengawal.', en: 'SPI.begin() initializes the SPI clock and data lines.' },
      18: { ms: 'Menyemak sama ada kad baharu hadir dan berjaya dibaca nombor siri UID-nya.', en: 'Checks whether a new tag is present and reads its serial UID.' },
    },
    wiringSteps: [
      { step: 1, fromLabel: 'RC522 3.3V', toLabel: 'Arduino 3.3V (PENTING!)', wireColor: '#ef4444', noteMs: 'AMARAN: RC522 menggunakan 3.3V — jangan sambung ke 5V!', noteEn: 'WARNING: RC522 runs on 3.3V — never connect VCC to 5V!' },
      { step: 2, fromLabel: 'RC522 SDA (SS)', toLabel: 'Arduino Pin 10', wireColor: '#eab308', noteMs: 'Chip Select (SS) ke pin 10.', noteEn: 'SPI Slave Select (SS) to D10.' },
      { step: 3, fromLabel: 'RC522 SCK', toLabel: 'Arduino Pin 13', wireColor: '#3b82f6', noteMs: 'Talian jam SPI (SCK).', noteEn: 'SPI Clock (SCK) to D13.' },
      { step: 4, fromLabel: 'RC522 MOSI / MISO', toLabel: 'Arduino Pin 11 & 12', wireColor: '#a855f7', noteMs: 'MOSI ke Pin 11, MISO ke Pin 12.', noteEn: 'MOSI to D11 and MISO to D12.' },
      { step: 5, fromLabel: 'RC522 RST & GND', toLabel: 'Pin 9 & GND', wireColor: '#1e293b', noteMs: 'Pin Reset ke D9 dan Ground ke GND.', noteEn: 'RST to D9 and common GND.' },
    ],
    quiz: [
      {
        id: 'q12_1',
        questionMs: 'Pin bekalan kuasa manakah yang wajib disambungkan ke modul RFID RC522?',
        questionEn: 'Which power supply pin MUST be connected to an MFRC522 RFID module?',
        optionsMs: ['3.3V', '5V', '9V VIN', '12V'],
        optionsEn: ['3.3V', '5V', '9V VIN', '12V'],
        correctIndex: 0,
        explanationMs: 'Cip MFRC522 hanya beroperasi pada 3.3V; sambungan 5V boleh merosakkan modul.',
        explanationEn: 'The MFRC522 IC is rated for 3.3V only; 5V power damages the reader.',
      },
    ],
    challenge: {
      promptMs:
        'Lengkapkan persediaan RFID RC522 dengan memanggil SPI.begin() dan rfid.PCD_Init() dalam setup().',
      promptEn:
        'Initialize the MFRC522 reader by calling SPI.begin() and rfid.PCD_Init() inside setup().',
      starterCode: `#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(10, 9);

void setup() {
  Serial.begin(9600);
  // TODO: Mulakan bas SPI dan rfid.PCD_Init();
}

void loop() {
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.println(rfid.getUidString());
  }
  delay(200);
}`,
      solutionCode: `#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(10, 9);

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
}

void loop() {
  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    Serial.println(rfid.getUidString());
  }
  delay(200);
}`,
      hintMs: 'Tambah SPI.begin(); diikuti rfid.PCD_Init(); di dalam fungsi setup().',
      hintEn: 'Call SPI.begin(); followed by rfid.PCD_Init(); inside setup().',
      requiredPatterns: [
        {
          regexSource: 'SPI\\s*\\.\\s*begin\\s*\\(',
          descriptionMs: 'Mulakan bas SPI dengan SPI.begin()',
          descriptionEn: 'Start SPI bus via SPI.begin()',
        },
        {
          regexSource: 'rfid\\s*\\.\\s*PCD_Init\\s*\\(',
          descriptionMs: 'Mulakan pembaca kad dengan rfid.PCD_Init()',
          descriptionEn: 'Initialize reader with rfid.PCD_Init()',
        },
      ],
      mustCompileClean: true,
    },
  },

  // =========================================================================
  // 13. ADVANCED PROJECT — ESP32 ESP-NOW Peer-to-Peer Mesh Telemetry
  // =========================================================================
  {
    id: 'proj_espnow_mesh_node',
    level: 'ADVANCED',
    category: 'PROJECTS',
    order: 13,
    boardId: 'esp32',
    titleMs: 'Projek 3: Rangkaian Peer ESP-NOW Tanpa Router Antara ESP32',
    titleEn: 'Project 3: Router-Free ESP-NOW Multi-Node Wireless Mesh',
    summaryMs:
      'Bina nod telemetri jarak dekat berkelajuan tinggi antara dua atau lebih ESP32 menggunakan protokol ESP-NOW (<esp_now.h>) dengan bacaan sensor DHT11 dan pengesahan LED TX.',
    summaryEn:
      'Build a low-latency ESP-NOW wireless telemetry node between multiple ESP32 boards using <esp_now.h> and DHT11 sensor payloads without needing a Wi-Fi router.',
    conceptsMs: ['Protokol ESP-NOW (<esp_now.h>)', 'WiFi.mode(WIFI_STA)', 'esp_now_init() & esp_now_send()', 'Format paket String'],
    conceptsEn: ['ESP-NOW (<esp_now.h>)', 'WiFi.mode(WIFI_STA)', 'esp_now_init() & esp_now_send()', 'Packet formatting'],
    componentsNeeded: ['ESP32 DevKit V1', 'Sensor DHT11', 'LED Biru'],
    librariesNeeded: ['WiFi / ESP32-ESP8266 Networking', 'ESP-NOW & WebServer', 'DHT sensor library'],
    exampleId: 'esp32_espnow_multi_node',
    sketchFileName: 'Project03_ESPNOW_Node.ino',
    code: `// Projek 3: Rangkaian Nod ESP32 ESP-NOW
#include <WiFi.h>
#include <esp_now.h>
#include <DHT.h>

DHT dht(4, DHT11);
const int LED_TX = 2;
int seq = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_TX, OUTPUT);
  dht.begin();
  WiFi.mode(WIFI_STA);

  if (esp_now_init() == ESP_OK) {
    Serial.println("ESP-NOW Multi-Node Dimulakan!");
  }
}

void loop() {
  seq++;
  float temp = dht.readTemperature();
  String msg = "NODE_A|SEQ=" + String(seq) + "|T=" + String(temp);

  digitalWrite(LED_TX, HIGH);
  esp_now_send(0, msg);
  Serial.print("ESP-NOW TX -> ");
  Serial.println(msg);

  delay(250);
  digitalWrite(LED_TX, LOW);
  delay(750);
}`,
    lineExplanations: {
      3: { ms: 'Mengimport API protokol peer-to-peer ESP-NOW rasmi Espressif.', en: 'Imports Espressif low-latency ESP-NOW peer wireless API.' },
      14: { ms: 'ESP-NOW memerlukan mod Wi-Fi Station (WIFI_STA) diaktifkan terlebih dahulu.', en: 'ESP-NOW requires Wi-Fi radio initialized in WIFI_STA mode.' },
      16: { ms: 'esp_now_init() memulakan lapisan radio ESP-NOW dan memulangkan ESP_OK jika berjaya.', en: 'esp_now_init() initializes the ESP-NOW radio layer and returns ESP_OK.' },
      27: { ms: 'Menghantar bingkai paket ESP-NOW terus ke nod rakan tanpa router Wi-Fi.', en: 'Transmits an ESP-NOW packet directly to peer ESP32 boards.' },
    },
    wiringSteps: [
      { step: 1, fromLabel: 'DHT11 VCC', toLabel: 'ESP32 3.3V', wireColor: '#ef4444', noteMs: 'Kuasa 3.3V untuk DHT11.', noteEn: '3.3V power to DHT11.' },
      { step: 2, fromLabel: 'DHT11 DATA', toLabel: 'ESP32 GPIO 4', wireColor: '#0ea5e9', noteMs: 'Isyarat data sensor ke GPIO 4.', noteEn: 'Sensor data line to GPIO 4.' },
      { step: 3, fromLabel: 'LED TX (+)', toLabel: 'ESP32 GPIO 2', wireColor: '#3b82f6', noteMs: 'LED berkelip setiap kali paket dihantar.', noteEn: 'TX indicator LED on GPIO 2.' },
    ],
    quiz: [
      {
        id: 'q13_1',
        questionMs: 'Apakah kelebihan utama ESP-NOW berbanding MQTT biasa antara dua papan ESP32?',
        questionEn: 'What is the main advantage of ESP-NOW over standard MQTT between two ESP32 boards?',
        optionsMs: [
          'Tidak memerlukan penghala (router) Wi-Fi atau broker internet',
          'Menghantar video 4K melalui Bluetooth',
          'Berfungsi pada Arduino Uno AVR tanpa modul tambahan',
          'Memerlukan kabel Ethernet',
        ],
        optionsEn: [
          'Works directly peer-to-peer without a Wi-Fi router or internet broker',
          'Streams 4K video over Bluetooth',
          'Runs natively on AVR Uno without extra radio hardware',
          'Requires an Ethernet cable',
        ],
        correctIndex: 0,
        explanationMs: 'ESP-NOW berkomunikasi terus antara radio ESP32 dengan latensi sangat rendah tanpa router.',
        explanationEn: 'ESP-NOW communicates directly chip-to-chip at millisecond latency without any router.',
      },
    ],
    challenge: {
      promptMs:
        'Tetapkan WiFi.mode(WIFI_STA), panggil esp_now_init() di dalam setup(), dan hantar mesej menggunakan esp_now_send(0, msg) di dalam loop().',
      promptEn:
        'Configure WiFi.mode(WIFI_STA), initialize esp_now_init() in setup(), and transmit a String msg with esp_now_send(0, msg) in loop().',
      starterCode: `#include <WiFi.h>
#include <esp_now.h>

void setup() {
  Serial.begin(115200);
  // TODO: WiFi.mode(WIFI_STA); dan esp_now_init();
}

void loop() {
  String msg = "PING";
  // TODO: esp_now_send(0, msg);
  delay(1000);
}`,
      solutionCode: `#include <WiFi.h>
#include <esp_now.h>

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  esp_now_init();
}

void loop() {
  String msg = "PING";
  esp_now_send(0, msg);
  delay(1000);
}`,
      hintMs: 'Tambah WiFi.mode(WIFI_STA); dan esp_now_init(); dalam setup(), serta esp_now_send(0, msg); dalam loop().',
      hintEn: 'Call WiFi.mode(WIFI_STA); and esp_now_init(); in setup(), then esp_now_send(0, msg); in loop().',
      requiredPatterns: [
        {
          regexSource: 'WiFi\\s*\\.\\s*mode\\s*\\(\\s*WIFI_STA\\s*\\)',
          descriptionMs: 'Aktifkan mod WiFi.mode(WIFI_STA)',
          descriptionEn: 'Enable WiFi.mode(WIFI_STA)',
        },
        {
          regexSource: 'esp_now_init\\s*\\(',
          descriptionMs: 'Mulakan protokol dengan esp_now_init()',
          descriptionEn: 'Call esp_now_init()',
        },
        {
          regexSource: 'esp_now_send\\s*\\(',
          descriptionMs: 'Hantar paket menggunakan esp_now_send(...)',
          descriptionEn: 'Send packet via esp_now_send(...)',
        },
      ],
      mustCompileClean: true,
    },
  },
];
