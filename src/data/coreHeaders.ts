export interface CoreHeaderVirtualFile {
  header: string;
  category: 'Core' | 'Architecture' | 'Communication' | 'Storage' | 'Hardware';
  architectures: string[];
  descriptionMs: string;
  descriptionEn: string;
  content: string;
}

export const CORE_VIRTUAL_HEADERS: CoreHeaderVirtualFile[] = [
  {
    header: 'Arduino.h',
    category: 'Core',
    architectures: ['*'],
    descriptionMs: 'Header teras rasmi Arduino: pinMode, digitalWrite/Read, analogRead/Write, millis, micros, Serial, String & jenis asas.',
    descriptionEn: 'Official Arduino core header: pinMode, digitalWrite/Read, analogRead/Write, millis, micros, Serial, String & core types.',
    content: `#ifndef Arduino_h
#define Arduino_h

#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include "arch.h"

#ifdef __cplusplus
extern "C" {
#endif

#define HIGH 0x1
#define LOW  0x0

#define INPUT 0x0
#define OUTPUT 0x1
#define INPUT_PULLUP 0x2
#define INPUT_PULLDOWN 0x3

#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105

#define LSBFIRST 0
#define MSBFIRST 1
#define CHANGE 1
#define FALLING 2
#define RISING 3

typedef bool boolean;
typedef uint8_t byte;
typedef uint16_t word;

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t val);
int digitalRead(uint8_t pin);
int analogRead(uint8_t pin);
void analogReference(uint8_t mode);
void analogWrite(uint8_t pin, int val);

unsigned long millis(void);
unsigned long micros(void);
void delay(unsigned long ms);
void delayMicroseconds(unsigned int us);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout);
void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder, uint8_t val);
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder);
void attachInterrupt(uint8_t interruptNum, void (*userFunc)(void), int mode);
void detachInterrupt(uint8_t interruptNum);

long map(long x, long in_min, long in_max, long out_min, long out_max);
long random(long max);
long randomSeed(unsigned long seed);
void tone(uint8_t pin, unsigned int frequency, unsigned long duration);
void noTone(uint8_t pin);

void setup(void);
void loop(void);

#ifdef __cplusplus
}
#endif

#endif
`,
  },
  {
    header: 'arch.h',
    category: 'Architecture',
    architectures: ['*'],
    descriptionMs: 'Header pengesanan seni bina silang platform (AVR, ESP32, ESP8266, RP2040, STM32, Renesas RA4M1, Teensy).',
    descriptionEn: 'Cross-architecture board macro & compatibility header (AVR, ESP32, ESP8266, RP2040, STM32, Renesas RA4M1, Teensy).',
    content: `#ifndef ARDUINOSIM_ARCH_H
#define ARDUINOSIM_ARCH_H

#if defined(__AVR__)
  #define ARDUINO_ARCH_NAME "avr"
  #define ARCH_IS_AVR 1
  #define ARCH_HAS_PROGMEM 1
  #define ARCH_ADC_BITS 10
#elif defined(ESP32) || defined(ARDUINO_ARCH_ESP32)
  #define ARDUINO_ARCH_NAME "esp32"
  #define ARCH_IS_ESP32 1
  #define ARCH_HAS_WIFI 1
  #define ARCH_HAS_BLE 1
  #define ARCH_HAS_FREERTOS 1
  #define ARCH_ADC_BITS 12
#elif defined(ESP8266) || defined(ARDUINO_ARCH_ESP8266)
  #define ARDUINO_ARCH_NAME "esp8266"
  #define ARCH_IS_ESP8266 1
  #define ARCH_HAS_WIFI 1
  #define ARCH_ADC_BITS 10
#elif defined(ARDUINO_ARCH_RP2040)
  #define ARDUINO_ARCH_NAME "rp2040"
  #define ARCH_IS_RP2040 1
  #define ARCH_ADC_BITS 12
#elif defined(ARDUINO_ARCH_STM32) || defined(STM32F1)
  #define ARDUINO_ARCH_NAME "stm32"
  #define ARCH_IS_STM32 1
  #define ARCH_ADC_BITS 12
#elif defined(ARDUINO_ARCH_RENESAS_UNO)
  #define ARDUINO_ARCH_NAME "renesas_uno"
  #define ARCH_IS_RENESAS 1
  #define ARCH_ADC_BITS 14
#else
  #define ARDUINO_ARCH_NAME "generic"
  #define ARCH_ADC_BITS 10
#endif

#ifndef PROGMEM
  #define PROGMEM
#endif
#ifndef F
  #define F(s) (s)
#endif
#ifndef IRAM_ATTR
  #define IRAM_ATTR
#endif

#endif
`,
  },
  {
    header: 'Wire.h',
    category: 'Communication',
    architectures: ['*'],
    descriptionMs: 'Header rasmi I2C / TWI TwoWire: begin, beginTransmission, write, endTransmission, requestFrom, available, read.',
    descriptionEn: 'Official I2C / TWI TwoWire header: begin, beginTransmission, write, endTransmission, requestFrom, available, read.',
    content: `#ifndef TwoWire_h
#define TwoWire_h

#include <Arduino.h>

class TwoWire {
  public:
    TwoWire();
    void begin();
    void begin(uint8_t address);
    void begin(int sda, int scl, uint32_t frequency = 100000);
    void setClock(uint32_t clockHz);
    void beginTransmission(uint8_t address);
    uint8_t endTransmission(bool sendStop = true);
    uint8_t requestFrom(uint8_t address, uint8_t quantity, bool sendStop = true);
    size_t write(uint8_t data);
    size_t write(const uint8_t *data, size_t quantity);
    int available(void);
    int read(void);
    int peek(void);
    void flush(void);
};

extern TwoWire Wire;
extern TwoWire Wire1;

#endif
`,
  },
  {
    header: 'SPI.h',
    category: 'Communication',
    architectures: ['*'],
    descriptionMs: 'Header rasmi SPIClass & SPISettings: begin, beginTransaction, transfer, transfer16, endTransaction.',
    descriptionEn: 'Official SPIClass & SPISettings header: begin, beginTransaction, transfer, transfer16, endTransaction.',
    content: `#ifndef _SPI_H_INCLUDED
#define _SPI_H_INCLUDED

#include <Arduino.h>

#define SPI_MODE0 0x00
#define SPI_MODE1 0x04
#define SPI_MODE2 0x08
#define SPI_MODE3 0x0C

class SPISettings {
  public:
    SPISettings(uint32_t clock = 4000000, uint8_t bitOrder = MSBFIRST, uint8_t dataMode = SPI_MODE0);
};

class SPIClass {
  public:
    void begin();
    void begin(int8_t sck, int8_t miso, int8_t mosi, int8_t ss = -1);
    void end();
    void beginTransaction(SPISettings settings);
    uint8_t transfer(uint8_t data);
    uint16_t transfer16(uint16_t data);
    void endTransaction(void);
    void setBitOrder(uint8_t bitOrder);
    void setDataMode(uint8_t dataMode);
    void setClockDivider(uint8_t clockDiv);
};

extern SPIClass SPI;

#endif
`,
  },
  {
    header: 'EEPROM.h',
    category: 'Storage',
    architectures: ['avr', 'esp32', 'esp8266', 'rp2040', 'stm32'],
    descriptionMs: 'Storan EEPROM kekal (read, write, update, get, put, commit, length).',
    descriptionEn: 'Non-volatile EEPROM byte & struct storage (read, write, update, get, put, commit, length).',
    content: `#ifndef EEPROM_h
#define EEPROM_h

#include <Arduino.h>

class EEPROMClass {
  public:
    bool begin(size_t size = 512);
    uint8_t read(int address);
    void write(int address, uint8_t value);
    void update(int address, uint8_t value);
    bool commit(void);
    uint16_t length(void);
};

extern EEPROMClass EEPROM;

#endif
`,
  },
  {
    header: 'Preferences.h',
    category: 'Storage',
    architectures: ['esp32'],
    descriptionMs: 'Storan kunci-nilai NVS ESP32 (begin, putString, getString, putInt, getInt, clear).',
    descriptionEn: 'ESP32 NVS key-value storage (begin, putString, getString, putInt, getInt, clear).',
    content: `#ifndef _PREFERENCES_H_
#define _PREFERENCES_H_

#include <Arduino.h>

class Preferences {
  public:
    bool begin(const char* name, bool readOnly = false);
    void end();
    bool clear();
    size_t putInt(const char* key, int32_t value);
    int32_t getInt(const char* key, int32_t defaultValue = 0);
    size_t putFloat(const char* key, float value);
    float getFloat(const char* key, float defaultValue = 0.0f);
    size_t putString(const char* key, const char* value);
    String getString(const char* key, String defaultValue = String());
};

#endif
`,
  },
  {
    header: 'esp_camera.h',
    category: 'Hardware',
    architectures: ['esp32'],
    descriptionMs: 'Pemacu kamera OV2640/OV5640 ESP32-CAM (memerlukan perkakasan kamera fizikal & PSRAM).',
    descriptionEn: 'ESP32-CAM OV2640/OV5640 DMA camera driver (requires physical camera module & PSRAM).',
    content: `#ifndef _ESP_CAMERA_H_
#define _ESP_CAMERA_H_

#include <stdint.h>
typedef int esp_err_t;
typedef struct { int pin_pwdn; int pin_reset; int pin_xclk; int frame_size; int jpeg_quality; int fb_count; } camera_config_t;
typedef struct { uint8_t *buf; size_t len; size_t width; size_t height; } camera_fb_t;

esp_err_t esp_camera_init(const camera_config_t* config);
camera_fb_t* esp_camera_fb_get(void);
void esp_camera_fb_return(camera_fb_t *fb);

#endif
`,
  },
];

export function findCoreVirtualHeader(headerName: string): CoreHeaderVirtualFile | undefined {
  const clean = headerName.trim().replace(/\\/g, '/').toLowerCase();
  const base = clean.split('/').pop() ?? clean;
  return CORE_VIRTUAL_HEADERS.find(
    (c) => c.header.toLowerCase() === clean || c.header.toLowerCase() === base
  );
}
