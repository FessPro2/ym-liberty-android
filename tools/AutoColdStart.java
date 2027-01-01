package com.ymliberty.app;

import android.app.Instrumentation;
import android.content.ComponentName;
import android.media.browse.MediaBrowser;
import android.media.session.MediaController;
import android.os.Bundle;
import java.util.List;

// Only packaged in the temporary upgrade fixture, never in the distributed APK.
public final class AutoColdStart extends Instrumentation {
    private MediaBrowser browser;
    private MediaController controller;
    private int checks;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        browser = new MediaBrowser(getTargetContext(),
            new ComponentName(getTargetContext(), "com.ymliberty.app.AutoBrowserService"),
            new MediaBrowser.ConnectionCallback() {
                @Override public void onConnected() {
                    controller = new MediaController(getTargetContext(), browser.getSessionToken());
                    if (controller.getPlaybackState() == null) throw new AssertionError("Missing state");
                    browser.subscribe(browser.getRoot(), subscription);
                }
                @Override public void onConnectionFailed() { throw new AssertionError("Connection failed"); }
            }, null);
        browser.connect();
    }

    private final MediaBrowser.SubscriptionCallback subscription = new MediaBrowser.SubscriptionCallback() {
        @Override public void onChildrenLoaded(String parent, List<MediaBrowser.MediaItem> items) {
            if (items.isEmpty()) throw new AssertionError("Empty catalog");
            MediaBrowser.MediaItem item = items.get(0);
            if ("root".equals(parent) && item.isBrowsable()) {
                if(items.size()<2 || !"jam".equals(items.get(1).getMediaId()) || !items.get(1).isBrowsable())
                    throw new AssertionError("Missing Jam menu");
                browser.subscribe(item.getMediaId(), this);
                return;
            }
            if (!item.isPlayable() || !"resume".equals(item.getMediaId())) throw new AssertionError("Missing resume");
            if(items.size()<7 || !"car:wave".equals(items.get(1).getMediaId()) ||
                !"lib:liked".equals(items.get(2).getMediaId()) || !"lib:offline".equals(items.get(5).getMediaId()))
                throw new AssertionError("Missing car library");
            checkPlayer();
        }
    };

    private void checkPlayer() {
        try {
            Class<?> activity = Class.forName("com.ymliberty.app.MainActivity");
            if (activity.getField("sInstance").get(null) != null) throw new AssertionError("Phone UI opened");
            if (!activity.getField("ready").getBoolean(null)) {
                if (++checks > 100) throw new AssertionError("Player did not load");
                new android.os.Handler().postDelayed(this::checkPlayer, 200);
                return;
            }
            Object service = Class.forName("com.ymliberty.app.MediaPlaybackService").getField("sInstance").get(null);
            android.media.session.MediaSession session = (android.media.session.MediaSession)
                service.getClass().getDeclaredField("mMediaSession").get(service);
            if (!session.getSessionToken().equals(browser.getSessionToken())) throw new AssertionError("Different session");
            browser.disconnect();
            Bundle result = new Bundle();
            result.putString("auto", "cold-start-ok");
            finish(-1, result);
        } catch (ReflectiveOperationException e) { throw new AssertionError(e); }
    }
}
