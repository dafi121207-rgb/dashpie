package com.dashpie.workspace;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(DashpieWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
