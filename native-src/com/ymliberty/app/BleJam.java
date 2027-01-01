package com.ymliberty.app;

import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.os.Build;
import android.os.ParcelUuid;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import static com.ymliberty.app.JamRoom.*;

/** BLE advertisements carry a random room number and the dynamic LE CoC PSM.
 * No bonding. Never carry audio, account credentials or stream URLs. */
final class BleJam implements Closeable {
    private static final long HI=0xa350dd719aac4271L, LO=0xb2341cc173000000L;
    private static final long MASK=0xffffffffff000000L;
    private final BluetoothAdapter adapter;
    private final Listener events;
    private final ExecutorService pool=Executors.newCachedThreadPool();
    private final ScheduledExecutorService timers=Executors.newSingleThreadScheduledExecutor();
    private final Set<BluetoothSocket> sockets=ConcurrentHashMap.newKeySet();
    private final Map<String,BluetoothSocket> active=new ConcurrentHashMap<>();
    private final Map<String,ArrayBlockingQueue<Boolean>> pending=new ConcurrentHashMap<>();
    private final AtomicInteger next=new AtomicInteger();
    private final ArrayBlockingQueue<String> commands=new ArrayBlockingQueue<>(8);
    private volatile boolean closed;
    private volatile BluetoothServerSocket server;
    private volatile BluetoothLeScanner scanner;
    private volatile BluetoothLeAdvertiser advertiser;
    private volatile String snapshot="{}";
    private volatile String label;
    private final Map<String,Peer> found;

    static final class Peer {
        final BluetoothDevice device;
        final int psm;
        final String room;
        final long seen=android.os.SystemClock.elapsedRealtime();
        Peer(BluetoothDevice d,int p,String r){device=d;psm=p;room=r;}
    }
    BleJam(Context context,Listener l,Map<String,Peer> peers) {
        adapter=context.getSystemService(BluetoothManager.class).getAdapter();
        events=l;found=peers;
    }
    private void emit(String event,String data){if(!closed)events.event(event,data);}
    private static void shut(Closeable c){try{if(c!=null)c.close();}catch(Exception ignored){}}
    private final ScanCallback scanCallback=new ScanCallback(){
        @Override public void onScanFailed(int code){emit("btError","scan");}
        @Override public void onScanResult(int type,ScanResult result){
            ScanRecord record=result.getScanRecord();
            if(closed || record==null || record.getServiceUuids()==null)return;
            for(ParcelUuid p:record.getServiceUuids()){
                UUID u=p.getUuid();
                long low=u.getLeastSignificantBits();
                if(u.getMostSignificantBits()!=HI || (low&MASK)!=LO)continue;
                int port=(int)(low&255);
                if(port<128)continue;
                String room=String.format(Locale.ROOT,"%04X",(low>>>8)&65535);
                String id="BT-"+room+"-"+port;
                if(found.size()>=48 && !found.containsKey(id))continue;
                found.put(id,new Peer(result.getDevice(),port,room));
                emit("found",id+" Bluetooth-"+room+" Джем "+room);
            }
        }
    };
    private final AdvertiseCallback advCallback=new AdvertiseCallback(){
        @Override public void onStartSuccess(AdvertiseSettings settings){
            if(closed){try{advertiser.stopAdvertising(this);}catch(Exception ignored){}return;}
            emit("host",label);
        }
        @Override public void onStartFailure(int error){emit("btError","advertise");}
    };
    void scan(){
        if(adapter==null || !adapter.isEnabled()){emit("btError","off");return;}
        scanner=adapter.getBluetoothLeScanner();
        if(scanner==null){emit("btError","scan");return;}
        found.clear();
        ScanFilter filter=new ScanFilter.Builder().setServiceUuid(new ParcelUuid(new UUID(HI,LO)),
            new ParcelUuid(new UUID(-1L,MASK))).build();
        scanner.startScan(Collections.singletonList(filter),
            new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scanCallback);
    }
    void host(){
        pool.execute(()->{
            try{
                if(adapter==null || !adapter.isEnabled()){emit("btError","off");return;}
                advertiser=adapter.getBluetoothLeAdvertiser();
                if(advertiser==null){emit("btError","advertise");return;}
                server=adapter.listenUsingInsecureL2capChannel();
                if(closed){shut(server);return;}
                int port=server.getPsm();
                if(port<128 || port>255)throw new IOException();
                int number=new java.security.SecureRandom().nextInt(65536);
                String room=String.format(Locale.ROOT,"%04X",number);
                label="Bluetooth · Джем "+room;
                ParcelUuid service=new ParcelUuid(new UUID(HI,LO|((long)number<<8)|port));
                advertiser.startAdvertising(new AdvertiseSettings.Builder().setConnectable(true)
                    .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED).build(),
                    new AdvertiseData.Builder().addServiceUuid(service).build(),advCallback);
                while(!closed){
                    BluetoothSocket s=server.accept();
                    if(closed || sockets.size()>=6){shut(s);continue;}
                    sockets.add(s);
                    try{pool.execute(()->serve(s,room));}catch(RejectedExecutionException done){shut(s);}
                }
            }catch(Exception e){emit("btError","advertise");}
        });
    }
    private ScheduledFuture<?> deadline(BluetoothSocket s,int seconds){
        return timers.schedule(()->shut(s),seconds,TimeUnit.SECONDS);
    }
    private synchronized void count(){emit("count",String.join(", ",active.keySet()));}
    void decide(String id,boolean ok){
        ArrayBlockingQueue<Boolean> q=pending.get(id);
        if(q!=null)q.offer(ok);
    }
    void remove(String id){shut(active.get(id));}
    private void serve(BluetoothSocket s,String room){
        String id="BT"+next.incrementAndGet();
        try{
            ScheduledFuture<?> timer=deadline(s,10);
            DataInputStream in=new DataInputStream(new BufferedInputStream(s.getInputStream()));
            DataOutputStream out=new DataOutputStream(new BufferedOutputStream(s.getOutputStream()));
            String hello=receiveFrame(in,160);
            if(!hello.startsWith("YM2:"+room+":"))return;
            timer.cancel(false);
            ArrayBlockingQueue<Boolean> decision=new ArrayBlockingQueue<>(1);
            pending.put(id,decision);
            emit("request",id+" "+hello.substring(9).replaceAll("[^\\p{L}0-9 ._-]",""));
            boolean ok=Boolean.TRUE.equals(decision.poll(30,TimeUnit.SECONDS));
            pending.remove(id);
            emit("resolved",id);
            timer=deadline(s,12);
            sendFrame(out,ok?"OK":"NO");
            if(!ok || closed)return;
            active.put(id,s);
            count();
            while(!closed){
                String cmd=receiveFrame(in,120);
                if(!cmd.isEmpty())emit("command",cmd);
                sendFrame(out,snapshot);
                timer.cancel(false);
                Thread.sleep(100);
                timer=deadline(s,12);
            }
        }catch(Exception ignored){}finally{
            if(pending.remove(id)!=null)emit("resolved",id);
            active.remove(id);sockets.remove(s);shut(s);count();
        }
    }
    void join(Peer peer){
        pool.execute(()->{
            BluetoothSocket s=null;
            try{
                if(peer==null || android.os.SystemClock.elapsedRealtime()-peer.seen>20000)throw new IOException();
                s=peer.device.createInsecureL2capChannel(peer.psm);
                sockets.add(s);
                if(closed)return;
                ScheduledFuture<?> timer=deadline(s,15);
                s.connect();
                DataInputStream in=new DataInputStream(new BufferedInputStream(s.getInputStream()));
                DataOutputStream out=new DataOutputStream(new BufferedOutputStream(s.getOutputStream()));
                sendFrame(out,"YM2:"+peer.room+":"+Build.MODEL.substring(0,Math.min(32,Build.MODEL.length())));
                timer.cancel(false);
                timer=deadline(s,38);
                emit("waiting","");
                if(!"OK".equals(receiveFrame(in,8))){emit("btError","denied");return;}
                timer.cancel(false);
                String cmd="";
                while(!closed){
                    timer=deadline(s,15);
                    sendFrame(out,cmd);
                    String state=receiveFrame(in,64000);
                    timer.cancel(false);
                    if(!"{}".equals(state))emit("guest",state);
                    cmd=commands.poll(500,TimeUnit.MILLISECONDS);
                    if(cmd==null)cmd="";
                }
            }catch(Exception failed){emit("btError","guest");}
            finally{if(s!=null){sockets.remove(s);shut(s);}}
        });
    }
    boolean send(String cmd){return !closed && cmd!=null && cmd.length()<100 && commands.offer(cmd);}
    void publish(String data){if(data!=null && data.length()<=16000)snapshot=data;}
    public void close(){
        closed=true;
        try{if(scanner!=null)scanner.stopScan(scanCallback);}catch(Exception ignored){}
        try{if(advertiser!=null)advertiser.stopAdvertising(advCallback);}catch(Exception ignored){}
        shut(server);
        for(BluetoothSocket s:sockets)shut(s);
        pool.shutdownNow();timers.shutdownNow();
    }
}
