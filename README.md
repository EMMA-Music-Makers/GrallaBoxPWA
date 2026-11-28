# Vue 3 + Vite

This template should help get you started developing with Vue 3 in Vite. The template uses Vue 3 `<script setup>` SFCs, check out the [script setup docs](https://v3.vuejs.org/api/sfc-script-setup.html#sfc-script-setup) to learn more.

Learn more about IDE Support for Vue in the [Vue Docs Scaling up Guide](https://vuejs.org/guide/scaling-up/tooling.html#ide-support).

## Configuració de la Gralla

La vista **Configuració gralla** desa els valors al `localStorage` del navegador amb la clau
`grallabox.grallaConfig.v1`. El sketch de referència `Proves/Test_funcional/Test_funcional.ino`
no implementa la recepció dels paràmetres JSON següents; el firmware els hauria d’implementar
abans que es puguin aplicar al dispositiu:

```json
{
  "pressDelta": 30,
  "releaseDelta": 15,
  "maxPressureScale": 20000,
  "softPotMax": 4096,
  "touchRest": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
}
```

`touchRest` és `null` fins que es fa l’autocalibratge; aleshores conté la lectura actual dels
12 canals tàctils.

La vista de diagnòstic manté fins a 180 mostres de les lectures rebudes mentre és oberta. Per
controlar els actuadors, el sketch espera ordres de text UTF-8 pla a la característica BLE
`a3c87500-8ed3-4bdf-8a39-a01bebede295`:

```text
BUZZER:V1
BUZZER:OFF
MOTOR:ON
LEDS:OFF
```

També s’admeten `BUZZER:V2`, `BUZZER:V3`, `BUZZER:ON`, `BUZZER:1`, `BUZZER:0`,
`LEDS:ON`/`LEDS:1`/`LEDS:0` i `MOTOR:OFF`/`MOTOR:1`/`MOTOR:0`. Els estats mostrats dels
actuadors es llegeixen de les trames CSV rebudes. La bateria es calcula amb el llindar USB de
connexió `vSense >= 2.10 V` (tres mostres consecutives) i desconnexió `vSense <= 2.00 V`
(també tres mostres). `Vbat` es limita entre `3.00 V` i `4.25 V`; el percentatge va de
`3.00 V` (0 %) a `4.20 V` (100 %).

## SoundBox (ESP32-S3)

La targeta **SoundBox** de la pantalla principal permet gestionar el dispositiu per BLE:

| Ordre de text | Acció |
| --- | --- |
| `WIFI:OPEN` | Inicia sota demanda l'AP i el servidor web per actualitzar la SD. |
| `WIFI:CLOSE` | Tanca el servidor, apaga la ràdio Wi-Fi i refresca la llista de fitxers. |
| `FILES` | Consulta els SoundFonts `.sf2` de l'arrel de la SD. |
| `FILE:<n>` | Carrega un fitxer pel seu índex d'1 en endavant. |
| `PATCHES` | Consulta els presets del SoundFont actiu. |
| `PATCH:<n>` | Selecciona un preset pel seu índex, començant per 0. |
| `STATUS` | Demana l'estat actual; l'estat també s'envia periòdicament per BLE. |
| `TEST:PLAY` / `TEST:STOP` | Inicia o atura la seqüència de prova integrada al firmware. |

L'AP utilitza el SSID `SoundBox-SD`, la clau inicial `soundboxsd` i l'adreça
`http://192.168.4.1/`. La pàgina permet carregar fitxers `.sf2` a l'arrel i mostrar-ne la
llista. El firmware no ofereix esborrat de fitxers i rebutja substituir el SoundFont actiu;
els patches són presets dins del `.sf2`, no fitxers separats. Es recomana canviar la clau
de l'AP abans d'utilitzar el dispositiu fora d'un entorn de confiança. En substituir un fitxer
inactiu, la SD necessita espai lliure per mantenir el SoundFont existent i la còpia nova durant
la transferència.

Per compilar `Firmware/SoundBox/SoundBox.ino` a l'Arduino IDE, selecciona **ESP32S3 Dev
Module**, habilita **PSRAM: OPI PSRAM** i una partició d'aplicació d'almenys 2 MB. La
configuració **Huge APP** (3 MB, sense OTA) ha compilat correctament amb Arduino-ESP32 3.0.7;
la partició estàndard d'1,2 MB és massa petita. La compilació ha utilitzat aproximadament
1,65 MB de flash i 67 KB de RAM estàtica; el SoundFont i les seves veus també requereixen
PSRAM lliure, a més del buffer de lectura SD de 16 KB en SRAM interna.
