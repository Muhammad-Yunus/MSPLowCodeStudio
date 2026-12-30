#include "ti_msp_dl_config.h"

static const DL_SYSCTL_SYSPLLConfig gSYSPLLConfig = {
    .inputFreq              = DL_SYSCTL_SYSPLL_INPUT_FREQ_16_32_MHZ,
    .rDivClk2x              = 1, /* Divide 160 MHz VCO by 2 -> 80 MHz CLK2X */
    .rDivClk1               = 0,
    .rDivClk0               = 0,
    .enableCLK2x            = DL_SYSCTL_SYSPLL_CLK2X_ENABLE,
    .enableCLK1             = DL_SYSCTL_SYSPLL_CLK1_DISABLE,
    .enableCLK0             = DL_SYSCTL_SYSPLL_CLK0_DISABLE,
    .sysPLLMCLK             = DL_SYSCTL_SYSPLL_MCLK_CLK2X,
    .sysPLLRef              = DL_SYSCTL_SYSPLL_REF_SYSOSC,
    .qDiv                   = 9,
    .pDiv                   = DL_SYSCTL_SYSPLL_PDIV_2,
};

void SYSCFG_DL_init(void) {
    SYSCFG_DL_SYSCTL_init();
    SYSCFG_DL_GPIO_init();
    SYSCFG_DL_VREF_init();
    SYSCFG_DL_OPA_init();
    SYSCFG_DL_ADC12_init();
    SYSCFG_DL_Timer_init();
    SYSCFG_DL_UART_init();
}

void SYSCFG_DL_SYSCTL_init(void) {
    DL_SYSCTL_setBORThreshold(DL_SYSCTL_BOR_THRESHOLD_LEVEL_0);
    DL_SYSCTL_setPowerPolicyRUN0SLEEP0();
    DL_SYSCTL_setFlashWaitState(DL_SYSCTL_FLASH_WAIT_STATE_2);
    DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);
    DL_SYSCTL_configSYSPLL((DL_SYSCTL_SYSPLLConfig *) &gSYSPLLConfig);
    DL_SYSCTL_setULPCLKDivider(DL_SYSCTL_ULPCLK_DIV_2);
    DL_SYSCTL_setMCLKSource(SYSOSC, HSCLK, DL_SYSCTL_HSCLK_SOURCE_SYSPLL);
}

void SYSCFG_DL_GPIO_init(void) {
    DL_GPIO_reset(GPIOA);
    DL_GPIO_enablePower(GPIOA);
    delay_cycles(POWER_STARTUP_DELAY);
    DL_GPIO_initPeripheralAnalogFunction(PIN_SENSOR_IN_IOMUX);
    DL_GPIO_initPeripheralOutputFunction(PIN_LED_RED_IOMUX, PIN_LED_RED_IOMUX_FUNC);
    DL_GPIO_enableOutput(PIN_LED_RED_PORT, PIN_LED_RED_PIN);
    DL_GPIO_initPeripheralOutputFunction(PIN_UART_TX_IOMUX, PIN_UART_TX_IOMUX_FUNC);
    DL_GPIO_enableOutput(PIN_UART_TX_PORT, PIN_UART_TX_PIN);
}

void SYSCFG_DL_VREF_init(void) {
    static const DL_VREF_ClockConfig clkCfg = {
        .clockSel    = DL_VREF_CLOCK_BUSCLK,
        .divideRatio = DL_VREF_CLOCK_DIVIDE_1,
    };
    static const DL_VREF_Config refCfg = {
        .vrefEnable     = DL_VREF_ENABLE_ENABLE,
        .bufConfig      = DL_VREF_BUFCONFIG_OUTPUT_1_4V,
        .shModeEnable   = DL_VREF_SHMODE_DISABLE,
        .holdCycleCount = 0,
        .shCycleCount   = 0,
    };
    DL_VREF_reset(VREF);
    DL_VREF_enablePower(VREF);
    delay_cycles(POWER_STARTUP_DELAY);
    DL_VREF_setClockConfig(VREF, (DL_VREF_ClockConfig *) &clkCfg);
    DL_VREF_configReference(VREF, (DL_VREF_Config *) &refCfg);
}

void SYSCFG_DL_OPA_init(void) {
    static const DL_OPA_Config cfg_OPAMP_1 = {
        .pselChannel    = DL_OPA_PSEL_IN0_POS,
        .nselChannel    = DL_OPA_NSEL_RTAP,
        .mselChannel    = DL_OPA_MSEL_GND,
        .gain           = DL_OPA_GAIN_N3_P4,
        .outputPinState = DL_OPA_OUTPUT_PIN_ENABLED,
        .choppingMode   = DL_OPA_CHOPPING_MODE_DISABLE,
    };
    DL_OPA_reset(OPAMP_1_INST);
    DL_OPA_enablePower(OPAMP_1_INST);
    delay_cycles(POWER_STARTUP_DELAY);
    DL_OPA_init(OPAMP_1_INST, (DL_OPA_Config *) &cfg_OPAMP_1);
    DL_OPA_setGainBandwidth(OPAMP_1_INST, DL_OPA_GBW_HIGH);
    DL_OPA_enableRailToRailInput(OPAMP_1_INST);
    DL_OPA_enable(OPAMP_1_INST);
}

void SYSCFG_DL_ADC12_init(void) {
    static const DL_ADC12_ClockConfig clk_ADC_1 = {
        .clockSel    = DL_ADC12_CLOCK_SYSOSC,
        .divideRatio = DL_ADC12_CLOCK_DIVIDE_8,
        .freqRange   = DL_ADC12_CLOCK_FREQ_RANGE_24_TO_32,
    };
    DL_ADC12_reset(ADC_1_INST);
    DL_ADC12_enablePower(ADC_1_INST);
    delay_cycles(POWER_STARTUP_DELAY);
    DL_ADC12_setClockConfig(ADC_1_INST, (DL_ADC12_ClockConfig *) &clk_ADC_1);
    DL_ADC12_initSingleSampleMode(ADC_1_INST, DL_ADC12_REPEAT_MODE_ENABLED, DL_ADC12_SAMPLING_SOURCE_AUTO, DL_ADC12_TRIG_SRC_SOFTWARE, DL_ADC12_SAMP_CONV_RES_12_BIT, DL_ADC12_SAMP_CONV_DATA_FORMAT_UNSIGNED);
    DL_ADC12_setResolution(ADC_1_INST, DL_ADC12_SAMP_CONV_RES_12_BIT);
    DL_ADC12_setSampleTime0(ADC_1_INST, 2U);
    DL_ADC12_configConversionMem(ADC_1_INST, ADC_1_ADCMEM_CH0, ADC_1_INPUT_CHAN, DL_ADC12_REFERENCE_VOLTAGE_INTREF, DL_ADC12_SAMPLE_TIMER_SOURCE_SCOMP0, DL_ADC12_AVERAGING_MODE_DISABLED, DL_ADC12_BURN_OUT_SOURCE_DISABLED, DL_ADC12_TRIGGER_MODE_AUTO_NEXT, DL_ADC12_WINDOWS_COMP_MODE_DISABLE);
    DL_ADC12_clearInterruptStatus(ADC_1_INST, DL_ADC12_INTERRUPT_MEM0_RESULT_LOADED);
    DL_ADC12_enableInterrupt(ADC_1_INST, DL_ADC12_INTERRUPT_MEM0_RESULT_LOADED);
    NVIC_EnableIRQ(ADC_1_INST_INT_IRQN);
    DL_ADC12_enableConversions(ADC_1_INST);
}

void SYSCFG_DL_Timer_init(void) {
    static const DL_TimerA_ClockConfig clk_PWM_1 = {
        .clockSel    = DL_TIMER_CLOCK_BUSCLK,
        .divideRatio = DL_TIMER_CLOCK_DIVIDE_1,
        .prescale    = 0U,
    };
    static const DL_TimerA_PWMConfig cfg_PWM_1 = {
        .pwmMode           = DL_TIMER_PWM_MODE_EDGE_ALIGN,
        .period            = PWM_1_PERIOD_COUNTS,
        .isTimerWithFourCC = true,
        .startTimer        = DL_TIMER_START,
    };
    DL_TimerA_reset(PWM_1_INST);
    DL_TimerA_enablePower(PWM_1_INST);
    delay_cycles(POWER_STARTUP_DELAY);
    DL_TimerA_setClockConfig(PWM_1_INST, (DL_TimerA_ClockConfig *) &clk_PWM_1);
    DL_TimerA_initPWMMode(PWM_1_INST, (DL_TimerA_PWMConfig *) &cfg_PWM_1);
    DL_TimerA_setCaptureCompareOutCtl(PWM_1_INST, DL_TIMER_CC_OCTL_INIT_VAL_LOW, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, DL_TIMER_CC_0_INDEX);
    DL_TimerA_setCaptureCompareUpdateMethod(PWM_1_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, DL_TIMER_CC_0_INDEX);
    DL_TimerA_setCaptureCompareValue(PWM_1_INST, PWM_1_DEFAULT_CC, DL_TIMER_CC_0_INDEX);
    DL_TimerA_enableClock(PWM_1_INST);
}

void SYSCFG_DL_UART_init(void) {
    static const DL_UART_Main_ClockConfig clk_UART_TX_1 = {
        .clockSel    = DL_UART_MAIN_CLOCK_BUSCLK,
        .divideRatio = DL_UART_MAIN_CLOCK_DIVIDE_RATIO_1,
    };
    static const DL_UART_Main_Config cfg_UART_TX_1 = {
        .mode        = DL_UART_MAIN_MODE_NORMAL,
        .direction   = DL_UART_MAIN_DIRECTION_TX_RX,
        .flowControl = DL_UART_MAIN_FLOW_CONTROL_NONE,
        .parity      = DL_UART_MAIN_PARITY_NONE,
        .wordLength  = DL_UART_MAIN_WORD_LENGTH_8_BITS,
        .stopBits    = DL_UART_MAIN_STOP_BITS_ONE,
    };
    DL_UART_Main_reset(UART_TX_1_INST);
    DL_UART_Main_enablePower(UART_TX_1_INST);
    delay_cycles(POWER_STARTUP_DELAY);
    DL_UART_Main_setClockConfig(UART_TX_1_INST, (DL_UART_Main_ClockConfig *) &clk_UART_TX_1);
    DL_UART_Main_init(UART_TX_1_INST, (DL_UART_Main_Config *) &cfg_UART_TX_1);
    DL_UART_Main_setOversampling(UART_TX_1_INST, DL_UART_OVERSAMPLING_RATE_16X);
    DL_UART_Main_setBaudRateDivisor(UART_TX_1_INST, UART_TX_1_IBRD_VAL, UART_TX_1_FBRD_VAL);
    DL_UART_Main_enable(UART_TX_1_INST);
}

Filter_1_state_t g_Filter_1 = { .z1 = 0, .z2 = 0, .b0 = 2048, .b1 = 4096, .b2 = 2048, .a1 = -16384, .a2 = 8192 };
int32_t Filter_1_apply(Filter_1_state_t *ctx, int32_t sample) {
    int32_t out = ((ctx->b0 * sample) + ctx->z1) >> 15;
    ctx->z1 = (ctx->b1 * sample) - (ctx->a1 * out) + ctx->z2;
    ctx->z2 = (ctx->b2 * sample) - (ctx->a2 * out);
    return out;
}

void ADC0_IRQHandler(void) {
    switch (DL_ADC12_getPendingInterrupt(ADC_1_INST)) {
        case DL_ADC12_IIDX_MEM0_RESULT_LOADED: {
            uint16_t raw_val = DL_ADC12_getMemResult(ADC_1_INST, ADC_1_ADCMEM_CH0);
            int32_t filtered = Filter_1_apply(&g_Filter_1, (int32_t)raw_val);
            if (filtered > 2048) {
                /* ISR_Threshold_Done */
                DL_UART_Main_transmitData(UART_TX_1_INST, '!');
            }
            break;
        }
        default: break;
    }
}

