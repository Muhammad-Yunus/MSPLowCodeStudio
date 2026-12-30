var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import express from "express";
import http from "node:http";
import path4 from "node:path";
import fs4 from "node:fs";
import { WebSocketServer, WebSocket } from "ws";
import { desc, eq as eq2 } from "drizzle-orm";
import { z } from "zod";

// shared/catalog.ts
var MCU_INFO = {
  partNumber: "MSPM0G3507SRHB",
  boardName: "WeAct Studio MSPM0G3507SRHB",
  core: "Arm Cortex-M0+",
  maxFreqMhz: 80,
  flashBytes: 131072,
  // 128 KB
  sramBytes: 32768,
  // 32 KB
  package: "VQFN-32 (RHB)"
};
var LEFT_X = 30.92;
var RIGHT_X = 69.08;
var ROW_YS = [
  7.83,
  12.61,
  17.5,
  22.28,
  27.17,
  31.96,
  36.74,
  41.63,
  46.41,
  51.2,
  56.09,
  60.87,
  65.76,
  70.54,
  75.43,
  80.22,
  85,
  89.89
];
var WEACT_BOARD_PINS = [
  // Left header (18 physical pads, top to bottom)
  { pinName: "GND_L1", silkLabel: "G", side: "left", index: 0, isGpio: false, functions: ["GND"], imgX: LEFT_X, imgY: ROW_YS[0] },
  { pinName: "GND_L2", silkLabel: "G", side: "left", index: 1, isGpio: false, functions: ["GND"], imgX: LEFT_X, imgY: ROW_YS[1] },
  { pinName: "5V_1", silkLabel: "5V", side: "left", index: 2, isGpio: false, functions: ["5V VBUS"], imgX: LEFT_X, imgY: ROW_YS[2] },
  { pinName: "5V_2", silkLabel: "5V", side: "left", index: 3, isGpio: false, functions: ["5V VBUS"], imgX: LEFT_X, imgY: ROW_YS[3] },
  { pinName: "PA13", silkLabel: "A13", side: "left", index: 4, isGpio: true, functions: ["GPIO", "UART3_RX", "TIMG0_C1", "CANFD0_RX"], imgX: LEFT_X, imgY: ROW_YS[4] },
  { pinName: "PA14", silkLabel: "A14", side: "left", index: 5, isGpio: true, functions: ["GPIO", "UART0_CTS", "TIMG0_C0", "CLKOUT", "ADC0_CH12"], imgX: LEFT_X, imgY: ROW_YS[5] },
  { pinName: "PA15", silkLabel: "A15", side: "left", index: 6, isGpio: true, functions: ["GPIO", "I2C1_SCL", "TIMA1_C0", "DAC0_OUT", "OPA1_IN0+", "ADC1_CH0"], imgX: LEFT_X, imgY: ROW_YS[6] },
  { pinName: "PA16", silkLabel: "A16", side: "left", index: 7, isGpio: true, functions: ["GPIO", "I2C1_SDA", "TIMA1_C1", "OPA1_OUT", "ADC1_CH1"], imgX: LEFT_X, imgY: ROW_YS[7] },
  { pinName: "PA17", silkLabel: "A17", side: "left", index: 8, isGpio: true, functions: ["GPIO", "UART1_TX", "TIMA0_C3", "SPI1_SCLK", "ADC1_CH2"], imgX: LEFT_X, imgY: ROW_YS[8] },
  { pinName: "PA18", silkLabel: "A18", side: "left", index: 9, isGpio: true, functions: ["GPIO", "BSL_INVOKE", "UART1_RX", "SPI1_PICO", "TIMA1_C0", "ADC1_CH3"], imgX: LEFT_X, imgY: ROW_YS[9] },
  { pinName: "PA21", silkLabel: "A21", side: "left", index: 10, isGpio: true, functions: ["GPIO", "UART2_TX", "TIMG7_C0", "SPI1_POCI", "ADC1_CH7"], imgX: LEFT_X, imgY: ROW_YS[10] },
  { pinName: "PA22", silkLabel: "A22", side: "left", index: 11, isGpio: true, functions: ["GPIO", "UART2_RX", "TIMG7_C1", "OPA0_OUT", "ADC0_CH7"], imgX: LEFT_X, imgY: ROW_YS[11] },
  { pinName: "PA23", silkLabel: "A23", side: "left", index: 12, isGpio: true, functions: ["GPIO", "VREF+", "TIMG0_C0", "COMP0_IN0+", "ADC0_CH5"], imgX: LEFT_X, imgY: ROW_YS[12] },
  { pinName: "PA24", silkLabel: "A24", side: "left", index: 13, isGpio: true, functions: ["GPIO", "OPA0_IN0+", "TIMG6_C0", "ADC0_CH3"], imgX: LEFT_X, imgY: ROW_YS[13] },
  { pinName: "PA25", silkLabel: "A25", side: "left", index: 14, isGpio: true, functions: ["GPIO", "ADC0_CH2", "OPA0_IN0-", "TIMG0_C1", "COMP0_IN1-"], imgX: LEFT_X, imgY: ROW_YS[14] },
  { pinName: "PA26", silkLabel: "A26", side: "left", index: 15, isGpio: true, functions: ["GPIO", "ADC0_CH1", "TIMG6_C1", "CANFD0_TX", "UART3_TX"], imgX: LEFT_X, imgY: ROW_YS[15] },
  { pinName: "PA27", silkLabel: "A27", side: "left", index: 16, isGpio: true, functions: ["GPIO", "ADC0_CH0", "TIMG7_C0", "CANFD0_RX", "UART3_RX"], imgX: LEFT_X, imgY: ROW_YS[16] },
  { pinName: "GND_L3", silkLabel: "G", side: "left", index: 17, isGpio: false, functions: ["GND"], imgX: LEFT_X, imgY: ROW_YS[17] },
  // Right header (18 physical pads, top to bottom)
  { pinName: "GND_R1", silkLabel: "G", side: "right", index: 0, isGpio: false, functions: ["GND"], imgX: RIGHT_X, imgY: ROW_YS[0] },
  { pinName: "GND_R2", silkLabel: "G", side: "right", index: 1, isGpio: false, functions: ["GND"], imgX: RIGHT_X, imgY: ROW_YS[1] },
  { pinName: "3V3_1", silkLabel: "3V3", side: "right", index: 2, isGpio: false, functions: ["3.3V OUT"], imgX: RIGHT_X, imgY: ROW_YS[2] },
  { pinName: "3V3_2", silkLabel: "3V3", side: "right", index: 3, isGpio: false, functions: ["3.3V OUT"], imgX: RIGHT_X, imgY: ROW_YS[3] },
  { pinName: "PA12", silkLabel: "A12", side: "right", index: 4, isGpio: true, functions: ["GPIO", "TIMA0_C0", "TIMG0_C0", "SPI0_SCLK", "UART3_TX", "CANFD0_TX"], imgX: RIGHT_X, imgY: ROW_YS[4] },
  { pinName: "PA11", silkLabel: "A11", side: "right", index: 5, isGpio: true, functions: ["GPIO", "UART0_RX", "I2C0_SCL", "SPI0_SCLK", "TIMA0_C2"], imgX: RIGHT_X, imgY: ROW_YS[5] },
  { pinName: "PA10", silkLabel: "A10", side: "right", index: 6, isGpio: true, functions: ["GPIO", "UART0_TX", "I2C0_SDA", "SPI0_POCI", "TIMG0_C1", "TIMA1_C1"], imgX: RIGHT_X, imgY: ROW_YS[6] },
  { pinName: "PA9", silkLabel: "A9", side: "right", index: 7, isGpio: true, functions: ["GPIO", "UART1_RX", "SPI0_PICO", "TIMA0_C1", "I2C0_SDA"], imgX: RIGHT_X, imgY: ROW_YS[7] },
  { pinName: "PA8", silkLabel: "A8", side: "right", index: 8, isGpio: true, functions: ["GPIO", "UART1_TX", "SPI0_CS0", "TIMA0_C0", "I2C0_SCL"], imgX: RIGHT_X, imgY: ROW_YS[8] },
  { pinName: "PA7", silkLabel: "A7", side: "right", index: 9, isGpio: true, functions: ["GPIO", "TIMG8_C1", "COMP0_OUT", "SPI0_CS1", "CLKOUT"], imgX: RIGHT_X, imgY: ROW_YS[9] },
  { pinName: "PA6", silkLabel: "A6", side: "right", index: 10, isGpio: true, functions: ["GPIO", "TIMG8_C0", "SPI0_SCLK", "HFXT_OUT"], imgX: RIGHT_X, imgY: ROW_YS[10] },
  { pinName: "PA5", silkLabel: "A5", side: "right", index: 11, isGpio: true, functions: ["GPIO", "SPI0_PICO", "TIMG6_C1", "HFXT_IN"], imgX: RIGHT_X, imgY: ROW_YS[11] },
  { pinName: "PA4", silkLabel: "A4", side: "right", index: 12, isGpio: true, functions: ["GPIO", "SPI0_POCI", "TIMG6_C0", "TIMA0_C3N"], imgX: RIGHT_X, imgY: ROW_YS[12] },
  { pinName: "PA3", silkLabel: "A3", side: "right", index: 13, isGpio: true, functions: ["GPIO", "TIMA0_C2N", "LFXT_IN"], imgX: RIGHT_X, imgY: ROW_YS[13] },
  { pinName: "NRST", silkLabel: "NR", side: "right", index: 14, isGpio: false, functions: ["NRST"], imgX: RIGHT_X, imgY: ROW_YS[14] },
  { pinName: "PA1", silkLabel: "A1", side: "right", index: 15, isGpio: true, functions: ["GPIO", "I2C0_SCL", "TIMA0_C0N", "UART0_RX"], imgX: RIGHT_X, imgY: ROW_YS[15] },
  { pinName: "PA0", silkLabel: "A0", side: "right", index: 16, isGpio: true, functions: ["GPIO", "I2C0_SDA", "TIMA0_C0", "UART0_TX"], imgX: RIGHT_X, imgY: ROW_YS[16] },
  { pinName: "GND_R3", silkLabel: "G", side: "right", index: 17, isGpio: false, functions: ["GND"], imgX: RIGHT_X, imgY: ROW_YS[17] },
  // Bottom 4-pin SWD header (left to right)
  { pinName: "SWD_3V3", silkLabel: "3V3", side: "swd", index: 0, isGpio: false, functions: ["3.3V SWD"], imgX: 40.45, imgY: 75.8 },
  { pinName: "PA19", silkLabel: "DIO", side: "swd", index: 1, isGpio: true, functions: ["SWDIO", "GPIO", "OPA1_IN0-"], imgX: 46.82, imgY: 75.8 },
  { pinName: "PA20", silkLabel: "CLK", side: "swd", index: 2, isGpio: true, functions: ["SWCLK", "GPIO"], imgX: 53.04, imgY: 75.8 },
  { pinName: "SWD_GND", silkLabel: "G", side: "swd", index: 3, isGpio: false, functions: ["GND"], imgX: 59.26, imgY: 75.8 }
];
var GPIO_PIN_OPTIONS = WEACT_BOARD_PINS.filter((p) => p.isGpio).map((p) => ({
  value: p.pinName,
  label: `${p.pinName} (${p.functions.slice(0, 3).join(", ")})`
}));
var COMPONENT_CATALOG = [
  // ---------------- Pins & Ports ----------------
  {
    type: "pin_analog_in",
    name: "Analog Input Pin",
    shortName: "Analog In",
    category: "pins",
    description: "High-impedance analog GPIO pad mapped to ADC0/ADC1, OPA, or COMP channels.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_analog",
    ports: [{ id: "out", label: "sig", direction: "out", domain: "analog", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA24", signal: "OPA0_IN0+", comment: "Sensor Input" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_ANALOG"
  },
  {
    type: "pin_digital_in",
    name: "Digital Input Pin",
    shortName: "Digital In",
    category: "pins",
    description: "Digital input pad with optional pull-up/pull-down resistor and edge interrupt.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_in",
    ports: [{ id: "out", label: "in", direction: "out", domain: "digital", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA18", signal: "GPIO_IN", pull: "PULL_UP", interrupt: "NONE", comment: "User Button" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      {
        key: "pull",
        label: "Resistor",
        type: "select",
        options: [
          { value: "NONE", label: "None (High-Z)" },
          { value: "PULL_UP", label: "Pull-Up" },
          { value: "PULL_DOWN", label: "Pull-Down" }
        ]
      },
      {
        key: "interrupt",
        label: "Edge Interrupt",
        type: "select",
        options: [
          { value: "NONE", label: "Disabled" },
          { value: "RISE", label: "Rising Edge" },
          { value: "FALL", label: "Falling Edge" },
          { value: "RISE_FALL", label: "Both Edges" }
        ]
      },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_IN"
  },
  {
    type: "pin_digital_out",
    name: "Digital Output Pin",
    shortName: "Digital Out",
    category: "pins",
    description: "Push-pull digital output pad for LEDs, relays, and logic control.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_out",
    ports: [{ id: "in", label: "out", direction: "in", domain: "digital", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA0", signal: "GPIO_OUT", initialState: "LOW", driveStrength: "LOW", comment: "Status LED" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      {
        key: "initialState",
        label: "Initial State",
        type: "select",
        options: [
          { value: "LOW", label: "Low (0V)" },
          { value: "HIGH", label: "High (3.3V)" }
        ]
      },
      {
        key: "driveStrength",
        label: "Drive Strength",
        type: "select",
        options: [
          { value: "LOW", label: "Standard" },
          { value: "HIGH", label: "High Drive" }
        ]
      },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_OUT"
  },
  {
    type: "pin_pwm_out",
    name: "PWM Output Pin",
    shortName: "PWM Out",
    category: "pins",
    description: "Timer-driven PWM output pad mapped to TIMA/TIMG capture/compare channels.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_pwm",
    ports: [{ id: "in", label: "pwm", direction: "in", domain: "digital", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA12", signal: "TIMA0_C0", comment: "LED Red" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_PWM"
  },
  {
    type: "pin_uart",
    name: "UART Pin (TX/RX)",
    shortName: "UART Pin",
    category: "pins",
    description: "Hardware UART TX/RX signal pad routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "sig", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA10", signal: "UART0_TX", comment: "Serial Debug" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_UART"
  },
  {
    type: "pin_i2c",
    name: "I2C Pin (SCL/SDA)",
    shortName: "I2C Pin",
    category: "pins",
    description: "Open-drain I2C SCL or SDA signal pad routed via IOMUX (requires pull-up).",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "bus", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA11", signal: "I2C0_SCL", comment: "I2C0 SCL" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_I2C"
  },
  {
    type: "pin_spi",
    name: "SPI Pin (SCLK/PICO/POCI/CS)",
    shortName: "SPI Pin",
    category: "pins",
    description: "High-speed SPI signal pad routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "bus", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA8", signal: "SPI0_CS0", comment: "SPI0 CS0" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_SPI"
  },
  {
    type: "pin_uart_rx",
    name: "UART RX Pin",
    shortName: "UART RX",
    category: "pins",
    description: "Hardware UART RX input pad routed via IOMUX to a UART peripheral rx port.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "out", label: "rx", direction: "out", domain: "comm", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA11", signal: "UART0_RX", comment: "Serial RX" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_UART"
  },
  {
    type: "pin_mcan_tx",
    name: "CAN-FD TX Pin",
    shortName: "CAN TX",
    category: "pins",
    description: "CANFD0 transmit output pad (PA12 or PA26) routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "tx", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA26", signal: "CANFD0_TX", comment: "CAN TX" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_MCAN"
  },
  {
    type: "pin_mcan_rx",
    name: "CAN-FD RX Pin",
    shortName: "CAN RX",
    category: "pins",
    description: "CANFD0 receive input pad (PA13 or PA27) routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "out", label: "rx", direction: "out", domain: "comm", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA27", signal: "CANFD0_RX", comment: "CAN RX" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_MCAN"
  },
  // ---------------- Analog ----------------
  {
    type: "adc12",
    name: "ADC12 (12-bit SAR)",
    shortName: "ADC12",
    category: "analog",
    description: "12-bit, up to 4 MSPS Successive Approximation ADC with hardware averaging.",
    width: 144,
    height: 128,
    theme: "yellow",
    symbol: "adc",
    ports: [
      { id: "v_in_pos", label: "v_in+", direction: "in", domain: "analog", side: "left", yOffset: 48 },
      { id: "v_in_neg", label: "v_in-", direction: "in", domain: "analog", side: "left", yOffset: 80 },
      { id: "vref", label: "vref", direction: "in", domain: "power", side: "left", yOffset: 112 },
      { id: "data", label: "data", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "eoc", label: "eoc", direction: "out", domain: "isr", side: "right", yOffset: 80 },
      { id: "soc", label: "soc", direction: "in", domain: "clock", side: "right", yOffset: 112 }
    ],
    defaultParams: {
      instance: "ADC0",
      channel: 2,
      resolution: "12-bit",
      vrefSource: "VREF_INTERNAL",
      sampleTimeNs: 500,
      averaging: "1",
      enableIrq: true
    },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "ADC0", label: "ADC0" }, { value: "ADC1", label: "ADC1" }] },
      { key: "channel", label: "Channel (0-12)", type: "number", min: 0, max: 12 },
      { key: "resolution", label: "Resolution", type: "select", options: [{ value: "12-bit", label: "12-bit" }, { value: "10-bit", label: "10-bit" }, { value: "8-bit", label: "8-bit" }] },
      { key: "vrefSource", label: "Reference Source", type: "select", options: [{ value: "VREF_INTERNAL", label: "Internal VREF" }, { value: "VDDA", label: "VDDA (3.3V)" }, { value: "VREF_EXT", label: "External Pin (PA23)" }] },
      { key: "sampleTimeNs", label: "Sample Time", type: "number", unit: "ns", min: 62, max: 1e4 },
      { key: "averaging", label: "HW Averaging", type: "select", options: [{ value: "1", label: "1x (Off)" }, { value: "4", label: "4x" }, { value: "16", label: "16x" }, { value: "64", label: "64x" }] },
      { key: "enableIrq", label: "Enable MEM0 IRQ", type: "boolean" }
    ],
    peripheralPrefix: "ADC"
  },
  {
    type: "opa",
    name: "Internal OPA/PGA",
    shortName: "OPA",
    category: "analog",
    description: "Zero-drift operational amplifier / programmable gain amplifier (1x to 32x).",
    width: 144,
    height: 112,
    theme: "yellow",
    symbol: "opa",
    ports: [
      { id: "in_pos", label: "+", direction: "in", domain: "analog", side: "left", yOffset: 48 },
      { id: "in_neg", label: "-", direction: "in", domain: "analog", side: "left", yOffset: 80 },
      { id: "out", label: "out", direction: "out", domain: "analog", side: "right", yOffset: 64 }
    ],
    defaultParams: { instance: "OPA0", mode: "PGA", gain: "4", railToRail: true, gbwp: "HIGH" },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "OPA0", label: "OPA0" }, { value: "OPA1", label: "OPA1" }] },
      { key: "mode", label: "Topology", type: "select", options: [{ value: "PGA", label: "Non-Inverting PGA" }, { value: "BUFFER", label: "Unity Buffer" }, { value: "GENERAL", label: "General Purpose" }] },
      { key: "gain", label: "PGA Gain", type: "select", options: [{ value: "1", label: "1x" }, { value: "2", label: "2x" }, { value: "4", label: "4x" }, { value: "8", label: "8x" }, { value: "16", label: "16x" }, { value: "32", label: "32x" }] },
      { key: "railToRail", label: "Rail-to-Rail Input", type: "boolean" },
      { key: "gbwp", label: "Bandwidth (GBW)", type: "select", options: [{ value: "HIGH", label: "High (6 MHz)" }, { value: "LOW", label: "Low Power (1 MHz)" }] }
    ],
    peripheralPrefix: "OPA"
  },
  {
    type: "dac12",
    name: "DAC12",
    shortName: "DAC12",
    category: "analog",
    description: "12-bit buffered voltage output DAC (fixed output pin PA15).",
    width: 144,
    height: 96,
    theme: "yellow",
    symbol: "dac",
    ports: [
      { id: "data", label: "data", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "vref", label: "vref", direction: "in", domain: "power", side: "left", yOffset: 80 },
      { id: "out", label: "v_out", direction: "out", domain: "analog", side: "right", yOffset: 64 }
    ],
    defaultParams: { instance: "DAC0", sampleRateKsps: 100, outputBuffer: true },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "DAC0", label: "DAC0 (PA15)" }] },
      {
        key: "sampleRateKsps",
        label: "Sample Rate",
        type: "select",
        options: [
          { value: "1", label: "1 kSPS" },
          { value: "16", label: "16 kSPS" },
          { value: "100", label: "100 kSPS" },
          { value: "500", label: "500 kSPS" },
          { value: "1000", label: "1 MSPS" }
        ]
      },
      { key: "outputBuffer", label: "Output Amplifier", type: "boolean" }
    ],
    peripheralPrefix: "DAC"
  },
  {
    type: "comp",
    name: "Analog Comparator",
    shortName: "COMP",
    category: "analog",
    description: "High-speed analog comparator with hysteresis and digital interrupt output.",
    width: 144,
    height: 96,
    theme: "yellow",
    symbol: "comp",
    ports: [
      { id: "in_pos", label: "+", direction: "in", domain: "analog", side: "left", yOffset: 48 },
      { id: "in_neg", label: "-", direction: "in", domain: "analog", side: "left", yOffset: 80 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "COMP0", hysteresis: "20mV", speedMode: "FAST" },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "COMP0", label: "COMP0" }, { value: "COMP1", label: "COMP1" }, { value: "COMP2", label: "COMP2" }] },
      { key: "hysteresis", label: "Hysteresis", type: "select", options: [{ value: "NONE", label: "0 mV" }, { value: "10mV", label: "10 mV" }, { value: "20mV", label: "20 mV" }, { value: "30mV", label: "30 mV" }] },
      { key: "speedMode", label: "Power/Speed Mode", type: "select", options: [{ value: "FAST", label: "Fast Mode" }, { value: "ULP", label: "Ultra-Low Power" }] }
    ],
    peripheralPrefix: "COMP"
  },
  {
    type: "vref",
    name: "Vref Reference",
    shortName: "Vref",
    category: "analog",
    description: "Internal precision voltage reference (1.4V or 2.5V) or external PA23 input.",
    width: 80,
    height: 32,
    theme: "minimal_vref",
    symbol: "vref",
    ports: [{ id: "out", label: "vref", direction: "out", domain: "power", side: "right", yOffset: 16 }],
    defaultParams: { voltage: "1.4V" },
    paramSchema: [
      { key: "voltage", label: "Reference Voltage", type: "select", options: [{ value: "1.4V", label: "1.4V Internal" }, { value: "2.5V", label: "2.5V Internal" }, { value: "EXT", label: "External (PA23)" }] }
    ],
    peripheralPrefix: "VREF"
  },
  {
    type: "vss_gnd",
    name: "Vss / GND",
    shortName: "Vss",
    category: "analog",
    description: "Analog/digital ground reference node (0V).",
    width: 64,
    height: 32,
    theme: "minimal_gnd",
    symbol: "gnd",
    ports: [{ id: "gnd", label: "gnd", direction: "out", domain: "power", side: "top", yOffset: 0, xOffset: 32 }],
    defaultParams: { netName: "VSS" },
    paramSchema: [{ key: "netName", label: "Ground Net", type: "text" }]
  },
  // ---------------- Clock & Timers ----------------
  {
    type: "sysclock",
    name: "System Clock",
    shortName: "Clock",
    category: "clock_timers",
    description: "SYSOSC (32 MHz) / SYSPLL (up to 80 MHz MCLK, ULPCLK/BUSCLK = MCLK/2).",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "clock",
    ports: [{ id: "clk", label: "clk", direction: "out", domain: "clock", side: "right", yOffset: 64 }],
    defaultParams: { source: "SYSPLL", mclkMhz: 80 },
    paramSchema: [
      { key: "source", label: "Clock Source", type: "select", options: [{ value: "SYSPLL", label: "SYSPLL (80 MHz)" }, { value: "SYSOSC", label: "SYSOSC (32 MHz)" }, { value: "HFXT", label: "External HFXT" }] },
      { key: "mclkMhz", label: "MCLK Freq", type: "number", unit: "MHz", min: 4, max: 80 }
    ],
    peripheralPrefix: "SYSCTL"
  },
  {
    type: "timer_g",
    name: "Timer G0/G6/G7/G8",
    shortName: "TIMG",
    category: "clock_timers",
    description: "16-bit general purpose timer for periodic interrupts (clocked from BUSCLK or LFCLK).",
    width: 144,
    height: 96,
    theme: "blue",
    symbol: "timer",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 64 },
      { id: "tc", label: "tc", direction: "out", domain: "clock", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "TIMG0", periodMs: 100, clockSrc: "BUSCLK", autoReload: true },
    paramSchema: [
      { key: "instance", label: "Timer Instance", type: "select", options: [{ value: "TIMG0", label: "TIMG0 (16-bit)" }, { value: "TIMG6", label: "TIMG6 (16-bit)" }, { value: "TIMG7", label: "TIMG7 (16-bit)" }, { value: "TIMG8", label: "TIMG8 (16-bit)" }] },
      { key: "clockSrc", label: "Timer Clock", type: "select", options: [{ value: "BUSCLK", label: "BUSCLK (ULPCLK)" }, { value: "LFCLK", label: "LFCLK (32.768 kHz)" }] },
      { key: "periodMs", label: "Period", type: "number", unit: "ms", min: 1, max: 2e3 },
      { key: "autoReload", label: "Periodic Reload", type: "boolean" }
    ],
    peripheralPrefix: "TIMER"
  },
  {
    type: "pwm_timer",
    name: "Timer A / G (PWM)",
    shortName: "PWM",
    category: "clock_timers",
    description: "Hardware PWM generator with real capture/compare output action configuration.",
    width: 144,
    height: 112,
    theme: "green",
    symbol: "pwm",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "en", label: "en", direction: "in", domain: "digital", side: "left", yOffset: 80 },
      { id: "pwm0", label: "pwm0", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "pwm1", label: "pwm1", direction: "out", domain: "digital", side: "right", yOffset: 64 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "TIMA0", freqHz: 1e4, dutyPct: 50, alignMode: "EDGE", ccChannel: "CC0" },
    paramSchema: [
      { key: "instance", label: "Timer Instance", type: "select", options: [{ value: "TIMA0", label: "TIMA0 (4ch)" }, { value: "TIMA1", label: "TIMA1 (2ch)" }, { value: "TIMG0", label: "TIMG0 (2ch)" }] },
      { key: "freqHz", label: "Carrier Frequency", type: "number", unit: "Hz", min: 100, max: 1e6 },
      { key: "dutyPct", label: "Duty Cycle", type: "number", unit: "%", min: 0, max: 100 },
      { key: "alignMode", label: "Alignment", type: "select", options: [{ value: "EDGE", label: "Edge-Aligned" }, { value: "CENTER", label: "Center-Aligned" }] },
      { key: "ccChannel", label: "Primary Output CC", type: "select", options: [{ value: "CC0", label: "CC0 (Channel 0)" }, { value: "CC1", label: "CC1 (Channel 1)" }] }
    ],
    peripheralPrefix: "PWM"
  },
  {
    type: "systick",
    name: "SysTick",
    shortName: "SysTick",
    category: "clock_timers",
    description: "24-bit Arm Cortex-M0+ system tick timer for periodic task scheduling.",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "systick",
    ports: [{ id: "tick", label: "tick", direction: "out", domain: "isr", side: "right", yOffset: 48 }],
    defaultParams: { tickMs: 1, enableIrq: true },
    paramSchema: [
      { key: "tickMs", label: "Tick Interval", type: "number", unit: "ms", min: 1, max: 200 },
      { key: "enableIrq", label: "Enable IRQ", type: "boolean" }
    ]
  },
  {
    type: "dma",
    name: "DMA Controller",
    shortName: "DMA",
    category: "clock_timers",
    description: "7-channel DMA engine for zero-CPU peripheral-to-SRAM transfers.",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "dma",
    ports: [
      { id: "drq", label: "drq", direction: "in", domain: "clock", side: "left", yOffset: 64 },
      { id: "done", label: "done", direction: "out", domain: "isr", side: "right", yOffset: 64 }
    ],
    defaultParams: { channel: "DMA_CH0", triggerSource: "ADC0", transferSize: 64, mode: "REPEAT_SINGLE" },
    paramSchema: [
      { key: "channel", label: "Channel", type: "select", options: [{ value: "DMA_CH0", label: "CH0" }, { value: "DMA_CH1", label: "CH1" }, { value: "DMA_CH2", label: "CH2" }] },
      { key: "triggerSource", label: "Trigger Source", type: "select", options: [{ value: "ADC0", label: "ADC0 Result" }, { value: "ADC1", label: "ADC1 Result" }, { value: "UART0_TX", label: "UART0 TX" }, { value: "UART0_RX", label: "UART0 RX" }, { value: "SPI0_TX", label: "SPI0 TX" }, { value: "SOFTWARE", label: "Software Trigger" }] },
      { key: "transferSize", label: "Buffer Length", type: "number", min: 1, max: 4096 },
      { key: "mode", label: "Transfer Mode", type: "select", options: [{ value: "SINGLE", label: "Single" }, { value: "REPEAT_SINGLE", label: "Repeat Single" }, { value: "BLOCK", label: "Single Block" }] }
    ]
  },
  {
    type: "rtc",
    name: "RTC",
    shortName: "RTC",
    category: "clock_timers",
    description: "Real-Time Clock calendar peripheral clocked from 32.768 kHz LFCLK.",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "rtc",
    ports: [{ id: "alarm", label: "alarm", direction: "out", domain: "isr", side: "right", yOffset: 48 }],
    defaultParams: { format: "BINARY", alarmSeconds: 60 },
    paramSchema: [
      { key: "format", label: "Calendar Format", type: "select", options: [{ value: "BINARY", label: "Binary" }, { value: "BCD", label: "BCD" }] },
      { key: "alarmSeconds", label: "Alarm Second (0-59)", type: "number", unit: "s", min: 0, max: 59 }
    ]
  },
  // ---------------- Digital Logic ----------------
  {
    type: "logic_and",
    name: "AND Gate",
    shortName: "AND",
    category: "digital_logic",
    description: "Logical conjunction emitted as a dedicated C helper function.",
    width: 112,
    height: 80,
    theme: "green",
    symbol: "and",
    ports: [
      { id: "a", label: "a", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "b", label: "b", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "y", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { width: "1-bit" },
    paramSchema: [{ key: "width", label: "Data Width", type: "select", options: [{ value: "1-bit", label: "1-bit (bool)" }, { value: "32-bit", label: "32-bit (bitwise)" }] }]
  },
  {
    type: "logic_or",
    name: "OR Gate",
    shortName: "OR",
    category: "digital_logic",
    description: "Logical disjunction emitted as a dedicated C helper function.",
    width: 112,
    height: 80,
    theme: "green",
    symbol: "or",
    ports: [
      { id: "a", label: "a", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "b", label: "b", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "y", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { width: "1-bit" },
    paramSchema: [{ key: "width", label: "Data Width", type: "select", options: [{ value: "1-bit", label: "1-bit (bool)" }, { value: "32-bit", label: "32-bit (bitwise)" }] }]
  },
  {
    type: "logic_not",
    name: "NOT Gate",
    shortName: "NOT",
    category: "digital_logic",
    description: "Logical inverter emitted as a dedicated C helper function.",
    width: 112,
    height: 80,
    theme: "green",
    symbol: "not",
    ports: [
      { id: "in", label: "a", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "out", label: "y", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: {},
    paramSchema: []
  },
  {
    type: "compare",
    name: "Compare (<, >, ==)",
    shortName: "Compare",
    category: "digital_logic",
    description: "Digital threshold comparator generating branch logic and optional ISR event.",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "compare",
    ports: [
      { id: "in", label: "in", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { operator: ">", threshold: 2048, hysteresis: 0 },
    paramSchema: [
      { key: "operator", label: "Operator", type: "select", options: [{ value: ">", label: "Greater than (>)" }, { value: "<", label: "Less than (<)" }, { value: "==", label: "Equal (==)" }, { value: ">=", label: "Greater or Equal (>=)" }, { value: "<=", label: "Less or Equal (<=)" }] },
      { key: "threshold", label: "Threshold Value", type: "number", min: -32768, max: 65535 },
      { key: "hysteresis", label: "Hysteresis", type: "number", min: 0, max: 1024 }
    ]
  },
  {
    type: "ctrl_reg",
    name: "Control Register",
    shortName: "CtrlReg",
    category: "digital_logic",
    description: "Software-writable global register driving downstream digital logic.",
    width: 128,
    height: 80,
    theme: "green",
    symbol: "ctrl_reg",
    ports: [{ id: "out", label: "q", direction: "out", domain: "digital", side: "right", yOffset: 48 }],
    defaultParams: { bits: 8, initValue: "0x00" },
    paramSchema: [
      { key: "bits", label: "Width (bits)", type: "number", min: 1, max: 32 },
      { key: "initValue", label: "Reset Value (hex/dec)", type: "text" }
    ]
  },
  {
    type: "stat_reg",
    name: "Status Register",
    shortName: "StatReg",
    category: "digital_logic",
    description: "Software-readable volatile register capturing digital signals.",
    width: 128,
    height: 80,
    theme: "green",
    symbol: "stat_reg",
    ports: [{ id: "in", label: "d", direction: "in", domain: "digital", side: "left", yOffset: 48 }],
    defaultParams: { bits: 8 },
    paramSchema: [{ key: "bits", label: "Width (bits)", type: "number", min: 1, max: 32 }]
  },
  // ---------------- Filter & DSP ----------------
  {
    type: "filter_lp",
    name: "Low-Pass FIR/Biquad",
    shortName: "LowPass",
    category: "filter_dsp",
    description: "Deterministic fixed-point Q15 low-pass FIR / Biquad software filter block.",
    width: 144,
    height: 112,
    theme: "green",
    symbol: "filter",
    ports: [
      { id: "in", label: "in", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 96 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 64 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 96 }
    ],
    defaultParams: { topology: "BIQUAD_IIR", cutoffHz: 500, sampleRateHz: 1e4, alphaQ15: 4096 },
    paramSchema: [
      { key: "topology", label: "Filter Topology", type: "select", options: [{ value: "BIQUAD_IIR", label: "Biquad IIR (Q15)" }, { value: "MOVING_AVG", label: "Moving Average (8-tap)" }, { value: "EMA_Q15", label: "1st-Order EMA (Q15)" }] },
      { key: "cutoffHz", label: "Cutoff Freq", type: "number", unit: "Hz", min: 1, max: 5e4 },
      { key: "sampleRateHz", label: "Sample Rate", type: "number", unit: "Hz", min: 10, max: 5e5 },
      { key: "alphaQ15", label: "Alpha Gain (Q15)", type: "number", min: 1, max: 32767 }
    ]
  },
  {
    type: "mathacl",
    name: "MATHACL Accelerator",
    shortName: "MATHACL",
    category: "filter_dsp",
    description: "Hardware MATHACL coprocessor for Sin/Cos, Sqrt, Div, and Atan2 operations.",
    width: 144,
    height: 96,
    theme: "blue",
    symbol: "mathacl",
    ports: [
      { id: "op1", label: "op1", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "op2", label: "op2", direction: "in", domain: "digital", side: "left", yOffset: 80 },
      { id: "res", label: "res", direction: "out", domain: "digital", side: "right", yOffset: 64 }
    ],
    defaultParams: { operation: "SQRT", format: "IQ15" },
    paramSchema: [
      { key: "operation", label: "Operation", type: "select", options: [{ value: "SQRT", label: "Square Root" }, { value: "SINCOS", label: "Sin / Cos" }, { value: "DIV", label: "Divide" }, { value: "ATAN2", label: "Atan2" }] },
      { key: "format", label: "Fixed-Point Format", type: "select", options: [{ value: "IQ15", label: "Q15" }, { value: "IQ24", label: "Q24" }] }
    ]
  },
  {
    type: "pid",
    name: "PID Controller",
    shortName: "PID",
    category: "filter_dsp",
    description: "Discrete-time PID controller with output clamping.",
    width: 144,
    height: 96,
    theme: "green",
    symbol: "pid",
    ports: [
      { id: "sp", label: "sp", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "fb", label: "fb", direction: "in", domain: "digital", side: "left", yOffset: 80 },
      { id: "out", label: "u", direction: "out", domain: "digital", side: "right", yOffset: 64 }
    ],
    defaultParams: { kp: 1.2, ki: 0.05, kd: 0.01, outMax: 1e3 },
    paramSchema: [
      { key: "kp", label: "Kp", type: "number" },
      { key: "ki", label: "Ki", type: "number" },
      { key: "kd", label: "Kd", type: "number" },
      { key: "outMax", label: "Output Clamp", type: "number", min: 1, max: 65535 }
    ]
  },
  // ---------------- Communication ----------------
  {
    type: "uart",
    name: "UART (TX/RX)",
    shortName: "UART",
    category: "communication",
    description: "Asynchronous serial peripheral clocked from BUSCLK (ULPCLK).",
    width: 144,
    height: 96,
    theme: "blue",
    symbol: "uart",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "data", label: "data", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "rx", label: "rx", direction: "in", domain: "comm", side: "left", yOffset: 80 },
      { id: "tx", label: "tx", direction: "out", domain: "comm", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "UART0", baudRate: "115200", dataBits: "8", parity: "NONE", stopBits: "1" },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "UART0", label: "UART0" }, { value: "UART1", label: "UART1" }, { value: "UART2", label: "UART2" }, { value: "UART3", label: "UART3" }] },
      { key: "baudRate", label: "Baud Rate", type: "select", options: [{ value: "9600", label: "9600 bps" }, { value: "57600", label: "57600 bps" }, { value: "115200", label: "115200 bps" }, { value: "230400", label: "230400 bps" }, { value: "921600", label: "921600 bps" }] },
      { key: "dataBits", label: "Data Bits", type: "select", options: [{ value: "8", label: "8 bits" }, { value: "7", label: "7 bits" }] },
      { key: "parity", label: "Parity", type: "select", options: [{ value: "NONE", label: "None" }, { value: "EVEN", label: "Even" }, { value: "ODD", label: "Odd" }] },
      { key: "stopBits", label: "Stop Bits", type: "select", options: [{ value: "1", label: "1 stop bit" }, { value: "2", label: "2 stop bits" }] }
    ],
    peripheralPrefix: "UART"
  },
  {
    type: "i2c",
    name: "I2C Controller/Target",
    shortName: "I2C",
    category: "communication",
    description: "I2C serial bus engine supporting Standard (100 kHz), Fast (400 kHz), and Fast+ (1 MHz).",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "i2c",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "bus", label: "bus", direction: "out", domain: "comm", side: "right", yOffset: 48 }
    ],
    defaultParams: { instance: "I2C0", role: "CONTROLLER", busSpeedKhz: "400" },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "I2C0", label: "I2C0" }, { value: "I2C1", label: "I2C1" }] },
      { key: "role", label: "Role", type: "select", options: [{ value: "CONTROLLER", label: "Controller" }, { value: "TARGET", label: "Target" }] },
      { key: "busSpeedKhz", label: "Bus Speed", type: "select", options: [{ value: "100", label: "100 kHz" }, { value: "400", label: "400 kHz" }, { value: "1000", label: "1 MHz" }] }
    ],
    peripheralPrefix: "I2C"
  },
  {
    type: "spi",
    name: "SPI Controller/Peripheral",
    shortName: "SPI",
    category: "communication",
    description: "Full-duplex synchronous serial interface clocked from BUSCLK.",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "spi",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "bus", label: "bus", direction: "out", domain: "comm", side: "right", yOffset: 48 }
    ],
    defaultParams: { instance: "SPI0", mode: "CONTROLLER", bitRateMhz: 4, frameFormat: "MOTO4_POL0_PHA0" },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "SPI0", label: "SPI0" }, { value: "SPI1", label: "SPI1" }] },
      { key: "mode", label: "Role", type: "select", options: [{ value: "CONTROLLER", label: "Controller" }, { value: "PERIPHERAL", label: "Peripheral" }] },
      { key: "bitRateMhz", label: "Bit Rate", type: "number", unit: "MHz", min: 1, max: 20 },
      { key: "frameFormat", label: "Frame Format", type: "select", options: [{ value: "MOTO4_POL0_PHA0", label: "Mode 0 (POL0/PHA0)" }, { value: "MOTO4_POL0_PHA1", label: "Mode 1 (POL0/PHA1)" }, { value: "MOTO4_POL1_PHA0", label: "Mode 2 (POL1/PHA0)" }, { value: "MOTO4_POL1_PHA1", label: "Mode 3 (POL1/PHA1)" }] }
    ],
    peripheralPrefix: "SPI"
  },
  {
    type: "mcan",
    name: "CAN-FD (CANFD0)",
    shortName: "CANFD0",
    category: "communication",
    description: "BOSCH M_CAN compliant CAN 2.0B / CAN-FD controller (TX: PA12/PA26, RX: PA13/PA27).",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "mcan",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "rx", label: "rx", direction: "in", domain: "comm", side: "left", yOffset: 80 },
      { id: "tx", label: "tx", direction: "out", domain: "comm", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "CANFD0", nominalKbps: 500, dataKbps: 2e3 },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "CANFD0", label: "CANFD0" }] },
      { key: "nominalKbps", label: "Nominal Bitrate", type: "number", unit: "kbps", min: 125, max: 1e3 },
      { key: "dataKbps", label: "Data Bitrate", type: "number", unit: "kbps", min: 500, max: 5e3 }
    ],
    peripheralPrefix: "MCAN"
  },
  // ---------------- Code & Control ----------------
  {
    type: "isr_event",
    name: "Hardware Interrupt",
    shortName: "ISR",
    category: "code_control",
    description: "Hardware event interrupt hook generating deterministic handler body.",
    width: 144,
    height: 32,
    theme: "minimal_isr",
    symbol: "isr",
    ports: [{ id: "in", label: "isr", direction: "in", domain: "isr", side: "left", yOffset: 16 }],
    defaultParams: { handlerCode: "/* Triggered when threshold is crossed */" },
    paramSchema: [{ key: "handlerCode", label: "ISR Body C Code", type: "code" }]
  },
  {
    type: "rtos_task",
    name: "Periodic Task / Event",
    shortName: "Task",
    category: "code_control",
    description: "Non-blocking periodic main-loop task scheduled via SysTick millisecond counter.",
    width: 144,
    height: 80,
    theme: "purple",
    symbol: "rtos_task",
    ports: [
      { id: "trig", label: "trig", direction: "in", domain: "isr", side: "left", yOffset: 48 },
      { id: "out", label: "exec", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { periodMs: 10, taskCode: "/* Periodic task body */" },
    paramSchema: [
      { key: "periodMs", label: "Period", type: "number", unit: "ms", min: 1, max: 1e4 },
      { key: "taskCode", label: "C Body", type: "code" }
    ]
  },
  {
    type: "delay",
    name: "Delay Block",
    shortName: "Delay",
    category: "code_control",
    description: "Non-blocking SysTick-elapsed check or blocking delay_cycles() helper.",
    width: 128,
    height: 80,
    theme: "purple",
    symbol: "delay",
    ports: [
      { id: "in", label: "en", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "out", label: "done", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { delayMs: 50, mode: "NON_BLOCKING" },
    paramSchema: [
      { key: "delayMs", label: "Duration", type: "number", unit: "ms", min: 1, max: 6e4 },
      { key: "mode", label: "Mode", type: "select", options: [{ value: "NON_BLOCKING", label: "Non-blocking (SysTick)" }, { value: "BLOCKING", label: "Blocking delay_cycles()" }] }
    ]
  },
  {
    type: "custom_c",
    name: "Custom C Code Block",
    shortName: "Custom C",
    category: "code_control",
    description: "User-editable C snippet integrated directly into the deterministic main loop.",
    width: 144,
    height: 96,
    theme: "purple",
    symbol: "custom_c",
    ports: [
      { id: "in", label: "in", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 64 }
    ],
    defaultParams: { code: "uint32_t out = in;\n(void)out;" },
    paramSchema: [{ key: "code", label: "C Implementation", type: "code" }]
  }
];
function getComponentDef(type) {
  return COMPONENT_CATALOG.find((c) => c.type === type);
}
function createStarterSchematic() {
  return {
    viewport: { x: 16, y: 16, zoom: 1 },
    nodes: [
      {
        id: "pin_sensor_in",
        type: "pin_analog_in",
        label: "Pin_Sensor_In",
        subtitle: "[PA24 / OPA0_IN0+]",
        x: 32,
        y: 112,
        pin: "PA24",
        peripheral: "OPA0",
        signal: "OPA0_IN0+",
        direction: "INPUT",
        params: { pin: "PA24", signal: "OPA0_IN0+", comment: "Sensor Input" }
      },
      {
        id: "opamp_1",
        type: "opa",
        label: "Opamp_1",
        x: 192,
        y: 80,
        peripheral: "OPA0",
        params: { instance: "OPA0", mode: "PGA", gain: "4", railToRail: true, gbwp: "HIGH" }
      },
      {
        id: "vref_1",
        type: "vref",
        label: "Vref 1.4V",
        x: 240,
        y: 224,
        params: { voltage: "1.4V" }
      },
      {
        id: "vss_1",
        type: "vss_gnd",
        label: "Vss_1",
        x: 320,
        y: 272,
        params: { netName: "VSS" }
      },
      {
        id: "adc_1",
        type: "adc12",
        label: "ADC_1",
        x: 400,
        y: 80,
        peripheral: "ADC0",
        params: {
          instance: "ADC0",
          channel: 2,
          resolution: "12-bit",
          vrefSource: "VREF_INTERNAL",
          sampleTimeNs: 500,
          averaging: "1",
          enableIrq: true
        }
      },
      {
        id: "clock_1",
        type: "sysclock",
        label: "Clock_1",
        x: 192,
        y: 352,
        peripheral: "SYSCTL",
        params: { source: "SYSPLL", mclkMhz: 80 }
      },
      {
        id: "filter_1",
        type: "filter_lp",
        label: "Filter_1",
        x: 400,
        y: 256,
        params: { topology: "BIQUAD_IIR", cutoffHz: 500, sampleRateHz: 1e4, alphaQ15: 4096 }
      },
      {
        id: "compare_1",
        type: "compare",
        label: "Compare_1",
        x: 608,
        y: 256,
        params: { operator: ">", threshold: 2048, hysteresis: 0 }
      },
      {
        id: "isr_threshold",
        type: "isr_event",
        label: "ISR_Threshold_Done",
        x: 784,
        y: 320,
        params: { handlerCode: "DL_UART_Main_transmitData(UART_TX_1_INST, '!');" }
      },
      {
        id: "pwm_1",
        type: "pwm_timer",
        label: "PWM_1",
        x: 400,
        y: 416,
        peripheral: "TIMA0",
        params: { instance: "TIMA0", freqHz: 1e4, dutyPct: 50, alignMode: "EDGE", ccChannel: "CC0" }
      },
      {
        id: "pin_led_red",
        type: "pin_pwm_out",
        label: "Pin_LED_RED",
        subtitle: "[PA12 / TIMA0_C0]",
        x: 608,
        y: 448,
        pin: "PA12",
        peripheral: "TIMA0",
        signal: "TIMA0_C0",
        direction: "OUTPUT",
        params: { pin: "PA12", signal: "TIMA0_C0", comment: "LED Red" }
      },
      {
        id: "uart_tx_1",
        type: "uart",
        label: "UART_TX_1",
        x: 400,
        y: 560,
        peripheral: "UART0",
        params: { instance: "UART0", baudRate: "115200", dataBits: "8", parity: "NONE", stopBits: "1" }
      },
      {
        id: "pin_uart_tx",
        type: "pin_uart",
        label: "Pin_UART_TX",
        subtitle: "[PA10 / UART0_TX]",
        x: 608,
        y: 592,
        pin: "PA10",
        peripheral: "UART0",
        signal: "UART0_TX",
        direction: "OUTPUT",
        params: { pin: "PA10", signal: "UART0_TX", comment: "Serial Debug" }
      }
    ],
    edges: [
      { id: "e_pin_opa", sourceNodeId: "pin_sensor_in", sourcePortId: "out", targetNodeId: "opamp_1", targetPortId: "in_pos", domain: "analog" },
      { id: "e_opa_adc", sourceNodeId: "opamp_1", sourcePortId: "out", targetNodeId: "adc_1", targetPortId: "v_in_pos", domain: "analog" },
      { id: "e_vss_adc_neg", sourceNodeId: "vss_1", sourcePortId: "gnd", targetNodeId: "adc_1", targetPortId: "v_in_neg", domain: "power" },
      { id: "e_vref_adc", sourceNodeId: "vref_1", sourcePortId: "out", targetNodeId: "adc_1", targetPortId: "vref", domain: "power" },
      { id: "e_adc_filter", sourceNodeId: "adc_1", sourcePortId: "data", targetNodeId: "filter_1", targetPortId: "in", domain: "digital" },
      { id: "e_clk_filter", sourceNodeId: "clock_1", sourcePortId: "clk", targetNodeId: "filter_1", targetPortId: "clk", domain: "clock" },
      { id: "e_clk_pwm", sourceNodeId: "clock_1", sourcePortId: "clk", targetNodeId: "pwm_1", targetPortId: "clk", domain: "clock" },
      { id: "e_clk_uart", sourceNodeId: "clock_1", sourcePortId: "clk", targetNodeId: "uart_tx_1", targetPortId: "clk", domain: "clock" },
      { id: "e_filter_compare", sourceNodeId: "filter_1", sourcePortId: "out", targetNodeId: "compare_1", targetPortId: "in", domain: "digital" },
      { id: "e_compare_isr", sourceNodeId: "compare_1", sourcePortId: "isr", targetNodeId: "isr_threshold", targetPortId: "in", domain: "isr" },
      { id: "e_pwm_led", sourceNodeId: "pwm_1", sourcePortId: "pwm0", targetNodeId: "pin_led_red", targetPortId: "in", domain: "digital" },
      { id: "e_uart_pin", sourceNodeId: "uart_tx_1", sourcePortId: "tx", targetNodeId: "pin_uart_tx", targetPortId: "in", domain: "comm" }
    ]
  };
}

// shared/pinmux.ts
var g = (pincm, signal, pfSuffix, kind) => ({
  signal,
  pfMacro: pfSuffix === "UNCONNECTED" ? `${pincm}_PF_UNCONNECTED` : `${pincm}_PF_${pfSuffix}`,
  kind
});
var a = (pincm, signal) => ({
  signal,
  pfMacro: `${pincm}_PF_UNCONNECTED`,
  kind: "analog"
});
var MSPM0G3507_PINMUX = {
  PA0: {
    pin: "PA0",
    pincm: "IOMUX_PINCM1",
    dioNum: 0,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM1", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM1", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM1", "I2C0_SDA", "I2C0_SDA", "i2c"),
      g("IOMUX_PINCM1", "TIMA0_C0", "TIMA0_CCP0", "pwm"),
      g("IOMUX_PINCM1", "UART0_TX", "UART0_TX", "uart_tx")
    ]
  },
  PA1: {
    pin: "PA1",
    pincm: "IOMUX_PINCM2",
    dioNum: 1,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM2", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM2", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM2", "I2C0_SCL", "I2C0_SCL", "i2c"),
      g("IOMUX_PINCM2", "TIMA0_C0N", "TIMA0_CCP0_CMPL", "pwm"),
      g("IOMUX_PINCM2", "UART0_RX", "UART0_RX", "uart_rx")
    ]
  },
  PA3: {
    pin: "PA3",
    pincm: "IOMUX_PINCM8",
    dioNum: 3,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM8", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM8", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM8", "TIMA0_C2N", "TIMA0_CCP2_CMPL", "pwm"),
      g("IOMUX_PINCM8", "LFXT_IN", "UNCONNECTED", "analog")
    ]
  },
  PA4: {
    pin: "PA4",
    pincm: "IOMUX_PINCM9",
    dioNum: 4,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM9", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM9", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM9", "TIMG6_C0", "TIMG6_CCP0", "pwm"),
      g("IOMUX_PINCM9", "SPI0_POCI", "SPI0_POCI", "spi"),
      g("IOMUX_PINCM9", "TIMA0_C3N", "TIMA0_CCP3_CMPL", "pwm")
    ]
  },
  PA5: {
    pin: "PA5",
    pincm: "IOMUX_PINCM10",
    dioNum: 5,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM10", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM10", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM10", "TIMG6_C1", "TIMG6_CCP1", "pwm"),
      g("IOMUX_PINCM10", "SPI0_PICO", "SPI0_PICO", "spi"),
      g("IOMUX_PINCM10", "HFXT_IN", "UNCONNECTED", "analog")
    ]
  },
  PA6: {
    pin: "PA6",
    pincm: "IOMUX_PINCM11",
    dioNum: 6,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM11", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM11", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM11", "TIMG8_C0", "TIMG8_CCP0", "pwm"),
      g("IOMUX_PINCM11", "SPI0_SCLK", "SPI0_SCLK", "spi"),
      g("IOMUX_PINCM11", "HFXT_OUT", "UNCONNECTED", "analog")
    ]
  },
  PA7: {
    pin: "PA7",
    pincm: "IOMUX_PINCM14",
    dioNum: 7,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM14", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM14", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM14", "TIMG8_C1", "TIMG8_CCP1", "pwm"),
      g("IOMUX_PINCM14", "COMP0_OUT", "COMP0_OUT", "gpio"),
      g("IOMUX_PINCM14", "SPI0_CS1", "SPI0_CS1_POCI1", "spi"),
      g("IOMUX_PINCM14", "CLKOUT", "SYSCTL_CLK_OUT", "clk")
    ]
  },
  PA8: {
    pin: "PA8",
    pincm: "IOMUX_PINCM19",
    dioNum: 8,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM19", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM19", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM19", "UART1_TX", "UART1_TX", "uart_tx"),
      g("IOMUX_PINCM19", "SPI0_CS0", "SPI0_CS0", "spi"),
      g("IOMUX_PINCM19", "TIMA0_C0", "TIMA0_CCP0", "pwm"),
      g("IOMUX_PINCM19", "I2C0_SCL", "I2C0_SCL", "i2c")
    ]
  },
  PA9: {
    pin: "PA9",
    pincm: "IOMUX_PINCM20",
    dioNum: 9,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM20", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM20", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM20", "UART1_RX", "UART1_RX", "uart_rx"),
      g("IOMUX_PINCM20", "SPI0_PICO", "SPI0_PICO", "spi"),
      g("IOMUX_PINCM20", "TIMA0_C1", "TIMA0_CCP1", "pwm"),
      g("IOMUX_PINCM20", "I2C0_SDA", "I2C0_SDA", "i2c")
    ]
  },
  PA10: {
    pin: "PA10",
    pincm: "IOMUX_PINCM21",
    dioNum: 10,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM21", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM21", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM21", "UART0_TX", "UART0_TX", "uart_tx"),
      g("IOMUX_PINCM21", "SPI0_POCI", "SPI0_POCI", "spi"),
      g("IOMUX_PINCM21", "I2C0_SDA", "I2C0_SDA", "i2c"),
      g("IOMUX_PINCM21", "TIMG0_C1", "TIMG0_CCP1", "pwm"),
      g("IOMUX_PINCM21", "TIMA1_C1", "TIMA1_CCP1", "pwm")
    ]
  },
  PA11: {
    pin: "PA11",
    pincm: "IOMUX_PINCM22",
    dioNum: 11,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM22", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM22", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM22", "UART0_RX", "UART0_RX", "uart_rx"),
      g("IOMUX_PINCM22", "SPI0_SCLK", "SPI0_SCLK", "spi"),
      g("IOMUX_PINCM22", "I2C0_SCL", "I2C0_SCL", "i2c"),
      g("IOMUX_PINCM22", "TIMA0_C2", "TIMA0_CCP2", "pwm")
    ]
  },
  PA12: {
    pin: "PA12",
    pincm: "IOMUX_PINCM34",
    dioNum: 12,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM34", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM34", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM34", "TIMG0_C0", "TIMG0_CCP0", "pwm"),
      g("IOMUX_PINCM34", "TIMA0_C0", "TIMA0_CCP0", "pwm"),
      g("IOMUX_PINCM34", "SPI0_SCLK", "SPI0_SCLK", "spi"),
      g("IOMUX_PINCM34", "UART3_TX", "UART3_TX", "uart_tx"),
      g("IOMUX_PINCM34", "CANFD0_TX", "CANFD0_CANTX", "mcan_tx")
    ]
  },
  PA13: {
    pin: "PA13",
    pincm: "IOMUX_PINCM35",
    dioNum: 13,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM35", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM35", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM35", "TIMG0_C1", "TIMG0_CCP1", "pwm"),
      g("IOMUX_PINCM35", "UART3_RX", "UART3_RX", "uart_rx"),
      g("IOMUX_PINCM35", "CANFD0_RX", "CANFD0_CANRX", "mcan_rx")
    ]
  },
  PA14: {
    pin: "PA14",
    pincm: "IOMUX_PINCM36",
    dioNum: 14,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM36", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM36", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM36", "TIMG0_C0", "TIMG0_CCP0", "pwm"),
      g("IOMUX_PINCM36", "CLKOUT", "SYSCTL_CLK_OUT", "clk"),
      g("IOMUX_PINCM36", "UART0_CTS", "UART0_CTS", "uart_ctrl"),
      a("IOMUX_PINCM36", "ADC0_CH12")
    ]
  },
  PA15: {
    pin: "PA15",
    pincm: "IOMUX_PINCM37",
    dioNum: 15,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM37", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM37", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM37", "I2C1_SCL", "I2C1_SCL", "i2c"),
      g("IOMUX_PINCM37", "TIMA1_C0", "TIMA1_CCP0", "pwm"),
      a("IOMUX_PINCM37", "ADC1_CH0"),
      a("IOMUX_PINCM37", "DAC0_OUT"),
      a("IOMUX_PINCM37", "OPA1_IN0+")
    ]
  },
  PA16: {
    pin: "PA16",
    pincm: "IOMUX_PINCM38",
    dioNum: 16,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM38", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM38", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM38", "I2C1_SDA", "I2C1_SDA", "i2c"),
      g("IOMUX_PINCM38", "TIMA1_C1", "TIMA1_CCP1", "pwm"),
      a("IOMUX_PINCM38", "ADC1_CH1"),
      a("IOMUX_PINCM38", "OPA1_OUT")
    ]
  },
  PA17: {
    pin: "PA17",
    pincm: "IOMUX_PINCM39",
    dioNum: 17,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM39", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM39", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM39", "UART1_TX", "UART1_TX", "uart_tx"),
      g("IOMUX_PINCM39", "SPI1_SCLK", "SPI1_SCLK", "spi"),
      g("IOMUX_PINCM39", "TIMA0_C3", "TIMA0_CCP3", "pwm"),
      a("IOMUX_PINCM39", "ADC1_CH2")
    ]
  },
  PA18: {
    pin: "PA18",
    pincm: "IOMUX_PINCM40",
    dioNum: 18,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM40", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM40", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM40", "UART1_RX", "UART1_RX", "uart_rx"),
      g("IOMUX_PINCM40", "SPI1_PICO", "SPI1_PICO", "spi"),
      g("IOMUX_PINCM40", "TIMA1_C0", "TIMA1_CCP0", "pwm"),
      a("IOMUX_PINCM40", "ADC1_CH3")
    ]
  },
  PA19: {
    pin: "PA19",
    pincm: "IOMUX_PINCM41",
    dioNum: 19,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM41", "SWDIO", "DEBUGSS_SWDIO", "swd"),
      g("IOMUX_PINCM41", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM41", "GPIO_IN", "UNCONNECTED", "gpio"),
      a("IOMUX_PINCM41", "OPA1_IN0-")
    ]
  },
  PA20: {
    pin: "PA20",
    pincm: "IOMUX_PINCM42",
    dioNum: 20,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM42", "SWCLK", "DEBUGSS_SWCLK", "swd"),
      g("IOMUX_PINCM42", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM42", "GPIO_IN", "UNCONNECTED", "gpio")
    ]
  },
  PA21: {
    pin: "PA21",
    pincm: "IOMUX_PINCM46",
    dioNum: 21,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM46", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM46", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM46", "UART2_TX", "UART2_TX", "uart_tx"),
      g("IOMUX_PINCM46", "TIMG7_C0", "TIMG7_CCP0", "pwm"),
      g("IOMUX_PINCM46", "SPI1_POCI", "SPI1_POCI", "spi"),
      a("IOMUX_PINCM46", "ADC1_CH7")
    ]
  },
  PA22: {
    pin: "PA22",
    pincm: "IOMUX_PINCM47",
    dioNum: 22,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM47", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM47", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM47", "UART2_RX", "UART2_RX", "uart_rx"),
      g("IOMUX_PINCM47", "TIMG7_C1", "TIMG7_CCP1", "pwm"),
      a("IOMUX_PINCM47", "OPA0_OUT"),
      a("IOMUX_PINCM47", "ADC0_CH7")
    ]
  },
  PA23: {
    pin: "PA23",
    pincm: "IOMUX_PINCM53",
    dioNum: 23,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM53", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM53", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM53", "TIMG0_C0", "TIMG0_CCP0", "pwm"),
      a("IOMUX_PINCM53", "VREF+"),
      a("IOMUX_PINCM53", "ADC0_CH5"),
      a("IOMUX_PINCM53", "COMP0_IN0+")
    ]
  },
  PA24: {
    pin: "PA24",
    pincm: "IOMUX_PINCM54",
    dioNum: 24,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM54", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM54", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM54", "TIMG6_C0", "TIMG6_CCP0", "pwm"),
      a("IOMUX_PINCM54", "OPA0_IN0+"),
      a("IOMUX_PINCM54", "ADC0_CH3")
    ]
  },
  PA25: {
    pin: "PA25",
    pincm: "IOMUX_PINCM55",
    dioNum: 25,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM55", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM55", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM55", "TIMG0_C1", "TIMG0_CCP1", "pwm"),
      a("IOMUX_PINCM55", "ADC0_CH2"),
      a("IOMUX_PINCM55", "OPA0_IN0-"),
      a("IOMUX_PINCM55", "COMP0_IN1-")
    ]
  },
  PA26: {
    pin: "PA26",
    pincm: "IOMUX_PINCM59",
    dioNum: 26,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM59", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM59", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM59", "CANFD0_TX", "CANFD0_CANTX", "mcan_tx"),
      g("IOMUX_PINCM59", "UART3_TX", "UART3_TX", "uart_tx"),
      g("IOMUX_PINCM59", "TIMG6_C1", "TIMG6_CCP1", "pwm"),
      a("IOMUX_PINCM59", "ADC0_CH1")
    ]
  },
  PA27: {
    pin: "PA27",
    pincm: "IOMUX_PINCM60",
    dioNum: 27,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM60", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM60", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM60", "CANFD0_RX", "CANFD0_CANRX", "mcan_rx"),
      g("IOMUX_PINCM60", "UART3_RX", "UART3_RX", "uart_rx"),
      g("IOMUX_PINCM60", "TIMG7_C0", "TIMG7_CCP0", "pwm"),
      a("IOMUX_PINCM60", "ADC0_CH0")
    ]
  }
};
function getPinMuxInfo(pin) {
  return MSPM0G3507_PINMUX[pin.trim().toUpperCase()];
}
function resolvePinSignalMacro(pin, signal) {
  const info = getPinMuxInfo(pin);
  if (!info) return void 0;
  const sigUpper = signal.trim().toUpperCase();
  return info.signals.find((s) => s.signal.toUpperCase() === sigUpper);
}

// shared/drc.ts
var SINGLE_INSTANCE_PREFIXES = /* @__PURE__ */ new Set([
  "adc12",
  "opa",
  "dac12",
  "comp",
  "timer_g",
  "pwm_timer",
  "uart",
  "i2c",
  "spi",
  "mcan",
  "dma",
  "sysclock",
  "systick",
  "rtc"
]);
function isDomainCompatible(srcNode, srcPort, dstNode, dstPort) {
  const s = srcPort.domain;
  const d = dstPort.domain;
  if (s === d) return { ok: true };
  if (srcNode.type === "vss_gnd" && d === "analog" && (dstPort.id === "v_in_neg" || dstPort.id === "in_neg")) {
    return { ok: true };
  }
  const msg = `Domain mismatch: cannot connect ${s.toUpperCase()} (${srcNode.label}.${srcPort.label}) to ${d.toUpperCase()} (${dstNode.label}.${dstPort.label}).`;
  return { ok: false, reason: msg };
}
function checkWireCompatibility(graph, aNode, aPort, bNode, bPort, ignoreEdgeId) {
  if (aNode.id === bNode.id) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_SELF_LOOP",
      message: `Cannot wire ${aNode.label}.${aPort.label} back to the same block (${bNode.label}.${bPort.label}).`
    };
  }
  if (aPort.direction === bPort.direction) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_DIR_MISMATCH",
      message: aPort.direction === "out" ? `Output contention: cannot connect two OUTPUT ports (${aNode.label}.${aPort.label} \u2194 ${bNode.label}.${bPort.label}).` : `Invalid wire: cannot connect two INPUT ports (${aNode.label}.${aPort.label} \u2194 ${bNode.label}.${bPort.label}).`
    };
  }
  const srcNode = aPort.direction === "out" ? aNode : bNode;
  const srcPort = aPort.direction === "out" ? aPort : bPort;
  const dstNode = aPort.direction === "in" ? aNode : bNode;
  const dstPort = aPort.direction === "in" ? aPort : bPort;
  const duplicate = graph.edges.some(
    (e) => e.id !== ignoreEdgeId && e.sourceNodeId === srcNode.id && e.sourcePortId === srcPort.id && e.targetNodeId === dstNode.id && e.targetPortId === dstPort.id
  );
  if (duplicate) {
    return {
      allowed: false,
      severity: "warning",
      code: "DRC_DUPLICATE_WIRE",
      message: `Connection ${srcNode.label}.${srcPort.label} \u2192 ${dstNode.label}.${dstPort.label} already exists.`
    };
  }
  const dom = isDomainCompatible(srcNode, srcPort, dstNode, dstPort);
  if (!dom.ok) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_DOMAIN_MISMATCH",
      message: dom.reason || "Incompatible signal domains."
    };
  }
  const existingDrivers = graph.edges.filter(
    (e) => e.id !== ignoreEdgeId && e.targetNodeId === dstNode.id && e.targetPortId === dstPort.id
  );
  if (existingDrivers.length > 0) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_MULTI_DRIVER",
      message: `Multi-driver conflict on input ${dstNode.label}.${dstPort.label}: already driven by another wire.`
    };
  }
  if (srcNode.type === "vref" && dstPort.domain === "power" && dstPort.id !== "vref") {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_VREF_TARGET",
      message: `Vref output must connect to a peripheral 'vref' input pin, not ${dstNode.label}.${dstPort.label}.`
    };
  }
  return {
    allowed: true,
    severity: dom.warning ? "warning" : "ok",
    code: "DRC_OK",
    message: dom.warning || `Compatible (${srcPort.domain.toUpperCase()}): ${srcNode.label}.${srcPort.label} \u2192 ${dstNode.label}.${dstPort.label}`,
    canonicalDirection: {
      sourceNodeId: srcNode.id,
      sourcePortId: srcPort.id,
      targetNodeId: dstNode.id,
      targetPortId: dstPort.id,
      domain: srcPort.domain
    }
  };
}
function runSchematicDRC(graph) {
  const errors = [];
  const warnings = [];
  const errorEdgeIds = /* @__PURE__ */ new Set();
  const warningEdgeIds = /* @__PURE__ */ new Set();
  const errorNodeIds = /* @__PURE__ */ new Set();
  const warningNodeIds = /* @__PURE__ */ new Set();
  const conflictPins = /* @__PURE__ */ new Set();
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const hasSysTick = graph.nodes.some((n) => n.type === "systick");
  const mainClock = graph.nodes.find((n) => n.type === "sysclock");
  const mclkMhz = Number(mainClock?.params.mclkMhz ?? 80);
  const busClkMhz = mclkMhz > 32 && mainClock?.params.source !== "SYSOSC" ? mclkMhz / 2 : Math.min(32, mclkMhz);
  const pushErr = (code, message, opts) => {
    const entry = {
      id: `drc-${code}-${errors.length + 1}`,
      severity: "error",
      source: opts?.source || "drc",
      code,
      message,
      ...opts
    };
    errors.push(entry);
    if (opts?.edgeId) errorEdgeIds.add(opts.edgeId);
    if (opts?.nodeId) errorNodeIds.add(opts.nodeId);
    if (opts?.pin) conflictPins.add(opts.pin.toUpperCase());
  };
  const pushWarn = (code, message, opts) => {
    const entry = {
      id: `drc-${code}-${warnings.length + 1}`,
      severity: "warning",
      source: opts?.source || "drc",
      code,
      message,
      ...opts
    };
    warnings.push(entry);
    if (opts?.edgeId) warningEdgeIds.add(opts.edgeId);
    if (opts?.nodeId) warningNodeIds.add(opts.nodeId);
  };
  const driversByTarget = /* @__PURE__ */ new Map();
  for (const edge of graph.edges) {
    const srcNode = nodeMap.get(edge.sourceNodeId);
    const dstNode = nodeMap.get(edge.targetNodeId);
    if (!srcNode || !dstNode) {
      pushErr("DRC_DANGLING_WIRE", `Dangling wire ${edge.id}: endpoint block no longer exists.`, { edgeId: edge.id });
      continue;
    }
    const srcDef = getComponentDef(srcNode.type);
    const dstDef = getComponentDef(dstNode.type);
    const srcPort = srcDef?.ports.find((p) => p.id === edge.sourcePortId);
    const dstPort = dstDef?.ports.find((p) => p.id === edge.targetPortId);
    if (!srcPort || !dstPort) {
      pushErr(
        "DRC_MISSING_PORT",
        `Wire ${srcNode.label}.${edge.sourcePortId} \u2192 ${dstNode.label}.${edge.targetPortId} references an invalid port.`,
        { edgeId: edge.id, nodeId: srcNode.id }
      );
      continue;
    }
    const compat = checkWireCompatibility(graph, srcNode, srcPort, dstNode, dstPort, edge.id);
    if (!compat.allowed) {
      pushErr(compat.code, compat.message, { edgeId: edge.id, nodeId: dstNode.id });
    } else if (edge.sourceNodeId !== compat.canonicalDirection?.sourceNodeId) {
      pushErr("DRC_REVERSED_WIRE", `Reversed wire direction on ${srcNode.label}.${srcPort.label} \u2192 ${dstNode.label}.${dstPort.label}.`, {
        edgeId: edge.id
      });
    }
    const targetKey = `${dstNode.id}:${dstPort.id}`;
    const list = driversByTarget.get(targetKey) ?? [];
    list.push(edge.id);
    driversByTarget.set(targetKey, list);
  }
  for (const [key, edgeIds] of driversByTarget.entries()) {
    if (edgeIds.length > 1) {
      const [nid, pid] = key.split(":");
      const node = nodeMap.get(nid);
      for (const eid of edgeIds) {
        pushErr("DRC_MULTI_DRIVER", `Multiple drivers connected to input ${node?.label || nid}.${pid}.`, {
          edgeId: eid,
          nodeId: nid
        });
      }
    }
  }
  const pinOwners = /* @__PURE__ */ new Map();
  const instanceOwners = /* @__PURE__ */ new Map();
  const cIdentOwners = /* @__PURE__ */ new Map();
  for (const node of graph.nodes) {
    const ident = node.label.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1").toUpperCase();
    const identList = cIdentOwners.get(ident) ?? [];
    identList.push(node);
    cIdentOwners.set(ident, identList);
    if (SINGLE_INSTANCE_PREFIXES.has(node.type)) {
      const instKey = node.type === "sysclock" || node.type === "systick" || node.type === "rtc" ? node.type.toUpperCase() : node.type === "dma" ? String(node.params.channel || "DMA_CH0").toUpperCase() : String(node.params.instance || "").toUpperCase();
      if (instKey) {
        const list = instanceOwners.get(instKey) ?? [];
        list.push(node);
        instanceOwners.set(instKey, list);
      }
    }
    if (node.type.startsWith("pin_")) {
      const pin = String(node.pin || node.params.pin || "").trim().toUpperCase();
      const sig = String(node.signal || node.params.signal || "").trim().toUpperCase();
      if (!pin) {
        pushErr("DRC_MISSING_PIN", `Pin block ${node.label} has no physical MSPM0G3507 pin assigned.`, {
          nodeId: node.id,
          source: "pin_planner"
        });
      } else {
        const owners = pinOwners.get(pin) ?? [];
        owners.push(node);
        pinOwners.set(pin, owners);
        const mux = getPinMuxInfo(pin);
        if (!mux) {
          pushErr("DRC_INVALID_PIN", `Pin '${pin}' on ${node.label} is not a valid exposed GPIO pad on WeAct Studio MSPM0G3507SRHB.`, {
            nodeId: node.id,
            pin,
            source: "pin_planner"
          });
        } else if (sig) {
          const entry = resolvePinSignalMacro(pin, sig);
          if (!entry) {
            pushErr(
              "DRC_INVALID_PINMUX",
              `Pinmux error: ${pin} does NOT support signal '${sig}' on MSPM0G3507SRHB (${node.label}). Valid: ${mux.signals.map((s) => s.signal).join(", ")}.`,
              { nodeId: node.id, pin, source: "pin_planner" }
            );
          } else {
            if (node.type === "pin_analog_in" && entry.kind !== "analog") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is Analog Input Pin, but '${sig}' is ${entry.kind.toUpperCase()}.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_pwm_out" && entry.kind !== "pwm") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is PWM Output Pin, but '${sig}' is not a timer CCP output.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_uart" && !entry.kind.startsWith("uart")) {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is UART Pin, but '${sig}' is not a UART function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_uart_rx" && entry.kind !== "uart_rx") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is UART RX Pin, but '${sig}' is not a UART RX function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_i2c" && entry.kind !== "i2c") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is I2C Pin, but '${sig}' is not an I2C function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_spi" && entry.kind !== "spi") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is SPI Pin, but '${sig}' is not an SPI function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_mcan_tx" && entry.kind !== "mcan_tx") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is CAN-FD TX Pin, but '${sig}' is not CANFD0_TX.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_mcan_rx" && entry.kind !== "mcan_rx") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is CAN-FD RX Pin, but '${sig}' is not CANFD0_RX.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            }
          }
        }
        if ((pin === "PA19" || pin === "PA20") && sig !== "SWDIO" && sig !== "SWCLK") {
          pushWarn("DRC_SWD_PIN", `${node.label} uses ${pin}, which shares the WeAct SWD debug header. Reprogramming may require BSL recovery.`, {
            nodeId: node.id,
            pin,
            source: "pin_planner"
          });
        }
      }
    }
    if (node.type === "opa") {
      if (node.params.mode === "PGA" && String(node.params.gain) === "1") {
        pushWarn("DRC_OPA_GAIN1", `${node.label}: PGA mode with 1x gain uses Unity Buffer topology (NSEL=OUTPUT, MSEL=OPEN). Consider setting Topology to Unity Buffer.`, {
          nodeId: node.id
        });
      }
    } else if (node.type === "adc12") {
      const ch = Number(node.params.channel ?? 0);
      if (!Number.isInteger(ch) || ch < 0 || ch > 12) {
        pushErr("DRC_ADC_CHAN", `${node.label}: ADC channel ${ch} out of valid range (0\u201312).`, { nodeId: node.id });
      }
      if (node.params.vrefSource === "VREF_INTERNAL" && !graph.nodes.some((n) => n.type === "vref")) {
        pushWarn("DRC_ADC_VREF", `${node.label} selects Internal VREF, but no Vref block is placed on the schematic (default 1.4V VREF will not be initialized).`, {
          nodeId: node.id
        });
      }
    } else if (node.type === "pwm_timer") {
      const duty = Number(node.params.dutyPct ?? 50);
      const freq = Number(node.params.freqHz ?? 1e4);
      if (duty < 0 || duty > 100) {
        pushErr("DRC_PWM_DUTY", `${node.label}: Duty cycle ${duty}% must be between 0% and 100%.`, { nodeId: node.id });
      }
      const periodCounts = busClkMhz * 1e6 / Math.max(1, freq);
      if (periodCounts < 2) {
        pushErr("DRC_PWM_FREQ", `${node.label}: Carrier ${freq} Hz exceeds BUSCLK (${busClkMhz} MHz) timer limit.`, { nodeId: node.id });
      } else if (periodCounts > 65535) {
        pushWarn("DRC_PWM_PRESCALE", `${node.label}: ${freq} Hz requires prescaler division on 16-bit timer at ${busClkMhz} MHz BUSCLK.`, { nodeId: node.id });
      }
    } else if (node.type === "timer_g") {
      const periodMs = Number(node.params.periodMs ?? 100);
      if (periodMs <= 0) {
        pushErr("DRC_TIMER_PERIOD", `${node.label}: Period must be > 0 ms.`, { nodeId: node.id });
      }
    } else if (node.type === "spi") {
      const mhz = Number(node.params.bitRateMhz ?? 4);
      if (mhz > busClkMhz / 2) {
        pushWarn("DRC_SPI_SPEED", `${node.label}: SPI ${mhz} MHz exceeds max BUSCLK/2 (${(busClkMhz / 2).toFixed(1)} MHz).`, { nodeId: node.id });
      }
    } else if (node.type === "rtos_task" && !hasSysTick) {
      pushWarn("DRC_TASK_NO_SYSTICK", `${node.label} requires a SysTick block on the schematic to drive g_systick_ms.`, {
        nodeId: node.id
      });
    } else if (node.type === "ctrl_reg") {
      const val = String(node.params.initValue ?? "0").trim();
      if (!/^(0x[0-9a-fA-F]+|\d+)$/.test(val)) {
        pushErr("DRC_INVALID_LITERAL", `${node.label}: Reset value '${val}' must be a valid decimal or hex literal (e.g. 0x00).`, { nodeId: node.id });
      }
    } else if (node.type === "pin_pwm_out") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "pwm_timer") {
          const pwmInst = String(src.params.instance || "TIMA0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(pwmInst)) {
            pushErr(
              "DRC_PWM_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${pwmInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_uart") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "uart") {
          const uartInst = String(src.params.instance || "UART0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(uartInst)) {
            pushErr(
              "DRC_UART_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${uartInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_uart_rx") {
      const outgoing = graph.edges.filter((e) => e.sourceNodeId === node.id);
      for (const edge of outgoing) {
        const dst = nodeMap.get(edge.targetNodeId);
        if (dst?.type === "uart") {
          const uartInst = String(dst.params.instance || "UART0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(uartInst)) {
            pushErr(
              "DRC_UART_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${dst.label} uses ${uartInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_i2c") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "i2c") {
          const inst = String(src.params.instance || "I2C0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(inst)) {
            pushErr(
              "DRC_I2C_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${inst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_spi") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "spi") {
          const inst = String(src.params.instance || "SPI0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(inst)) {
            pushErr(
              "DRC_SPI_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${inst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    }
    const hasInput = (portId) => graph.edges.some((e) => e.targetNodeId === node.id && e.targetPortId === portId);
    if (node.type === "adc12" && !hasInput("v_in_pos")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.v_in+ is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "opa" && !hasInput("in_pos")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.+ is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "filter_lp" && !hasInput("in")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.in is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "compare" && !hasInput("in")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.in is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "pid" && (!hasInput("sp") || !hasInput("fb"))) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label} has unconnected setpoint/feedback input.`, { nodeId: node.id });
    }
    if ((node.type === "pin_digital_out" || node.type === "pin_pwm_out") && !hasInput("in")) {
      pushWarn("DRC_FLOATING_PIN", `Output pin ${node.label} has no driving block connected.`, {
        nodeId: node.id,
        pin: String(node.pin || node.params.pin || "")
      });
    }
  }
  for (const [pin, nodes] of pinOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) {
        errorNodeIds.add(n.id);
      }
      pushErr(
        "DRC_PIN_CONFLICT",
        `Pin conflict on ${pin}: assigned to ${nodes.map((n) => `${n.label} (${n.signal || n.params.signal || "GPIO"})`).join(" and ")}.`,
        { pin, source: "pin_planner", nodeId: nodes[0].id }
      );
    }
  }
  for (const [inst, nodes] of instanceOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) errorNodeIds.add(n.id);
      pushErr(
        "DRC_INSTANCE_CONFLICT",
        `Hardware instance conflict on ${inst}: used by ${nodes.map((n) => n.label).join(" and ")}.`,
        { nodeId: nodes[0].id }
      );
    }
  }
  for (const [ident, nodes] of cIdentOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) errorNodeIds.add(n.id);
      pushErr(
        "DRC_SYMBOL_DUPLICATE",
        `Duplicate C identifier '${ident}': rename one of ${nodes.map((n) => n.label).join(", ")}.`,
        { nodeId: nodes[0].id }
      );
    }
  }
  return {
    errors,
    warnings,
    problems: [...errors, ...warnings],
    errorEdgeIds,
    warningEdgeIds,
    errorNodeIds,
    warningNodeIds,
    conflictPins
  };
}

// shared/generator.ts
function sanitizeCIdent(name) {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1");
  return cleaned.length > 0 ? cleaned : "BLOCK";
}
function sanitizeCLiteral(raw) {
  const s = raw.trim();
  if (/^(0x[0-9a-fA-F]+|\d+)$/.test(s)) return s;
  return "0U";
}
function pinToIomuxDefine(pin) {
  return getPinMuxInfo(pin)?.pincm || "IOMUX_PINCM1";
}
function pinToDlPin(pin) {
  const info = getPinMuxInfo(pin);
  return info ? `DL_GPIO_PIN_${info.dioNum}` : "DL_GPIO_PIN_0";
}
function pinToSignalPf(pin, signal) {
  const resolved = resolvePinSignalMacro(pin, signal);
  if (resolved) return resolved.pfMacro;
  const info = getPinMuxInfo(pin);
  return `${info?.pincm || "IOMUX_PINCM1"}_PF_UNCONNECTED`;
}
function extractPinAssignments(projectId, graph) {
  const assignments = [];
  for (const node of graph.nodes) {
    const pin = typeof node.pin === "string" && node.pin.trim() ? node.pin.trim().toUpperCase() : typeof node.params.pin === "string" && node.params.pin.trim() ? node.params.pin.trim().toUpperCase() : "";
    if (!pin) continue;
    const signal = typeof node.signal === "string" && node.signal.trim() ? node.signal.trim() : typeof node.params.signal === "string" && node.params.signal.trim() ? node.params.signal.trim() : "GPIO";
    const peripheral = node.peripheral || (signal.includes("_") ? signal.split("_")[0] : "GPIO");
    const def = getComponentDef(node.type);
    const direction = node.direction || (node.type.includes("in") ? "INPUT" : node.type.includes("out") || node.type.includes("uart") ? "OUTPUT" : "BIDIR");
    const label = typeof node.params.comment === "string" && node.params.comment.trim() ? node.params.comment.trim() : def?.shortName || node.label;
    assignments.push({
      projectId,
      pinName: pin,
      peripheral,
      signal,
      direction,
      label,
      isLocked: true
    });
  }
  return assignments.sort((a2, b) => a2.pinName.localeCompare(b.pinName));
}
function getConnectedTargets(graph, sourceNodeId, sourcePortId) {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.edges.filter((e) => e.sourceNodeId === sourceNodeId && (!sourcePortId || e.sourcePortId === sourcePortId)).map((e) => nodeMap.get(e.targetNodeId)).filter((n) => Boolean(n));
}
function getConnectedSources(graph, targetNodeId, targetPortId) {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.edges.filter((e) => e.targetNodeId === targetNodeId && (!targetPortId || e.targetPortId === targetPortId)).map((e) => nodeMap.get(e.sourceNodeId)).filter((n) => Boolean(n));
}
function computeSyspllConfig(targetMhz) {
  const clamped = Math.min(80, Math.max(40, Math.round(targetMhz)));
  if (clamped >= 76) return { qdiv: 9, actualMhz: 80 };
  if (clamped >= 60) return { qdiv: 7, actualMhz: 64 };
  if (clamped >= 44) return { qdiv: 5, actualMhz: 48 };
  return { qdiv: 4, actualMhz: 40 };
}
function computeTimerDivider(clockHz, periodMs) {
  const divs = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const d of divs) {
    const baseHz = clockHz / d;
    const totalTicks = baseHz / 1e3 * periodMs;
    const prescale = Math.max(1, Math.ceil(totalTicks / 65535));
    if (prescale <= 256) {
      const loadVal = Math.min(65535, Math.max(1, Math.round(totalTicks / prescale) - 1));
      return { divRatioEnum: `DL_TIMER_CLOCK_DIVIDE_${d}`, prescale: prescale - 1, loadVal };
    }
  }
  return { divRatioEnum: "DL_TIMER_CLOCK_DIVIDE_8", prescale: 255, loadVal: 65535 };
}
function mapDacSampleRate(ksps) {
  const n = Number(ksps);
  if (n >= 1e3) return "DL_DAC12_SAMPLES_PER_SECOND_1M";
  if (n >= 500) return "DL_DAC12_SAMPLES_PER_SECOND_500K";
  if (n >= 200) return "DL_DAC12_SAMPLES_PER_SECOND_200K";
  if (n >= 100) return "DL_DAC12_SAMPLES_PER_SECOND_100K";
  if (n >= 16) return "DL_DAC12_SAMPLES_PER_SECOND_16K";
  if (n >= 8) return "DL_DAC12_SAMPLES_PER_SECOND_8K";
  if (n >= 4) return "DL_DAC12_SAMPLES_PER_SECOND_4K";
  if (n >= 2) return "DL_DAC12_SAMPLES_PER_SECOND_2K";
  return "DL_DAC12_SAMPLES_PER_SECOND_1K";
}
function mapDmaTrigger(src) {
  switch (src) {
    case "ADC1":
      return { enumName: "DMA_ADC1_EVT_GEN_BD_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "UART0_TX":
      return { enumName: "DMA_UART0_TX_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "UART0_RX":
      return { enumName: "DMA_UART0_RX_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "SPI0_TX":
      return { enumName: "DMA_SPI0_TX_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "SOFTWARE":
      return { enumName: "DMA_SW_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_INTERNAL" };
    default:
      return { enumName: "DMA_ADC0_EVT_GEN_BD_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
  }
}
function generateProjectCode(projectName, graph) {
  const drc = runSchematicDRC(graph);
  const clockNodes = graph.nodes.filter((n) => n.type === "sysclock");
  const vrefNodes = graph.nodes.filter((n) => n.type === "vref");
  const opaNodes = graph.nodes.filter((n) => n.type === "opa");
  const adcNodes = graph.nodes.filter((n) => n.type === "adc12");
  const dacNodes = graph.nodes.filter((n) => n.type === "dac12");
  const compNodes = graph.nodes.filter((n) => n.type === "comp");
  const timerNodes = graph.nodes.filter((n) => n.type === "timer_g");
  const pwmNodes = graph.nodes.filter((n) => n.type === "pwm_timer");
  const systickNodes = graph.nodes.filter((n) => n.type === "systick");
  const dmaNodes = graph.nodes.filter((n) => n.type === "dma");
  const rtcNodes = graph.nodes.filter((n) => n.type === "rtc");
  const logicNodes = graph.nodes.filter((n) => n.type === "logic_and" || n.type === "logic_or" || n.type === "logic_not");
  const ctrlRegNodes = graph.nodes.filter((n) => n.type === "ctrl_reg");
  const statRegNodes = graph.nodes.filter((n) => n.type === "stat_reg");
  const filterNodes = graph.nodes.filter((n) => n.type === "filter_lp");
  const mathaclNodes = graph.nodes.filter((n) => n.type === "mathacl");
  const pidNodes = graph.nodes.filter((n) => n.type === "pid");
  const compareNodes = graph.nodes.filter((n) => n.type === "compare");
  const uartNodes = graph.nodes.filter((n) => n.type === "uart");
  const i2cNodes = graph.nodes.filter((n) => n.type === "i2c");
  const spiNodes = graph.nodes.filter((n) => n.type === "spi");
  const mcanNodes = graph.nodes.filter((n) => n.type === "mcan");
  const isrNodes = graph.nodes.filter((n) => n.type === "isr_event");
  const taskNodes = graph.nodes.filter((n) => n.type === "rtos_task");
  const delayNodes = graph.nodes.filter((n) => n.type === "delay");
  const customCNodes = graph.nodes.filter((n) => n.type === "custom_c");
  const pinNodes = graph.nodes.filter((n) => n.type.startsWith("pin_"));
  const assignments = extractPinAssignments("local", graph);
  const mainClock = clockNodes[0];
  const requestedMhz = Number(mainClock?.params.mclkMhz ?? 80);
  const usePll = requestedMhz > 32 && mainClock?.params.source !== "SYSOSC";
  const pll = computeSyspllConfig(requestedMhz);
  const mclkMhz = usePll ? pll.actualMhz : Math.min(32, Math.max(4, requestedMhz));
  const mclkHz = mclkMhz * 1e6;
  const busClkHz = usePll ? Math.floor(mclkHz / 2) : mclkHz;
  const gpioIrqPins = pinNodes.filter(
    (n) => n.type === "pin_digital_in" && String(n.params.interrupt || "NONE") !== "NONE"
  );
  const hLines = [
    `/*`,
    ` * Generated deterministically (1:1) by MSP Low Code Studio`,
    ` * Project: ${projectName}`,
    ` * Target:  WeAct Studio MSPM0G3507SRHB (MCLK ${mclkMhz} MHz | BUSCLK ${busClkHz / 1e6} MHz)`,
    ` * SDK:     TI MSPM0 SDK DriverLib (CCS 21.0.0 / tiarmclang)`,
    ` * DRC:     ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)`,
    ` */`,
    `#ifndef ti_msp_dl_config_h`,
    `#define ti_msp_dl_config_h`,
    ``
  ];
  for (const err of drc.errors) {
    hLines.push(`#error "DRC [${err.code}]: ${err.message.replace(/"/g, "'")}"`);
  }
  if (drc.errors.length > 0) hLines.push(``);
  hLines.push(
    `#include <stdint.h>`,
    `#include <stdbool.h>`,
    `#include <ti/devices/msp/msp.h>`,
    `#include <ti/driverlib/driverlib.h>`,
    `#include <ti/driverlib/m0p/dl_core.h>`,
    ``,
    `#define CPUCLK_FREQ                            (${mclkHz}U)`,
    `#define BUSCLK_FREQ                            (${busClkHz}U)`,
    `#define POWER_STARTUP_DELAY                    (16U)`,
    ``
  );
  for (const node of pinNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const pin = String(node.pin || node.params.pin || "PA0").toUpperCase();
    const sig = String(node.signal || node.params.signal || "GPIO_OUT");
    hLines.push(`/* Pin: ${node.label} -> ${pin} (${sig}) */`);
    hLines.push(`#define ${id}_PORT                     (GPIOA)`);
    hLines.push(`#define ${id}_PIN                      (${pinToDlPin(pin)})`);
    hLines.push(`#define ${id}_IOMUX                    (${pinToIomuxDefine(pin)})`);
    hLines.push(`#define ${id}_IOMUX_FUNC               (${pinToSignalPf(pin, sig)})`);
    hLines.push(``);
  }
  for (const node of adcNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "ADC0");
    const ch = Math.max(0, Math.min(12, Number(node.params.channel ?? 0)));
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_IRQHandler          (${inst}_IRQHandler)`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`#define ${id}_ADCMEM_CH0               (DL_ADC12_MEM_IDX_0)`);
    hLines.push(`#define ${id}_INPUT_CHAN               (DL_ADC12_INPUT_CHAN_${ch})`);
    hLines.push(``);
  }
  for (const node of opaNodes) {
    hLines.push(`#define ${sanitizeCIdent(node.label).toUpperCase()}_INST                     (${String(node.params.instance || "OPA0")})`);
  }
  for (const node of dacNodes) {
    hLines.push(`#define ${sanitizeCIdent(node.label).toUpperCase()}_INST                     (${String(node.params.instance || "DAC0")})`);
  }
  for (const node of compNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "COMP0");
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
  }
  if (opaNodes.length || dacNodes.length || compNodes.length) hLines.push(``);
  for (const node of timerNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "TIMG0");
    const periodMs = Math.max(1, Number(node.params.periodMs ?? 100));
    const useLf = node.params.clockSrc === "LFCLK";
    const clkHz = useLf ? 32768 : busClkHz;
    const div = computeTimerDivider(clkHz, periodMs);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`#define ${id}_LOAD_VALUE               (${div.loadVal}U)`);
    hLines.push(``);
  }
  for (const node of pwmNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "TIMA0");
    const freqHz = Math.max(100, Number(node.params.freqHz ?? 1e4));
    const alignCenter = node.params.alignMode === "CENTER";
    const periodRaw = alignCenter ? Math.round(busClkHz / (2 * freqHz)) : Math.round(busClkHz / freqHz);
    const periodCounts = Math.max(1, Math.min(65535, periodRaw - 1));
    const dutyPct = Math.min(100, Math.max(0, Number(node.params.dutyPct ?? 50)));
    const ccVal = Math.round(periodCounts * dutyPct / 100);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_PERIOD_COUNTS            (${periodCounts}U)`);
    hLines.push(`#define ${id}_DEFAULT_CC               (${ccVal}U)`);
    hLines.push(``);
  }
  for (const node of systickNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const tickMs = Math.max(1, Number(node.params.tickMs ?? 1));
    const reload = Math.min(16777215, Math.max(1, Math.round(mclkHz / 1e3 * tickMs)));
    hLines.push(`#define ${id}_PERIOD_CYCLES            (${reload}U)`);
    hLines.push(``);
  }
  for (const node of dmaNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const ch = String(node.params.channel || "DMA_CH0").replace("DMA_CH", "");
    hLines.push(`#define ${id}_CHAN_ID                  (${ch}U)`);
    hLines.push(`#define ${id}_TRANSFER_LEN             (${Math.max(1, Number(node.params.transferSize ?? 64))}U)`);
    hLines.push(``);
  }
  for (const node of rtcNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    hLines.push(`#define ${id}_ALARM_SECONDS            (${Math.max(0, Math.min(59, Number(node.params.alarmSeconds ?? 30)))}U)`);
    hLines.push(``);
  }
  for (const node of uartNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "UART0");
    const baud = Math.max(1200, Number(node.params.baudRate ?? 115200));
    const divFloat = busClkHz / (16 * baud);
    const ibrd = Math.floor(divFloat);
    const fbrd = Math.round((divFloat - ibrd) * 64);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_BAUD_RATE                (${baud}U)`);
    hLines.push(`#define ${id}_IBRD_VAL                 (${ibrd}U)`);
    hLines.push(`#define ${id}_FBRD_VAL                 (${fbrd}U)`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(``);
  }
  for (const node of i2cNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "I2C0");
    const khz = Math.max(10, Number(node.params.busSpeedKhz ?? 400));
    const tpr = Math.max(1, Math.round(busClkHz / (20 * khz * 1e3)) - 1);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_TIMER_PERIOD             (${tpr}U)`);
    hLines.push(``);
  }
  for (const node of spiNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "SPI0");
    const mhz = Math.max(1, Number(node.params.bitRateMhz ?? 4));
    const scr = Math.max(0, Math.round(busClkHz / (2 * mhz * 1e6)) - 1);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_BITRATE_SCR              (${scr}U)`);
    hLines.push(``);
  }
  for (const node of mcanNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "CANFD0");
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_NOMINAL_KBPS             (${Number(node.params.nominalKbps ?? 500)}U)`);
    hLines.push(`#define ${id}_DATA_KBPS                (${Number(node.params.dataKbps ?? 2e3)}U)`);
    hLines.push(``);
  }
  for (const r of ctrlRegNodes) {
    hLines.push(`extern volatile uint32_t g_${sanitizeCIdent(r.label)};`);
  }
  for (const r of statRegNodes) {
    hLines.push(`extern volatile uint32_t g_${sanitizeCIdent(r.label)};`);
  }
  if (ctrlRegNodes.length || statRegNodes.length) hLines.push(``);
  if (systickNodes.length > 0 || taskNodes.length > 0 || delayNodes.some((d) => d.params.mode !== "BLOCKING")) {
    hLines.push(`extern volatile uint32_t g_systick_ms;`);
    hLines.push(``);
  }
  for (const node of filterNodes) {
    const id = sanitizeCIdent(node.label);
    const topo = String(node.params.topology || "BIQUAD_IIR");
    if (topo === "MOVING_AVG") {
      hLines.push(`typedef struct { int32_t buf[8]; uint8_t idx; int32_t sum; } ${id}_state_t;`);
    } else if (topo === "BIQUAD_IIR") {
      hLines.push(`typedef struct { int32_t z1; int32_t z2; int32_t b0; int32_t b1; int32_t b2; int32_t a1; int32_t a2; } ${id}_state_t;`);
    } else {
      hLines.push(`typedef struct { int32_t state; int32_t alpha_q15; } ${id}_state_t;`);
    }
    hLines.push(`extern ${id}_state_t g_${id};`);
    hLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample);`);
    hLines.push(``);
  }
  for (const node of pidNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`typedef struct { float kp; float ki; float kd; float integral; float prev_err; float out_max; } ${id}_state_t;`);
    hLines.push(`extern ${id}_state_t g_${id};`);
    hLines.push(`float ${id}_step(${id}_state_t *ctx, float setpoint, float feedback, float dt_s);`);
    hLines.push(``);
  }
  for (const node of mathaclNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`uint32_t ${id}_compute(uint32_t op1, uint32_t op2);`);
  }
  if (mathaclNodes.length > 0) hLines.push(``);
  for (const node of logicNodes) {
    const id = sanitizeCIdent(node.label);
    const is32 = node.params.width === "32-bit";
    if (node.type === "logic_not") {
      hLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a" : "bool a"});`);
    } else {
      hLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a, uint32_t b" : "bool a, bool b"});`);
    }
  }
  if (logicNodes.length > 0) hLines.push(``);
  for (const node of taskNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`extern volatile bool g_${id}_due;`);
    hLines.push(`void ${id}_run(void);`);
  }
  for (const node of delayNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(node.params.mode === "BLOCKING" ? `void ${id}_wait(void);` : `bool ${id}_elapsed(void);`);
  }
  if (taskNodes.length || delayNodes.length) hLines.push(``);
  hLines.push(`void SYSCFG_DL_init(void);`);
  hLines.push(`void SYSCFG_DL_SYSCTL_init(void);`);
  if (pinNodes.length > 0) hLines.push(`void SYSCFG_DL_GPIO_init(void);`);
  if (vrefNodes.length > 0) hLines.push(`void SYSCFG_DL_VREF_init(void);`);
  if (opaNodes.length > 0) hLines.push(`void SYSCFG_DL_OPA_init(void);`);
  if (adcNodes.length > 0) hLines.push(`void SYSCFG_DL_ADC12_init(void);`);
  if (dacNodes.length > 0) hLines.push(`void SYSCFG_DL_DAC12_init(void);`);
  if (compNodes.length > 0) hLines.push(`void SYSCFG_DL_COMP_init(void);`);
  if (timerNodes.length > 0 || pwmNodes.length > 0) hLines.push(`void SYSCFG_DL_Timer_init(void);`);
  if (systickNodes.length > 0) hLines.push(`void SYSCFG_DL_SYSTICK_init(void);`);
  if (dmaNodes.length > 0) hLines.push(`void SYSCFG_DL_DMA_init(void);`);
  if (rtcNodes.length > 0) hLines.push(`void SYSCFG_DL_RTC_init(void);`);
  if (mathaclNodes.length > 0) hLines.push(`void SYSCFG_DL_MATHACL_init(void);`);
  if (uartNodes.length > 0) hLines.push(`void SYSCFG_DL_UART_init(void);`);
  if (i2cNodes.length > 0) hLines.push(`void SYSCFG_DL_I2C_init(void);`);
  if (spiNodes.length > 0) hLines.push(`void SYSCFG_DL_SPI_init(void);`);
  if (mcanNodes.length > 0) hLines.push(`void SYSCFG_DL_MCAN_init(void);`);
  hLines.push(``, `#endif /* ti_msp_dl_config_h */`);
  const cLines = [`#include "ti_msp_dl_config.h"`, ``];
  if (usePll) {
    cLines.push(`static const DL_SYSCTL_SYSPLLConfig gSYSPLLConfig = {`);
    cLines.push(`    .inputFreq              = DL_SYSCTL_SYSPLL_INPUT_FREQ_16_32_MHZ,`);
    cLines.push(`    .rDivClk2x              = 1, /* Divide 160 MHz VCO by 2 -> 80 MHz CLK2X */`);
    cLines.push(`    .rDivClk1               = 0,`);
    cLines.push(`    .rDivClk0               = 0,`);
    cLines.push(`    .enableCLK2x            = DL_SYSCTL_SYSPLL_CLK2X_ENABLE,`);
    cLines.push(`    .enableCLK1             = DL_SYSCTL_SYSPLL_CLK1_DISABLE,`);
    cLines.push(`    .enableCLK0             = DL_SYSCTL_SYSPLL_CLK0_DISABLE,`);
    cLines.push(`    .sysPLLMCLK             = DL_SYSCTL_SYSPLL_MCLK_CLK2X,`);
    cLines.push(`    .sysPLLRef              = DL_SYSCTL_SYSPLL_REF_SYSOSC,`);
    cLines.push(`    .qDiv                   = ${pll.qdiv},`);
    cLines.push(`    .pDiv                   = DL_SYSCTL_SYSPLL_PDIV_2,`);
    cLines.push(`};`, ``);
  }
  for (const r of ctrlRegNodes) {
    const id = sanitizeCIdent(r.label);
    const val = sanitizeCLiteral(String(r.params.initValue ?? "0x00"));
    cLines.push(`volatile uint32_t g_${id} = ${val}U;`);
  }
  for (const r of statRegNodes) {
    cLines.push(`volatile uint32_t g_${sanitizeCIdent(r.label)} = 0U;`);
  }
  if (ctrlRegNodes.length || statRegNodes.length) cLines.push(``);
  if (systickNodes.length > 0 || taskNodes.length > 0 || delayNodes.some((d) => d.params.mode !== "BLOCKING")) {
    cLines.push(`volatile uint32_t g_systick_ms = 0U;`);
    for (const t of taskNodes) {
      cLines.push(`volatile bool g_${sanitizeCIdent(t.label)}_due = false;`);
    }
    cLines.push(``);
  }
  cLines.push(`void SYSCFG_DL_init(void) {`);
  cLines.push(`    SYSCFG_DL_SYSCTL_init();`);
  if (pinNodes.length > 0) cLines.push(`    SYSCFG_DL_GPIO_init();`);
  if (vrefNodes.length > 0) cLines.push(`    SYSCFG_DL_VREF_init();`);
  if (opaNodes.length > 0) cLines.push(`    SYSCFG_DL_OPA_init();`);
  if (adcNodes.length > 0) cLines.push(`    SYSCFG_DL_ADC12_init();`);
  if (dacNodes.length > 0) cLines.push(`    SYSCFG_DL_DAC12_init();`);
  if (compNodes.length > 0) cLines.push(`    SYSCFG_DL_COMP_init();`);
  if (timerNodes.length > 0 || pwmNodes.length > 0) cLines.push(`    SYSCFG_DL_Timer_init();`);
  if (dmaNodes.length > 0) cLines.push(`    SYSCFG_DL_DMA_init();`);
  if (rtcNodes.length > 0) cLines.push(`    SYSCFG_DL_RTC_init();`);
  if (mathaclNodes.length > 0) cLines.push(`    SYSCFG_DL_MATHACL_init();`);
  if (uartNodes.length > 0) cLines.push(`    SYSCFG_DL_UART_init();`);
  if (i2cNodes.length > 0) cLines.push(`    SYSCFG_DL_I2C_init();`);
  if (spiNodes.length > 0) cLines.push(`    SYSCFG_DL_SPI_init();`);
  if (mcanNodes.length > 0) cLines.push(`    SYSCFG_DL_MCAN_init();`);
  if (systickNodes.length > 0) cLines.push(`    SYSCFG_DL_SYSTICK_init();`);
  cLines.push(`}`, ``);
  cLines.push(`void SYSCFG_DL_SYSCTL_init(void) {`);
  cLines.push(`    DL_SYSCTL_setBORThreshold(DL_SYSCTL_BOR_THRESHOLD_LEVEL_0);`);
  cLines.push(`    DL_SYSCTL_setPowerPolicyRUN0SLEEP0();`);
  if (usePll) {
    cLines.push(`    DL_SYSCTL_setFlashWaitState(DL_SYSCTL_FLASH_WAIT_STATE_2);`);
    cLines.push(`    DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);`);
    cLines.push(`    DL_SYSCTL_configSYSPLL((DL_SYSCTL_SYSPLLConfig *) &gSYSPLLConfig);`);
    cLines.push(`    DL_SYSCTL_setULPCLKDivider(DL_SYSCTL_ULPCLK_DIV_2);`);
    cLines.push(`    DL_SYSCTL_setMCLKSource(SYSOSC, HSCLK, DL_SYSCTL_HSCLK_SOURCE_SYSPLL);`);
  } else {
    cLines.push(`    DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);`);
  }
  cLines.push(`}`, ``);
  if (pinNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_GPIO_init(void) {`);
    cLines.push(`    DL_GPIO_reset(GPIOA);`);
    cLines.push(`    DL_GPIO_enablePower(GPIOA);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    for (const node of pinNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      if (node.type === "pin_analog_in") {
        cLines.push(`    DL_GPIO_initPeripheralAnalogFunction(${id}_IOMUX);`);
      } else if (node.type === "pin_digital_in") {
        const pull = String(node.params.pull || "NONE");
        const res = pull === "PULL_UP" ? "DL_GPIO_RESISTOR_PULL_UP" : pull === "PULL_DOWN" ? "DL_GPIO_RESISTOR_PULL_DOWN" : "DL_GPIO_RESISTOR_NONE";
        cLines.push(`    DL_GPIO_initDigitalInputFeatures(${id}_IOMUX, DL_GPIO_INVERSION_DISABLE, ${res}, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        const irqMode = String(node.params.interrupt || "NONE");
        if (irqMode !== "NONE") {
          const pin = String(node.pin || node.params.pin || "PA0").toUpperCase();
          const dioNum = getPinMuxInfo(pin)?.dioNum ?? 0;
          const polEnum = irqMode === "RISE" ? `DL_GPIO_PIN_${dioNum}_EDGE_RISE` : irqMode === "FALL" ? `DL_GPIO_PIN_${dioNum}_EDGE_FALL` : `DL_GPIO_PIN_${dioNum}_EDGE_RISE_FALL`;
          const fn = dioNum < 16 ? "DL_GPIO_setLowerPinsPolarity" : "DL_GPIO_setUpperPinsPolarity";
          cLines.push(`    ${fn}(${id}_PORT, ${polEnum});`);
          cLines.push(`    DL_GPIO_clearInterruptStatus(${id}_PORT, ${id}_PIN);`);
          cLines.push(`    DL_GPIO_enableInterrupt(${id}_PORT, ${id}_PIN);`);
        }
      } else if (node.type === "pin_digital_out") {
        const drv = node.params.driveStrength === "HIGH" ? "DL_GPIO_DRIVE_STRENGTH_HIGH" : "DL_GPIO_DRIVE_STRENGTH_LOW";
        cLines.push(`    DL_GPIO_initDigitalOutputFeatures(${id}_IOMUX, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_NONE, ${drv}, DL_GPIO_HIZ_DISABLE);`);
        cLines.push(
          String(node.params.initialState) === "HIGH" ? `    DL_GPIO_setPins(${id}_PORT, ${id}_PIN);` : `    DL_GPIO_clearPins(${id}_PORT, ${id}_PIN);`
        );
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === "pin_pwm_out") {
        cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === "pin_uart") {
        const sig = String(node.signal || node.params.signal || "").toUpperCase();
        if (sig.includes("RX") || sig.includes("CTS")) {
          cLines.push(`    DL_GPIO_initPeripheralInputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        } else {
          cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
          cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
        }
      } else if (node.type === "pin_uart_rx" || node.type === "pin_mcan_rx") {
        cLines.push(`    DL_GPIO_initPeripheralInputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
      } else if (node.type === "pin_mcan_tx") {
        cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === "pin_i2c") {
        cLines.push(`    DL_GPIO_initPeripheralInputFunctionFeatures(${id}_IOMUX, ${id}_IOMUX_FUNC, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_PULL_UP, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        cLines.push(`    DL_GPIO_enableHiZ(${id}_IOMUX);`);
      } else {
        cLines.push(`    DL_GPIO_initPeripheralInputFunctionFeatures(${id}_IOMUX, ${id}_IOMUX_FUNC, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_NONE, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
      }
    }
    if (gpioIrqPins.length > 0) {
      cLines.push(`    NVIC_EnableIRQ(GPIOA_INT_IRQn);`);
    }
    cLines.push(`}`, ``);
  }
  if (vrefNodes.length > 0) {
    const v = String(vrefNodes[0].params.voltage || "1.4V");
    const isExt = v === "EXT";
    const vrefEnum = v === "2.5V" ? "DL_VREF_BUFCONFIG_OUTPUT_2_5V" : "DL_VREF_BUFCONFIG_OUTPUT_1_4V";
    cLines.push(`void SYSCFG_DL_VREF_init(void) {`);
    cLines.push(`    static const DL_VREF_ClockConfig clkCfg = {`);
    cLines.push(`        .clockSel    = DL_VREF_CLOCK_BUSCLK,`);
    cLines.push(`        .divideRatio = DL_VREF_CLOCK_DIVIDE_1,`);
    cLines.push(`    };`);
    cLines.push(`    static const DL_VREF_Config refCfg = {`);
    cLines.push(`        .vrefEnable     = ${isExt ? "DL_VREF_ENABLE_DISABLE" : "DL_VREF_ENABLE_ENABLE"},`);
    cLines.push(`        .bufConfig      = ${vrefEnum},`);
    cLines.push(`        .shModeEnable   = DL_VREF_SHMODE_DISABLE,`);
    cLines.push(`        .holdCycleCount = 0,`);
    cLines.push(`        .shCycleCount   = 0,`);
    cLines.push(`    };`);
    cLines.push(`    DL_VREF_reset(VREF);`);
    cLines.push(`    DL_VREF_enablePower(VREF);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`    DL_VREF_setClockConfig(VREF, (DL_VREF_ClockConfig *) &clkCfg);`);
    cLines.push(`    DL_VREF_configReference(VREF, (DL_VREF_Config *) &refCfg);`);
    cLines.push(`}`, ``);
  }
  if (opaNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_OPA_init(void) {`);
    for (const node of opaNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const mode = String(node.params.mode || "PGA");
      const g2 = Math.max(1, Number(node.params.gain || 4));
      let nsel = "DL_OPA_NSEL_RTAP";
      let msel = "DL_OPA_MSEL_GND";
      let gainEnum = `DL_OPA_GAIN_N${g2 - 1}_P${g2}`;
      if (mode === "BUFFER" || mode === "PGA" && g2 === 1) {
        nsel = "DL_OPA_NSEL_OUTPUT";
        msel = "DL_OPA_MSEL_OPEN";
        gainEnum = "DL_OPA_GAIN_N0_P1";
      } else if (mode === "GENERAL") {
        nsel = "DL_OPA_NSEL_IN0_NEG";
        msel = "DL_OPA_MSEL_OPEN";
        gainEnum = "DL_OPA_GAIN_N0_P1";
      }
      const gbw = node.params.gbwp === "LOW" ? "DL_OPA_GBW_LOW" : "DL_OPA_GBW_HIGH";
      cLines.push(`    static const DL_OPA_Config cfg_${id} = {`);
      cLines.push(`        .pselChannel    = DL_OPA_PSEL_IN0_POS,`);
      cLines.push(`        .nselChannel    = ${nsel},`);
      cLines.push(`        .mselChannel    = ${msel},`);
      cLines.push(`        .gain           = ${gainEnum},`);
      cLines.push(`        .outputPinState = DL_OPA_OUTPUT_PIN_ENABLED,`);
      cLines.push(`        .choppingMode   = DL_OPA_CHOPPING_MODE_DISABLE,`);
      cLines.push(`    };`);
      cLines.push(`    DL_OPA_reset(${id}_INST);`);
      cLines.push(`    DL_OPA_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_OPA_init(${id}_INST, (DL_OPA_Config *) &cfg_${id});`);
      cLines.push(`    DL_OPA_setGainBandwidth(${id}_INST, ${gbw});`);
      if (node.params.railToRail !== false) {
        cLines.push(`    DL_OPA_enableRailToRailInput(${id}_INST);`);
      }
      cLines.push(`    DL_OPA_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (adcNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_ADC12_init(void) {`);
    for (const node of adcNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const res = String(node.params.resolution || "12-bit");
      const resEnum = res === "8-bit" ? "DL_ADC12_SAMP_CONV_RES_8_BIT" : res === "10-bit" ? "DL_ADC12_SAMP_CONV_RES_10_BIT" : "DL_ADC12_SAMP_CONV_RES_12_BIT";
      const vrefConnected = getConnectedSources(graph, node.id, "vref").length > 0;
      const vrefSrc = String(node.params.vrefSource || "VREF_INTERNAL");
      const vrefSel = vrefSrc === "VREF_EXT" ? "DL_ADC12_REFERENCE_VOLTAGE_EXTREF" : vrefConnected || vrefSrc === "VREF_INTERNAL" ? "DL_ADC12_REFERENCE_VOLTAGE_INTREF" : "DL_ADC12_REFERENCE_VOLTAGE_VDDA";
      const avg = Number(node.params.averaging || 1);
      const avgEnum = avg > 1 ? "DL_ADC12_AVERAGING_MODE_ENABLED" : "DL_ADC12_AVERAGING_MODE_DISABLED";
      cLines.push(`    static const DL_ADC12_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_ADC12_CLOCK_SYSOSC,`);
      cLines.push(`        .divideRatio = DL_ADC12_CLOCK_DIVIDE_8,`);
      cLines.push(`        .freqRange   = DL_ADC12_CLOCK_FREQ_RANGE_24_TO_32,`);
      cLines.push(`    };`);
      cLines.push(`    DL_ADC12_reset(${id}_INST);`);
      cLines.push(`    DL_ADC12_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_ADC12_setClockConfig(${id}_INST, (DL_ADC12_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_ADC12_initSingleSampleMode(${id}_INST, DL_ADC12_REPEAT_MODE_ENABLED, DL_ADC12_SAMPLING_SOURCE_AUTO, DL_ADC12_TRIG_SRC_SOFTWARE, DL_ADC12_SAMP_CONV_RES_12_BIT, DL_ADC12_SAMP_CONV_DATA_FORMAT_UNSIGNED);`);
      cLines.push(`    DL_ADC12_setResolution(${id}_INST, ${resEnum});`);
      if (avg > 1) {
        cLines.push(`    DL_ADC12_configHwAverage(${id}_INST, DL_ADC12_HW_AVG_NUM_ACC_${avg}, DL_ADC12_HW_AVG_DEN_DIV_BY_${avg});`);
      }
      cLines.push(`    DL_ADC12_setSampleTime0(${id}_INST, ${Math.max(1, Math.round(Number(node.params.sampleTimeNs ?? 500) / 250))}U);`);
      cLines.push(`    DL_ADC12_configConversionMem(${id}_INST, ${id}_ADCMEM_CH0, ${id}_INPUT_CHAN, ${vrefSel}, DL_ADC12_SAMPLE_TIMER_SOURCE_SCOMP0, ${avgEnum}, DL_ADC12_BURN_OUT_SOURCE_DISABLED, DL_ADC12_TRIGGER_MODE_AUTO_NEXT, DL_ADC12_WINDOWS_COMP_MODE_DISABLE);`);
      if (node.params.enableIrq !== false) {
        cLines.push(`    DL_ADC12_clearInterruptStatus(${id}_INST, DL_ADC12_INTERRUPT_MEM0_RESULT_LOADED);`);
        cLines.push(`    DL_ADC12_enableInterrupt(${id}_INST, DL_ADC12_INTERRUPT_MEM0_RESULT_LOADED);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_ADC12_enableConversions(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (dacNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_DAC12_init(void) {`);
    for (const node of dacNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const hasVref = getConnectedSources(graph, node.id, "vref").length > 0;
      const srEnum = mapDacSampleRate(node.params.sampleRateKsps);
      cLines.push(`    static const DL_DAC12_Config cfg_${id} = {`);
      cLines.push(`        .outputEnable              = DL_DAC12_OUTPUT_ENABLED,`);
      cLines.push(`        .resolution                = DL_DAC12_RESOLUTION_12BIT,`);
      cLines.push(`        .representation            = DL_DAC12_REPRESENTATION_BINARY,`);
      cLines.push(`        .voltageReferenceSource    = ${hasVref ? "DL_DAC12_VREF_SOURCE_VEREFP_VEREFN" : "DL_DAC12_VREF_SOURCE_VDDA_VSSA"},`);
      cLines.push(`        .amplifierSetting          = ${node.params.outputBuffer !== false ? "DL_DAC12_AMP_ON" : "DL_DAC12_AMP_OFF_0V"},`);
      cLines.push(`        .fifoEnable                = DL_DAC12_FIFO_DISABLED,`);
      cLines.push(`        .fifoTriggerSource         = DL_DAC12_FIFO_TRIGGER_SAMPLETIMER,`);
      cLines.push(`        .dmaTriggerEnable          = DL_DAC12_DMA_TRIGGER_DISABLED,`);
      cLines.push(`        .dmaTriggerThreshold       = DL_DAC12_FIFO_THRESHOLD_ONE_QTR_EMPTY,`);
      cLines.push(`        .sampleTimeGeneratorEnable = DL_DAC12_SAMPLETIMER_ENABLE,`);
      cLines.push(`        .sampleRate                = ${srEnum},`);
      cLines.push(`    };`);
      cLines.push(`    DL_DAC12_reset(${id}_INST);`);
      cLines.push(`    DL_DAC12_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_DAC12_init(${id}_INST, (DL_DAC12_Config *) &cfg_${id});`);
      cLines.push(`    DL_DAC12_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (compNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_COMP_init(void) {`);
    for (const node of compNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const hyst = String(node.params.hysteresis || "20mV");
      const hystEnum = hyst === "NONE" ? "DL_COMP_HYSTERESIS_NONE" : hyst === "10mV" ? "DL_COMP_HYSTERESIS_10" : hyst === "30mV" ? "DL_COMP_HYSTERESIS_30" : "DL_COMP_HYSTERESIS_20";
      const speedEnum = node.params.speedMode === "ULP" ? "DL_COMP_MODE_ULP" : "DL_COMP_MODE_FAST";
      cLines.push(`    static const DL_COMP_Config cfg_${id} = {`);
      cLines.push(`        .channelEnable = DL_COMP_ENABLE_CHANNEL_POS,`);
      cLines.push(`        .mode          = ${speedEnum},`);
      cLines.push(`        .negChannel    = DL_COMP_IMSEL_CHANNEL_0,`);
      cLines.push(`        .posChannel    = DL_COMP_IPSEL_CHANNEL_0,`);
      cLines.push(`        .hysteresis    = ${hystEnum},`);
      cLines.push(`        .polarity      = DL_COMP_POLARITY_NON_INV,`);
      cLines.push(`    };`);
      cLines.push(`    DL_COMP_reset(${id}_INST);`);
      cLines.push(`    DL_COMP_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_COMP_init(${id}_INST, (DL_COMP_Config *) &cfg_${id});`);
      if (getConnectedTargets(graph, node.id, "isr").some((n) => n.type === "isr_event")) {
        cLines.push(`    DL_COMP_clearInterruptStatus(${id}_INST, DL_COMP_INTERRUPT_OUTPUT_EDGE);`);
        cLines.push(`    DL_COMP_enableInterrupt(${id}_INST, DL_COMP_INTERRUPT_OUTPUT_EDGE);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_COMP_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (timerNodes.length > 0 || pwmNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_Timer_init(void) {`);
    for (const node of timerNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const periodMs = Math.max(1, Number(node.params.periodMs ?? 100));
      const useLf = node.params.clockSrc === "LFCLK";
      const div = computeTimerDivider(useLf ? 32768 : busClkHz, periodMs);
      cLines.push(`    static const DL_TimerG_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = ${useLf ? "DL_TIMER_CLOCK_LFCLK" : "DL_TIMER_CLOCK_BUSCLK"},`);
      cLines.push(`        .divideRatio = ${div.divRatioEnum},`);
      cLines.push(`        .prescale    = ${div.prescale}U,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_TimerG_TimerConfig cfg_${id} = {`);
      cLines.push(`        .period     = ${id}_LOAD_VALUE,`);
      cLines.push(`        .timerMode  = ${node.params.autoReload !== false ? "DL_TIMER_TIMER_MODE_PERIODIC" : "DL_TIMER_TIMER_MODE_ONE_SHOT"},`);
      cLines.push(`        .startTimer = DL_TIMER_START,`);
      cLines.push(`    };`);
      cLines.push(`    DL_TimerG_reset(${id}_INST);`);
      cLines.push(`    DL_TimerG_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_TimerG_setClockConfig(${id}_INST, (DL_TimerG_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_TimerG_initTimerMode(${id}_INST, (DL_TimerG_TimerConfig *) &cfg_${id});`);
      cLines.push(`    DL_TimerG_enableInterrupt(${id}_INST, DL_TIMERG_INTERRUPT_ZERO_EVENT);`);
      cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      cLines.push(`    DL_TimerG_enableClock(${id}_INST);`);
    }
    for (const node of pwmNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const inst = String(node.params.instance || "TIMA0").toUpperCase();
      const isTimG = inst.startsWith("TIMG");
      const api = isTimG ? "DL_TimerG" : "DL_TimerA";
      const ccEnum = node.params.ccChannel === "CC1" ? "DL_TIMER_CC_1_INDEX" : "DL_TIMER_CC_0_INDEX";
      const outMode = node.params.ccChannel === "CC1" ? "DL_TIMER_CC_OCTL_INIT_VAL_LOW" : "DL_TIMER_CC_OCTL_INIT_VAL_LOW";
      const alignEnum = node.params.alignMode === "CENTER" ? "DL_TIMER_PWM_MODE_CENTER_ALIGN" : "DL_TIMER_PWM_MODE_EDGE_ALIGN";
      cLines.push(`    static const ${api}_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_TIMER_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_TIMER_CLOCK_DIVIDE_1,`);
      cLines.push(`        .prescale    = 0U,`);
      cLines.push(`    };`);
      cLines.push(`    static const ${api}_PWMConfig cfg_${id} = {`);
      cLines.push(`        .pwmMode           = ${alignEnum},`);
      cLines.push(`        .period            = ${id}_PERIOD_COUNTS,`);
      if (!isTimG) {
        cLines.push(`        .isTimerWithFourCC = ${inst === "TIMA0" ? "true" : "false"},`);
      }
      cLines.push(`        .startTimer        = DL_TIMER_START,`);
      cLines.push(`    };`);
      cLines.push(`    ${api}_reset(${id}_INST);`);
      cLines.push(`    ${api}_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    ${api}_setClockConfig(${id}_INST, (${api}_ClockConfig *) &clk_${id});`);
      cLines.push(`    ${api}_initPWMMode(${id}_INST, (${api}_PWMConfig *) &cfg_${id});`);
      cLines.push(`    ${api}_setCaptureCompareOutCtl(${id}_INST, ${outMode}, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, ${ccEnum});`);
      cLines.push(`    ${api}_setCaptureCompareUpdateMethod(${id}_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, ${ccEnum});`);
      cLines.push(`    ${api}_setCaptureCompareValue(${id}_INST, ${id}_DEFAULT_CC, ${ccEnum});`);
      const hasPwm1 = getConnectedTargets(graph, node.id, "pwm1").length > 0;
      if (hasPwm1 && ccEnum !== "DL_TIMER_CC_1_INDEX") {
        cLines.push(`    ${api}_setCaptureCompareOutCtl(${id}_INST, DL_TIMER_CC_OCTL_INIT_VAL_LOW, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, DL_TIMER_CC_1_INDEX);`);
        cLines.push(`    ${api}_setCaptureCompareUpdateMethod(${id}_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, DL_TIMER_CC_1_INDEX);`);
        cLines.push(`    ${api}_setCaptureCompareValue(${id}_INST, ${id}_DEFAULT_CC, DL_TIMER_CC_1_INDEX);`);
      }
      if (getConnectedTargets(graph, node.id, "isr").some((n) => n.type === "isr_event")) {
        const irqFlag = isTimG ? "DL_TIMERG_INTERRUPT_ZERO_EVENT" : "DL_TIMERA_INTERRUPT_ZERO_EVENT";
        cLines.push(`    ${api}_enableInterrupt(${id}_INST, ${irqFlag});`);
        cLines.push(`    NVIC_EnableIRQ(${inst}_INT_IRQn);`);
      }
      cLines.push(`    ${api}_enableClock(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (systickNodes.length > 0) {
    const st = systickNodes[0];
    const id = sanitizeCIdent(st.label).toUpperCase();
    cLines.push(`void SYSCFG_DL_SYSTICK_init(void) {`);
    if (st.params.enableIrq !== false) {
      cLines.push(`    DL_SYSTICK_config(${id}_PERIOD_CYCLES);`);
    } else {
      cLines.push(`    DL_SYSTICK_setPeriod(${id}_PERIOD_CYCLES);`);
      cLines.push(`    DL_SYSTICK_enable();`);
    }
    cLines.push(`}`, ``);
    if (st.params.enableIrq !== false) {
      cLines.push(`void SysTick_Handler(void) {`);
      cLines.push(`    g_systick_ms++;`);
      for (const t of taskNodes) {
        const tid = sanitizeCIdent(t.label);
        const p = Math.max(1, Number(t.params.periodMs ?? 10));
        cLines.push(`    if ((g_systick_ms % ${p}U) == 0U) { g_${tid}_due = true; }`);
      }
      cLines.push(`}`, ``);
    }
  }
  if (dmaNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_DMA_init(void) {`);
    for (const node of dmaNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const mode = String(node.params.mode || "REPEAT_SINGLE");
      const modeEnum = mode === "SINGLE" ? "DL_DMA_SINGLE_TRANSFER_MODE" : mode === "BLOCK" ? "DL_DMA_SINGLE_BLOCK_TRANSFER_MODE" : "DL_DMA_FULL_CH_REPEAT_SINGLE_TRANSFER_MODE";
      const trig = mapDmaTrigger(String(node.params.triggerSource || "ADC0"));
      cLines.push(`    static const DL_DMA_Config cfg_${id} = {`);
      cLines.push(`        .transferMode   = ${modeEnum},`);
      cLines.push(`        .extendedMode   = DL_DMA_NORMAL_MODE,`);
      cLines.push(`        .destIncrement  = DL_DMA_ADDR_INCREMENT,`);
      cLines.push(`        .srcIncrement   = DL_DMA_ADDR_UNCHANGED,`);
      cLines.push(`        .destWidth      = DL_DMA_WIDTH_HALF_WORD,`);
      cLines.push(`        .srcWidth       = DL_DMA_WIDTH_HALF_WORD,`);
      cLines.push(`        .trigger        = ${trig.enumName},`);
      cLines.push(`        .triggerType    = ${trig.triggerType},`);
      cLines.push(`    };`);
      cLines.push(`    DL_DMA_initChannel(DMA, ${id}_CHAN_ID, (DL_DMA_Config *) &cfg_${id});`);
      cLines.push(`    DL_DMA_setTransferSize(DMA, ${id}_CHAN_ID, ${id}_TRANSFER_LEN);`);
      if (getConnectedTargets(graph, node.id, "done").some((n) => n.type === "isr_event")) {
        cLines.push(`    DL_DMA_enableInterrupt(DMA, DL_DMA_INTERRUPT_CHANNEL0 << ${id}_CHAN_ID);`);
        cLines.push(`    NVIC_EnableIRQ(DMA_INT_IRQn);`);
      }
      cLines.push(`    DL_DMA_enableChannel(DMA, ${id}_CHAN_ID);`);
    }
    cLines.push(`}`, ``);
  }
  if (rtcNodes.length > 0) {
    const node = rtcNodes[0];
    const id = sanitizeCIdent(node.label).toUpperCase();
    const isBcd = node.params.format === "BCD";
    cLines.push(`void SYSCFG_DL_RTC_init(void) {`);
    cLines.push(`    static const DL_RTC_Calendar initCal = {`);
    cLines.push(`        .seconds    = 0x00,`);
    cLines.push(`        .minutes    = 0x00,`);
    cLines.push(`        .hours      = 0x00,`);
    cLines.push(`        .dayOfWeek  = 0x01,`);
    cLines.push(`        .dayOfMonth = 0x01,`);
    cLines.push(`        .month      = 0x01,`);
    cLines.push(`        .year       = ${isBcd ? "0x2026" : "2026"},`);
    cLines.push(`    };`);
    cLines.push(`    DL_RTC_enablePower(RTC);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`    DL_RTC_setClockDivider(RTC, DL_RTC_CLOCK_DIVIDE_1);`);
    cLines.push(`    DL_RTC_initCalendar(RTC, (DL_RTC_Calendar *) &initCal, ${isBcd ? "DL_RTC_FORMAT_BCD" : "DL_RTC_FORMAT_BINARY"});`);
    cLines.push(`    DL_RTC_enableInterrupt(RTC, DL_RTC_INTERRUPT_CALENDAR_ALARM1);`);
    cLines.push(`    DL_RTC_enableClockControl(RTC);`);
    cLines.push(`    NVIC_EnableIRQ(RTC_INT_IRQn);`);
    cLines.push(`    (void)${id}_ALARM_SECONDS;`);
    cLines.push(`}`, ``);
  }
  if (mathaclNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_MATHACL_init(void) {`);
    cLines.push(`    DL_MathACL_reset(MATHACL);`);
    cLines.push(`    DL_MathACL_enablePower(MATHACL);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`}`, ``);
    for (const node of mathaclNodes) {
      const id = sanitizeCIdent(node.label);
      const op = String(node.params.operation || "SQRT");
      const qType = node.params.format === "IQ24" ? "DL_MATHACL_Q_TYPE_Q24" : "DL_MATHACL_Q_TYPE_Q15";
      const opEnum = op === "SINCOS" ? "DL_MATHACL_OP_TYPE_SINCOS" : op === "DIV" ? "DL_MATHACL_OP_TYPE_DIV" : op === "ATAN2" ? "DL_MATHACL_OP_TYPE_ATAN2" : "DL_MATHACL_OP_TYPE_SQRT";
      cLines.push(`uint32_t ${id}_compute(uint32_t op1, uint32_t op2) {`);
      cLines.push(`    static const DL_MathACL_operationConfig cfg = {`);
      cLines.push(`        .opType      = ${opEnum},`);
      cLines.push(`        .opSign      = DL_MATHACL_OPSIGN_UNSIGNED,`);
      cLines.push(`        .iterations  = 31,`);
      cLines.push(`        .scaleFactor = 0,`);
      cLines.push(`        .qType       = ${qType},`);
      cLines.push(`    };`);
      if (op === "DIV") {
        cLines.push(`    DL_MathACL_startDivOperation(MATHACL, &cfg, op1, op2);`);
      } else if (op === "SINCOS") {
        cLines.push(`    (void)op2;`);
        cLines.push(`    DL_MathACL_startSinCosOperation(MATHACL, &cfg, op1);`);
      } else if (op === "ATAN2") {
        cLines.push(`    DL_MathACL_startAtan2Operation(MATHACL, &cfg, op1, op2);`);
      } else {
        cLines.push(`    (void)op2;`);
        cLines.push(`    DL_MathACL_startSqrtOperation(MATHACL, &cfg, op1);`);
      }
      cLines.push(`    DL_MathACL_waitForOperation(MATHACL);`);
      cLines.push(`    return DL_MathACL_getResultOne(MATHACL);`);
      cLines.push(`}`, ``);
    }
  }
  if (uartNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_UART_init(void) {`);
    for (const node of uartNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const parity = String(node.params.parity || "NONE");
      const parityEnum = parity === "EVEN" ? "DL_UART_MAIN_PARITY_EVEN" : parity === "ODD" ? "DL_UART_MAIN_PARITY_ODD" : "DL_UART_MAIN_PARITY_NONE";
      const wordEnum = String(node.params.dataBits || "8") === "7" ? "DL_UART_MAIN_WORD_LENGTH_7_BITS" : "DL_UART_MAIN_WORD_LENGTH_8_BITS";
      const stopEnum = String(node.params.stopBits || "1") === "2" ? "DL_UART_MAIN_STOP_BITS_TWO" : "DL_UART_MAIN_STOP_BITS_ONE";
      cLines.push(`    static const DL_UART_Main_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_UART_MAIN_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_UART_MAIN_CLOCK_DIVIDE_RATIO_1,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_UART_Main_Config cfg_${id} = {`);
      cLines.push(`        .mode        = DL_UART_MAIN_MODE_NORMAL,`);
      cLines.push(`        .direction   = DL_UART_MAIN_DIRECTION_TX_RX,`);
      cLines.push(`        .flowControl = DL_UART_MAIN_FLOW_CONTROL_NONE,`);
      cLines.push(`        .parity      = ${parityEnum},`);
      cLines.push(`        .wordLength  = ${wordEnum},`);
      cLines.push(`        .stopBits    = ${stopEnum},`);
      cLines.push(`    };`);
      cLines.push(`    DL_UART_Main_reset(${id}_INST);`);
      cLines.push(`    DL_UART_Main_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_UART_Main_setClockConfig(${id}_INST, (DL_UART_Main_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_UART_Main_init(${id}_INST, (DL_UART_Main_Config *) &cfg_${id});`);
      cLines.push(`    DL_UART_Main_setOversampling(${id}_INST, DL_UART_OVERSAMPLING_RATE_16X);`);
      cLines.push(`    DL_UART_Main_setBaudRateDivisor(${id}_INST, ${id}_IBRD_VAL, ${id}_FBRD_VAL);`);
      if (getConnectedTargets(graph, node.id, "isr").some((n) => n.type === "isr_event")) {
        cLines.push(`    DL_UART_Main_clearInterruptStatus(${id}_INST, DL_UART_MAIN_INTERRUPT_RX);`);
        cLines.push(`    DL_UART_Main_enableInterrupt(${id}_INST, DL_UART_MAIN_INTERRUPT_RX);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_UART_Main_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (i2cNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_I2C_init(void) {`);
    for (const node of i2cNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      cLines.push(`    static const DL_I2C_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_I2C_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_I2C_CLOCK_DIVIDE_1,`);
      cLines.push(`    };`);
      cLines.push(`    DL_I2C_reset(${id}_INST);`);
      cLines.push(`    DL_I2C_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_I2C_setClockConfig(${id}_INST, (DL_I2C_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_I2C_setAnalogGlitchFilterPulseWidth(${id}_INST, DL_I2C_ANALOG_GLITCH_FILTER_WIDTH_50NS);`);
      if (String(node.params.role || "CONTROLLER") === "TARGET") {
        cLines.push(`    DL_I2C_enableTarget(${id}_INST);`);
      } else {
        cLines.push(`    DL_I2C_resetControllerTransfer(${id}_INST);`);
        cLines.push(`    DL_I2C_setTimerPeriod(${id}_INST, ${id}_TIMER_PERIOD);`);
        cLines.push(`    DL_I2C_enableController(${id}_INST);`);
      }
    }
    cLines.push(`}`, ``);
  }
  if (spiNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_SPI_init(void) {`);
    for (const node of spiNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const fmt = String(node.params.frameFormat || "MOTO4_POL0_PHA0");
      const modeEnum = node.params.mode === "PERIPHERAL" ? "DL_SPI_MODE_PERIPHERAL" : "DL_SPI_MODE_CONTROLLER";
      cLines.push(`    static const DL_SPI_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_SPI_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_SPI_CLOCK_DIVIDE_RATIO_1,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_SPI_Config cfg_${id} = {`);
      cLines.push(`        .mode          = ${modeEnum},`);
      cLines.push(`        .frameFormat   = DL_SPI_FRAME_FORMAT_${fmt},`);
      cLines.push(`        .parity        = DL_SPI_PARITY_NONE,`);
      cLines.push(`        .dataSize      = DL_SPI_DATA_SIZE_8,`);
      cLines.push(`        .bitOrder      = DL_SPI_BIT_ORDER_MSB_FIRST,`);
      cLines.push(`        .chipSelectPin = DL_SPI_CHIP_SELECT_0,`);
      cLines.push(`    };`);
      cLines.push(`    DL_SPI_reset(${id}_INST);`);
      cLines.push(`    DL_SPI_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_SPI_setClockConfig(${id}_INST, (DL_SPI_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_SPI_init(${id}_INST, (DL_SPI_Config *) &cfg_${id});`);
      if (modeEnum === "DL_SPI_MODE_CONTROLLER") {
        cLines.push(`    DL_SPI_setBitRateSerialClockDivider(${id}_INST, ${id}_BITRATE_SCR);`);
      }
      cLines.push(`    DL_SPI_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (mcanNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_MCAN_init(void) {`);
    for (const node of mcanNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const nomKbps = Math.max(125, Number(node.params.nominalKbps ?? 500));
      const dataKbps = Math.max(500, Number(node.params.dataKbps ?? 2e3));
      const nomPresc = Math.max(0, Math.round(4e4 / (nomKbps * 20)) - 1);
      const dataPresc = Math.max(0, Math.round(4e4 / (dataKbps * 10)) - 1);
      cLines.push(`    static const DL_MCAN_BitTimingParams bitTimes_${id} = {`);
      cLines.push(`        .nomRatePrescalar   = ${nomPresc}U,`);
      cLines.push(`        .nomTimeSeg1        = 14U,`);
      cLines.push(`        .nomTimeSeg2        = 3U,`);
      cLines.push(`        .nomSynchJumpWidth  = 3U,`);
      cLines.push(`        .dataRatePrescalar  = ${dataPresc}U,`);
      cLines.push(`        .dataTimeSeg1       = 6U,`);
      cLines.push(`        .dataTimeSeg2       = 1U,`);
      cLines.push(`        .dataSynchJumpWidth = 1U,`);
      cLines.push(`    };`);
      cLines.push(`    DL_MCAN_reset(${id}_INST);`);
      cLines.push(`    DL_MCAN_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_MCAN_setClockDivider(${id}_INST, DL_MCAN_CCLK_DIV_1);`);
      cLines.push(`    DL_MCAN_setOpMode(${id}_INST, DL_MCAN_OPERATION_MODE_SW_INIT);`);
      cLines.push(`    while (DL_MCAN_getOpMode(${id}_INST) != DL_MCAN_OPERATION_MODE_SW_INIT) {}`);
      cLines.push(`    DL_MCAN_setBitTime(${id}_INST, (DL_MCAN_BitTimingParams *) &bitTimes_${id});`);
      cLines.push(`    DL_MCAN_setOpMode(${id}_INST, DL_MCAN_OPERATION_MODE_NORMAL);`);
    }
    cLines.push(`}`, ``);
  }
  for (const node of logicNodes) {
    const id = sanitizeCIdent(node.label);
    const is32 = node.params.width === "32-bit";
    if (node.type === "logic_not") {
      cLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a" : "bool a"}) {`);
      cLines.push(`    return ${is32 ? "~a" : "!a"};`);
      cLines.push(`}`, ``);
    } else if (node.type === "logic_and") {
      cLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a, uint32_t b" : "bool a, bool b"}) {`);
      cLines.push(`    return ${is32 ? "(a & b)" : "(a && b)"};`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a, uint32_t b" : "bool a, bool b"}) {`);
      cLines.push(`    return ${is32 ? "(a | b)" : "(a || b)"};`);
      cLines.push(`}`, ``);
    }
  }
  for (const node of filterNodes) {
    const id = sanitizeCIdent(node.label);
    const topo = String(node.params.topology || "BIQUAD_IIR");
    const alpha = Math.max(1, Math.min(32767, Number(node.params.alphaQ15 ?? 4096)));
    if (topo === "MOVING_AVG") {
      cLines.push(`${id}_state_t g_${id} = { .buf = {0}, .idx = 0, .sum = 0 };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    ctx->sum -= ctx->buf[ctx->idx];`);
      cLines.push(`    ctx->buf[ctx->idx] = sample;`);
      cLines.push(`    ctx->sum += sample;`);
      cLines.push(`    ctx->idx = (uint8_t)((ctx->idx + 1U) & 7U);`);
      cLines.push(`    return ctx->sum >> 3;`);
      cLines.push(`}`, ``);
    } else if (topo === "BIQUAD_IIR") {
      cLines.push(`${id}_state_t g_${id} = { .z1 = 0, .z2 = 0, .b0 = 2048, .b1 = 4096, .b2 = 2048, .a1 = -16384, .a2 = 8192 };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    int32_t out = ((ctx->b0 * sample) + ctx->z1) >> 15;`);
      cLines.push(`    ctx->z1 = (ctx->b1 * sample) - (ctx->a1 * out) + ctx->z2;`);
      cLines.push(`    ctx->z2 = (ctx->b2 * sample) - (ctx->a2 * out);`);
      cLines.push(`    return out;`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`${id}_state_t g_${id} = { .state = 0, .alpha_q15 = ${alpha} };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    ctx->state += ((sample - ctx->state) * ctx->alpha_q15) >> 15;`);
      cLines.push(`    return ctx->state;`);
      cLines.push(`}`, ``);
    }
  }
  for (const node of pidNodes) {
    const id = sanitizeCIdent(node.label);
    const kp = Number(node.params.kp ?? 1.2);
    const ki = Number(node.params.ki ?? 0.05);
    const kd = Number(node.params.kd ?? 0.01);
    const max = Number(node.params.outMax ?? 1e3);
    cLines.push(`${id}_state_t g_${id} = { .kp = ${kp}f, .ki = ${ki}f, .kd = ${kd}f, .integral = 0.0f, .prev_err = 0.0f, .out_max = ${max}f };`);
    cLines.push(`float ${id}_step(${id}_state_t *ctx, float setpoint, float feedback, float dt_s) {`);
    cLines.push(`    float err = setpoint - feedback;`);
    cLines.push(`    ctx->integral += err * dt_s;`);
    cLines.push(`    float deriv = (dt_s > 0.0f) ? ((err - ctx->prev_err) / dt_s) : 0.0f;`);
    cLines.push(`    ctx->prev_err = err;`);
    cLines.push(`    float u = (ctx->kp * err) + (ctx->ki * ctx->integral) + (ctx->kd * deriv);`);
    cLines.push(`    if (u > ctx->out_max) u = ctx->out_max;`);
    cLines.push(`    if (u < -ctx->out_max) u = -ctx->out_max;`);
    cLines.push(`    return u;`);
    cLines.push(`}`, ``);
  }
  for (const t of taskNodes) {
    const id = sanitizeCIdent(t.label);
    cLines.push(`void ${id}_run(void) {`);
    cLines.push(`    ${String(t.params.taskCode || "/* Periodic task body */").trim()}`);
    cLines.push(`}`, ``);
  }
  for (const d of delayNodes) {
    const id = sanitizeCIdent(d.label);
    const ms = Math.max(1, Number(d.params.delayMs ?? 50));
    if (d.params.mode === "BLOCKING") {
      const cycles = Math.round(mclkHz / 1e3 * ms);
      cLines.push(`void ${id}_wait(void) {`);
      cLines.push(`    delay_cycles(${cycles}U);`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`bool ${id}_elapsed(void) {`);
      cLines.push(`    static uint32_t last_ms = 0U;`);
      cLines.push(`    if ((uint32_t)(g_systick_ms - last_ms) >= ${ms}U) {`);
      cLines.push(`        last_ms = g_systick_ms;`);
      cLines.push(`        return true;`);
      cLines.push(`    }`);
      cLines.push(`    return false;`);
      cLines.push(`}`, ``);
    }
  }
  for (const adc of adcNodes) {
    const adcId = sanitizeCIdent(adc.label).toUpperCase();
    const inst = String(adc.params.instance || "ADC0");
    const dataTargets = getConnectedTargets(graph, adc.id, "data");
    const connectedFilters = dataTargets.filter((n) => n.type === "filter_lp");
    const connectedCompares = [
      ...dataTargets.filter((n) => n.type === "compare"),
      ...connectedFilters.flatMap((f) => getConnectedTargets(graph, f.id, "out").filter((n) => n.type === "compare"))
    ];
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_ADC12_getPendingInterrupt(${adcId}_INST)) {`);
    cLines.push(`        case DL_ADC12_IIDX_MEM0_RESULT_LOADED: {`);
    cLines.push(`            uint16_t raw_val = DL_ADC12_getMemResult(${adcId}_INST, ${adcId}_ADCMEM_CH0);`);
    if (connectedFilters.length > 0) {
      const f = connectedFilters[0];
      const fId = sanitizeCIdent(f.label);
      cLines.push(`            int32_t filtered = ${fId}_apply(&g_${fId}, (int32_t)raw_val);`);
      if (connectedCompares.length > 0) {
        const cmp = connectedCompares[0];
        const op = String(cmp.params.operator || ">");
        const thresh = Number(cmp.params.threshold ?? 2048);
        const connectedIsrs = getConnectedTargets(graph, cmp.id, "isr").filter((n) => n.type === "isr_event");
        cLines.push(`            if (filtered ${op} ${thresh}) {`);
        if (connectedIsrs.length > 0) {
          for (const isr of connectedIsrs) {
            const code = String(isr.params.handlerCode || "").trim();
            cLines.push(`                /* ${isr.label} */`);
            if (code) cLines.push(`                ${code}`);
          }
        } else if (uartNodes.length > 0) {
          const uId = sanitizeCIdent(uartNodes[0].label).toUpperCase();
          cLines.push(`                DL_UART_Main_transmitData(${uId}_INST, (uint8_t)(filtered >> 4));`);
        } else {
          cLines.push(`                __NOP();`);
        }
        cLines.push(`            }`);
      } else {
        cLines.push(`            (void)filtered;`);
      }
    } else if (connectedCompares.length > 0) {
      const cmp = connectedCompares[0];
      const op = String(cmp.params.operator || ">");
      const thresh = Number(cmp.params.threshold ?? 2048);
      cLines.push(`            if (raw_val ${op} ${thresh}) {`);
      cLines.push(`                __NOP();`);
      cLines.push(`            }`);
    } else {
      cLines.push(`            (void)raw_val;`);
    }
    const eocIsrs = getConnectedTargets(graph, adc.id, "eoc").filter((n) => n.type === "isr_event");
    for (const isr of eocIsrs) {
      const code = String(isr.params.handlerCode || "").trim();
      cLines.push(`            /* ${isr.label} */`);
      if (code) cLines.push(`            ${code}`);
    }
    cLines.push(`            break;`);
    cLines.push(`        }`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  if (gpioIrqPins.length > 0) {
    cLines.push(`void GROUP1_IRQHandler(void) {`);
    cLines.push(`    uint32_t pending = DL_GPIO_getEnabledInterruptStatus(GPIOA, 0xFFFFFFFFU);`);
    for (const gp of gpioIrqPins) {
      const id = sanitizeCIdent(gp.label).toUpperCase();
      cLines.push(`    if (pending & ${id}_PIN) {`);
      cLines.push(`        DL_GPIO_clearInterruptStatus(${id}_PORT, ${id}_PIN);`);
      cLines.push(`    }`);
    }
    cLines.push(`}`, ``);
  }
  for (const tg of timerNodes) {
    const inst = String(tg.params.instance || "TIMG0");
    const id = sanitizeCIdent(tg.label).toUpperCase();
    const isrs = getConnectedTargets(graph, tg.id, "isr").filter((n) => n.type === "isr_event");
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    if (DL_TimerG_getPendingInterrupt(${id}_INST) == DL_TIMER_IIDX_ZERO) {`);
    if (isrs.length > 0) {
      for (const isr of isrs) {
        cLines.push(`        /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
          cLines.push(`        ${line}`);
        }
      }
    } else {
      cLines.push(`        __NOP();`);
    }
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  for (const pw of pwmNodes) {
    const isrs = getConnectedTargets(graph, pw.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const inst = String(pw.params.instance || "TIMA0").toUpperCase();
    const api = inst.startsWith("TIMG") ? "DL_TimerG" : "DL_TimerA";
    const id = sanitizeCIdent(pw.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    if (${api}_getPendingInterrupt(${id}_INST) == DL_TIMER_IIDX_ZERO) {`);
    for (const isr of isrs) {
      cLines.push(`        /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`        ${line}`);
      }
    }
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  for (const cp of compNodes) {
    const isrs = getConnectedTargets(graph, cp.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const inst = String(cp.params.instance || "COMP0").toUpperCase();
    const id = sanitizeCIdent(cp.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_COMP_getPendingInterrupt(${id}_INST)) {`);
    cLines.push(`        case DL_COMP_IIDX_OUTPUT_EDGE:`);
    for (const isr of isrs) {
      cLines.push(`            /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`            ${line}`);
      }
    }
    cLines.push(`            break;`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  for (const u of uartNodes) {
    const isrs = getConnectedTargets(graph, u.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const inst = String(u.params.instance || "UART0").toUpperCase();
    const id = sanitizeCIdent(u.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_UART_Main_getPendingInterrupt(${id}_INST)) {`);
    cLines.push(`        case DL_UART_MAIN_IIDX_RX: {`);
    for (const isr of isrs) {
      cLines.push(`            /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`            ${line}`);
      }
    }
    cLines.push(`            break;`);
    cLines.push(`        }`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  const dmaWithIsr = dmaNodes.filter(
    (d) => getConnectedTargets(graph, d.id, "done").some((n) => n.type === "isr_event")
  );
  if (dmaWithIsr.length > 0) {
    cLines.push(`void DMA_IRQHandler(void) {`);
    cLines.push(`    switch (DL_DMA_getPendingInterrupt(DMA)) {`);
    for (const d of dmaWithIsr) {
      const ch = String(d.params.channel || "DMA_CH0").replace("DMA_CH", "");
      const isrs = getConnectedTargets(graph, d.id, "done").filter((n) => n.type === "isr_event");
      cLines.push(`        case DL_DMA_IIDX_CH${ch}:`);
      for (const isr of isrs) {
        cLines.push(`            /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
          cLines.push(`            ${line}`);
        }
      }
      cLines.push(`            break;`);
    }
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  if (rtcNodes.length > 0) {
    const rtcIsrs = getConnectedTargets(graph, rtcNodes[0].id, "alarm").filter((n) => n.type === "isr_event");
    if (rtcIsrs.length > 0) {
      cLines.push(`void RTC_IRQHandler(void) {`);
      cLines.push(`    switch (DL_RTC_getPendingInterrupt(RTC)) {`);
      cLines.push(`        case DL_RTC_IIDX_ALARM1:`);
      for (const isr of rtcIsrs) {
        cLines.push(`            /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
          cLines.push(`            ${line}`);
        }
      }
      cLines.push(`            break;`);
      cLines.push(`        default: break;`);
      cLines.push(`    }`);
      cLines.push(`}`, ``);
    }
  }
  for (const mc of mcanNodes) {
    const isrs = getConnectedTargets(graph, mc.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const id = sanitizeCIdent(mc.label).toUpperCase();
    cLines.push(`void CANFD0_IRQHandler(void) {`);
    cLines.push(`    uint32_t status = DL_MCAN_getIntrStatus(${id}_INST);`);
    cLines.push(`    DL_MCAN_clearIntrStatus(${id}_INST, status, DL_MCAN_INTR_SRC_RX_FIFO0_NEW_MSG);`);
    for (const isr of isrs) {
      cLines.push(`    /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`    ${line}`);
      }
    }
    cLines.push(`}`, ``);
  }
  const routedTypes = /* @__PURE__ */ new Set(["compare", "adc12", "timer_g", "pwm_timer", "comp", "uart", "dma", "rtc", "mcan"]);
  for (const isr of isrNodes) {
    const incoming = getConnectedSources(graph, isr.id, "in");
    if (incoming.some((n) => routedTypes.has(n.type))) continue;
    const fn = sanitizeCIdent(isr.label);
    cLines.push(`void ${fn}_Handler(void) {`);
    cLines.push(`    ${String(isr.params.handlerCode || "__NOP();").trim()}`);
    cLines.push(`}`, ``);
  }
  const mainLines = [
    `#include "ti_msp_dl_config.h"`,
    ``,
    `int main(void) {`,
    `    SYSCFG_DL_init();`,
    ``
  ];
  if (adcNodes.length > 0) {
    const adcId = sanitizeCIdent(adcNodes[0].label).toUpperCase();
    mainLines.push(`    DL_ADC12_startConversion(${adcId}_INST);`);
  }
  mainLines.push(``, `    while (1) {`);
  for (const t of taskNodes) {
    const tid = sanitizeCIdent(t.label);
    mainLines.push(`        if (g_${tid}_due) {`);
    mainLines.push(`            g_${tid}_due = false;`);
    mainLines.push(`            ${tid}_run();`);
    mainLines.push(`        }`);
  }
  for (const custom of customCNodes) {
    mainLines.push(`        /* Custom Block: ${custom.label} */`);
    mainLines.push(`        {`);
    mainLines.push(`            uint32_t in = 0U;`);
    for (const line of String(custom.params.code || "").split("\n")) {
      mainLines.push(`            ${line}`);
    }
    mainLines.push(`            (void)in;`);
    mainLines.push(`        }`);
  }
  if (taskNodes.length === 0 && customCNodes.length === 0) {
    mainLines.push(`        __WFI();`);
  }
  mainLines.push(`    }`, `}`);
  const sysLines = [
    `/**`,
    ` * TI SysConfig script generated 1:1 from MSP Low Code Studio`,
    ` * Project: ${projectName}`,
    ` * Target:  MSPM0G3507SRHB (VQFN-32)`,
    ` * DRC:     ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)`,
    ` */`,
    `const SYSCTL = scripting.addModule("/ti/driverlib/SYSCTL");`,
    `SYSCTL.clockTreeEn = true;`,
    `SYSCTL.forceDefaultClkConfig = true;`,
    `SYSCTL.MCLKSource = "${usePll ? "HSCLK" : "SYSOSC"}";`,
    ...usePll ? [`SYSCTL.HSCLKSource = "SYSPLL";`] : [],
    ``
  ];
  if (pinNodes.length > 0) {
    sysLines.push(`const GPIO = scripting.addModule("/ti/driverlib/GPIO", {}, false);`);
    pinNodes.forEach((p, idx) => {
      const pin = String(p.pin || p.params.pin || "PA0").toUpperCase();
      const dioNum = getPinMuxInfo(pin)?.dioNum ?? 0;
      sysLines.push(`const GPIO${idx + 1} = GPIO.addInstance();`);
      sysLines.push(`GPIO${idx + 1}.$name = "${sanitizeCIdent(p.label)}";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins.create(1);`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].$name = "PIN_0";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].assignedPort = "PORTA";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].assignedPin = "${dioNum}";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].direction = "${p.type.includes("in") ? "INPUT" : "OUTPUT"}";`);
      if (p.type === "pin_digital_in" && p.params.pull && p.params.pull !== "NONE") {
        sysLines.push(`GPIO${idx + 1}.associatedPins[0].internalResistor = "${p.params.pull}";`);
      }
      if (p.type === "pin_digital_out" && p.params.initialState === "HIGH") {
        sysLines.push(`GPIO${idx + 1}.associatedPins[0].initialValue = "SET";`);
      }
    });
    sysLines.push(``);
  }
  for (const a2 of vrefNodes) {
    sysLines.push(`const VREF = scripting.addModule("/ti/driverlib/VREF");`);
    sysLines.push(
      `VREF.basicIntVolt = "${a2.params.voltage === "2.5V" ? "DL_VREF_BUFCONFIG_OUTPUT_2_5V" : "DL_VREF_BUFCONFIG_OUTPUT_1_4V"}";`
    );
  }
  for (const a2 of adcNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/ADC12").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "ADC0"}";`);
    sysLines.push(`${id}.adcMem0chansel = "DL_ADC12_INPUT_CHAN_${Number(a2.params.channel ?? 0)}";`);
  }
  for (const a2 of opaNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/OPA").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "OPA0"}";`);
    sysLines.push(`${id}.cfg0Gain = "${String(a2.params.gain || "4")}";`);
  }
  for (const a2 of dacNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/DAC12").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
  }
  for (const a2 of compNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/COMP").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "COMP0"}";`);
  }
  for (const a2 of timerNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/TIMER").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "TIMG0"}";`);
    sysLines.push(`${id}.timerPeriod = "${Number(a2.params.periodMs ?? 100)} ms";`);
  }
  for (const a2 of pwmNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/PWM").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "TIMA0"}";`);
  }
  for (const a2 of uartNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/UART").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "UART0"}";`);
    sysLines.push(`${id}.targetBaudRate = ${Number(a2.params.baudRate || 115200)};`);
  }
  for (const a2 of i2cNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/I2C").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "I2C0"}";`);
    sysLines.push(`${id}.basicControllerStandardBusSpeed = ${Number(a2.params.busSpeedKhz || 400) * 1e3};`);
  }
  for (const a2 of spiNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/SPI").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "SPI0"}";`);
    sysLines.push(`${id}.targetBitRate = ${Number(a2.params.bitRateMhz || 4) * 1e6};`);
  }
  for (const a2 of mcanNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/MCAN").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
  }
  if (mathaclNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/MATHACL");`);
  if (systickNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/SYSTICK");`);
  if (rtcNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/RTC");`);
  if (dmaNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/DMA");`);
  if (assignments.length > 0) {
    sysLines.push(``, `/* Active Pin Assignments (${assignments.length}) */`);
    for (const asgn of assignments) {
      sysLines.push(`/* ${asgn.pinName} -> ${asgn.signal} (${asgn.label}) */`);
    }
  }
  return {
    configH: hLines.join("\n") + "\n",
    configC: cLines.join("\n") + "\n",
    mainC: mainLines.join("\n") + "\n",
    syscfg: sysLines.join("\n") + "\n"
  };
}

// server/db/index.ts
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import fs2 from "node:fs";
import path2 from "node:path";

// server/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  pinAssignments: () => pinAssignments,
  projects: () => projects,
  schematics: () => schematics,
  settings: () => settings
});
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
var settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  ccsPath: text("ccs_path").notNull().default(""),
  sdkPath: text("sdk_path").notNull().default(""),
  sysconfigPath: text("sysconfig_path").notNull().default(""),
  workspaceDir: text("workspace_dir").notNull(),
  defaultProbe: text("default_probe").notNull().default("jlink"),
  swdClockKhz: integer("swd_clock_khz").notNull().default(4e3),
  jlinkPath: text("jlink_path").notNull().default(""),
  openocdPath: text("openocd_path").notNull().default(""),
  dslitePath: text("dslite_path").notNull().default(""),
  bslCliPath: text("bsl_cli_path").notNull().default(""),
  uartPort: text("uart_port").notNull().default(""),
  uartBaud: integer("uart_baud").notNull().default(115200),
  updatedAt: text("updated_at").notNull()
});
var projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  targetMcu: text("target_mcu").notNull().default("MSPM0G3507SRHB"),
  workspacePath: text("workspace_path").notNull(),
  lastOpenedAt: text("last_opened_at").notNull(),
  createdAt: text("created_at").notNull()
});
var schematics = sqliteTable("schematics", {
  projectId: text("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  graphJson: text("graph_json").notNull(),
  updatedAt: text("updated_at").notNull()
});
var pinAssignments = sqliteTable("pin_assignments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  pinName: text("pin_name").notNull(),
  peripheral: text("peripheral").notNull(),
  signal: text("signal").notNull(),
  direction: text("direction").notNull(),
  label: text("label").notNull(),
  isLocked: integer("is_locked", { mode: "boolean" }).notNull().default(true)
});

// server/workspace.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
var DEFAULT_WORKSPACE_FOLDER_NAME = "MSP Low-Code Studio Workspace";
function isPathInsideDir(targetPath, parentDir) {
  const norm = (p) => process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p);
  const resolvedTarget = norm(targetPath);
  const resolvedParent = norm(parentDir);
  return resolvedTarget === resolvedParent || resolvedTarget.startsWith(resolvedParent + path.sep);
}
function getDefaultWorkspaceDir(appDir2 = process.cwd()) {
  const envOverride = process.env.MLC_WORKSPACE_DIR?.trim();
  if (envOverride && !isPathInsideDir(envOverride, appDir2)) {
    return path.resolve(envOverride);
  }
  const homeCandidate = path.join(os.homedir(), DEFAULT_WORKSPACE_FOLDER_NAME);
  if (!isPathInsideDir(homeCandidate, appDir2)) {
    return path.resolve(homeCandidate);
  }
  return path.resolve(path.dirname(path.resolve(appDir2)), DEFAULT_WORKSPACE_FOLDER_NAME);
}
function assertWorkspaceOutsideApp(candidateDir, appDir2 = process.cwd()) {
  const resolved = path.resolve(candidateDir);
  if (isPathInsideDir(resolved, appDir2)) {
    throw new Error(
      `Project workspace directory must be outside the application folder (${path.resolve(appDir2)}). Choose a folder such as ${getDefaultWorkspaceDir(appDir2)}.`
    );
  }
  return resolved;
}
function sanitizeSlug(input) {
  const base = input.toLowerCase().replace(/\.mlc$/i, "").replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return base || "mspm0_project";
}
function resolveSafeSubpath(baseDir, childName) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, childName);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Resolved path escapes configured workspace directory.");
  }
  return resolvedTarget;
}
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}
function writeProjectFilesToDisk(projectDir, schematic, generated) {
  ensureDir(projectDir);
  ensureDir(path.join(projectDir, "build"));
  fs.writeFileSync(path.join(projectDir, "schematic.mlc.json"), JSON.stringify(schematic, null, 2), "utf8");
  fs.writeFileSync(path.join(projectDir, "project.syscfg"), generated.syscfg, "utf8");
  fs.writeFileSync(path.join(projectDir, "ti_msp_dl_config.h"), generated.configH, "utf8");
  fs.writeFileSync(path.join(projectDir, "ti_msp_dl_config.c"), generated.configC, "utf8");
  fs.writeFileSync(path.join(projectDir, "main.c"), generated.mainC, "utf8");
}
function removeProjectFolderSafe(workspaceDir, projectDir) {
  const resolvedBase = path.resolve(workspaceDir);
  const resolvedTarget = path.resolve(projectDir);
  if (resolvedTarget.startsWith(resolvedBase + path.sep) && fs.existsSync(resolvedTarget)) {
    fs.rmSync(resolvedTarget, { recursive: true, force: true });
  }
}

// server/db/index.ts
var appDir = path2.resolve(process.cwd());
var dataDir = path2.join(appDir, "data");
var defaultWorkspaceDir = getDefaultWorkspaceDir(appDir);
ensureDir(dataDir);
ensureDir(defaultWorkspaceDir);
var dbFile = path2.join(dataDir, "msp_low_code_studio.db");
var sqlite = new Database(dbFile);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
var db = drizzle(sqlite, { schema: schema_exports });
function initDatabase() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY,
      ccs_path TEXT NOT NULL DEFAULT '',
      sdk_path TEXT NOT NULL DEFAULT '',
      sysconfig_path TEXT NOT NULL DEFAULT '',
      workspace_dir TEXT NOT NULL,
      default_probe TEXT NOT NULL DEFAULT 'jlink',
      swd_clock_khz INTEGER NOT NULL DEFAULT 4000,
      jlink_path TEXT NOT NULL DEFAULT '',
      openocd_path TEXT NOT NULL DEFAULT '',
      dslite_path TEXT NOT NULL DEFAULT '',
      bsl_cli_path TEXT NOT NULL DEFAULT '',
      uart_port TEXT NOT NULL DEFAULT '',
      uart_baud INTEGER NOT NULL DEFAULT 115200,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      target_mcu TEXT NOT NULL DEFAULT 'MSPM0G3507SRHB',
      workspace_path TEXT NOT NULL,
      last_opened_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schematics (
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      graph_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pin_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      pin_name TEXT NOT NULL,
      peripheral TEXT NOT NULL,
      signal TEXT NOT NULL,
      direction TEXT NOT NULL,
      label TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 1
    );
  `);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existingSettings = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!existingSettings) {
    db.insert(settings).values({
      id: 1,
      ccsPath: "",
      sdkPath: "",
      sysconfigPath: "",
      workspaceDir: defaultWorkspaceDir,
      defaultProbe: "jlink",
      swdClockKhz: 4e3,
      jlinkPath: "",
      openocdPath: "",
      dslitePath: "",
      bslCliPath: "",
      uartPort: "",
      uartBaud: 115200,
      updatedAt: now
    }).run();
  } else if (isPathInsideDir(existingSettings.workspaceDir, appDir)) {
    db.update(settings).set({ workspaceDir: defaultWorkspaceDir, updatedAt: now }).where(eq(settings.id, 1)).run();
  }
  const activeSettings = db.select().from(settings).where(eq(settings.id, 1)).get();
  const targetWorkspaceRoot = activeSettings && !isPathInsideDir(activeSettings.workspaceDir, appDir) ? activeSettings.workspaceDir : defaultWorkspaceDir;
  ensureDir(targetWorkspaceRoot);
  const existingProjects = db.select().from(projects).all();
  for (const proj of existingProjects) {
    if (isPathInsideDir(proj.workspacePath, appDir)) {
      const nextProjectDir = resolveSafeSubpath(targetWorkspaceRoot, proj.slug);
      ensureDir(nextProjectDir);
      if (fs2.existsSync(proj.workspacePath) && path2.resolve(proj.workspacePath) !== path2.resolve(nextProjectDir)) {
        fs2.cpSync(proj.workspacePath, nextProjectDir, { recursive: true, force: false });
      }
      db.update(projects).set({ workspacePath: nextProjectDir }).where(eq(projects.id, proj.id)).run();
    }
  }
  if (existingProjects.length === 0) {
    const starterId = "mspm0g3507_industrial_io";
    const starterSlug = "mspm0g3507_industrial_io";
    const starterName = "mspm0g3507_industrial_io.mlc";
    const projectDir = resolveSafeSubpath(defaultWorkspaceDir, starterSlug);
    const starterGraph = createStarterSchematic();
    const generated = generateProjectCode(starterName, starterGraph);
    const pins = extractPinAssignments(starterId, starterGraph);
    db.insert(projects).values({
      id: starterId,
      name: starterName,
      slug: starterSlug,
      targetMcu: MCU_INFO.partNumber,
      workspacePath: projectDir,
      lastOpenedAt: now,
      createdAt: now
    }).run();
    db.insert(schematics).values({
      projectId: starterId,
      graphJson: JSON.stringify(starterGraph),
      updatedAt: now
    }).run();
    for (const p of pins) {
      db.insert(pinAssignments).values({
        projectId: starterId,
        pinName: p.pinName,
        peripheral: p.peripheral,
        signal: p.signal,
        direction: p.direction,
        label: p.label,
        isLocked: p.isLocked
      }).run();
    }
    writeProjectFilesToDisk(projectDir, starterGraph, generated);
  }
}

// server/toolchain.ts
import { spawn } from "node:child_process";
import fs3 from "node:fs";
import os2 from "node:os";
import path3 from "node:path";
function makeLog(channel, stream, text2, projectId) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    channel,
    stream,
    text: text2,
    projectId
  };
}
function findExecutableInPath(names) {
  const pathEnv = process.env.PATH || "";
  const dirs = pathEnv.split(path3.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path3.join(dir, name);
      if (fs3.existsSync(candidate) && fs3.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }
  return "";
}
function firstExisting(candidates) {
  for (const c of candidates) {
    if (c && fs3.existsSync(c)) return c;
  }
  return "";
}
function listMatchingSubdirs(parent, prefix) {
  if (!parent || !fs3.existsSync(parent)) return [];
  try {
    return fs3.readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith(prefix.toLowerCase())).map((d) => path3.join(parent, d.name)).sort().reverse();
  } catch {
    return [];
  }
}
function detectToolchain() {
  const platform = os2.platform();
  const isWin = platform === "win32";
  const exe = isWin ? ".exe" : "";
  const home = os2.homedir();
  const tiRoots = isWin ? ["C:\\ti", path3.join(home, "ti")] : [path3.join(home, "ti"), "/opt/ti", "/Applications/ti"];
  const ccsCandidates = [];
  const sdkCandidates = [];
  const syscfgCandidates = [];
  for (const root of tiRoots) {
    for (const d of listMatchingSubdirs(root, "ccs21")) ccsCandidates.push(d);
    for (const d of listMatchingSubdirs(root, "ccs")) ccsCandidates.push(d);
    for (const d of listMatchingSubdirs(root, "mspm0_sdk")) sdkCandidates.push(d);
    for (const d of listMatchingSubdirs(root, "sysconfig")) {
      syscfgCandidates.push(path3.join(d, isWin ? "sysconfig_cli.bat" : "sysconfig_cli.sh"));
    }
  }
  const ccsPath = firstExisting(ccsCandidates);
  const tiarmclangPath = findExecutableInPath([`tiarmclang${exe}`]) || firstExisting(
    ccsCandidates.flatMap((ccs) => [
      path3.join(ccs, "ccs", "tools", "compiler", "ti-cgt-armllvm_4.0.1.LTS", "bin", `tiarmclang${exe}`),
      path3.join(ccs, "ccs", "tools", "compiler", "ti-cgt-armllvm_4.0.0.LTS", "bin", `tiarmclang${exe}`),
      path3.join(ccs, "ccs", "tools", "compiler", "ti-cgt-armllvm_3.2.2.LTS", "bin", `tiarmclang${exe}`)
    ])
  );
  const sysconfigPath = findExecutableInPath([isWin ? "sysconfig_cli.bat" : "sysconfig_cli.sh", "sysconfig_cli"]) || firstExisting([
    ...syscfgCandidates,
    ...ccsCandidates.map(
      (ccs) => path3.join(ccs, "ccs", "utils", "sysconfig_1.22.0", isWin ? "sysconfig_cli.bat" : "sysconfig_cli.sh")
    )
  ]);
  const sdkPath = firstExisting(sdkCandidates);
  const jlinkPath = findExecutableInPath(isWin ? ["JLink.exe"] : ["JLinkExe"]) || firstExisting(
    isWin ? ["C:\\Program Files\\SEGGER\\JLink\\JLink.exe", "C:\\Program Files (x86)\\SEGGER\\JLink\\JLink.exe"] : ["/usr/bin/JLinkExe", "/usr/local/bin/JLinkExe", "/opt/SEGGER/JLink/JLinkExe"]
  );
  const openocdPath = findExecutableInPath([`openocd${exe}`]) || firstExisting(
    isWin ? ["C:\\Program Files\\OpenOCD\\bin\\openocd.exe"] : ["/usr/bin/openocd", "/usr/local/bin/openocd", "/opt/homebrew/bin/openocd"]
  );
  const dslitePath = findExecutableInPath([`DSLite${exe}`]) || firstExisting(
    ccsCandidates.map(
      (ccs) => path3.join(ccs, "ccs", "ccs_base", "DebugServer", "bin", isWin ? "DSLite.exe" : "DSLite")
    )
  );
  const bslCliPath = findExecutableInPath([`MSPM0_BSL_GUI${exe}`, "mspm0-bsl", "bsl-scripter"]) || firstExisting(
    sdkCandidates.map((sdk) => path3.join(sdk, "tools", "bsl", "BSL_GUI_exe", "MSPM0_BSL_GUI.exe"))
  );
  return {
    platform,
    ccsPath,
    tiarmclangPath,
    sysconfigPath,
    sdkPath,
    jlinkPath,
    openocdPath,
    dslitePath,
    bslCliPath,
    detected: {
      ccs: Boolean(ccsPath),
      tiarmclang: Boolean(tiarmclangPath),
      sysconfig: Boolean(sysconfigPath),
      sdk: Boolean(sdkPath),
      jlink: Boolean(jlinkPath),
      openocd: Boolean(openocdPath),
      dslite: Boolean(dslitePath),
      bslCli: Boolean(bslCliPath)
    }
  };
}
function resolveTiarmclangFromSettings(settings2) {
  const isWin = os2.platform() === "win32";
  const exe = isWin ? ".exe" : "";
  if (settings2.ccsPath) {
    const directCompilerDir = path3.join(settings2.ccsPath, "ccs", "tools", "compiler");
    const clangDirs = listMatchingSubdirs(directCompilerDir, "ti-cgt-armllvm");
    for (const d of clangDirs) {
      const bin = path3.join(d, "bin", `tiarmclang${exe}`);
      if (fs3.existsSync(bin)) return bin;
    }
    const direct = path3.join(settings2.ccsPath, "bin", `tiarmclang${exe}`);
    if (fs3.existsSync(direct)) return direct;
  }
  return detectToolchain().tiarmclangPath;
}
function resolveSysconfigFromSettings(settings2) {
  if (settings2.sysconfigPath && fs3.existsSync(settings2.sysconfigPath)) {
    return settings2.sysconfigPath;
  }
  return detectToolchain().sysconfigPath;
}
async function runProcess(command, args, cwd, projectId, emit) {
  emit(makeLog("terminal", "command", `$ ${command} ${args.join(" ")}`, projectId));
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        shell: false,
        windowsHide: true
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emit(makeLog("terminal", "error", message, projectId));
      resolve({ code: -1, stdout: "", stderr: message });
      return;
    }
    child.stdout.on("data", (chunk) => {
      const text2 = chunk.toString("utf8");
      stdout += text2;
      for (const line of text2.split(/\r?\n/)) {
        if (line.trim()) emit(makeLog("terminal", "stdout", line, projectId));
      }
    });
    child.stderr.on("data", (chunk) => {
      const text2 = chunk.toString("utf8");
      stderr += text2;
      for (const line of text2.split(/\r?\n/)) {
        if (line.trim()) emit(makeLog("terminal", "stderr", line, projectId));
      }
    });
    child.on("error", (err) => {
      stderr += err.message;
      emit(makeLog("terminal", "error", `Process launch error: ${err.message}`, projectId));
      resolve({ code: -1, stdout, stderr });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}
function parseCompilerProblems(output) {
  const problems = [];
  const lines = output.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const m = /^(.+?):(\d+):(\d+):\s+(error|warning|fatal error):\s+(.+)$/i.exec(line.trim());
    if (m) {
      problems.push({
        id: `cmp-${idx}`,
        severity: m[4].toLowerCase().includes("warning") ? "warning" : "error",
        source: "compiler",
        file: path3.basename(m[1]),
        line: Number(m[2]),
        column: Number(m[3]),
        message: m[5]
      });
    } else if (/^error:/i.test(line.trim()) || /conflict/i.test(line.trim())) {
      problems.push({
        id: `gen-${idx}`,
        severity: "error",
        source: "sysconfig",
        message: line.trim()
      });
    }
  });
  return problems;
}
function parseMemoryMap(mapPath) {
  if (!fs3.existsSync(mapPath)) return { flash: null, sram: null };
  try {
    const text2 = fs3.readFileSync(mapPath, "utf8");
    const flashMatch = /FLASH\s+[0-9a-fA-F]+\s+[0-9a-fA-F]+\s+([0-9a-fA-F]+)/.exec(text2);
    const sramMatch = /SRAM\s+[0-9a-fA-F]+\s+[0-9a-fA-F]+\s+([0-9a-fA-F]+)/.exec(text2);
    return {
      flash: flashMatch ? parseInt(flashMatch[1], 16) : null,
      sram: sramMatch ? parseInt(sramMatch[1], 16) : null
    };
  } catch {
    return { flash: null, sram: null };
  }
}
async function runSysConfigValidation(settings2, projectId, projectDir, emit) {
  const syscfgPath = path3.join(projectDir, "project.syscfg");
  const cli = resolveSysconfigFromSettings(settings2);
  if (!cli) {
    const msg = "TI SysConfig CLI (sysconfig_cli) was not detected on this host machine. Configure the SysConfig path in Settings to run real hardware constraint solving.";
    emit(makeLog("output", "stderr", msg, projectId));
    return {
      success: false,
      invokedCli: false,
      conflicts: [],
      warnings: [
        {
          id: "syscfg-missing",
          severity: "warning",
          source: "sysconfig",
          message: msg,
          file: "project.syscfg"
        }
      ],
      rawOutput: msg,
      missingTool: "sysconfig_cli"
    };
  }
  const args = ["-d", MCU_INFO.partNumber, "-o", path3.join(projectDir, "build"), syscfgPath];
  if (settings2.sdkPath && fs3.existsSync(settings2.sdkPath)) {
    const productJson = path3.join(settings2.sdkPath, ".metadata", "product.json");
    if (fs3.existsSync(productJson)) {
      args.unshift("-s", productJson);
    }
  }
  const res = await runProcess(cli, args, projectDir, projectId, emit);
  const combined = `${res.stdout}
${res.stderr}`.trim();
  const parsed = parseCompilerProblems(combined);
  const conflicts = parsed.filter((p) => p.severity === "error");
  const warnings = parsed.filter((p) => p.severity === "warning");
  return {
    success: res.code === 0 && conflicts.length === 0,
    invokedCli: true,
    conflicts,
    warnings,
    rawOutput: combined
  };
}
async function runCcsBuild(settings2, projectId, projectDir, emit) {
  const clang = resolveTiarmclangFromSettings(settings2);
  const buildDir = path3.join(projectDir, "build");
  fs3.mkdirSync(buildDir, { recursive: true });
  if (!clang) {
    const msg = "Code Composer Studio 21.0.0 compiler (tiarmclang) was not found on this host machine. Set your local CCS 21.0.0 and MSPM0 SDK paths in Settings.";
    emit(makeLog("terminal", "error", msg, projectId));
    emit(makeLog("output", "stderr", msg, projectId));
    return {
      success: false,
      metrics: {
        status: "TOOLCHAIN_MISSING",
        flashUsedBytes: null,
        flashTotalBytes: MCU_INFO.flashBytes,
        sramUsedBytes: null,
        sramTotalBytes: MCU_INFO.sramBytes,
        errors: 1,
        warnings: 0,
        lastBuildAt: (/* @__PURE__ */ new Date()).toISOString(),
        elfPath: null,
        hexPath: null
      },
      problems: [
        {
          id: "missing-tiarmclang",
          severity: "error",
          source: "compiler",
          message: msg
        }
      ],
      rawOutput: msg,
      missingTool: "tiarmclang"
    };
  }
  const syscfgCli = resolveSysconfigFromSettings(settings2);
  if (syscfgCli) {
    await runSysConfigValidation(settings2, projectId, projectDir, emit);
  }
  const elfPath = path3.join(buildDir, "firmware.out");
  const hexPath = path3.join(buildDir, "firmware.hex");
  const mapPath = path3.join(buildDir, "firmware.map");
  const args = [
    "-mcpu=cortex-m0plus",
    "-march=thumbv6m",
    "-mfloat-abi=soft",
    "-mthumb",
    "-D__MSPM0G3507__",
    "-O2",
    "-Wall",
    "-I",
    projectDir
  ];
  const extraSources = [];
  const extraLibs = [];
  if (settings2.sdkPath && fs3.existsSync(settings2.sdkPath)) {
    const sdkSrc = path3.join(settings2.sdkPath, "source");
    const cmsisInc = path3.join(sdkSrc, "third_party", "CMSIS", "Core", "Include");
    if (fs3.existsSync(sdkSrc)) args.push("-I", sdkSrc);
    if (fs3.existsSync(cmsisInc)) args.push("-I", cmsisInc);
    const startupCandidate = firstExisting([
      path3.join(sdkSrc, "ti", "devices", "msp", "m0p", "startup_system_files", "ticlang", "startup_mspm0g3507_ticlang.c")
    ]);
    if (startupCandidate) extraSources.push(startupCandidate);
    const driverlibCandidate = firstExisting([
      path3.join(sdkSrc, "ti", "driverlib", "lib", "ticlang", "m0p", "mspm0g1x0x_g3x0x", "driverlib.a"),
      path3.join(sdkSrc, "ti", "driverlib", "lib", "ticlang", "m0p", "mspm0g350x", "driverlib.a")
    ]);
    if (driverlibCandidate) extraLibs.push(driverlibCandidate);
    const linkerCandidate = firstExisting([
      path3.join(sdkSrc, "ti", "devices", "msp", "m0p", "linker_files", "ticlang", "mspm0g3507.cmd")
    ]);
    if (linkerCandidate) extraLibs.push(linkerCandidate);
  }
  args.push(
    path3.join(projectDir, "main.c"),
    path3.join(projectDir, "ti_msp_dl_config.c"),
    ...extraSources,
    ...extraLibs,
    `-Wl,-m${mapPath}`,
    "-o",
    elfPath
  );
  emit(makeLog("output", "info", `Starting real CCS 21.0.0 build for ${MCU_INFO.partNumber}...`, projectId));
  const res = await runProcess(clang, args, projectDir, projectId, emit);
  const combined = `${res.stdout}
${res.stderr}`.trim();
  const problems = parseCompilerProblems(combined);
  const mem = parseMemoryMap(mapPath);
  const errors = problems.filter((p) => p.severity === "error").length || (res.code === 0 ? 0 : 1);
  const warnings = problems.filter((p) => p.severity === "warning").length;
  let producedHex = null;
  const success = res.code === 0;
  if (success) {
    const objcopy = path3.join(path3.dirname(clang), os2.platform() === "win32" ? "tiarmobjcopy.exe" : "tiarmobjcopy");
    if (fs3.existsSync(objcopy)) {
      const hexRes = await runProcess(objcopy, ["-O", "ihex", elfPath, hexPath], projectDir, projectId, emit);
      if (hexRes.code === 0 && fs3.existsSync(hexPath)) producedHex = hexPath;
    }
  }
  emit(
    makeLog(
      "output",
      success ? "info" : "stderr",
      success ? `Build succeeded (${errors} errors, ${warnings} warnings)` : `Build failed with exit code ${res.code}`,
      projectId
    )
  );
  return {
    success,
    metrics: {
      status: success ? "SUCCESS" : "FAILED",
      flashUsedBytes: mem.flash,
      flashTotalBytes: MCU_INFO.flashBytes,
      sramUsedBytes: mem.sram,
      sramTotalBytes: MCU_INFO.sramBytes,
      errors,
      warnings,
      lastBuildAt: (/* @__PURE__ */ new Date()).toISOString(),
      elfPath: success ? elfPath : null,
      hexPath: producedHex
    },
    problems,
    rawOutput: combined
  };
}
async function runProbeFlash(settings2, projectId, projectDir, emit) {
  const probe = settings2.defaultProbe;
  const detected = detectToolchain();
  const firmwarePath = path3.join(projectDir, "build", "firmware.out");
  let binary = "";
  let args = [];
  if (probe === "jlink") {
    binary = settings2.jlinkPath || detected.jlinkPath;
    if (!binary) {
      const msg = "SEGGER JLinkExe not found. Configure J-Link path in Settings or install SEGGER J-Link Software.";
      emit(makeLog("terminal", "error", msg, projectId));
      return { success: false, probe, command: "JLinkExe", rawOutput: msg, missingTool: "JLinkExe" };
    }
    const scriptPath = path3.join(projectDir, "build", "flash.jlink");
    fs3.writeFileSync(
      scriptPath,
      `device MSPM0G3507
si SWD
speed ${settings2.swdClockKhz}
loadfile "${firmwarePath}"
r
g
qc
`,
      "utf8"
    );
    args = ["-CommandFile", scriptPath];
  } else if (probe === "openocd" || probe === "cmsis_dap" || probe === "stlink") {
    binary = settings2.openocdPath || detected.openocdPath;
    if (!binary) {
      const msg = "OpenOCD executable not found. Configure OpenOCD path in Settings.";
      emit(makeLog("terminal", "error", msg, projectId));
      return { success: false, probe, command: "openocd", rawOutput: msg, missingTool: "openocd" };
    }
    const ifaceCfg = probe === "stlink" ? "interface/stlink.cfg" : "interface/cmsis-dap.cfg";
    args = [
      "-f",
      ifaceCfg,
      "-f",
      "target/ti_mspm0.cfg",
      "-c",
      `adapter speed ${settings2.swdClockKhz}`,
      "-c",
      `program "${firmwarePath}" verify reset exit`
    ];
  } else if (probe === "xds110") {
    binary = settings2.dslitePath || detected.dslitePath;
    if (!binary) {
      const msg = "TI DSLite (XDS110) executable not found. Configure CCS 21.0.0 path in Settings.";
      emit(makeLog("terminal", "error", msg, projectId));
      return { success: false, probe, command: "DSLite", rawOutput: msg, missingTool: "DSLite" };
    }
    args = ["load", "-f", firmwarePath];
  } else {
    binary = settings2.bslCliPath || detected.bslCliPath;
    if (!binary) {
      const msg = "UART BSL CLI tool not found. Configure BSL CLI path in Settings.";
      emit(makeLog("terminal", "error", msg, projectId));
      return { success: false, probe, command: "uart_bsl", rawOutput: msg, missingTool: "uart_bsl" };
    }
    args = ["--port", settings2.uartPort || "COM3", "--file", firmwarePath];
  }
  if (!fs3.existsSync(firmwarePath)) {
    const msg = `No compiled firmware found at ${firmwarePath}. Run Build first with CCS 21.0.0.`;
    emit(makeLog("terminal", "error", msg, projectId));
    return { success: false, probe, command: binary, rawOutput: msg };
  }
  const res = await runProcess(binary, args, projectDir, projectId, emit);
  return {
    success: res.code === 0,
    probe,
    command: `${binary} ${args.join(" ")}`,
    rawOutput: `${res.stdout}
${res.stderr}`.trim()
  };
}

// server.ts
initDatabase();
var app = express();
app.use(express.json({ limit: "4mb" }));
var server = http.createServer(app);
var wss = new WebSocketServer({ server, path: "/ws/logs" });
var clients = /* @__PURE__ */ new Set();
wss.on("connection", (ws) => {
  clients.add(ws);
  const welcome = {
    id: `boot-${Date.now()}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    channel: "output",
    stream: "info",
    text: `MSP Low Code Studio backend connected (${MCU_INFO.boardName}).`
  };
  ws.send(JSON.stringify(welcome));
  ws.on("close", () => {
    clients.delete(ws);
  });
});
function broadcastLog(msg) {
  const payload = JSON.stringify(msg);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}
function getSettingsRow() {
  const row = db.select().from(settings).where(eq2(settings.id, 1)).get();
  if (!row) {
    throw new Error("Settings record missing in SQLite.");
  }
  return row;
}
var settingsUpdateSchema = z.object({
  ccsPath: z.string().max(500).optional(),
  sdkPath: z.string().max(500).optional(),
  sysconfigPath: z.string().max(500).optional(),
  workspaceDir: z.string().min(1).max(500).optional(),
  defaultProbe: z.enum(["jlink", "openocd", "cmsis_dap", "stlink", "xds110", "uart_bsl"]).optional(),
  swdClockKhz: z.number().int().min(100).max(16e3).optional(),
  jlinkPath: z.string().max(500).optional(),
  openocdPath: z.string().max(500).optional(),
  dslitePath: z.string().max(500).optional(),
  bslCliPath: z.string().max(500).optional(),
  uartPort: z.string().max(120).optional(),
  uartBaud: z.number().int().min(1200).max(3e6).optional()
});
var createProjectSchema = z.object({
  name: z.string().min(1).max(100),
  empty: z.boolean().optional()
});
var schematicUpdateSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string().min(1),
      type: z.string().min(1),
      label: z.string().min(1),
      subtitle: z.string().optional(),
      x: z.number(),
      y: z.number(),
      params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
      pin: z.string().optional(),
      peripheral: z.string().optional(),
      signal: z.string().optional(),
      direction: z.enum(["INPUT", "OUTPUT", "BIDIR"]).optional()
    })
  ),
  edges: z.array(
    z.object({
      id: z.string().min(1),
      sourceNodeId: z.string().min(1),
      sourcePortId: z.string().min(1),
      targetNodeId: z.string().min(1),
      targetPortId: z.string().min(1),
      domain: z.enum(["analog", "digital", "clock", "power", "isr", "comm"]),
      label: z.string().optional(),
      waypoints: z.array(z.object({ x: z.number(), y: z.number() })).optional()
    })
  ),
  viewport: z.object({
    x: z.number(),
    y: z.number(),
    zoom: z.number().min(0.25).max(3)
  })
});
app.get("/api/settings", (_req, res) => {
  try {
    res.json(getSettingsRow());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load settings" });
  }
});
app.put("/api/settings", (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings payload", details: parsed.error.flatten() });
    return;
  }
  try {
    const current = getSettingsRow();
    let nextWorkspace = current.workspaceDir;
    if (parsed.data.workspaceDir) {
      try {
        nextWorkspace = assertWorkspaceOutsideApp(parsed.data.workspaceDir);
      } catch (validationErr) {
        res.status(400).json({
          error: validationErr instanceof Error ? validationErr.message : "Workspace directory must be outside the app folder."
        });
        return;
      }
    }
    ensureDir(nextWorkspace);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.update(settings).set({
      ccsPath: parsed.data.ccsPath ?? current.ccsPath,
      sdkPath: parsed.data.sdkPath ?? current.sdkPath,
      sysconfigPath: parsed.data.sysconfigPath ?? current.sysconfigPath,
      workspaceDir: nextWorkspace,
      defaultProbe: parsed.data.defaultProbe ?? current.defaultProbe,
      swdClockKhz: parsed.data.swdClockKhz ?? current.swdClockKhz,
      jlinkPath: parsed.data.jlinkPath ?? current.jlinkPath,
      openocdPath: parsed.data.openocdPath ?? current.openocdPath,
      dslitePath: parsed.data.dslitePath ?? current.dslitePath,
      bslCliPath: parsed.data.bslCliPath ?? current.bslCliPath,
      uartPort: parsed.data.uartPort ?? current.uartPort,
      uartBaud: parsed.data.uartBaud ?? current.uartBaud,
      updatedAt: now
    }).where(eq2(settings.id, 1)).run();
    res.json(getSettingsRow());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save settings" });
  }
});
app.post("/api/settings/detect-toolchain", (_req, res) => {
  try {
    const detected = detectToolchain();
    broadcastLog({
      id: `det-${Date.now()}`,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      channel: "output",
      stream: "info",
      text: `Toolchain scan complete (${detected.platform}): CCS=${detected.detected.ccs ? "found" : "missing"}, tiarmclang=${detected.detected.tiarmclang ? "found" : "missing"}, sysconfig_cli=${detected.detected.sysconfig ? "found" : "missing"}, SDK=${detected.detected.sdk ? "found" : "missing"}, J-Link=${detected.detected.jlink ? "found" : "missing"}, OpenOCD=${detected.detected.openocd ? "found" : "missing"}.`
    });
    res.json(detected);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Toolchain scan failed" });
  }
});
app.get("/api/projects", (_req, res) => {
  try {
    const list = db.select().from(projects).orderBy(desc(projects.lastOpenedAt)).all();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list projects" });
  }
});
app.post("/api/projects", (req, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid project payload", details: parsed.error.flatten() });
    return;
  }
  try {
    const settings2 = getSettingsRow();
    const rawName = parsed.data.name.trim();
    const baseSlug = sanitizeSlug(rawName);
    let slug = baseSlug;
    let suffix = 1;
    while (db.select().from(projects).where(eq2(projects.slug, slug)).get()) {
      slug = `${baseSlug}_${suffix++}`;
    }
    const displayName = rawName.endsWith(".mlc") ? rawName : `${rawName}.mlc`;
    const projectDir = resolveSafeSubpath(settings2.workspaceDir, slug);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const graph = parsed.data.empty ? { nodes: [], edges: [], viewport: { x: 24, y: 18, zoom: 1 } } : createStarterSchematic();
    const generated = generateProjectCode(displayName, graph);
    const pins = extractPinAssignments(slug, graph);
    db.insert(projects).values({
      id: slug,
      name: displayName,
      slug,
      targetMcu: MCU_INFO.partNumber,
      workspacePath: projectDir,
      lastOpenedAt: now,
      createdAt: now
    }).run();
    db.insert(schematics).values({
      projectId: slug,
      graphJson: JSON.stringify(graph),
      updatedAt: now
    }).run();
    for (const p of pins) {
      db.insert(pinAssignments).values({
        projectId: slug,
        pinName: p.pinName,
        peripheral: p.peripheral,
        signal: p.signal,
        direction: p.direction,
        label: p.label,
        isLocked: p.isLocked
      }).run();
    }
    writeProjectFilesToDisk(projectDir, graph, generated);
    res.status(201).json({
      id: slug,
      name: displayName,
      slug,
      targetMcu: MCU_INFO.partNumber,
      workspacePath: projectDir,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      schematic: graph,
      pinAssignments: pins,
      generatedFiles: generated
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to create project" });
  }
});
app.get("/api/projects/:id", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.update(projects).set({ lastOpenedAt: now }).where(eq2(projects.id, project.id)).run();
    const sch = db.select().from(schematics).where(eq2(schematics.projectId, project.id)).get();
    const graph = sch ? JSON.parse(sch.graphJson) : { nodes: [], edges: [], viewport: { x: 24, y: 18, zoom: 1 } };
    const pins = db.select().from(pinAssignments).where(eq2(pinAssignments.projectId, project.id)).all();
    const generatedFiles = generateProjectCode(project.name, graph);
    res.json({
      ...project,
      lastOpenedAt: now,
      schematic: graph,
      pinAssignments: pins,
      generatedFiles,
      updatedAt: sch?.updatedAt ?? project.createdAt
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load project" });
  }
});
app.delete("/api/projects/:id", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    removeProjectFolderSafe(settings2.workspaceDir, project.workspacePath);
    db.delete(projects).where(eq2(projects.id, project.id)).run();
    res.json({ deleted: true, id: project.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to delete project" });
  }
});
app.put("/api/projects/:id/schematic", (req, res) => {
  const parsed = schematicUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid schematic payload", details: parsed.error.flatten() });
    return;
  }
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const graph = parsed.data;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const generated = generateProjectCode(project.name, graph);
    const pins = extractPinAssignments(project.id, graph);
    db.insert(schematics).values({ projectId: project.id, graphJson: JSON.stringify(graph), updatedAt: now }).onConflictDoUpdate({
      target: schematics.projectId,
      set: { graphJson: JSON.stringify(graph), updatedAt: now }
    }).run();
    db.delete(pinAssignments).where(eq2(pinAssignments.projectId, project.id)).run();
    for (const p of pins) {
      db.insert(pinAssignments).values({
        projectId: project.id,
        pinName: p.pinName,
        peripheral: p.peripheral,
        signal: p.signal,
        direction: p.direction,
        label: p.label,
        isLocked: p.isLocked
      }).run();
    }
    writeProjectFilesToDisk(project.workspacePath, graph, generated);
    res.json({
      updatedAt: now,
      pinAssignments: pins,
      generatedFiles: generated
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save schematic" });
  }
});
app.post("/api/projects/:id/validate-pins", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const result = await runSysConfigValidation(settings2, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Pin validation error" });
  }
});
app.post("/api/projects/:id/build", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const sch = db.select().from(schematics).where(eq2(schematics.projectId, project.id)).get();
    if (sch) {
      const graph = JSON.parse(sch.graphJson);
      const drc = runSchematicDRC(graph);
      if (drc.errors.length > 0) {
        for (const err of drc.errors) {
          broadcastLog({
            id: `drc-${Date.now()}-${err.id}`,
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            channel: "output",
            stream: "stderr",
            text: `[DRC ERROR] ${err.message}`,
            projectId: project.id
          });
        }
        res.json({
          success: false,
          metrics: {
            status: "FAILED",
            flashUsedBytes: null,
            flashTotalBytes: MCU_INFO.flashBytes,
            sramUsedBytes: null,
            sramTotalBytes: MCU_INFO.sramBytes,
            errors: drc.errors.length,
            warnings: drc.warnings.length,
            lastBuildAt: (/* @__PURE__ */ new Date()).toISOString(),
            elfPath: null,
            hexPath: null
          },
          problems: drc.problems,
          rawOutput: `Build aborted by DRC: ${drc.errors.length} error(s), ${drc.warnings.length} warning(s).`
        });
        return;
      }
    }
    const settings2 = getSettingsRow();
    const result = await runCcsBuild(settings2, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Build execution error" });
  }
});
app.post("/api/projects/:id/flash", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const result = await runProbeFlash(settings2, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Flash execution error" });
  }
});
function classifyFileKind(name, dir) {
  if (dir === "build") return "build";
  if (name.endsWith(".c")) return "source";
  if (name.endsWith(".h")) return "header";
  if (name.endsWith(".syscfg")) return "syscfg";
  if (name.endsWith(".mlc.json") || name.endsWith(".json")) return "schematic";
  return "other";
}
app.get("/api/projects/:id/files", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const files = [];
    const scanDir = (dirAbs, relDir) => {
      if (!fs4.existsSync(dirAbs)) return;
      for (const entry of fs4.readdirSync(dirAbs, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (relDir === "" && entry.name === "build") {
            scanDir(path4.join(dirAbs, entry.name), "build");
          }
          continue;
        }
        const stat = fs4.statSync(path4.join(dirAbs, entry.name));
        const relativePath = relDir ? `${relDir}/${entry.name}` : entry.name;
        files.push({
          name: entry.name,
          relativePath,
          sizeBytes: stat.size,
          kind: classifyFileKind(entry.name, relDir),
          directory: relDir
        });
      }
    };
    scanDir(project.workspacePath, "");
    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list project files" });
  }
});
app.get("/api/projects/:id/file", (req, res) => {
  try {
    const rel = String(req.query.path || "");
    if (!rel || rel.includes("\0")) {
      res.status(400).json({ error: "Missing or invalid file path" });
      return;
    }
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const target = resolveSafeSubpath(project.workspacePath, rel);
    if (!fs4.existsSync(target) || !fs4.statSync(target).isFile()) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    const content = fs4.readFileSync(target, "utf8");
    res.json({ relativePath: rel, content });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Unable to read file" });
  }
});
app.get("/api/serial/ports", (_req, res) => {
  try {
    const ports = [];
    if (process.platform === "linux" || process.platform === "darwin") {
      const devDir = "/dev";
      if (fs4.existsSync(devDir)) {
        const pattern = process.platform === "darwin" ? /^cu\.(usb|SLAB|wch|usbmodem|usbserial)/i : /^(ttyACM|ttyUSB|ttyAMA)\d+$/;
        for (const name of fs4.readdirSync(devDir)) {
          if (pattern.test(name)) {
            const fullPath = path4.join(devDir, name);
            ports.push({ path: fullPath, label: fullPath });
          }
        }
      }
    }
    res.json({ ports, platform: process.platform });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list serial ports" });
  }
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path4.resolve(process.cwd(), "dist");
    if (fs4.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path4.join(distDir, "index.html"));
      });
    }
  }
  const port = Number(process.env.PORT || 3e3);
  server.listen(port, "0.0.0.0", () => {
    console.log(`MSP Low Code Studio server running on http://localhost:${port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
