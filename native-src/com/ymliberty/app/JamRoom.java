package com.ymliberty.app;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** One authenticated request and one snapshot per connection. No account data. */
public final class JamRoom implements Closeable {
    // Each guest proves possession of a device key before any playlist is shared.
    interface Identity { KeyPair keys() throws Exception; String name(); }
    interface Trust { boolean known(String id); void save(String id,boolean yes); }
    static final class Access {
        final Identity device;
        final Trust trust;
        final Listener events;
        final Map<String,String> names=new HashMap<>();
        final Set<String> allowed=new HashSet<>(), denied=new HashSet<>();
        final Map<String,Long> requests=new HashMap<>();
        Access(Identity d,Trust t,Listener l){device=d;trust=t;events=l;}
        String sign(byte[] nonce,String command)throws Exception{
            KeyPair pair=device.keys();
            Base64.Encoder enc=Base64.getUrlEncoder().withoutPadding();
            String body=enc.encodeToString(device.name().getBytes(StandardCharsets.UTF_8))+"."+command;
            Signature sig=Signature.getInstance("SHA256withECDSA");
            sig.initSign(pair.getPrivate());
            sig.update(nonce);sig.update(body.getBytes(StandardCharsets.UTF_8));
            return enc.encodeToString(pair.getPublic().getEncoded())+"."+enc.encodeToString(sig.sign())+"."+body;
        }
        String[] verify(byte[] nonce,String proof)throws Exception{
            Base64.Decoder dec=Base64.getUrlDecoder();
            String[] fields=proof.split("[.]",4);
            if(fields.length!=4 || fields[3].length()>120)throw new IOException();
            PublicKey key=KeyFactory.getInstance("EC").generatePublic(new java.security.spec.X509EncodedKeySpec(dec.decode(fields[0])));
            Signature sig=Signature.getInstance("SHA256withECDSA");
            sig.initVerify(key);sig.update(nonce);
            sig.update((fields[2]+"."+fields[3]).getBytes(StandardCharsets.UTF_8));
            if(!sig.verify(dec.decode(fields[1])))throw new IOException();
            String id=Base64.getUrlEncoder().withoutPadding().encodeToString(Arrays.copyOf(
                MessageDigest.getInstance("SHA-256").digest(key.getEncoded()),16));
            String name=new String(dec.decode(fields[2]),StandardCharsets.UTF_8).replaceAll("[^\\p{L}0-9 ._-]","").trim();
            if(name.isEmpty())name="Гость";
            return new String[]{id,name.substring(0,Math.min(24,name.length())),fields[3]};
        }
        synchronized String check(String[] guest){
            String id=guest[0];
            if(denied.contains(id))return "REMOVED";
            if(allowed.contains(id))return "OK";
            if(names.size()>=48 && !names.containsKey(id))return "REMOVED";
            names.put(id,guest[1]);
            if(trust.known(id)){approve(id,true,false);return "OK";}
            if(!requests.containsKey(id)){
                if(requests.size()>=8)return "REMOVED";
                requests.put(id,System.nanoTime());
                events.event("request",id+" "+guest[1]);
            }else if(System.nanoTime()-requests.get(id)>30000000000L){approve(id,false,false);return "REMOVED";}
            return "WAIT";
        }
        synchronized void approve(String id,boolean ok,boolean remember){
            if(!names.containsKey(id))return;
            if(requests.remove(id)!=null)events.event("resolved",id);
            if(ok){
                allowed.add(id);if(remember)trust.save(id,true);
                events.event("profile",id+" "+names.get(id));
            }else{
                allowed.remove(id);denied.add(id);trust.save(id,false);
            }
        }
        synchronized void expire(String id,Long stamp){
            if(stamp.equals(requests.get(id)))approve(id,false,false);
        }
    }
    Access access;
    static final int PORT = 49187;
    private static final SecureRandom RANDOM = new SecureRandom();
    private final InetAddress local, host;
    private final SecretKeySpec key;
    private final Listener listener;
    private final ArrayBlockingQueue<String> commands = new ArrayBlockingQueue<>(8);
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService readers = new ThreadPoolExecutor(0, 6, 8, TimeUnit.SECONDS,
        new SynchronousQueue<Runnable>());
    private final Map<String,Long> guests = new HashMap<>();
    private volatile boolean closed;
    private volatile ServerSocket server;
    private volatile Socket client;
    private volatile String snapshot = "{}";
    private final int prefix;

    interface Listener { void event(String type, String value); }

    /** Broadcast only a lookup. Replies go directly to the requesting LAN peer. */
    static final class Discovery implements Closeable {
        private final InetAddress local, broadcast;
        private final int prefix;
        private final String answer;
        private final Listener events;
        private volatile DatagramSocket socket;
        private volatile boolean closed;

        Discovery(InetAddress local, int prefix, InetAddress broadcast, String answer, Listener events) {
            this.local=local;
            this.prefix=prefix;
            this.broadcast=broadcast;
            this.answer=answer;
            this.events=events;
        }

        void start() { new Thread(this::run,"Liberty LAN").start(); }

        private void run() {
            boolean hosting=answer!=null;
            String query="YM-JAM/1 "+Base64.getUrlEncoder().withoutPadding().encodeToString(random(12));
            try (DatagramSocket udp=new DatagramSocket(null)) {
                socket=udp;
                if (closed) return;
                udp.setBroadcast(true);
                udp.bind(hosting ? new InetSocketAddress(PORT) : new InetSocketAddress(local,0));
                udp.setSoTimeout(500);
                long next=0;
                byte[] buffer=new byte[256];
                while (!closed) {
                    if (!hosting && System.nanoTime()/1000000L>=next) {
                        send(udp,query,broadcast,PORT);
                        next=System.nanoTime()/1000000L+2800;
                    }
                    DatagramPacket packet=new DatagramPacket(buffer,buffer.length);
                    try { udp.receive(packet); } catch (SocketTimeoutException tick) { continue; }
                    InetAddress peer=packet.getAddress();
                    if (peer.equals(local) || !sameLan(local,peer,prefix) || peer.isMulticastAddress()
                        || peer.isAnyLocalAddress() || packet.getLength()>=buffer.length) continue;
                    String data=new String(buffer,0,packet.getLength(),StandardCharsets.UTF_8);
                    if (hosting) {
                        if (packet.getPort()>=1024 && data.matches("YM-JAM/1 [a-zA-Z0-9_-]{16}")) {
                            try { send(udp,data+" "+answer,peer,packet.getPort()); }
                            catch (IOException gone) { /* Another guest can still connect. */ }
                        }
                    } else if (packet.getPort()==PORT && data.startsWith(query+" ")) {
                        String[] parts=data.substring(query.length()+1).split(" ",2);
                        if (parts.length!=2 || !parts[0].matches("YM1-[a-zA-Z0-9_-]{27}")) continue;
                        byte[] raw=Base64.getUrlDecoder().decode(parts[0].substring(4));
                        if (Arrays.equals(peer.getAddress(),Arrays.copyOf(raw,4)))
                            events.event("found",parts[0]+" "+peer.getHostAddress()+" "+parts[1]);
                    }
                }
            } catch (IOException | SecurityException failure) {
                if (!closed) events.event(hosting?"error":"scanError","network");
            }
        }

        private void send(DatagramSocket udp,String message,InetAddress dest,int port) throws IOException {
            byte[] data=message.getBytes(StandardCharsets.UTF_8);
            udp.send(new DatagramPacket(data,data.length,dest,port));
        }

        public void close() {
            closed=true;
            DatagramSocket udp=socket;
            if (udp!=null) udp.close();
        }
    }

    static byte[] random(int size) {
        byte[] bytes = new byte[size];
        RANDOM.nextBytes(bytes);
        return bytes;
    }

    static boolean sameLan(InetAddress a, InetAddress b, int prefix) {
        byte[] x = a.getAddress(), y = b.getAddress();
        if (x.length != 4 || y.length != 4 || prefix < 8 || prefix > 32) return false;
        for (int i=0; i<prefix; i++) {
            if (((x[i/8] ^ y[i/8]) & (128 >> (i%8))) != 0) return false;
        }
        return true;
    }

    JamRoom(InetAddress address, int mask, String invite, Listener events) throws IOException {
        local = address;
        prefix = mask;
        listener = events;
        if (invite == null) {
            host = local;
            key = new SecretKeySpec(random(16), "AES");
        } else {
            if (!invite.startsWith("YM1-") || invite.length()!=31) throw new IOException("code");
            byte[] data = Base64.getUrlDecoder().decode(invite.substring(4));
            if (data.length!=20) throw new IOException("length");
            host = InetAddress.getByAddress(Arrays.copyOf(data,4));
            if (!sameLan(host,local,prefix) || host.isMulticastAddress() || host.isAnyLocalAddress())
                throw new IOException("network");
            key = new SecretKeySpec(data,4,16,"AES");
        }
    }

    String invitation() {
        byte[] data = Arrays.copyOf(host.getAddress(),20);
        System.arraycopy(key.getEncoded(),0,data,4,16);
        return "YM1-" + Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private Cipher cipher(int mode, byte[] iv, byte[] challenge, int direction) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(mode,key,new GCMParameterSpec(128,iv));
        c.updateAAD(challenge);
        c.updateAAD(new byte[]{1,(byte)direction});
        return c;
    }

    private void write(DataOutputStream out, byte[] challenge, int direction, String message) throws Exception {
        byte[] iv=random(12);
        byte[] data=cipher(Cipher.ENCRYPT_MODE,iv,challenge,direction)
            .doFinal(message.getBytes(StandardCharsets.UTF_8));
        out.write(iv);
        out.writeInt(data.length);
        out.write(data);
        out.flush();
    }

    private String read(DataInputStream in, byte[] challenge, int direction, int limit) throws Exception {
        byte[] iv=new byte[12];
        in.readFully(iv);
        int n=in.readInt();
        if (n<16 || n>limit) throw new IOException("size");
        byte[] data=new byte[n];
        in.readFully(data);
        return new String(cipher(Cipher.DECRYPT_MODE,iv,challenge,direction).doFinal(data),StandardCharsets.UTF_8);
    }

    void publish(String json) {
        if (json!=null && json.length()<=16000) snapshot=json;
    }

    boolean send(String command) {
        return !closed && command!=null && command.length()<100 && commands.offer(command);
    }

    private final Set<String> blocked=new HashSet<>();
    synchronized void removeGuest(String address) {
        if (guests.remove(address)!=null) {
            blocked.add(address);
            listener.event("count",String.join(", ",guests.keySet()));
        }
    }

    // Length-prefixed UTF-8 frames for the stream-oriented Bluetooth transport.
    static void sendFrame(DataOutputStream out,String value) throws IOException {
        byte[] bytes=value.getBytes(StandardCharsets.UTF_8);
        if (bytes.length>64000) throw new IOException("frame too large");
        out.writeShort(bytes.length);
        out.write(bytes);
        out.flush();
    }
    static String receiveFrame(DataInputStream in,int max) throws IOException {
        int length=in.readUnsignedShort();
        if (length>max) throw new IOException("frame too large");
        byte[] bytes=new byte[length];
        in.readFully(bytes);
        return new String(bytes,StandardCharsets.UTF_8);
    }

    private synchronized boolean isBlocked(Socket socket){
        return blocked.contains(socket.getInetAddress().getHostAddress());
    }

    private synchronized boolean admit(String address, String command) {
        if (closed) return false;

        long now=System.nanoTime()/1000000L;
        guests.values().removeIf(t -> now-t>6500);
        if (blocked.contains(address)) return false;
        Long previous=guests.get(address);
        if (previous==null && guests.size()>=12) return false;
        if (previous!=null && now-previous<160) return false;
        guests.put(address,now);
        if (!command.isEmpty()) listener.event("command",access==null?command:address+" "+command);
        listener.event("count",String.join(", ",guests.keySet()));
        return true;
    }

    private void serve(Socket channel) {
        try (Socket socket=channel) {
            socket.setSoTimeout(2500);
            DataInputStream in=new DataInputStream(socket.getInputStream());
            DataOutputStream out=new DataOutputStream(socket.getOutputStream());
            byte[] challenge=random(16);
            out.write(challenge);
            out.flush();
            String cmd=read(in,challenge,0,900);
            String address=socket.getInetAddress().getHostAddress();
            if(access!=null){
                String[] identity=access.verify(challenge,cmd);
                String decision=access.check(identity);
                if(!"OK".equals(decision)){write(out,challenge,1,decision);return;}
                address=identity[0];cmd=identity[2];
            }
            if (admit(address,cmd)) write(out,challenge,1,snapshot);
            else if (isBlocked(socket)) write(out,challenge,1,"REMOVED");
        } catch (Exception ignored) { /* Drop unauthenticated or disconnected peers. */ }
    }

    void startHost() {
        worker.execute(() -> {
            try (ServerSocket socket=new ServerSocket()) {
                server=socket;
                if (closed) return;
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(local,PORT),12);
                socket.setSoTimeout(2000);
                listener.event("host",invitation());
                while (!closed) {
                    try {
                        Socket peer=socket.accept();
                        if (!sameLan(local,peer.getInetAddress(),prefix)) {peer.close();continue;}
                        try { readers.execute(() -> serve(peer)); }
                        catch (RejectedExecutionException full) {peer.close();}
                    } catch (SocketTimeoutException tick) {
                        synchronized (this) {
                            long now=System.nanoTime()/1000000L;
                            if (guests.values().removeIf(t -> now-t>6500))
                                listener.event("count",String.join(", ",guests.keySet()));
                        }
                    }
                }
            } catch (IOException failure) { if (!closed) listener.event("error","host"); }
        });
    }

    String exchange(String command) throws Exception {
        try (Socket socket=new Socket()) {
            client=socket;
            if (closed) throw new IOException("closed");
            socket.bind(new InetSocketAddress(local,0));
            socket.connect(new InetSocketAddress(host,PORT),2000);
            socket.setSoTimeout(2800);
            DataInputStream in=new DataInputStream(socket.getInputStream());
            byte[] challenge=new byte[16];
            in.readFully(challenge);
            write(new DataOutputStream(socket.getOutputStream()),challenge,0,access==null?command:access.sign(challenge,command));
            return read(in,challenge,1,64000);
        } finally { client=null; }
    }

    void startGuest() {
        worker.execute(() -> {
            int failures=0;
            String cmd="";
            while (!closed) {
                try {
                    String result=exchange(cmd);
                    if (closed) return;
                    if ("REMOVED".equals(result)){listener.event("error","removed");return;}
                    if("WAIT".equals(result)){listener.event("waiting","");cmd="";failures=0;Thread.sleep(950);continue;}
                    listener.event("guest",result);
                    failures=0;
                    Thread.sleep(210);
                    cmd=commands.poll(490,TimeUnit.MILLISECONDS);
                    if (cmd==null) cmd="";
                } catch (InterruptedException stopped) {return;}
                catch (Exception failure) {
                    if (closed) return;
                    // Never replay an unacknowledged add or skip.
                    if (!cmd.isEmpty()) listener.event("uncertain","");
                    cmd="";
                    if (++failures>=3) {listener.event("error","guest");return;}
                    try {Thread.sleep(750);} catch (InterruptedException stopped) {return;}
                }
            }
        });
    }

    @Override public void close() {
        closed=true;
        try {if (server!=null) server.close();} catch (IOException ignored) {}
        Socket socket=client;
        try {if (socket!=null) socket.close();} catch (IOException ignored) {}
        readers.shutdownNow();
        worker.shutdownNow();
        commands.clear();
    }
}
