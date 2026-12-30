package com.ymliberty.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.MediaDescription;
import android.media.browse.MediaBrowser.MediaItem;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import java.util.Collections;
import java.util.List;

/** Both services run on the main thread. A browser can arrive before playback. */
public final class AutoSession {
    private static MediaSession session;
    private static int owners;
    private static Context app;

    public static Context context() { return app; }

    public static MediaSession acquire(Context owner, MediaSession.Callback callback) {
        if (session == null) {
            app = owner.getApplicationContext();
            MediaSession fresh = new MediaSession(app, "YMLiberty");
            fresh.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS |
                           MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
            fresh.setCallback(callback);
            Intent open = new Intent().setClassName(app, "com.ymliberty.app.MainActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            fresh.setSessionActivity(PendingIntent.getActivity(app, 0, open, PendingIntent.FLAG_IMMUTABLE));
            fresh.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_FROM_MEDIA_ID |
                            PlaybackState.ACTION_PLAY_FROM_SEARCH)
                .setState(PlaybackState.STATE_STOPPED, 0, 0f).build());
            fresh.setActive(true);
            session = fresh;
        }
        owners++;
        return session;
    }

    public static void release() {
        if (owners == 0 || --owners != 0) return;
        session.setActive(false);
        session.release();
        session = null;
        app = null;
    }

    public static List<MediaItem> children(String parent) {
        boolean root = "root".equals(parent);
        if (!root && !"music".equals(parent)) return Collections.emptyList();
        MediaDescription item = new MediaDescription.Builder()
            .setMediaId(root ? "music" : "resume")
            .setTitle(root ? "Музыка" : "Продолжить воспроизведение")
            .setSubtitle("Последний трек или Моя волна").build();
        return Collections.singletonList(new MediaItem(item, root ? MediaItem.FLAG_BROWSABLE : MediaItem.FLAG_PLAYABLE));
    }
}
