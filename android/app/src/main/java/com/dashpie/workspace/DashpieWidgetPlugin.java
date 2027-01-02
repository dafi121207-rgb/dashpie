package com.dashpie.workspace;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

@CapacitorPlugin(name = "DashpieWidget")
public class DashpieWidgetPlugin extends Plugin {
    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        JSObject data = call.getObject("data");
        if (data == null) {
            call.reject("Widget data is required.");
            return;
        }

        Context context = getContext();
        SharedPreferences preferences = context.getSharedPreferences(
            DashpieHomeWidgetProvider.PREFERENCES_NAME, Context.MODE_PRIVATE
        );
        boolean saved = preferences.edit()
            .putInt("openTasks", data.optInt("openTasks", 0))
            .putInt("activeProjects", data.optInt("activeProjects", 0))
            .putString("nextTaskTitle", data.optString("nextTaskTitle", "No upcoming deadlines"))
            .putString("nextTaskDueDate", data.optString("nextTaskDueDate", ""))
            .commit();

        if (!saved) {
            call.reject("Could not save Home Screen Widget data.");
            return;
        }

        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(context, DashpieHomeWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(provider);
        if (ids.length > 0) {
            new DashpieHomeWidgetProvider().onUpdate(context, manager, ids);
        }
        call.resolve();
    }
}
