/*
 * Generated deterministically (1:1) by MSP Low Code Studio
 * Project: mspm0g3507_industrial_io.mlc
 * Target:  WeAct Studio MSPM0G3507SRHB (MCLK 80 MHz | BUSCLK 40 MHz)
 * SDK:     TI MSPM0 SDK DriverLib (CCS 21.0.0 / tiarmclang)
 * DRC:     0 error(s), 0 warning(s)
 */
#ifndef ti_msp_dl_config_h
#define ti_msp_dl_config_h

#include <stdint.h>
#include <stdbool.h>
#include <ti/devices/msp/msp.h>
#include <ti/driverlib/driverlib.h>
#include <ti/driverlib/m0p/dl_core.h>

#define CPUCLK_FREQ                            (80000000U)
#define BUSCLK_FREQ                            (40000000U)
#define POWER_STARTUP_DELAY                    (16U)

/* Pin: Pin_Sensor_In -> PA24 (OPA0_IN0+) */
#define PIN_SENSOR_IN_PORT                     (GPIOA)
#define PIN_SENSOR_IN_PIN                      (DL_GPIO_PIN_24)
#define PIN_SENSOR_IN_IOMUX                    (IOMUX_PINCM54)
#define PIN_SENSOR_IN_IOMUX_FUNC               (IOMUX_PINCM54_PF_UNCONNECTED)

/* Pin: Pin_LED_RED -> PA12 (TIMA0_C0) */
#define PIN_LED_RED_PORT                     (GPIOA)
#define PIN_LED_RED_PIN                      (DL_GPIO_PIN_12)
#define PIN_LED_RED_IOMUX                    (IOMUX_PINCM34)
#define PIN_LED_RED_IOMUX_FUNC               (IOMUX_PINCM34_PF_TIMA0_CCP0)

/* Pin: Pin_UART_TX -> PA10 (UART0_TX) */
#define PIN_UART_TX_PORT                     (GPIOA)
#define PIN_UART_TX_PIN                      (DL_GPIO_PIN_10)
#define PIN_UART_TX_IOMUX                    (IOMUX_PINCM21)
#define PIN_UART_TX_IOMUX_FUNC               (IOMUX_PINCM21_PF_UART0_TX)

#define ADC_1_INST                     (ADC0)
#define ADC_1_INST_IRQHandler          (ADC0_IRQHandler)
#define ADC_1_INST_INT_IRQN            (ADC0_INT_IRQn)
#define ADC_1_ADCMEM_CH0               (DL_ADC12_MEM_IDX_0)
#define ADC_1_INPUT_CHAN               (DL_ADC12_INPUT_CHAN_2)

#define OPAMP_1_INST                     (OPA0)

#define PWM_1_INST                     (TIMA0)
#define PWM_1_PERIOD_COUNTS            (3999U)
#define PWM_1_DEFAULT_CC               (2000U)

#define UART_TX_1_INST                     (UART0)
#define UART_TX_1_BAUD_RATE                (115200U)
#define UART_TX_1_IBRD_VAL                 (21U)
#define UART_TX_1_FBRD_VAL                 (45U)
#define UART_TX_1_INST_INT_IRQN            (UART0_INT_IRQn)

typedef struct { int32_t z1; int32_t z2; int32_t b0; int32_t b1; int32_t b2; int32_t a1; int32_t a2; } Filter_1_state_t;
extern Filter_1_state_t g_Filter_1;
int32_t Filter_1_apply(Filter_1_state_t *ctx, int32_t sample);

void SYSCFG_DL_init(void);
void SYSCFG_DL_SYSCTL_init(void);
void SYSCFG_DL_GPIO_init(void);
void SYSCFG_DL_VREF_init(void);
void SYSCFG_DL_OPA_init(void);
void SYSCFG_DL_ADC12_init(void);
void SYSCFG_DL_Timer_init(void);
void SYSCFG_DL_UART_init(void);

#endif /* ti_msp_dl_config_h */
