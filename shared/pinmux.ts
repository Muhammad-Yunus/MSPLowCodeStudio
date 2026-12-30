/**
 * Verified TI MSPM0G3507SRHB (VQFN-32 / RHB) IOMUX_PINCM & Peripheral Function (PF)
 * mapping table derived from TI MSPM0G3507 datasheet (SLAS769) & mspm0g350x.h.
 *
 * Used as the SINGLE SOURCE OF TRUTH by:
 *  - shared/generator.ts (exact compilable IOMUX_PINCMx_PF_* code generation)
 *  - shared/drc.ts (real pin-to-peripheral validation & DRC errors)
 *  - src/components/PropertiesPanel.tsx (smart valid-signal dropdown per physical pin)
 */

export interface PinSignalEntry {
  signal: string;
  pfMacro: string;
  kind: 'gpio' | 'analog' | 'uart_tx' | 'uart_rx' | 'uart_ctrl' | 'i2c' | 'spi' | 'pwm' | 'mcan_tx' | 'mcan_rx' | 'clk' | 'swd';
}

export interface PinMuxInfo {
  pin: string;
  pincm: string;
  dioNum: number;
  exposedOnWeAct: boolean;
  signals: PinSignalEntry[];
}

const g = (pincm: string, signal: string, pfSuffix: string, kind: PinSignalEntry['kind']): PinSignalEntry => ({
  signal,
  pfMacro: pfSuffix === 'UNCONNECTED' ? `${pincm}_PF_UNCONNECTED` : `${pincm}_PF_${pfSuffix}`,
  kind,
});

const a = (pincm: string, signal: string): PinSignalEntry => ({
  signal,
  pfMacro: `${pincm}_PF_UNCONNECTED`,
  kind: 'analog',
});

export const MSPM0G3507_PINMUX: Record<string, PinMuxInfo> = {
  PA0: {
    pin: 'PA0',
    pincm: 'IOMUX_PINCM1',
    dioNum: 0,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM1', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM1', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM1', 'I2C0_SDA', 'I2C0_SDA', 'i2c'),
      g('IOMUX_PINCM1', 'TIMA0_C0', 'TIMA0_CCP0', 'pwm'),
      g('IOMUX_PINCM1', 'UART0_TX', 'UART0_TX', 'uart_tx'),
    ],
  },
  PA1: {
    pin: 'PA1',
    pincm: 'IOMUX_PINCM2',
    dioNum: 1,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM2', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM2', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM2', 'I2C0_SCL', 'I2C0_SCL', 'i2c'),
      g('IOMUX_PINCM2', 'TIMA0_C0N', 'TIMA0_CCP0_CMPL', 'pwm'),
      g('IOMUX_PINCM2', 'UART0_RX', 'UART0_RX', 'uart_rx'),
    ],
  },
  PA3: {
    pin: 'PA3',
    pincm: 'IOMUX_PINCM8',
    dioNum: 3,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM8', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM8', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM8', 'TIMA0_C2N', 'TIMA0_CCP2_CMPL', 'pwm'),
      g('IOMUX_PINCM8', 'LFXT_IN', 'UNCONNECTED', 'analog'),
    ],
  },
  PA4: {
    pin: 'PA4',
    pincm: 'IOMUX_PINCM9',
    dioNum: 4,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM9', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM9', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM9', 'TIMG6_C0', 'TIMG6_CCP0', 'pwm'),
      g('IOMUX_PINCM9', 'SPI0_POCI', 'SPI0_POCI', 'spi'),
      g('IOMUX_PINCM9', 'TIMA0_C3N', 'TIMA0_CCP3_CMPL', 'pwm'),
    ],
  },
  PA5: {
    pin: 'PA5',
    pincm: 'IOMUX_PINCM10',
    dioNum: 5,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM10', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM10', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM10', 'TIMG6_C1', 'TIMG6_CCP1', 'pwm'),
      g('IOMUX_PINCM10', 'SPI0_PICO', 'SPI0_PICO', 'spi'),
      g('IOMUX_PINCM10', 'HFXT_IN', 'UNCONNECTED', 'analog'),
    ],
  },
  PA6: {
    pin: 'PA6',
    pincm: 'IOMUX_PINCM11',
    dioNum: 6,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM11', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM11', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM11', 'TIMG8_C0', 'TIMG8_CCP0', 'pwm'),
      g('IOMUX_PINCM11', 'SPI0_SCLK', 'SPI0_SCLK', 'spi'),
      g('IOMUX_PINCM11', 'HFXT_OUT', 'UNCONNECTED', 'analog'),
    ],
  },
  PA7: {
    pin: 'PA7',
    pincm: 'IOMUX_PINCM14',
    dioNum: 7,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM14', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM14', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM14', 'TIMG8_C1', 'TIMG8_CCP1', 'pwm'),
      g('IOMUX_PINCM14', 'COMP0_OUT', 'COMP0_OUT', 'gpio'),
      g('IOMUX_PINCM14', 'SPI0_CS1', 'SPI0_CS1_POCI1', 'spi'),
      g('IOMUX_PINCM14', 'CLKOUT', 'SYSCTL_CLK_OUT', 'clk'),
    ],
  },
  PA8: {
    pin: 'PA8',
    pincm: 'IOMUX_PINCM19',
    dioNum: 8,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM19', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM19', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM19', 'UART1_TX', 'UART1_TX', 'uart_tx'),
      g('IOMUX_PINCM19', 'SPI0_CS0', 'SPI0_CS0', 'spi'),
      g('IOMUX_PINCM19', 'TIMA0_C0', 'TIMA0_CCP0', 'pwm'),
      g('IOMUX_PINCM19', 'I2C0_SCL', 'I2C0_SCL', 'i2c'),
    ],
  },
  PA9: {
    pin: 'PA9',
    pincm: 'IOMUX_PINCM20',
    dioNum: 9,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM20', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM20', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM20', 'UART1_RX', 'UART1_RX', 'uart_rx'),
      g('IOMUX_PINCM20', 'SPI0_PICO', 'SPI0_PICO', 'spi'),
      g('IOMUX_PINCM20', 'TIMA0_C1', 'TIMA0_CCP1', 'pwm'),
      g('IOMUX_PINCM20', 'I2C0_SDA', 'I2C0_SDA', 'i2c'),
    ],
  },
  PA10: {
    pin: 'PA10',
    pincm: 'IOMUX_PINCM21',
    dioNum: 10,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM21', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM21', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM21', 'UART0_TX', 'UART0_TX', 'uart_tx'),
      g('IOMUX_PINCM21', 'SPI0_POCI', 'SPI0_POCI', 'spi'),
      g('IOMUX_PINCM21', 'I2C0_SDA', 'I2C0_SDA', 'i2c'),
      g('IOMUX_PINCM21', 'TIMG0_C1', 'TIMG0_CCP1', 'pwm'),
      g('IOMUX_PINCM21', 'TIMA1_C1', 'TIMA1_CCP1', 'pwm'),
    ],
  },
  PA11: {
    pin: 'PA11',
    pincm: 'IOMUX_PINCM22',
    dioNum: 11,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM22', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM22', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM22', 'UART0_RX', 'UART0_RX', 'uart_rx'),
      g('IOMUX_PINCM22', 'SPI0_SCLK', 'SPI0_SCLK', 'spi'),
      g('IOMUX_PINCM22', 'I2C0_SCL', 'I2C0_SCL', 'i2c'),
      g('IOMUX_PINCM22', 'TIMA0_C2', 'TIMA0_CCP2', 'pwm'),
    ],
  },
  PA12: {
    pin: 'PA12',
    pincm: 'IOMUX_PINCM34',
    dioNum: 12,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM34', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM34', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM34', 'TIMG0_C0', 'TIMG0_CCP0', 'pwm'),
      g('IOMUX_PINCM34', 'TIMA0_C0', 'TIMA0_CCP0', 'pwm'),
      g('IOMUX_PINCM34', 'SPI0_SCLK', 'SPI0_SCLK', 'spi'),
      g('IOMUX_PINCM34', 'UART3_TX', 'UART3_TX', 'uart_tx'),
      g('IOMUX_PINCM34', 'CANFD0_TX', 'CANFD0_CANTX', 'mcan_tx'),
    ],
  },
  PA13: {
    pin: 'PA13',
    pincm: 'IOMUX_PINCM35',
    dioNum: 13,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM35', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM35', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM35', 'TIMG0_C1', 'TIMG0_CCP1', 'pwm'),
      g('IOMUX_PINCM35', 'UART3_RX', 'UART3_RX', 'uart_rx'),
      g('IOMUX_PINCM35', 'CANFD0_RX', 'CANFD0_CANRX', 'mcan_rx'),
    ],
  },
  PA14: {
    pin: 'PA14',
    pincm: 'IOMUX_PINCM36',
    dioNum: 14,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM36', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM36', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM36', 'TIMG0_C0', 'TIMG0_CCP0', 'pwm'),
      g('IOMUX_PINCM36', 'CLKOUT', 'SYSCTL_CLK_OUT', 'clk'),
      g('IOMUX_PINCM36', 'UART0_CTS', 'UART0_CTS', 'uart_ctrl'),
      a('IOMUX_PINCM36', 'ADC0_CH12'),
    ],
  },
  PA15: {
    pin: 'PA15',
    pincm: 'IOMUX_PINCM37',
    dioNum: 15,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM37', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM37', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM37', 'I2C1_SCL', 'I2C1_SCL', 'i2c'),
      g('IOMUX_PINCM37', 'TIMA1_C0', 'TIMA1_CCP0', 'pwm'),
      a('IOMUX_PINCM37', 'ADC1_CH0'),
      a('IOMUX_PINCM37', 'DAC0_OUT'),
      a('IOMUX_PINCM37', 'OPA1_IN0+'),
    ],
  },
  PA16: {
    pin: 'PA16',
    pincm: 'IOMUX_PINCM38',
    dioNum: 16,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM38', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM38', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM38', 'I2C1_SDA', 'I2C1_SDA', 'i2c'),
      g('IOMUX_PINCM38', 'TIMA1_C1', 'TIMA1_CCP1', 'pwm'),
      a('IOMUX_PINCM38', 'ADC1_CH1'),
      a('IOMUX_PINCM38', 'OPA1_OUT'),
    ],
  },
  PA17: {
    pin: 'PA17',
    pincm: 'IOMUX_PINCM39',
    dioNum: 17,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM39', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM39', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM39', 'UART1_TX', 'UART1_TX', 'uart_tx'),
      g('IOMUX_PINCM39', 'SPI1_SCLK', 'SPI1_SCLK', 'spi'),
      g('IOMUX_PINCM39', 'TIMA0_C3', 'TIMA0_CCP3', 'pwm'),
      a('IOMUX_PINCM39', 'ADC1_CH2'),
    ],
  },
  PA18: {
    pin: 'PA18',
    pincm: 'IOMUX_PINCM40',
    dioNum: 18,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM40', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM40', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM40', 'UART1_RX', 'UART1_RX', 'uart_rx'),
      g('IOMUX_PINCM40', 'SPI1_PICO', 'SPI1_PICO', 'spi'),
      g('IOMUX_PINCM40', 'TIMA1_C0', 'TIMA1_CCP0', 'pwm'),
      a('IOMUX_PINCM40', 'ADC1_CH3'),
    ],
  },
  PA19: {
    pin: 'PA19',
    pincm: 'IOMUX_PINCM41',
    dioNum: 19,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM41', 'SWDIO', 'DEBUGSS_SWDIO', 'swd'),
      g('IOMUX_PINCM41', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM41', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      a('IOMUX_PINCM41', 'OPA1_IN0-'),
    ],
  },
  PA20: {
    pin: 'PA20',
    pincm: 'IOMUX_PINCM42',
    dioNum: 20,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM42', 'SWCLK', 'DEBUGSS_SWCLK', 'swd'),
      g('IOMUX_PINCM42', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM42', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
    ],
  },
  PA21: {
    pin: 'PA21',
    pincm: 'IOMUX_PINCM46',
    dioNum: 21,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM46', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM46', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM46', 'UART2_TX', 'UART2_TX', 'uart_tx'),
      g('IOMUX_PINCM46', 'TIMG7_C0', 'TIMG7_CCP0', 'pwm'),
      g('IOMUX_PINCM46', 'SPI1_POCI', 'SPI1_POCI', 'spi'),
      a('IOMUX_PINCM46', 'ADC1_CH7'),
    ],
  },
  PA22: {
    pin: 'PA22',
    pincm: 'IOMUX_PINCM47',
    dioNum: 22,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM47', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM47', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM47', 'UART2_RX', 'UART2_RX', 'uart_rx'),
      g('IOMUX_PINCM47', 'TIMG7_C1', 'TIMG7_CCP1', 'pwm'),
      a('IOMUX_PINCM47', 'OPA0_OUT'),
      a('IOMUX_PINCM47', 'ADC0_CH7'),
    ],
  },
  PA23: {
    pin: 'PA23',
    pincm: 'IOMUX_PINCM53',
    dioNum: 23,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM53', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM53', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM53', 'TIMG0_C0', 'TIMG0_CCP0', 'pwm'),
      a('IOMUX_PINCM53', 'VREF+'),
      a('IOMUX_PINCM53', 'ADC0_CH5'),
      a('IOMUX_PINCM53', 'COMP0_IN0+'),
    ],
  },
  PA24: {
    pin: 'PA24',
    pincm: 'IOMUX_PINCM54',
    dioNum: 24,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM54', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM54', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM54', 'TIMG6_C0', 'TIMG6_CCP0', 'pwm'),
      a('IOMUX_PINCM54', 'OPA0_IN0+'),
      a('IOMUX_PINCM54', 'ADC0_CH3'),
    ],
  },
  PA25: {
    pin: 'PA25',
    pincm: 'IOMUX_PINCM55',
    dioNum: 25,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM55', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM55', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM55', 'TIMG0_C1', 'TIMG0_CCP1', 'pwm'),
      a('IOMUX_PINCM55', 'ADC0_CH2'),
      a('IOMUX_PINCM55', 'OPA0_IN0-'),
      a('IOMUX_PINCM55', 'COMP0_IN1-'),
    ],
  },
  PA26: {
    pin: 'PA26',
    pincm: 'IOMUX_PINCM59',
    dioNum: 26,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM59', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM59', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM59', 'CANFD0_TX', 'CANFD0_CANTX', 'mcan_tx'),
      g('IOMUX_PINCM59', 'UART3_TX', 'UART3_TX', 'uart_tx'),
      g('IOMUX_PINCM59', 'TIMG6_C1', 'TIMG6_CCP1', 'pwm'),
      a('IOMUX_PINCM59', 'ADC0_CH1'),
    ],
  },
  PA27: {
    pin: 'PA27',
    pincm: 'IOMUX_PINCM60',
    dioNum: 27,
    exposedOnWeAct: true,
    signals: [
      g('IOMUX_PINCM60', 'GPIO_OUT', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM60', 'GPIO_IN', 'UNCONNECTED', 'gpio'),
      g('IOMUX_PINCM60', 'CANFD0_RX', 'CANFD0_CANRX', 'mcan_rx'),
      g('IOMUX_PINCM60', 'UART3_RX', 'UART3_RX', 'uart_rx'),
      g('IOMUX_PINCM60', 'TIMG7_C0', 'TIMG7_CCP0', 'pwm'),
      a('IOMUX_PINCM60', 'ADC0_CH0'),
    ],
  },
};

export function getPinMuxInfo(pin: string): PinMuxInfo | undefined {
  return MSPM0G3507_PINMUX[pin.trim().toUpperCase()];
}

export function resolvePinSignalMacro(pin: string, signal: string): PinSignalEntry | undefined {
  const info = getPinMuxInfo(pin);
  if (!info) return undefined;
  const sigUpper = signal.trim().toUpperCase();
  return info.signals.find((s) => s.signal.toUpperCase() === sigUpper);
}

export function getValidSignalsForPinType(pin: string, nodeType: string): { value: string; label: string }[] {
  const info = getPinMuxInfo(pin);
  if (!info) return [];
  const filtered = info.signals.filter((s) => {
    switch (nodeType) {
      case 'pin_analog_in':
        return s.kind === 'analog';
      case 'pin_digital_in':
        return s.signal === 'GPIO_IN';
      case 'pin_digital_out':
        return s.signal === 'GPIO_OUT';
      case 'pin_pwm_out':
        return s.kind === 'pwm';
      case 'pin_uart':
        return s.kind === 'uart_tx' || s.kind === 'uart_rx' || s.kind === 'uart_ctrl';
      case 'pin_uart_rx':
        return s.kind === 'uart_rx';
      case 'pin_i2c':
        return s.kind === 'i2c';
      case 'pin_spi':
        return s.kind === 'spi';
      case 'pin_mcan_tx':
        return s.kind === 'mcan_tx';
      case 'pin_mcan_rx':
        return s.kind === 'mcan_rx';
      default:
        return true;
    }
  });
  return filtered.map((s) => ({ value: s.signal, label: s.signal }));
}

export function getAllPinsForNodeType(nodeType: string): { value: string; label: string }[] {
  return Object.values(MSPM0G3507_PINMUX)
    .filter((info) => getValidSignalsForPinType(info.pin, nodeType).length > 0)
    .map((info) => {
      const sigs = getValidSignalsForPinType(info.pin, nodeType).map((s) => s.value).slice(0, 2);
      return { value: info.pin, label: `${info.pin} (${sigs.join(', ')})` };
    });
}
