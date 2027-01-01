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
    private volatile JamRoom.Access gate;
    private static java.security.KeyPair signingKeys;
    private static synchronized java.security.KeyPair keys() throws Exception {
        if(signingKeys!=null)return signingKeys;
        java.security.KeyStore store=java.security.KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        String alias="liberty.jam.device";
        if(!store.containsAlias(alias)){
            java.security.KeyPairGenerator gen=java.security.KeyPairGenerator.getInstance("EC","AndroidKeyStore");
            gen.initialize(new android.security.keystore.KeyGenParameterSpec.Builder(alias,
                android.security.keystore.KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new java.security.spec.ECGenParameterSpec("secp256r1"))
                .setDigests("SHA-256").build());
            signingKeys=gen.generateKeyPair();
        }else signingKeys=new java.security.KeyPair(store.getCertificate(alias).getPublicKey(),
            (java.security.PrivateKey)store.getKey(alias,null));
        return signingKeys;
    }
    private android.content.SharedPreferences prefs(){return view.getContext().getSharedPreferences("jam-permissions",0);}
    @JavascriptInterface public void forget(){prefs().edit().clear().apply();}
    private volatile String nick=Build.MODEL;
    @JavascriptInterface public void nickname(String n){if(n!=null && !n.trim().isEmpty())nick=n.substring(0,Math.min(n.length(),24));}
    private synchronized JamRoom.Access access(int id){
        if(gate==null)gate=new JamRoom.Access(new JamRoom.Identity(){
            public java.security.KeyPair keys()throws Exception{return JamBridge.keys();}
            public String name(){return nick;}
        },new JamRoom.Trust(){
            public boolean known(String key){return prefs().getBoolean(key,false);}
            public void save(String key,boolean yes){prefs().edit().putBoolean(key,yes).apply();}
        },(type,data)->{
            emit(id,type,data);
            if(type.equals("request")){
                String key=data.split(" ",2)[0];
                main.postDelayed(()->{if(id==generation && gate!=null && requests.containsKey(key))answer(key,false);},31000);
            }
        });
        return gate;
    }
    @JavascriptInterface public void remember(String id){JamRoom.Access a=gate;if(a!=null)a.approve(id,true,true);}
    @JavascriptInterface public synchronized void watchWifi(){
        int id=generation;
        if(bluetooth==null || room!=null || discovery!=null)return;
        try{
            InterfaceAddress link=lan();
            if(link==null || link.getBroadcast()==null)return;
            discovery=new JamRoom.Discovery(link.getAddress(),link.getNetworkPrefixLength(),
                link.getBroadcast(),null,(type,data)->{if("found".equals(type))emit(id,"returnWifi",data);});
            discovery.start();
            main.postDelayed(()->{synchronized(this){if(generation==id && discovery!=null){discovery.close();discovery=null;}}},4500);
        }catch(Exception ignored){}
    }
    private final WebView view;
    private final Handler main = new Handler(Looper.getMainLooper());
    private JamRoom.Discovery discovery;
    private android.net.wifi.WifiManager.MulticastLock lock;
    private volatile JamRoom room;
    private volatile int generation;

    private static volatile java.lang.ref.WeakReference<android.app.Activity> activity=new java.lang.ref.WeakReference<>(null);
    private final Map<String,BleJam.Peer> peers=new java.util.concurrent.ConcurrentHashMap<>();
    private volatile BleJam bluetooth;
    private static final int REQUEST=7182;
    private int waiting=-1;
    private String pendingInvite;
    private String roomLabel="", wifiGuests="", btGuests="";
    private boolean asked;
    private void channel(int id,boolean ble,String type,String value){
        main.post(()->{
            if(id!=generation || current!=this)return;
            if(type.equals("count")){
                if(ble)btGuests=value;else wifiGuests=value;
                emit(id,"count",wifiGuests+(wifiGuests.isEmpty()||btGuests.isEmpty()?"":", ")+btGuests);
            }else if(type.equals("host")){
                emit(id,ble?"btHost":"host",value);
            }else emit(id,type,value);
        });
    }
    private String role="", roster="";
    private final Map<String,String> requests=new LinkedHashMap<>();
    public static void attach(android.app.Activity a){activity=new java.lang.ref.WeakReference<>(a);}
    public static void permissionResult(int code){
        JamBridge b=current;
        if(code==REQUEST && b!=null)b.resumePermission();
    }
    private synchronized void resumePermission(){
        if(waiting!=generation)return;
        waiting=-1;
        startRadio(generation,pendingInvite,false);
    }
    @JavascriptInterface public synchronized void retryPermission(){asked=false;}
    @JavascriptInterface public synchronized void radio(String invite){
        leave();
        int id=generation;
        if("scan".equals(invite) || (invite!=null && invite.startsWith("BT-")))main.post(()->startRadio(id,invite,true));
    }
    private synchronized void startRadio(int id,String invite,boolean ask){
        if(id!=generation)return;
        if(Build.VERSION.SDK_INT<29){emit(id,"btError","version");return;}
        Context context=view.getContext();
        boolean scan="scan".equals(invite);
        String[] permissions=Build.VERSION.SDK_INT>=31 ?
            new String[]{"android.permission.BLUETOOTH_SCAN","android.permission.BLUETOOTH_CONNECT","android.permission.BLUETOOTH_ADVERTISE"} :
            scan?new String[]{"android.permission.ACCESS_FINE_LOCATION"}:new String[0];
        try{
            for(String p:permissions)if(context.checkSelfPermission(p)!=0){
                android.app.Activity a=activity.get();
                if(!ask || asked || a==null || a.isFinishing()){emit(id,"btError","permission");return;}
                asked=true;waiting=id;pendingInvite=invite;
                a.requestPermissions(permissions,REQUEST);
                return;
            }
            if(scan && Build.VERSION.SDK_INT<31 && !context.getSystemService(android.location.LocationManager.class).isLocationEnabled()){
                emit(id,"btError","location");return;
            }
            bluetooth=new BleJam(context,(type,value)->channel(id,true,type,value),peers);
            bluetooth.access=access(id);
            if(scan)bluetooth.scan();
            else if("".equals(invite))bluetooth.host(roomLabel);
            else bluetooth.join(peers.get(invite));
        }catch(Exception e){emit(id,"btError","unavailable");}
    }
    @JavascriptInterface public void answer(String id,boolean ok){
        JamRoom.Access a=gate;if(a!=null)a.approve(id,ok,false);
    }
    @JavascriptInterface public void removeGuest(String id){
        answer(id,false);
        JamRoom r=room;if(r!=null)r.removeGuest(id);
    }
    static synchronized JamBridge instance(){return current;}
    synchronized Map<String,String> carItems(){
        Map<String,String> items=new LinkedHashMap<>();
        if(role.isEmpty()){
            items.put("jam:start","Начать джем");
        }else{
            for(Map.Entry<String,String> e:requests.entrySet()){
                items.put("jam:yes:"+e.getKey(),"Принять · "+e.getValue());
                items.put("jam:no:"+e.getKey(),"Отклонить · "+e.getValue());
            }
            items.put("jam:end",role.equals("host")?"Завершить джем":"Выйти из джема");
            if(!roster.isEmpty())for(String guest:roster.split(", "))items.put("jam:remove:"+guest,"Отключить · "+guest);
        }
        return items;
    }
    private synchronized void carEvent(String type,String value){
        if(type.equals("request"))requests.put(value.split(" ",2)[0],value);
        else if(type.equals("resolved"))requests.remove(value);
        else if(type.equals("count")){if(roster.equals(value))return;roster=value;}
        else if(type.equals("btHost")){if(role.equals("host"))return;role="host";}
        else if(type.equals("host")||type.equals("guest")){if(role.equals(type))return;role=type;}
        else return;
        AutoSession.refreshJam();
    }

    void carMessage(String value){
        main.post(()->{if(this!=current)return;
            if(!"file:///android_asset/www/index.html".equals(view.getUrl()))return;
            view.evaluateJavascript("window.libCar && window.libCar("+JSONObject.quote(value)+")",null);
        });
    }
    @JavascriptInterface public boolean inCar(){return AutoSession.carAttached;}
    @JavascriptInterface public void page(String id,String value){main.post(()->AutoSession.setPage(id,value));}
    @JavascriptInterface public void refreshLibrary(){main.post(AutoSession::resetLibrary);}
    @JavascriptInterface public String speaker(){
        try{
            android.media.AudioManager audio=(android.media.AudioManager)view.getContext().getSystemService(Context.AUDIO_SERVICE);
            for(android.media.AudioDeviceInfo d:audio.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS))
                if(d.getType()==android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || d.getType()==26)
                    return d.getProductName().toString();
        }catch(Exception ignored){}
        return "";
    }
    public static void install(WebView web) {
        release();
        current = new JamBridge(web);
        current.main.post(AutoSession::refreshJam);
        current.main.post(AutoSession::resetLibrary);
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
            carEvent(type,value);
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
        main.post(()->startRadio(id,"scan",true));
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
            null,invite+" "+nick+" #"+roomLabel,(type,data)->emit(id,type,data));
        emit(id,"host",Build.MODEL+" · "+link.getAddress().getHostAddress());
        discovery.start();
    }

    private String boundAddress="";
    private synchronized void monitorLan(int id){
        if(id!=generation)return;
        try{
            InterfaceAddress link=lan();
            String address=link==null?"":link.getAddress().getHostAddress();
            if(!address.equals(boundAddress)){
                boundAddress=address;
                if(discovery!=null){discovery.close();discovery=null;}
                if(room!=null){room.close();room=null;}
                if(lock!=null){try{lock.release();}catch(Exception ignored){}lock=null;}
                channel(id,false,"count","");
                if(link!=null){
                    room=new JamRoom(link.getAddress(),link.getNetworkPrefixLength(),null,(type,value)->{
                        if("host".equals(type))advertise(id,link,value);
                        else channel(id,false,type,value);
                    });
                    room.access=access(id);room.startHost();
                }else emit(id,"error","wifi");
            }
        }catch(Exception ignored){boundAddress="";}
        main.postDelayed(()->monitorLan(id),10000);
    }

    @JavascriptInterface public synchronized void start(String invite) {
        leave();
        final int id=generation;
        boolean host=invite==null || invite.isEmpty();
        if(host){
            roomLabel=String.format(Locale.ROOT,"%04X",new java.security.SecureRandom().nextInt(65536));
            main.post(()->startRadio(id,"",true));
            main.postDelayed(()->monitorLan(id),10000);
        }
        try {
            InterfaceAddress link=lan();
            if (link==null) { emit(id,"error","wifi");return; }

            boundAddress=link.getAddress().getHostAddress();
            room=new JamRoom(link.getAddress(),link.getNetworkPrefixLength(),
                host?null:invite,(type,data)->{
                    if ("host".equals(type)) advertise(id,link,data);
                    else channel(id,false,type,data);
                });
            room.access=access(id);
            if (host) room.startHost(); else room.startGuest();
        } catch (Exception failure) { emit(id,"error","network"); }
    }

    @JavascriptInterface public synchronized void leave() {
        generation++;
        boundAddress="";
        gate=null;requests.clear();
        wifiGuests=btGuests="";
        waiting=-1;
        BleJam b=bluetooth;bluetooth=null;
        if(b!=null)b.close();
        if(!role.isEmpty()){role="";roster="";requests.clear();main.post(AutoSession::refreshJam);}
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
        BleJam b=bluetooth;if(b!=null)return b.send(cmd);
        JamRoom r=room;
        return r!=null && r.send(cmd);
    }

    @JavascriptInterface public void publish(String json) {
        BleJam b=bluetooth;if(b!=null)b.publish(json);
        JamRoom r=room;
        if (r!=null) r.publish(json);
    }
}
