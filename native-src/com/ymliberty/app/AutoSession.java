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

    private static java.lang.ref.WeakReference<android.service.media.MediaBrowserService> browser=new java.lang.ref.WeakReference<>(null);
    static boolean carAttached;
    private static final java.util.Map<String,List<MediaItem>> pages=new java.util.HashMap<>();
    private static final java.util.Set<String> loading=new java.util.HashSet<>();
    static void request(String id){
        JamBridge b=JamBridge.instance();
        if(b!=null && loading.add(id))b.carMessage(id);
    }
    static void resetLibrary(){
        pages.clear();loading.clear();
        android.service.media.MediaBrowserService s=browser.get();
        if(s!=null)for(String key:new String[]{"liked","recent","offline","lists"})s.notifyChildrenChanged("lib:"+key);
    }
    static void setPage(String key,String json){
        loading.remove(key);
        if(!key.matches("lib:[a-z0-9:_-]{1,100}"))return;
        try{
            org.json.JSONArray data=new org.json.JSONArray(json);
            List<MediaItem> list=new java.util.ArrayList<>();
            for(int i=0;i<Math.min(50,data.length());i++){
                org.json.JSONArray row=data.getJSONArray(i);
                String id=row.getString(0);
                if(!id.matches("(lib|car):[a-z0-9:_-]{1,130}"))continue;
                list.add(item(id,row.getString(1),row.optString(2,"")));
            }
            if(pages.size()>100)pages.clear();
            pages.put(key,list);
            android.service.media.MediaBrowserService s=browser.get();
            if(s!=null)s.notifyChildrenChanged(key);
        }catch(Exception ignored){}
    }
    private static MediaItem item(String id,String title,String subtitle){
        MediaDescription d=new MediaDescription.Builder().setMediaId(id).setTitle(title).setSubtitle(subtitle).build();
        return new MediaItem(d,id.startsWith("lib:")?MediaItem.FLAG_BROWSABLE:MediaItem.FLAG_PLAYABLE);
    }
    public static void attachCar(boolean connected){
        if(connected && !carAttached && JamBridge.instance()!=null)JamBridge.instance().carMessage("connected");
        carAttached=connected;
        if(!connected){pages.clear();loading.clear();browser.clear();}
    }
    static void refreshJam(){
        android.service.media.MediaBrowserService service=browser.get();
        if(service!=null)service.notifyChildrenChanged("jam");
    }
    public static List<MediaItem> children(android.service.media.MediaBrowserService service,String parent) {
        browser=new java.lang.ref.WeakReference<>(service);
        if("jam".equals(parent)){
            List<MediaItem> list=new java.util.ArrayList<>();
            JamBridge b=JamBridge.instance();
            if(b!=null)for(java.util.Map.Entry<String,String> item:b.carItems().entrySet())
                list.add(new MediaItem(new MediaDescription.Builder().setMediaId(item.getKey())
                    .setTitle(item.getValue()).build(),MediaItem.FLAG_PLAYABLE));
            return list;
        }
        if(parent!=null && parent.matches("lib:[a-z0-9:_-]{1,100}")){
            List<MediaItem> page=pages.get(parent);
            if(page!=null)return page;
            request(parent);
            return Collections.singletonList(item("car:refresh","Загрузка…","Обновить список"));
        }
        boolean root = "root".equals(parent);
        if (!root && !"music".equals(parent)) return Collections.emptyList();
        MediaDescription item = new MediaDescription.Builder()
            .setMediaId(root ? "music" : "resume")
            .setTitle(root ? "Музыка" : "Продолжить воспроизведение")
            .setSubtitle("Последний трек или Моя волна").build();
        if(!root)return java.util.Arrays.asList(new MediaItem(item,MediaItem.FLAG_PLAYABLE),
            item("car:wave","Моя волна","Запустить подборку"),
            item("lib:liked","Мне нравится","Любимые треки"),
            item("lib:recent","Недавно слушали","На этом устройстве"),
            item("lib:lists","Плейлисты","Моя коллекция"),
            item("lib:offline","Загруженное","Без интернета"),
            item("car:refresh","Обновить медиатеку",""));
        return java.util.Arrays.asList(new MediaItem(item,MediaItem.FLAG_BROWSABLE),
            new MediaItem(new MediaDescription.Builder().setMediaId("jam").setTitle("Джем")
                .setSubtitle("Wi-Fi или Bluetooth").build(),MediaItem.FLAG_BROWSABLE));
    }
}
