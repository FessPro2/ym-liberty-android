package com.ymliberty.app;

import android.content.Context;
import android.net.*;
import android.os.*;
import android.webkit.*;
import java.net.*;
import java.util.*;
import org.json.JSONObject;

/** One room per shared player. Only the local Liberty page receives events. */
public final class JamBridge {
    private static volatile JamBridge current;
    private final WebView view;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile JamRoom room;
    private volatile int generation;

    public static void install(WebView web) {
        release();
        current = new JamBridge(web);
        web.addJavascriptInterface(current, "LibertyJam");
    }

    private JamBridge(WebView web) {view=web;}

    public static void release() {
        JamBridge old = current;
        current = null;
        if (old!=null) old.leave();
    }

    private void emit(int id, String type, String value) {
        main.post(() -> {
            if (current!=this || id!=generation ||
                !"file:///android_asset/www/index.html".equals(view.getUrl())) return;
            view.evaluateJavascript("window.ymJamEvent && window.ymJamEvent("+
                JSONObject.quote(type)+","+JSONObject.quote(value)+")",null);
        });
    }

    private InterfaceAddress lan() throws Exception {
        ConnectivityManager manager = (ConnectivityManager)view.getContext()
            .getSystemService(Context.CONNECTIVITY_SERVICE);
        Set<String> wifi = new HashSet<>();
        for (Network n: manager.getAllNetworks()) {
            NetworkCapabilities caps=manager.getNetworkCapabilities(n);
            LinkProperties props=manager.getLinkProperties(n);
            if (caps!=null && props!=null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN))
                wifi.add(props.getInterfaceName());
        }
        InterfaceAddress fallback=null;
        for (NetworkInterface nic:Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!nic.isUp() || nic.isLoopback()) continue;
            String name=nic.getName();
            for (InterfaceAddress link:nic.getInterfaceAddresses()) {
                InetAddress ip=link.getAddress();
                if (!(ip instanceof Inet4Address) || !ip.isSiteLocalAddress()) continue;
                if (wifi.contains(name)) return link;
                if (name.matches("(wlan|swlan|ap|softap|wifi)[0-9]+")) fallback=link;
            }
        }
        return fallback;
    }

    @JavascriptInterface public synchronized void start(String invite) {
        leave();
        final int id=generation;
        try {
            InterfaceAddress link=lan();
            if (link==null) { emit(id,"error","wifi");return; }
            boolean host=invite==null || invite.isEmpty();
            room=new JamRoom(link.getAddress(),link.getNetworkPrefixLength(),
                host?null:invite,(type,data)->emit(id,type,data));
            if (host) room.startHost(); else room.startGuest();
        } catch (Exception failure) { emit(id,"error","network"); }
    }

    @JavascriptInterface public synchronized void leave() {
        generation++;
        JamRoom old=room;
        room=null;
        if (old!=null) old.close();
    }

    @JavascriptInterface public boolean send(String cmd) {
        JamRoom r=room;
        return r!=null && r.send(cmd);
    }

    @JavascriptInterface public void publish(String json) {
        JamRoom r=room;
        if (r!=null) r.publish(json);
    }
}
