import type {
  BoardPinDef,
  ComponentCategoryId,
  ComponentDef,
  PortDef,
  SchematicGraph,
  SchematicNode,
  SignalDomain,
} from './types.ts';
import { getTypeShortLabel, parseCustomCPorts } from './cSyntaxCheck.ts';

/** Single source of truth for schematic dot-grid spacing (pixels). */
export const GRID_SIZE = 16;

export function snapToGrid(value: number): number {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

export const MCU_INFO = {
  partNumber: 'MSPM0G3507SRHB',
  boardName: 'WeAct Studio MSPM0G3507SRHB',
  core: 'Arm Cortex-M0+',
  maxFreqMhz: 80,
  flashBytes: 131072, // 128 KB
  sramBytes: 32768,   // 32 KB
  package: 'VQFN-32 (RHB)',
};

export const DOMAIN_COLORS: Record<SignalDomain, string> = {
  analog: '#b85c1b',
  digital: '#1a7f37',
  clock: '#1f6feb',
  power: '#8c6200',
  isr: '#cf222e',
  comm: '#0b7285',
};

export const COMPONENT_CATEGORIES: { id: ComponentCategoryId; label: string }[] = [
  { id: 'pins', label: 'Pins & Ports' },
  { id: 'analog', label: 'Analog' },
  { id: 'clock_timers', label: 'Clock & Timers' },
  { id: 'digital_logic', label: 'Digital Logic' },
  { id: 'filter_dsp', label: 'Filter & DSP' },
  { id: 'communication', label: 'Communication' },
  { id: 'code_control', label: 'Code & Control' },
];

/**
 * WeAct Studio MSPM0G3507SRHB vertical board layout (USB-C facing UP)
 * Coordinates measured directly from the real board asset (1728x2304).
 */
const LEFT_X = 30.92;
const RIGHT_X = 69.08;
const ROW_YS = [
  7.83, 12.61, 17.5, 22.28, 27.17, 31.96, 36.74, 41.63, 46.41,
  51.2, 56.09, 60.87, 65.76, 70.54, 75.43, 80.22, 85.0, 89.89,
];

export const WEACT_BOARD_PINS: BoardPinDef[] = [
  // Left header (18 physical pads, top to bottom)
  { pinName: 'GND_L1', silkLabel: 'G', side: 'left', index: 0, isGpio: false, functions: ['GND'], imgX: LEFT_X, imgY: ROW_YS[0] },
  { pinName: 'GND_L2', silkLabel: 'G', side: 'left', index: 1, isGpio: false, functions: ['GND'], imgX: LEFT_X, imgY: ROW_YS[1] },
  { pinName: '5V_1', silkLabel: '5V', side: 'left', index: 2, isGpio: false, functions: ['5V VBUS'], imgX: LEFT_X, imgY: ROW_YS[2] },
  { pinName: '5V_2', silkLabel: '5V', side: 'left', index: 3, isGpio: false, functions: ['5V VBUS'], imgX: LEFT_X, imgY: ROW_YS[3] },
  { pinName: 'PA13', silkLabel: 'A13', side: 'left', index: 4, isGpio: true, functions: ['GPIO', 'UART3_RX', 'TIMG0_C1', 'CANFD0_RX'], imgX: LEFT_X, imgY: ROW_YS[4] },
  { pinName: 'PA14', silkLabel: 'A14', side: 'left', index: 5, isGpio: true, functions: ['GPIO', 'UART0_CTS', 'TIMG0_C0', 'CLKOUT', 'ADC0_CH12'], imgX: LEFT_X, imgY: ROW_YS[5] },
  { pinName: 'PA15', silkLabel: 'A15', side: 'left', index: 6, isGpio: true, functions: ['GPIO', 'I2C1_SCL', 'TIMA1_C0', 'DAC0_OUT', 'OPA1_IN0+', 'ADC1_CH0'], imgX: LEFT_X, imgY: ROW_YS[6] },
  { pinName: 'PA16', silkLabel: 'A16', side: 'left', index: 7, isGpio: true, functions: ['GPIO', 'I2C1_SDA', 'TIMA1_C1', 'OPA1_OUT', 'ADC1_CH1'], imgX: LEFT_X, imgY: ROW_YS[7] },
  { pinName: 'PA17', silkLabel: 'A17', side: 'left', index: 8, isGpio: true, functions: ['GPIO', 'UART1_TX', 'TIMA0_C3', 'SPI1_SCLK', 'ADC1_CH2'], imgX: LEFT_X, imgY: ROW_YS[8] },
  { pinName: 'PA18', silkLabel: 'A18', side: 'left', index: 9, isGpio: true, functions: ['GPIO', 'BSL_INVOKE', 'UART1_RX', 'SPI1_PICO', 'TIMA1_C0', 'ADC1_CH3'], imgX: LEFT_X, imgY: ROW_YS[9] },
  { pinName: 'PA21', silkLabel: 'A21', side: 'left', index: 10, isGpio: true, functions: ['GPIO', 'UART2_TX', 'TIMG7_C0', 'SPI1_POCI', 'ADC1_CH7'], imgX: LEFT_X, imgY: ROW_YS[10] },
  { pinName: 'PA22', silkLabel: 'A22', side: 'left', index: 11, isGpio: true, functions: ['GPIO', 'UART2_RX', 'TIMG7_C1', 'OPA0_OUT', 'ADC0_CH7'], imgX: LEFT_X, imgY: ROW_YS[11] },
  { pinName: 'PA23', silkLabel: 'A23', side: 'left', index: 12, isGpio: true, functions: ['GPIO', 'VREF+', 'TIMG0_C0', 'COMP0_IN0+', 'ADC0_CH5'], imgX: LEFT_X, imgY: ROW_YS[12] },
  { pinName: 'PA24', silkLabel: 'A24', side: 'left', index: 13, isGpio: true, functions: ['GPIO', 'OPA0_IN0+', 'TIMG6_C0', 'ADC0_CH3'], imgX: LEFT_X, imgY: ROW_YS[13] },
  { pinName: 'PA25', silkLabel: 'A25', side: 'left', index: 14, isGpio: true, functions: ['GPIO', 'ADC0_CH2', 'OPA0_IN0-', 'TIMG0_C1', 'COMP0_IN1-'], imgX: LEFT_X, imgY: ROW_YS[14] },
  { pinName: 'PA26', silkLabel: 'A26', side: 'left', index: 15, isGpio: true, functions: ['GPIO', 'ADC0_CH1', 'TIMG6_C1', 'CANFD0_TX', 'UART3_TX'], imgX: LEFT_X, imgY: ROW_YS[15] },
  { pinName: 'PA27', silkLabel: 'A27', side: 'left', index: 16, isGpio: true, functions: ['GPIO', 'ADC0_CH0', 'TIMG7_C0', 'CANFD0_RX', 'UART3_RX'], imgX: LEFT_X, imgY: ROW_YS[16] },
  { pinName: 'GND_L3', silkLabel: 'G', side: 'left', index: 17, isGpio: false, functions: ['GND'], imgX: LEFT_X, imgY: ROW_YS[17] },

  // Right header (18 physical pads, top to bottom)
  { pinName: 'GND_R1', silkLabel: 'G', side: 'right', index: 0, isGpio: false, functions: ['GND'], imgX: RIGHT_X, imgY: ROW_YS[0] },
  { pinName: 'GND_R2', silkLabel: 'G', side: 'right', index: 1, isGpio: false, functions: ['GND'], imgX: RIGHT_X, imgY: ROW_YS[1] },
  { pinName: '3V3_1', silkLabel: '3V3', side: 'right', index: 2, isGpio: false, functions: ['3.3V OUT'], imgX: RIGHT_X, imgY: ROW_YS[2] },
  { pinName: '3V3_2', silkLabel: '3V3', side: 'right', index: 3, isGpio: false, functions: ['3.3V OUT'], imgX: RIGHT_X, imgY: ROW_YS[3] },
  { pinName: 'PA12', silkLabel: 'A12', side: 'right', index: 4, isGpio: true, functions: ['GPIO', 'TIMA0_C0', 'TIMG0_C0', 'SPI0_SCLK', 'UART3_TX', 'CANFD0_TX'], imgX: RIGHT_X, imgY: ROW_YS[4] },
  { pinName: 'PA11', silkLabel: 'A11', side: 'right', index: 5, isGpio: true, functions: ['GPIO', 'UART0_RX', 'I2C0_SCL', 'SPI0_SCLK', 'TIMA0_C2'], imgX: RIGHT_X, imgY: ROW_YS[5] },
  { pinName: 'PA10', silkLabel: 'A10', side: 'right', index: 6, isGpio: true, functions: ['GPIO', 'UART0_TX', 'I2C0_SDA', 'SPI0_POCI', 'TIMG0_C1', 'TIMA1_C1'], imgX: RIGHT_X, imgY: ROW_YS[6] },
  { pinName: 'PA9', silkLabel: 'A9', side: 'right', index: 7, isGpio: true, functions: ['GPIO', 'UART1_RX', 'SPI0_PICO', 'TIMA0_C1', 'I2C0_SDA'], imgX: RIGHT_X, imgY: ROW_YS[7] },
  { pinName: 'PA8', silkLabel: 'A8', side: 'right', index: 8, isGpio: true, functions: ['GPIO', 'UART1_TX', 'SPI0_CS0', 'TIMA0_C0', 'I2C0_SCL'], imgX: RIGHT_X, imgY: ROW_YS[8] },
  { pinName: 'PA7', silkLabel: 'A7', side: 'right', index: 9, isGpio: true, functions: ['GPIO', 'TIMG8_C1', 'COMP0_OUT', 'SPI0_CS1', 'CLKOUT'], imgX: RIGHT_X, imgY: ROW_YS[9] },
  { pinName: 'PA6', silkLabel: 'A6', side: 'right', index: 10, isGpio: true, functions: ['GPIO', 'TIMG8_C0', 'SPI0_SCLK', 'HFXT_OUT'], imgX: RIGHT_X, imgY: ROW_YS[10] },
  { pinName: 'PA5', silkLabel: 'A5', side: 'right', index: 11, isGpio: true, functions: ['GPIO', 'SPI0_PICO', 'TIMG6_C1', 'HFXT_IN'], imgX: RIGHT_X, imgY: ROW_YS[11] },
  { pinName: 'PA4', silkLabel: 'A4', side: 'right', index: 12, isGpio: true, functions: ['GPIO', 'SPI0_POCI', 'TIMG6_C0', 'TIMA0_C3N'], imgX: RIGHT_X, imgY: ROW_YS[12] },
  { pinName: 'PA3', silkLabel: 'A3', side: 'right', index: 13, isGpio: true, functions: ['GPIO', 'TIMA0_C2N', 'LFXT_IN'], imgX: RIGHT_X, imgY: ROW_YS[13] },
  { pinName: 'NRST', silkLabel: 'NR', side: 'right', index: 14, isGpio: false, functions: ['NRST'], imgX: RIGHT_X, imgY: ROW_YS[14] },
  { pinName: 'PA1', silkLabel: 'A1', side: 'right', index: 15, isGpio: true, functions: ['GPIO', 'I2C0_SCL', 'TIMA0_C0N', 'UART0_RX'], imgX: RIGHT_X, imgY: ROW_YS[15] },
  { pinName: 'PA0', silkLabel: 'A0', side: 'right', index: 16, isGpio: true, functions: ['GPIO', 'I2C0_SDA', 'TIMA0_C0', 'UART0_TX'], imgX: RIGHT_X, imgY: ROW_YS[16] },
  { pinName: 'GND_R3', silkLabel: 'G', side: 'right', index: 17, isGpio: false, functions: ['GND'], imgX: RIGHT_X, imgY: ROW_YS[17] },

  // Bottom 4-pin SWD header (left to right)
  { pinName: 'SWD_3V3', silkLabel: '3V3', side: 'swd', index: 0, isGpio: false, functions: ['3.3V SWD'], imgX: 40.45, imgY: 75.8 },
  { pinName: 'PA19', silkLabel: 'DIO', side: 'swd', index: 1, isGpio: true, functions: ['SWDIO', 'GPIO', 'OPA1_IN0-'], imgX: 46.82, imgY: 75.8 },
  { pinName: 'PA20', silkLabel: 'CLK', side: 'swd', index: 2, isGpio: true, functions: ['SWCLK', 'GPIO'], imgX: 53.04, imgY: 75.8 },
  { pinName: 'SWD_GND', silkLabel: 'G', side: 'swd', index: 3, isGpio: false, functions: ['GND'], imgX: 59.26, imgY: 75.8 },
];

export const GPIO_PIN_OPTIONS = WEACT_BOARD_PINS.filter((p) => p.isGpio).map((p) => ({
  value: p.pinName,
  label: `${p.pinName} (${p.functions.slice(0, 3).join(', ')})`,
}));

/**
 * ALL widths, heights, and port yOffset/xOffset values are STRICT multiples of GRID_SIZE (16px).
 * Every parameter in defaultParams matches paramSchema 1:1 and maps directly to real TI MSPM0 DriverLib calls.
 */
export const COMPONENT_CATALOG: ComponentDef[] = [
  // ---------------- Pins & Ports ----------------
  {
    type: 'pin_analog_in',
    name: 'Analog Input Pin',
    shortName: 'Analog In',
    category: 'pins',
    description: 'High-impedance analog GPIO pad mapped to ADC0/ADC1, OPA, or COMP channels.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_analog',
    ports: [{ id: 'out', label: 'sig', direction: 'out', domain: 'analog', side: 'right', yOffset: 16 }],
    defaultParams: { pin: 'PA24', signal: 'OPA0_IN0+', comment: 'Sensor Input' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_ANALOG',
  },
  {
    type: 'pin_digital_in',
    name: 'Digital Input Pin',
    shortName: 'Digital In',
    category: 'pins',
    description: 'Digital input pad with optional pull-up/pull-down resistor and edge interrupt.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_in',
    ports: [{ id: 'out', label: 'in', direction: 'out', domain: 'digital', side: 'right', yOffset: 16 }],
    defaultParams: { pin: 'PA18', signal: 'GPIO_IN', pull: 'PULL_UP', interrupt: 'NONE', comment: 'User Button' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      {
        key: 'pull',
        label: 'Resistor',
        type: 'select',
        options: [
          { value: 'NONE', label: 'None (High-Z)' },
          { value: 'PULL_UP', label: 'Pull-Up' },
          { value: 'PULL_DOWN', label: 'Pull-Down' },
        ],
      },
      {
        key: 'interrupt',
        label: 'Edge Interrupt',
        type: 'select',
        options: [
          { value: 'NONE', label: 'Disabled' },
          { value: 'RISE', label: 'Rising Edge' },
          { value: 'FALL', label: 'Falling Edge' },
          { value: 'RISE_FALL', label: 'Both Edges' },
        ],
      },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_IN',
  },
  {
    type: 'pin_digital_out',
    name: 'Digital Output Pin',
    shortName: 'Digital Out',
    category: 'pins',
    description: 'Push-pull digital output pad for LEDs, relays, and logic control.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_out',
    ports: [{ id: 'in', label: 'out', direction: 'in', domain: 'digital', side: 'left', yOffset: 16 }],
    defaultParams: { pin: 'PA0', signal: 'GPIO_OUT', initialState: 'LOW', driveStrength: 'LOW', comment: 'Status LED' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      {
        key: 'initialState',
        label: 'Initial State',
        type: 'select',
        options: [
          { value: 'LOW', label: 'Low (0V)' },
          { value: 'HIGH', label: 'High (3.3V)' },
        ],
      },
      {
        key: 'driveStrength',
        label: 'Drive Strength',
        type: 'select',
        options: [
          { value: 'LOW', label: 'Standard' },
          { value: 'HIGH', label: 'High Drive' },
        ],
      },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_OUT',
  },
  {
    type: 'pin_pwm_out',
    name: 'PWM Output Pin',
    shortName: 'PWM Out',
    category: 'pins',
    description: 'Timer-driven PWM output pad mapped to TIMA/TIMG capture/compare channels.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_pwm',
    ports: [{ id: 'in', label: 'pwm', direction: 'in', domain: 'digital', side: 'left', yOffset: 16 }],
    defaultParams: { pin: 'PA12', signal: 'TIMA0_C0', comment: 'LED Red' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_PWM',
  },
  {
    type: 'pin_uart',
    name: 'UART Pin (TX/RX)',
    shortName: 'UART Pin',
    category: 'pins',
    description: 'Hardware UART TX/RX signal pad routed via IOMUX.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_comm',
    ports: [{ id: 'in', label: 'sig', direction: 'in', domain: 'comm', side: 'left', yOffset: 16 }],
    defaultParams: { pin: 'PA10', signal: 'UART0_TX', comment: 'Serial Debug' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_UART',
  },
  {
    type: 'pin_i2c',
    name: 'I2C Pin (SCL/SDA)',
    shortName: 'I2C Pin',
    category: 'pins',
    description: 'Open-drain I2C SCL or SDA signal pad routed via IOMUX (requires pull-up).',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_comm',
    ports: [{ id: 'in', label: 'bus', direction: 'in', domain: 'comm', side: 'left', yOffset: 16 }],
    defaultParams: { pin: 'PA11', signal: 'I2C0_SCL', comment: 'I2C0 SCL' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_I2C',
  },
  {
    type: 'pin_spi',
    name: 'SPI Pin (SCLK/PICO/POCI/CS)',
    shortName: 'SPI Pin',
    category: 'pins',
    description: 'High-speed SPI signal pad routed via IOMUX.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_comm',
    ports: [{ id: 'in', label: 'bus', direction: 'in', domain: 'comm', side: 'left', yOffset: 16 }],
    defaultParams: { pin: 'PA8', signal: 'SPI0_CS0', comment: 'SPI0 CS0' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_SPI',
  },
  {
    type: 'pin_uart_rx',
    name: 'UART RX Pin',
    shortName: 'UART RX',
    category: 'pins',
    description: 'Hardware UART RX input pad routed via IOMUX to a UART peripheral rx port.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_comm',
    ports: [{ id: 'out', label: 'rx', direction: 'out', domain: 'comm', side: 'right', yOffset: 16 }],
    defaultParams: { pin: 'PA11', signal: 'UART0_RX', comment: 'Serial RX' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_UART',
  },
  {
    type: 'pin_mcan_tx',
    name: 'CAN-FD TX Pin',
    shortName: 'CAN TX',
    category: 'pins',
    description: 'CANFD0 transmit output pad (PA12 or PA26) routed via IOMUX.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_comm',
    ports: [{ id: 'in', label: 'tx', direction: 'in', domain: 'comm', side: 'left', yOffset: 16 }],
    defaultParams: { pin: 'PA26', signal: 'CANFD0_TX', comment: 'CAN TX' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_MCAN',
  },
  {
    type: 'pin_mcan_rx',
    name: 'CAN-FD RX Pin',
    shortName: 'CAN RX',
    category: 'pins',
    description: 'CANFD0 receive input pad (PA13 or PA27) routed via IOMUX.',
    width: 112,
    height: 32,
    theme: 'minimal_pin',
    symbol: 'pin_comm',
    ports: [{ id: 'out', label: 'rx', direction: 'out', domain: 'comm', side: 'right', yOffset: 16 }],
    defaultParams: { pin: 'PA27', signal: 'CANFD0_RX', comment: 'CAN RX' },
    paramSchema: [
      { key: 'pin', label: 'Package Pin', type: 'pin' },
      { key: 'signal', label: 'Signal Function', type: 'text' },
      { key: 'comment', label: 'Pin Label', type: 'text' },
    ],
    peripheralPrefix: 'GPIO_MCAN',
  },

  // ---------------- Analog ----------------
  {
    type: 'adc12',
    name: 'ADC12 (12-bit SAR)',
    shortName: 'ADC12',
    category: 'analog',
    description: '12-bit, up to 4 MSPS Successive Approximation ADC with hardware averaging.',
    width: 144,
    height: 128,
    theme: 'yellow',
    symbol: 'adc',
    ports: [
      { id: 'v_in_pos', label: 'v_in+', direction: 'in', domain: 'analog', side: 'left', yOffset: 48 },
      { id: 'v_in_neg', label: 'v_in-', direction: 'in', domain: 'analog', side: 'left', yOffset: 80 },
      { id: 'vref', label: 'vref', direction: 'in', domain: 'power', side: 'left', yOffset: 112 },
      { id: 'data', label: 'data', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
      { id: 'eoc', label: 'eoc', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
      { id: 'soc', label: 'soc', direction: 'in', domain: 'clock', side: 'right', yOffset: 112 },
    ],
    defaultParams: {
      instance: 'ADC0',
      channel: 2,
      resolution: '12-bit',
      vrefSource: 'VREF_INTERNAL',
      sampleTimeNs: 500,
      averaging: '1',
      enableIrq: true,
    },
    paramSchema: [
      { key: 'instance', label: 'Peripheral Instance', type: 'select', options: [{ value: 'ADC0', label: 'ADC0' }, { value: 'ADC1', label: 'ADC1' }] },
      { key: 'channel', label: 'Channel (0-12)', type: 'number', min: 0, max: 12 },
      { key: 'resolution', label: 'Resolution', type: 'select', options: [{ value: '12-bit', label: '12-bit' }, { value: '10-bit', label: '10-bit' }, { value: '8-bit', label: '8-bit' }] },
      { key: 'vrefSource', label: 'Reference Source', type: 'select', options: [{ value: 'VREF_INTERNAL', label: 'Internal VREF' }, { value: 'VDDA', label: 'VDDA (3.3V)' }, { value: 'VREF_EXT', label: 'External Pin (PA23)' }] },
      { key: 'sampleTimeNs', label: 'Sample & Hold (SCOMP0)', type: 'number', unit: 'ns', min: 250, max: 255750 },
      { key: 'averaging', label: 'HW Averaging', type: 'select', options: [{ value: '1', label: '1x (Off)' }, { value: '4', label: '4x' }, { value: '16', label: '16x' }, { value: '64', label: '64x' }] },
      { key: 'enableIrq', label: 'Enable MEM0 IRQ', type: 'boolean' },
    ],
    peripheralPrefix: 'ADC',
  },
  {
    type: 'opa',
    name: 'Internal OPA/PGA',
    shortName: 'OPA',
    category: 'analog',
    description: 'Zero-drift operational amplifier / programmable gain amplifier (1x to 32x).',
    width: 144,
    height: 112,
    theme: 'yellow',
    symbol: 'opa',
    ports: [
      { id: 'in_pos', label: '+', direction: 'in', domain: 'analog', side: 'left', yOffset: 48 },
      { id: 'in_neg', label: '-', direction: 'in', domain: 'analog', side: 'left', yOffset: 80 },
      { id: 'out', label: 'out', direction: 'out', domain: 'analog', side: 'right', yOffset: 64 },
    ],
    defaultParams: { instance: 'OPA0', mode: 'PGA', gain: '4', railToRail: true, gbwp: 'HIGH' },
    paramSchema: [
      { key: 'instance', label: 'Peripheral Instance', type: 'select', options: [{ value: 'OPA0', label: 'OPA0' }, { value: 'OPA1', label: 'OPA1' }] },
      { key: 'mode', label: 'Topology', type: 'select', options: [{ value: 'PGA', label: 'Non-Inverting PGA' }, { value: 'BUFFER', label: 'Unity Buffer' }, { value: 'GENERAL', label: 'General Purpose' }] },
      { key: 'gain', label: 'PGA Gain', type: 'select', options: [{ value: '1', label: '1x' }, { value: '2', label: '2x' }, { value: '4', label: '4x' }, { value: '8', label: '8x' }, { value: '16', label: '16x' }, { value: '32', label: '32x' }] },
      { key: 'railToRail', label: 'Rail-to-Rail Input', type: 'boolean' },
      { key: 'gbwp', label: 'Bandwidth (GBW)', type: 'select', options: [{ value: 'HIGH', label: 'High (6 MHz)' }, { value: 'LOW', label: 'Low Power (1 MHz)' }] },
    ],
    peripheralPrefix: 'OPA',
  },
  {
    type: 'dac12',
    name: 'DAC12',
    shortName: 'DAC12',
    category: 'analog',
    description: '12-bit buffered voltage output DAC (fixed output pin PA15).',
    width: 144,
    height: 96,
    theme: 'yellow',
    symbol: 'dac',
    ports: [
      { id: 'data', label: 'data', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'vref', label: 'vref', direction: 'in', domain: 'power', side: 'left', yOffset: 80 },
      { id: 'out', label: 'v_out', direction: 'out', domain: 'analog', side: 'right', yOffset: 64 },
    ],
    defaultParams: { instance: 'DAC0', sampleRateKsps: 100, outputBuffer: true },
    paramSchema: [
      { key: 'instance', label: 'Instance', type: 'select', options: [{ value: 'DAC0', label: 'DAC0 (PA15)' }] },
      {
        key: 'sampleRateKsps',
        label: 'Sample Rate',
        type: 'select',
        options: [
          { value: '1', label: '1 kSPS' },
          { value: '16', label: '16 kSPS' },
          { value: '100', label: '100 kSPS' },
          { value: '500', label: '500 kSPS' },
          { value: '1000', label: '1 MSPS' },
        ],
      },
      { key: 'outputBuffer', label: 'Output Amplifier', type: 'boolean' },
    ],
    peripheralPrefix: 'DAC',
  },
  {
    type: 'comp',
    name: 'Analog Comparator',
    shortName: 'COMP',
    category: 'analog',
    description: 'High-speed analog comparator with hysteresis and digital interrupt output.',
    width: 144,
    height: 96,
    theme: 'yellow',
    symbol: 'comp',
    ports: [
      { id: 'in_pos', label: '+', direction: 'in', domain: 'analog', side: 'left', yOffset: 48 },
      { id: 'in_neg', label: '-', direction: 'in', domain: 'analog', side: 'left', yOffset: 80 },
      { id: 'out', label: 'out', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
    ],
    defaultParams: { instance: 'COMP0', hysteresis: '20mV', speedMode: 'FAST' },
    paramSchema: [
      { key: 'instance', label: 'Instance', type: 'select', options: [{ value: 'COMP0', label: 'COMP0' }, { value: 'COMP1', label: 'COMP1' }, { value: 'COMP2', label: 'COMP2' }] },
      { key: 'hysteresis', label: 'Hysteresis', type: 'select', options: [{ value: 'NONE', label: '0 mV' }, { value: '10mV', label: '10 mV' }, { value: '20mV', label: '20 mV' }, { value: '30mV', label: '30 mV' }] },
      { key: 'speedMode', label: 'Power/Speed Mode', type: 'select', options: [{ value: 'FAST', label: 'Fast Mode' }, { value: 'ULP', label: 'Ultra-Low Power' }] },
    ],
    peripheralPrefix: 'COMP',
  },
  {
    type: 'vref',
    name: 'Vref Reference',
    shortName: 'Vref',
    category: 'analog',
    description: 'Internal precision voltage reference (1.4V or 2.5V) or external PA23 input.',
    width: 80,
    height: 32,
    theme: 'minimal_vref',
    symbol: 'vref',
    ports: [{ id: 'out', label: 'vref', direction: 'out', domain: 'power', side: 'right', yOffset: 16 }],
    defaultParams: { voltage: '1.4V' },
    paramSchema: [
      { key: 'voltage', label: 'Reference Voltage', type: 'select', options: [{ value: '1.4V', label: '1.4V Internal' }, { value: '2.5V', label: '2.5V Internal' }, { value: 'EXT', label: 'External (PA23)' }] },
    ],
    peripheralPrefix: 'VREF',
  },
  {
    type: 'vss_gnd',
    name: 'Vss / GND',
    shortName: 'Vss',
    category: 'analog',
    description: 'Analog/digital ground reference node (0V).',
    width: 64,
    height: 32,
    theme: 'minimal_gnd',
    symbol: 'gnd',
    ports: [{ id: 'gnd', label: 'gnd', direction: 'out', domain: 'power', side: 'top', yOffset: 0, xOffset: 32 }],
    defaultParams: { netName: 'VSS' },
    paramSchema: [{ key: 'netName', label: 'Ground Net', type: 'text' }],
  },

  // ---------------- Clock & Timers ----------------
  {
    type: 'sysclock',
    name: 'System Clock',
    shortName: 'Clock',
    category: 'clock_timers',
    description: 'SYSOSC (32 MHz) / SYSPLL (up to 80 MHz MCLK, ULPCLK/BUSCLK = MCLK/2).',
    width: 128,
    height: 96,
    theme: 'blue',
    symbol: 'clock',
    ports: [{ id: 'clk', label: 'clk', direction: 'out', domain: 'clock', side: 'right', yOffset: 64 }],
    defaultParams: { source: 'SYSPLL', mclkMhz: 80 },
    paramSchema: [
      { key: 'source', label: 'Clock Source', type: 'select', options: [{ value: 'SYSPLL', label: 'SYSPLL (80 MHz)' }, { value: 'SYSOSC', label: 'SYSOSC (32 MHz)' }, { value: 'HFXT', label: 'External HFXT' }] },
      { key: 'mclkMhz', label: 'MCLK Freq', type: 'number', unit: 'MHz', min: 4, max: 80 },
    ],
    peripheralPrefix: 'SYSCTL',
  },
  {
    type: 'timer_g',
    name: 'Timer G0/G6/G7/G8',
    shortName: 'TIMG',
    category: 'clock_timers',
    description: '16-bit general purpose timer for periodic interrupts (clocked from BUSCLK or LFCLK).',
    width: 144,
    height: 96,
    theme: 'blue',
    symbol: 'timer',
    ports: [
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 64 },
      { id: 'tc', label: 'tc', direction: 'out', domain: 'clock', side: 'right', yOffset: 48 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
    ],
    defaultParams: { instance: 'TIMG0', periodMs: 100, clockSrc: 'BUSCLK', autoReload: true },
    paramSchema: [
      { key: 'instance', label: 'Timer Instance', type: 'select', options: [{ value: 'TIMG0', label: 'TIMG0 (16-bit)' }, { value: 'TIMG6', label: 'TIMG6 (16-bit)' }, { value: 'TIMG7', label: 'TIMG7 (16-bit)' }, { value: 'TIMG8', label: 'TIMG8 (16-bit)' }] },
      { key: 'clockSrc', label: 'Timer Clock', type: 'select', options: [{ value: 'BUSCLK', label: 'BUSCLK (ULPCLK)' }, { value: 'LFCLK', label: 'LFCLK (32.768 kHz)' }] },
      { key: 'periodMs', label: 'Period', type: 'number', unit: 'ms', min: 1, max: 2000 },
      { key: 'autoReload', label: 'Periodic Reload', type: 'boolean' },
    ],
    peripheralPrefix: 'TIMER',
  },
  {
    type: 'pwm_timer',
    name: 'Timer A / G (PWM)',
    shortName: 'PWM',
    category: 'clock_timers',
    description: 'Hardware PWM generator with real capture/compare output action configuration.',
    width: 144,
    height: 112,
    theme: 'green',
    symbol: 'pwm',
    ports: [
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 48 },
      { id: 'en', label: 'en', direction: 'in', domain: 'digital', side: 'left', yOffset: 80 },
      { id: 'pwm0', label: 'pwm0', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
      { id: 'pwm1', label: 'pwm1', direction: 'out', domain: 'digital', side: 'right', yOffset: 64 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
    ],
    defaultParams: { instance: 'TIMA0', freqHz: 10000, dutyPct: 50, alignMode: 'EDGE', ccChannel: 'CC0' },
    paramSchema: [
      { key: 'instance', label: 'Timer Instance', type: 'select', options: [{ value: 'TIMA0', label: 'TIMA0 (4ch)' }, { value: 'TIMA1', label: 'TIMA1 (2ch)' }, { value: 'TIMG0', label: 'TIMG0 (2ch)' }] },
      { key: 'freqHz', label: 'Carrier Frequency', type: 'number', unit: 'Hz', min: 100, max: 1000000 },
      { key: 'dutyPct', label: 'Duty Cycle', type: 'number', unit: '%', min: 0, max: 100 },
      { key: 'alignMode', label: 'Alignment', type: 'select', options: [{ value: 'EDGE', label: 'Edge-Aligned' }, { value: 'CENTER', label: 'Center-Aligned' }] },
      { key: 'ccChannel', label: 'Primary Output CC', type: 'select', options: [{ value: 'CC0', label: 'CC0 (Channel 0)' }, { value: 'CC1', label: 'CC1 (Channel 1)' }] },
    ],
    peripheralPrefix: 'PWM',
  },
  {
    type: 'systick',
    name: 'SysTick',
    shortName: 'SysTick',
    category: 'clock_timers',
    description: '24-bit Arm Cortex-M0+ system tick timer for periodic task scheduling.',
    width: 128,
    height: 80,
    theme: 'blue',
    symbol: 'systick',
    ports: [{ id: 'tick', label: 'tick', direction: 'out', domain: 'isr', side: 'right', yOffset: 48 }],
    defaultParams: { tickMs: 1, enableIrq: true },
    paramSchema: [
      { key: 'tickMs', label: 'Tick Interval', type: 'number', unit: 'ms', min: 1, max: 200 },
      { key: 'enableIrq', label: 'Enable IRQ', type: 'boolean' },
    ],
  },
  {
    type: 'dma',
    name: 'DMA Controller',
    shortName: 'DMA',
    category: 'clock_timers',
    description: '7-channel DMA engine for zero-CPU peripheral-to-SRAM transfers.',
    width: 128,
    height: 96,
    theme: 'blue',
    symbol: 'dma',
    ports: [
      { id: 'drq', label: 'drq', direction: 'in', domain: 'clock', side: 'left', yOffset: 64 },
      { id: 'done', label: 'done', direction: 'out', domain: 'isr', side: 'right', yOffset: 64 },
    ],
    defaultParams: { channel: 'DMA_CH0', triggerSource: 'ADC0', transferSize: 64, mode: 'REPEAT_SINGLE' },
    paramSchema: [
      { key: 'channel', label: 'Channel', type: 'select', options: [{ value: 'DMA_CH0', label: 'CH0' }, { value: 'DMA_CH1', label: 'CH1' }, { value: 'DMA_CH2', label: 'CH2' }] },
      { key: 'triggerSource', label: 'Trigger Source', type: 'select', options: [{ value: 'ADC0', label: 'ADC0 Result' }, { value: 'ADC1', label: 'ADC1 Result' }, { value: 'UART0_TX', label: 'UART0 TX' }, { value: 'UART0_RX', label: 'UART0 RX' }, { value: 'SPI0_TX', label: 'SPI0 TX' }, { value: 'SOFTWARE', label: 'Software Trigger' }] },
      { key: 'transferSize', label: 'Buffer Length', type: 'number', min: 1, max: 4096 },
      { key: 'mode', label: 'Transfer Mode', type: 'select', options: [{ value: 'SINGLE', label: 'Single' }, { value: 'REPEAT_SINGLE', label: 'Repeat Single' }, { value: 'BLOCK', label: 'Single Block' }] },
    ],
  },
  {
    type: 'rtc',
    name: 'RTC',
    shortName: 'RTC',
    category: 'clock_timers',
    description: 'Real-Time Clock calendar peripheral clocked from 32.768 kHz LFCLK.',
    width: 128,
    height: 80,
    theme: 'blue',
    symbol: 'rtc',
    ports: [{ id: 'alarm', label: 'alarm', direction: 'out', domain: 'isr', side: 'right', yOffset: 48 }],
    defaultParams: { format: 'BINARY', alarmSeconds: 60 },
    paramSchema: [
      { key: 'format', label: 'Calendar Format', type: 'select', options: [{ value: 'BINARY', label: 'Binary' }, { value: 'BCD', label: 'BCD' }] },
      { key: 'alarmSeconds', label: 'Alarm Second (0-59)', type: 'number', unit: 's', min: 0, max: 59 },
    ],
  },

  // ---------------- Digital Logic ----------------
  {
    type: 'logic_and',
    name: 'AND Gate',
    shortName: 'AND',
    category: 'digital_logic',
    description: 'Logical conjunction emitted as a dedicated C helper function.',
    width: 112,
    height: 80,
    theme: 'green',
    symbol: 'and',
    ports: [
      { id: 'a', label: 'a', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'b', label: 'b', direction: 'in', domain: 'digital', side: 'left', yOffset: 64 },
      { id: 'out', label: 'y', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
    ],
    defaultParams: { width: '1-bit' },
    paramSchema: [{ key: 'width', label: 'Data Width', type: 'select', options: [{ value: '1-bit', label: '1-bit (bool)' }, { value: '32-bit', label: '32-bit (bitwise)' }] }],
  },
  {
    type: 'logic_or',
    name: 'OR Gate',
    shortName: 'OR',
    category: 'digital_logic',
    description: 'Logical disjunction emitted as a dedicated C helper function.',
    width: 112,
    height: 80,
    theme: 'green',
    symbol: 'or',
    ports: [
      { id: 'a', label: 'a', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'b', label: 'b', direction: 'in', domain: 'digital', side: 'left', yOffset: 64 },
      { id: 'out', label: 'y', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
    ],
    defaultParams: { width: '1-bit' },
    paramSchema: [{ key: 'width', label: 'Data Width', type: 'select', options: [{ value: '1-bit', label: '1-bit (bool)' }, { value: '32-bit', label: '32-bit (bitwise)' }] }],
  },
  {
    type: 'logic_not',
    name: 'NOT Gate',
    shortName: 'NOT',
    category: 'digital_logic',
    description: 'Logical inverter emitted as a dedicated C helper function.',
    width: 112,
    height: 80,
    theme: 'green',
    symbol: 'not',
    ports: [
      { id: 'in', label: 'a', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'out', label: 'y', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
    ],
    defaultParams: {},
    paramSchema: [],
  },
  {
    type: 'compare',
    name: 'Compare (<, >, ==)',
    shortName: 'Compare',
    category: 'digital_logic',
    description: 'Digital threshold comparator generating branch logic and optional ISR event.',
    width: 128,
    height: 96,
    theme: 'blue',
    symbol: 'compare',
    ports: [
      { id: 'in', label: 'in', direction: 'in', domain: 'digital', side: 'left', yOffset: 64 },
      { id: 'out', label: 'out', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
    ],
    defaultParams: { operator: '>', threshold: 2048, hysteresis: 0 },
    paramSchema: [
      { key: 'operator', label: 'Operator', type: 'select', options: [{ value: '>', label: 'Greater than (>)' }, { value: '<', label: 'Less than (<)' }, { value: '==', label: 'Equal (==)' }, { value: '>=', label: 'Greater or Equal (>=)' }, { value: '<=', label: 'Less or Equal (<=)' }] },
      { key: 'threshold', label: 'Threshold Value', type: 'number', min: -32768, max: 65535 },
      { key: 'hysteresis', label: 'Hysteresis', type: 'number', min: 0, max: 1024 },
    ],
  },
  {
    type: 'ctrl_reg',
    name: 'Control Register',
    shortName: 'CtrlReg',
    category: 'digital_logic',
    description: 'Software-writable global register driving downstream digital logic.',
    width: 128,
    height: 80,
    theme: 'green',
    symbol: 'ctrl_reg',
    ports: [{ id: 'out', label: 'q', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 }],
    defaultParams: { bits: 8, initValue: '0x00' },
    paramSchema: [
      { key: 'bits', label: 'Width (bits)', type: 'number', min: 1, max: 32 },
      { key: 'initValue', label: 'Reset Value (hex/dec)', type: 'text' },
    ],
  },
  {
    type: 'stat_reg',
    name: 'Status Register',
    shortName: 'StatReg',
    category: 'digital_logic',
    description: 'Software-readable volatile register capturing digital signals.',
    width: 128,
    height: 80,
    theme: 'green',
    symbol: 'stat_reg',
    ports: [{ id: 'in', label: 'd', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 }],
    defaultParams: { bits: 8 },
    paramSchema: [{ key: 'bits', label: 'Width (bits)', type: 'number', min: 1, max: 32 }],
  },

  // ---------------- Filter & DSP ----------------
  {
    type: 'filter_lp',
    name: 'Low-Pass FIR/Biquad',
    shortName: 'LowPass',
    category: 'filter_dsp',
    description: 'Deterministic fixed-point Q15 low-pass FIR / Biquad software filter block.',
    width: 144,
    height: 112,
    theme: 'green',
    symbol: 'filter',
    ports: [
      { id: 'in', label: 'in', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 96 },
      { id: 'out', label: 'out', direction: 'out', domain: 'digital', side: 'right', yOffset: 64 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 96 },
    ],
    defaultParams: { topology: 'BIQUAD_IIR', cutoffHz: 500, sampleRateHz: 10000, alphaQ15: 4096 },
    paramSchema: [
      { key: 'topology', label: 'Filter Topology', type: 'select', options: [{ value: 'BIQUAD_IIR', label: 'Biquad IIR (Q15)' }, { value: 'MOVING_AVG', label: 'Moving Average (8-tap)' }, { value: 'EMA_Q15', label: '1st-Order EMA (Q15)' }] },
      { key: 'cutoffHz', label: 'Cutoff Freq', type: 'number', unit: 'Hz', min: 1, max: 50000 },
      { key: 'sampleRateHz', label: 'Sample Rate', type: 'number', unit: 'Hz', min: 10, max: 500000 },
      { key: 'alphaQ15', label: 'Alpha Gain (Q15)', type: 'number', min: 1, max: 32767 },
    ],
  },
  {
    type: 'mathacl',
    name: 'MATHACL Accelerator',
    shortName: 'MATHACL',
    category: 'filter_dsp',
    description: 'Hardware MATHACL coprocessor for Sin/Cos, Sqrt, Div, and Atan2 operations.',
    width: 144,
    height: 96,
    theme: 'blue',
    symbol: 'mathacl',
    ports: [
      { id: 'op1', label: 'op1', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'op2', label: 'op2', direction: 'in', domain: 'digital', side: 'left', yOffset: 80 },
      { id: 'res', label: 'res', direction: 'out', domain: 'digital', side: 'right', yOffset: 64 },
    ],
    defaultParams: { operation: 'SQRT', format: 'IQ15' },
    paramSchema: [
      { key: 'operation', label: 'Operation', type: 'select', options: [{ value: 'SQRT', label: 'Square Root' }, { value: 'SINCOS', label: 'Sin / Cos' }, { value: 'DIV', label: 'Divide' }, { value: 'ATAN2', label: 'Atan2' }] },
      { key: 'format', label: 'Fixed-Point Format', type: 'select', options: [{ value: 'IQ15', label: 'Q15' }, { value: 'IQ24', label: 'Q24' }] },
    ],
  },
  {
    type: 'pid',
    name: 'PID Controller',
    shortName: 'PID',
    category: 'filter_dsp',
    description: 'Discrete-time PID controller with output clamping.',
    width: 144,
    height: 96,
    theme: 'green',
    symbol: 'pid',
    ports: [
      { id: 'sp', label: 'sp', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'fb', label: 'fb', direction: 'in', domain: 'digital', side: 'left', yOffset: 80 },
      { id: 'out', label: 'u', direction: 'out', domain: 'digital', side: 'right', yOffset: 64 },
    ],
    defaultParams: { kp: 1.2, ki: 0.05, kd: 0.01, outMax: 1000 },
    paramSchema: [
      { key: 'kp', label: 'Kp', type: 'number' },
      { key: 'ki', label: 'Ki', type: 'number' },
      { key: 'kd', label: 'Kd', type: 'number' },
      { key: 'outMax', label: 'Output Clamp', type: 'number', min: 1, max: 65535 },
    ],
  },

  // ---------------- Communication ----------------
  {
    type: 'uart',
    name: 'UART (TX/RX)',
    shortName: 'UART',
    category: 'communication',
    description: 'Asynchronous serial peripheral clocked from BUSCLK (ULPCLK).',
    width: 144,
    height: 96,
    theme: 'blue',
    symbol: 'uart',
    ports: [
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 48 },
      { id: 'data', label: 'data', direction: 'in', domain: 'digital', side: 'left', yOffset: 64 },
      { id: 'rx', label: 'rx', direction: 'in', domain: 'comm', side: 'left', yOffset: 80 },
      { id: 'tx', label: 'tx', direction: 'out', domain: 'comm', side: 'right', yOffset: 48 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
    ],
    defaultParams: { instance: 'UART0', baudRate: '115200', dataBits: '8', parity: 'NONE', stopBits: '1', txIntervalMs: 500 },
    paramSchema: [
      { key: 'instance', label: 'Peripheral Instance', type: 'select', options: [{ value: 'UART0', label: 'UART0' }, { value: 'UART1', label: 'UART1' }, { value: 'UART2', label: 'UART2' }, { value: 'UART3', label: 'UART3' }] },
      { key: 'baudRate', label: 'Baud Rate', type: 'select', options: [{ value: '9600', label: '9600 bps' }, { value: '57600', label: '57600 bps' }, { value: '115200', label: '115200 bps' }, { value: '230400', label: '230400 bps' }, { value: '921600', label: '921600 bps' }] },
      { key: 'dataBits', label: 'Data Bits', type: 'select', options: [{ value: '8', label: '8 bits' }, { value: '7', label: '7 bits' }] },
      { key: 'parity', label: 'Parity', type: 'select', options: [{ value: 'NONE', label: 'None' }, { value: 'EVEN', label: 'Even' }, { value: 'ODD', label: 'Odd' }] },
      { key: 'stopBits', label: 'Stop Bits', type: 'select', options: [{ value: '1', label: '1 stop bit' }, { value: '2', label: '2 stop bits' }] },
      { key: 'txIntervalMs', label: 'Stream Interval', type: 'number', unit: 'ms', min: 0, max: 10000 },
    ],
    peripheralPrefix: 'UART',
  },
  {
    type: 'i2c',
    name: 'I2C Controller/Target',
    shortName: 'I2C',
    category: 'communication',
    description: 'I2C serial bus engine supporting Standard (100 kHz), Fast (400 kHz), and Fast+ (1 MHz).',
    width: 128,
    height: 80,
    theme: 'blue',
    symbol: 'i2c',
    ports: [
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 48 },
      { id: 'bus', label: 'bus', direction: 'out', domain: 'comm', side: 'right', yOffset: 48 },
    ],
    defaultParams: { instance: 'I2C0', role: 'CONTROLLER', busSpeedKhz: '400' },
    paramSchema: [
      { key: 'instance', label: 'Instance', type: 'select', options: [{ value: 'I2C0', label: 'I2C0' }, { value: 'I2C1', label: 'I2C1' }] },
      { key: 'role', label: 'Role', type: 'select', options: [{ value: 'CONTROLLER', label: 'Controller' }, { value: 'TARGET', label: 'Target' }] },
      { key: 'busSpeedKhz', label: 'Bus Speed', type: 'select', options: [{ value: '100', label: '100 kHz' }, { value: '400', label: '400 kHz' }, { value: '1000', label: '1 MHz' }] },
    ],
    peripheralPrefix: 'I2C',
  },
  {
    type: 'spi',
    name: 'SPI Controller/Peripheral',
    shortName: 'SPI',
    category: 'communication',
    description: 'Full-duplex synchronous serial interface clocked from BUSCLK.',
    width: 128,
    height: 80,
    theme: 'blue',
    symbol: 'spi',
    ports: [
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 48 },
      { id: 'bus', label: 'bus', direction: 'out', domain: 'comm', side: 'right', yOffset: 48 },
    ],
    defaultParams: { instance: 'SPI0', mode: 'CONTROLLER', bitRateMhz: 4, frameFormat: 'MOTO4_POL0_PHA0' },
    paramSchema: [
      { key: 'instance', label: 'Instance', type: 'select', options: [{ value: 'SPI0', label: 'SPI0' }, { value: 'SPI1', label: 'SPI1' }] },
      { key: 'mode', label: 'Role', type: 'select', options: [{ value: 'CONTROLLER', label: 'Controller' }, { value: 'PERIPHERAL', label: 'Peripheral' }] },
      { key: 'bitRateMhz', label: 'Bit Rate', type: 'number', unit: 'MHz', min: 1, max: 20 },
      { key: 'frameFormat', label: 'Frame Format', type: 'select', options: [{ value: 'MOTO4_POL0_PHA0', label: 'Mode 0 (POL0/PHA0)' }, { value: 'MOTO4_POL0_PHA1', label: 'Mode 1 (POL0/PHA1)' }, { value: 'MOTO4_POL1_PHA0', label: 'Mode 2 (POL1/PHA0)' }, { value: 'MOTO4_POL1_PHA1', label: 'Mode 3 (POL1/PHA1)' }] },
    ],
    peripheralPrefix: 'SPI',
  },
  {
    type: 'mcan',
    name: 'CAN-FD (CANFD0)',
    shortName: 'CANFD0',
    category: 'communication',
    description: 'BOSCH M_CAN compliant CAN 2.0B / CAN-FD controller (TX: PA12/PA26, RX: PA13/PA27).',
    width: 128,
    height: 96,
    theme: 'blue',
    symbol: 'mcan',
    ports: [
      { id: 'clk', label: 'clk', direction: 'in', domain: 'clock', side: 'left', yOffset: 48 },
      { id: 'rx', label: 'rx', direction: 'in', domain: 'comm', side: 'left', yOffset: 80 },
      { id: 'tx', label: 'tx', direction: 'out', domain: 'comm', side: 'right', yOffset: 48 },
      { id: 'isr', label: 'isr', direction: 'out', domain: 'isr', side: 'right', yOffset: 80 },
    ],
    defaultParams: { instance: 'CANFD0', nominalKbps: 500, dataKbps: 2000 },
    paramSchema: [
      { key: 'instance', label: 'Peripheral Instance', type: 'select', options: [{ value: 'CANFD0', label: 'CANFD0' }] },
      { key: 'nominalKbps', label: 'Nominal Bitrate', type: 'number', unit: 'kbps', min: 125, max: 1000 },
      { key: 'dataKbps', label: 'Data Bitrate', type: 'number', unit: 'kbps', min: 500, max: 5000 },
    ],
    peripheralPrefix: 'MCAN',
  },

  // ---------------- Code & Control ----------------
  {
    type: 'isr_event',
    name: 'Hardware Interrupt',
    shortName: 'ISR',
    category: 'code_control',
    description: 'Hardware event interrupt hook generating deterministic handler body.',
    width: 144,
    height: 32,
    theme: 'minimal_isr',
    symbol: 'isr',
    ports: [{ id: 'in', label: 'isr', direction: 'in', domain: 'isr', side: 'left', yOffset: 16 }],
    defaultParams: { handlerCode: "/* Triggered when threshold is crossed */" },
    paramSchema: [{ key: 'handlerCode', label: 'ISR Body C Code', type: 'code' }],
  },
  {
    type: 'rtos_task',
    name: 'Periodic Task / Event',
    shortName: 'Task',
    category: 'code_control',
    description: 'Non-blocking periodic main-loop task scheduled via SysTick millisecond counter.',
    width: 144,
    height: 80,
    theme: 'purple',
    symbol: 'rtos_task',
    ports: [
      { id: 'trig', label: 'trig', direction: 'in', domain: 'isr', side: 'left', yOffset: 48 },
      { id: 'out', label: 'exec', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
    ],
    defaultParams: { periodMs: 10, taskCode: '/* Periodic task body */' },
    paramSchema: [
      { key: 'periodMs', label: 'Period', type: 'number', unit: 'ms', min: 1, max: 10000 },
      { key: 'taskCode', label: 'C Body', type: 'code' },
    ],
  },
  {
    type: 'delay',
    name: 'Delay Block',
    shortName: 'Delay',
    category: 'code_control',
    description: 'Non-blocking SysTick-elapsed check or blocking delay_cycles() helper.',
    width: 128,
    height: 80,
    theme: 'purple',
    symbol: 'delay',
    ports: [
      { id: 'in', label: 'en', direction: 'in', domain: 'digital', side: 'left', yOffset: 48 },
      { id: 'out', label: 'done', direction: 'out', domain: 'digital', side: 'right', yOffset: 48 },
    ],
    defaultParams: { delayMs: 50, mode: 'NON_BLOCKING' },
    paramSchema: [
      { key: 'delayMs', label: 'Duration', type: 'number', unit: 'ms', min: 1, max: 60000 },
      { key: 'mode', label: 'Mode', type: 'select', options: [{ value: 'NON_BLOCKING', label: 'Non-blocking (SysTick)' }, { value: 'BLOCKING', label: 'Blocking delay_cycles()' }] },
    ],
  },
  {
    type: 'custom_c',
    name: 'Custom C Code Block',
    shortName: 'Custom C',
    category: 'code_control',
    description: 'Typed C/C++ function block with configurable inputs, outputs (scalar or array), live syntax checks, and 1:1 codegen.',
    width: 160,
    height: 96,
    theme: 'purple',
    symbol: 'custom_c',
    ports: [
      { id: 'in', label: 'in', direction: 'in', domain: 'digital', side: 'left', yOffset: 64 },
      { id: 'out', label: 'out', direction: 'out', domain: 'digital', side: 'right', yOffset: 64 },
    ],
    defaultParams: {
      code: '*out = in;',
      inputsJson: JSON.stringify([{ id: 'in', name: 'in', type: 'uint32_t' }]),
      outputsJson: JSON.stringify([{ id: 'out', name: 'out', type: 'uint32_t' }]),
    },
    paramSchema: [{ key: 'code', label: 'C/C++ Implementation', type: 'code' }],
  },
  {
    type: 'exec_region',
    name: 'While Loop / Execution Region',
    shortName: 'Loop / Region',
    category: 'code_control',
    description: 'Visual frame for while(1) Main Loop, Init (setup), Periodic SysTick, ISR, or callable Sub-Loop (for N / while / do-while).',
    width: 464,
    height: 192,
    theme: 'blue',
    symbol: 'exec_region',
    ports: [],
    defaultParams: {
      regionKind: 'main_loop',
      periodMs: 1000,
      loopMode: 'count',
      loopCount: 10,
      loopCond: 'true',
      maxIterations: 1000,
      width: 464,
      height: 192,
    },
    paramSchema: [
      {
        key: 'regionKind',
        label: 'Execution Context',
        type: 'select',
        options: [
          { value: 'main_loop', label: 'Main Loop — while (1) [unique]' },
          { value: 'init', label: 'Init / Setup — once before while (1) [unique]' },
          { value: 'periodic', label: 'Periodic — SysTick Timer (every N ms)' },
          { value: 'sub_loop', label: 'Sub-Loop — Callable (for / while / do-while)' },
          { value: 'isr', label: 'ISR — Interrupt Context' },
        ],
      },
      { key: 'periodMs', label: 'Period', type: 'number', unit: 'ms', min: 1, max: 60000 },
      {
        key: 'loopMode',
        label: 'Sub-Loop Mode',
        type: 'select',
        options: [
          { value: 'count', label: 'Repeat N Times — for (i < N)' },
          { value: 'while', label: 'Conditional — while (cond)' },
          { value: 'do_while', label: 'Post-Check — do { } while (cond)' },
        ],
      },
      { key: 'loopCount', label: 'Repeat Count (N)', type: 'number', min: 1, max: 1000000 },
      { key: 'loopCond', label: 'While Condition (C expr)', type: 'text' },
      { key: 'maxIterations', label: 'Safety Max Iterations (0 = off)', type: 'number', min: 0, max: 1000000 },
      { key: 'width', label: 'Frame Width', type: 'number', unit: 'px', min: 192, max: 1600 },
      { key: 'height', label: 'Frame Height', type: 'number', unit: 'px', min: 128, max: 1200 },
    ],
  },
  {
    type: 'call_region',
    name: 'Call Sub-Loop / Function',
    shortName: 'Call Loop',
    category: 'code_control',
    description: 'Calls a callable Sub-Loop frame (for / while / do-while) from Init, Main Loop, Periodic, or another Sub-Loop (nested loop).',
    width: 144,
    height: 64,
    theme: 'purple',
    symbol: 'call_region',
    ports: [],
    defaultParams: {
      targetRegion: '',
    },
    paramSchema: [
      { key: 'targetRegion', label: 'Target Sub-Loop', type: 'text' },
    ],
  },
];

export function getComponentDef(type: string): ComponentDef | undefined {
  return COMPONENT_CATALOG.find((c) => c.type === type);
}

/**
 * Single source of truth for a node's rendered width, height, and ports.
 * For `custom_c` function blocks, ports & height dynamically grow on the 16px grid
 * to match the configured typed inputs and outputs.
 */
export function getNodeGeometry(node: SchematicNode): { width: number; height: number; ports: PortDef[] } {
  const def = getComponentDef(node.type);
  if (!def) return { width: 144, height: 80, ports: [] };
  if (node.type === 'exec_region') {
    const w = snapToGrid(Math.max(192, Math.min(1600, Number(node.params.width ?? def.width) || def.width)));
    const h = snapToGrid(Math.max(128, Math.min(1200, Number(node.params.height ?? def.height) || def.height)));
    return { width: w, height: h, ports: [] };
  }
  if (node.type !== 'custom_c') {
    return { width: def.width, height: def.height, ports: def.ports };
  }

  const { inputs, outputs } = parseCustomCPorts(node.params);
  const startY = 64;
  const rowCount = Math.max(inputs.length, outputs.length, 1);
  const height = snapToGrid(Math.max(96, startY + (rowCount - 1) * GRID_SIZE + 32));

  const maxInLen = inputs.reduce((m, p) => Math.max(m, (p.name || p.id).length), 0);
  const maxOutLen = outputs.reduce((m, p) => Math.max(m, (p.name || p.id).length), 0);
  const rawW = Math.max(160, (maxInLen + maxOutLen) * 6.5 + 48);
  const width = Math.max(160, Math.ceil(rawW / GRID_SIZE) * GRID_SIZE);

  const ports: PortDef[] = [];
  inputs.forEach((inp, idx) => {
    const shortType = getTypeShortLabel(inp.type, inp.arrayLen, inp.customType);
    ports.push({
      id: inp.id,
      label: `${inp.name || inp.id} (${shortType})`,
      direction: 'in',
      domain: 'digital',
      side: 'left',
      yOffset: startY + idx * GRID_SIZE,
    });
  });
  outputs.forEach((out, idx) => {
    const shortType = getTypeShortLabel(out.type, out.arrayLen, out.customType);
    ports.push({
      id: out.id,
      label: `${out.name || out.id} (${shortType})`,
      direction: 'out',
      domain: 'digital',
      side: 'right',
      yOffset: startY + idx * GRID_SIZE,
    });
  });
  return { width, height, ports };
}

/**
 * Returns the innermost `exec_region` frame containing the center of `node`,
 * or undefined when the node sits outside all execution region frames.
 */
export function getNodeExecutionRegion(
  graph: { nodes: SchematicNode[] },
  node: SchematicNode
): SchematicNode | undefined {
  if (node.type === 'exec_region') return undefined;
  const geom = getNodeGeometry(node);
  const cx = node.x + geom.width / 2;
  const cy = node.y + geom.height / 2;
  let best: SchematicNode | undefined;
  let bestArea = Infinity;
  for (const r of graph.nodes) {
    if (r.type !== 'exec_region') continue;
    const rg = getNodeGeometry(r);
    if (cx >= r.x && cx <= r.x + rg.width && cy >= r.y && cy <= r.y + rg.height) {
      const area = rg.width * rg.height;
      if (area < bestArea) {
        bestArea = area;
        best = r;
      }
    }
  }
  return best;
}

/**
 * Electrically valid starter schematic (passes ZERO DRC errors!)
 * Signal chain:
 *   Pin_Sensor_In [PA24 / OPA0_IN0+] --(analog)--> Opamp_1.+
 *   Opamp_1.out --(analog)--> ADC_1.v_in+
 *   Vss_1.gnd --(power/gnd)--> ADC_1.v_in-
 *   Vref_1.out --(power)--> ADC_1.vref
 *   ADC_1.data --(digital)--> Filter_1.in
 *   Filter_1.out --(digital)--> Compare_1.in
 *   Compare_1.isr --(isr)--> ISR_Threshold_Done.in
 *   Clock_1.clk --(clock)--> Filter_1.clk, PWM_1.clk, UART_TX_1.clk
 *   PWM_1.pwm0 --(digital)--> Pin_LED_RED [PA12 / TIMA0_C0]
 *   UART_TX_1.tx --(comm)--> Pin_UART_TX [PA10 / UART0_TX]
 * Every coordinate & port anchor is a STRICT multiple of GRID_SIZE (16px).
 */
export function createBlankSchematic(): SchematicGraph {
  return {
    viewport: { x: 24, y: 18, zoom: 1 },
    nodes: [
      {
        id: 'reg_main',
        type: 'exec_region',
        label: 'Main_Loop',
        x: 48,
        y: 48,
        params: {
          regionKind: 'main_loop',
          periodMs: 1000,
          loopMode: 'count',
          loopCount: 10,
          loopCond: 'true',
          maxIterations: 1000,
          width: 576,
          height: 224,
        },
      },
    ],
    edges: [],
  };
}

export function createStarterSchematic(): SchematicGraph {
  return {
    viewport: { x: 16, y: 16, zoom: 1 },
    nodes: [
      {
        id: 'pin_sensor_in',
        type: 'pin_analog_in',
        label: 'Pin_Sensor_In',
        subtitle: '[PA24 / OPA0_IN0+]',
        x: 32,
        y: 112,
        pin: 'PA24',
        peripheral: 'OPA0',
        signal: 'OPA0_IN0+',
        direction: 'INPUT',
        params: { pin: 'PA24', signal: 'OPA0_IN0+', comment: 'Sensor Input' },
      },
      {
        id: 'opamp_1',
        type: 'opa',
        label: 'Opamp_1',
        x: 192,
        y: 80,
        peripheral: 'OPA0',
        params: { instance: 'OPA0', mode: 'PGA', gain: '4', railToRail: true, gbwp: 'HIGH' },
      },
      {
        id: 'vref_1',
        type: 'vref',
        label: 'Vref 1.4V',
        x: 208,
        y: 224,
        params: { voltage: '1.4V' },
      },
      {
        id: 'vss_1',
        type: 'vss_gnd',
        label: 'Vss_1',
        x: 304,
        y: 272,
        params: { netName: 'VSS' },
      },
      {
        id: 'adc_1',
        type: 'adc12',
        label: 'ADC_1',
        x: 400,
        y: 80,
        peripheral: 'ADC0',
        params: {
          instance: 'ADC0',
          channel: 2,
          resolution: '12-bit',
          vrefSource: 'VREF_INTERNAL',
          sampleTimeNs: 500,
          averaging: '1',
          enableIrq: true,
        },
      },
      {
        id: 'clock_1',
        type: 'sysclock',
        label: 'Clock_1',
        x: 192,
        y: 352,
        peripheral: 'SYSCTL',
        params: { source: 'SYSPLL', mclkMhz: 80 },
      },
      {
        id: 'filter_1',
        type: 'filter_lp',
        label: 'Filter_1',
        x: 400,
        y: 256,
        params: { topology: 'BIQUAD_IIR', cutoffHz: 500, sampleRateHz: 10000, alphaQ15: 4096 },
      },
      {
        id: 'compare_1',
        type: 'compare',
        label: 'Compare_1',
        x: 608,
        y: 256,
        params: { operator: '>', threshold: 2048, hysteresis: 0 },
      },
      {
        id: 'isr_threshold',
        type: 'isr_event',
        label: 'ISR_Threshold_Done',
        x: 784,
        y: 320,
        params: { handlerCode: "DL_UART_Main_transmitData(UART_TX_1_INST, '!');" },
      },
      {
        id: 'pwm_1',
        type: 'pwm_timer',
        label: 'PWM_1',
        x: 400,
        y: 416,
        peripheral: 'TIMA0',
        params: { instance: 'TIMA0', freqHz: 10000, dutyPct: 50, alignMode: 'EDGE', ccChannel: 'CC0' },
      },
      {
        id: 'pin_led_red',
        type: 'pin_pwm_out',
        label: 'Pin_LED_RED',
        subtitle: '[PA12 / TIMA0_C0]',
        x: 608,
        y: 448,
        pin: 'PA12',
        peripheral: 'TIMA0',
        signal: 'TIMA0_C0',
        direction: 'OUTPUT',
        params: { pin: 'PA12', signal: 'TIMA0_C0', comment: 'LED Red' },
      },
      {
        id: 'uart_tx_1',
        type: 'uart',
        label: 'UART_TX_1',
        x: 400,
        y: 560,
        peripheral: 'UART0',
        params: { instance: 'UART0', baudRate: '115200', dataBits: '8', parity: 'NONE', stopBits: '1' },
      },
      {
        id: 'pin_uart_tx',
        type: 'pin_uart',
        label: 'Pin_UART_TX',
        subtitle: '[PA10 / UART0_TX]',
        x: 608,
        y: 592,
        pin: 'PA10',
        peripheral: 'UART0',
        signal: 'UART0_TX',
        direction: 'OUTPUT',
        params: { pin: 'PA10', signal: 'UART0_TX', comment: 'Serial Debug' },
      },
    ],
    edges: [
      { id: 'e_pin_opa', sourceNodeId: 'pin_sensor_in', sourcePortId: 'out', targetNodeId: 'opamp_1', targetPortId: 'in_pos', domain: 'analog' },
      { id: 'e_opa_adc', sourceNodeId: 'opamp_1', sourcePortId: 'out', targetNodeId: 'adc_1', targetPortId: 'v_in_pos', domain: 'analog' },
      { id: 'e_vss_adc_neg', sourceNodeId: 'vss_1', sourcePortId: 'gnd', targetNodeId: 'adc_1', targetPortId: 'v_in_neg', domain: 'power' },
      { id: 'e_vref_adc', sourceNodeId: 'vref_1', sourcePortId: 'out', targetNodeId: 'adc_1', targetPortId: 'vref', domain: 'power' },
      { id: 'e_adc_filter', sourceNodeId: 'adc_1', sourcePortId: 'data', targetNodeId: 'filter_1', targetPortId: 'in', domain: 'digital' },
      { id: 'e_clk_filter', sourceNodeId: 'clock_1', sourcePortId: 'clk', targetNodeId: 'filter_1', targetPortId: 'clk', domain: 'clock' },
      { id: 'e_clk_pwm', sourceNodeId: 'clock_1', sourcePortId: 'clk', targetNodeId: 'pwm_1', targetPortId: 'clk', domain: 'clock' },
      { id: 'e_clk_uart', sourceNodeId: 'clock_1', sourcePortId: 'clk', targetNodeId: 'uart_tx_1', targetPortId: 'clk', domain: 'clock' },
      { id: 'e_filter_compare', sourceNodeId: 'filter_1', sourcePortId: 'out', targetNodeId: 'compare_1', targetPortId: 'in', domain: 'digital' },
      { id: 'e_compare_isr', sourceNodeId: 'compare_1', sourcePortId: 'isr', targetNodeId: 'isr_threshold', targetPortId: 'in', domain: 'isr' },
      { id: 'e_pwm_led', sourceNodeId: 'pwm_1', sourcePortId: 'pwm0', targetNodeId: 'pin_led_red', targetPortId: 'in', domain: 'digital' },
      { id: 'e_uart_pin', sourceNodeId: 'uart_tx_1', sourcePortId: 'tx', targetNodeId: 'pin_uart_tx', targetPortId: 'in', domain: 'comm' },
    ],
  };
}
