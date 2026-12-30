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
    private JamRoom.Discovery discovery;
    private android.net.wifi.WifiManager.MulticastLock lock;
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
            if (caps!=null && props!=null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))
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

    @JavascriptInterface public synchronized void discover() {
        if (room!=null) return;
        leave();
        final int id=generation;
        try {
            InterfaceAddress link=lan();
            if (link==null || link.getBroadcast()==null) { emit(id,"scanError","wifi");return; }
            discovery=new JamRoom.Discovery(link.getAddress(),link.getNetworkPrefixLength(),
                link.getBroadcast(),null,(type,data)->emit(id,type,data));
            discovery.start();
        } catch (Exception failure) { emit(id,"scanError","network"); }
    }

    private synchronized void advertise(int id, InterfaceAddress link, String invite) {
        if (id!=generation || room==null) return;
        try {
            android.net.wifi.WifiManager wifi=(android.net.wifi.WifiManager)view.getContext()
                .getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi!=null) {
                lock=wifi.createMulticastLock("LibertyJam");
                lock.acquire();
            }
        } catch (RuntimeException unavailable) { lock=null; }
        discovery=new JamRoom.Discovery(link.getAddress(),link.getNetworkPrefixLength(),
            null,invite+" "+Build.MODEL,(type,data)->emit(id,type,data));
        emit(id,"host",Build.MODEL+" · "+link.getAddress().getHostAddress());
        discovery.start();
    }

    @JavascriptInterface public synchronized void start(String invite) {
        leave();
        final int id=generation;
        try {
            InterfaceAddress link=lan();
            if (link==null) { emit(id,"error","wifi");return; }
            boolean host=invite==null || invite.isEmpty();
            room=new JamRoom(link.getAddress(),link.getNetworkPrefixLength(),
                host?null:invite,(type,data)->{
                    if ("host".equals(type)) advertise(id,link,data);
                    else emit(id,type,data);
                });
            if (host) room.startHost(); else room.startGuest();
        } catch (Exception failure) { emit(id,"error","network"); }
    }

    @JavascriptInterface public synchronized void leave() {
        generation++;
        if (discovery!=null) { discovery.close(); discovery=null; }
        if (lock!=null) {
            try { lock.release(); } catch (RuntimeException ignored) {}
            lock=null;
        }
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
