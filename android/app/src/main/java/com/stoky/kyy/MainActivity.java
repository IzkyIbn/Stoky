package com.stoky.kyy;

import android.content.res.Configuration;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MlOcrPlugin.class);
        registerPlugin(CsvExportPlugin.class);
        registerPlugin(AppThemePlugin.class);
        super.onCreate(savedInstanceState);
        AppThemePlugin.applySystemBars(this, isSystemDark());
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        AppThemePlugin.applySystemBars(this, isSystemDark());
    }

    private boolean isSystemDark() {
        int nightMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMode == Configuration.UI_MODE_NIGHT_YES;
    }
}
