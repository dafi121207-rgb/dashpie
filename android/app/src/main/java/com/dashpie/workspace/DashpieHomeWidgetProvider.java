package com.dashpie.workspace;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

public class DashpieHomeWidgetProvider extends AppWidgetProvider {
    public static final String PREFERENCES_NAME = "dashpie_home_screen_widget";

    private PendingIntent routeIntent(Context context, String route) {
        Intent intent = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("com.dashpie.workspace://widget/" + route),
            context,
            MainActivity.class
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            route.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        SharedPreferences preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE);
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_dashpie);
            views.setTextViewText(R.id.widget_open_tasks, String.valueOf(preferences.getInt("openTasks", 0)));
            views.setTextViewText(R.id.widget_active_projects, String.valueOf(preferences.getInt("activeProjects", 0)));

            String title = preferences.getString("nextTaskTitle", "Open Dashpie to sync your workspace");
            String dueDate = preferences.getString("nextTaskDueDate", "");
            views.setTextViewText(R.id.widget_next_task, title == null ? "Open Dashpie to sync your workspace" : title);
            views.setTextViewText(R.id.widget_next_due, dueDate == null || dueDate.isEmpty() ? "No upcoming due date" : dueDate);

            views.setOnClickPendingIntent(R.id.widget_root, routeIntent(context, "dashboard"));
            views.setOnClickPendingIntent(R.id.widget_open_tasks, routeIntent(context, "tasks"));
            views.setOnClickPendingIntent(R.id.widget_active_projects, routeIntent(context, "projects"));
            views.setOnClickPendingIntent(R.id.widget_tasks_action, routeIntent(context, "tasks"));
            views.setOnClickPendingIntent(R.id.widget_next_task, routeIntent(context, "deadlines"));
            views.setOnClickPendingIntent(R.id.widget_deadlines_action, routeIntent(context, "deadlines"));
            manager.updateAppWidget(appWidgetId, views);
        }
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(context, DashpieHomeWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(provider);
        if (ids.length > 0) new DashpieHomeWidgetProvider().onUpdate(context, manager, ids);
    }
}
