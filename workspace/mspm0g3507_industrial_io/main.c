#include "ti_msp_dl_config.h"

int main(void) {
    SYSCFG_DL_init();

    DL_ADC12_startConversion(ADC_1_INST);

    while (1) {
        __WFI();
    }
}
