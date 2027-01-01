package com.ymliberty.app;
import java.net.*;
import java.util.concurrent.*;
public final class JamRoomTest {
    public static void main(String[] args) throws Exception {
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        java.io.DataOutputStream out=new java.io.DataOutputStream(bytes);
        String snapshot=String.join("",java.util.Collections.nCopies(300,"Трек 🎧"));
        JamRoom.sendFrame(out,"");
        JamRoom.sendFrame(out,"seek:22100");
        JamRoom.sendFrame(out,snapshot);
        JamRoom.sendFrame(out,snapshot);
        java.io.DataInputStream in=new java.io.DataInputStream(new java.io.ByteArrayInputStream(bytes.toByteArray()));
        if (!JamRoom.receiveFrame(in,100).isEmpty() || !"seek:22100".equals(JamRoom.receiveFrame(in,100))
                || !snapshot.equals(JamRoom.receiveFrame(in,64000))) throw new AssertionError();
        try {JamRoom.receiveFrame(in,100); throw new AssertionError();} catch (java.io.IOException expected) {}
        java.security.KeyPairGenerator gen=java.security.KeyPairGenerator.getInstance("EC");
        gen.initialize(256);
        java.security.KeyPair pair=gen.generateKeyPair();
        JamRoom.Identity identity=new JamRoom.Identity(){
            public java.security.KeyPair keys(){return pair;}
            public String name(){return "Артём";}
        };
        java.util.Set<String> trusted=new java.util.HashSet<>();
        JamRoom.Trust trust=new JamRoom.Trust(){
            public boolean known(String id){return trusted.contains(id);}
            public void save(String id,boolean yes){if(yes)trusted.add(id);else trusted.remove(id);}
        };
        JamRoom.Access gate=new JamRoom.Access(identity,trust,(t,v)->{});
        byte[] nonce=JamRoom.random(16);
        String[] user=gate.verify(nonce,gate.sign(nonce,"play"));
        if(!"WAIT".equals(gate.check(user)) || !"Артём".equals(user[1]))throw new AssertionError("approval");
        gate.approve(user[0],true,true);
        JamRoom.Access another=new JamRoom.Access(identity,trust,(t,v)->{});
        if(!"OK".equals(another.check(user)))throw new AssertionError("trust");
        another.approve(user[0],false,false);
        if(!"REMOVED".equals(another.check(user)) || !trusted.isEmpty())throw new AssertionError("remove");
        InetAddress local = InetAddress.getByName("127.0.0.1");
        if (JamRoom.sameLan(local,InetAddress.getByName("192.168.0.8"),24)) throw new AssertionError();
        BlockingQueue<String> invites=new LinkedBlockingQueue<>();
        BlockingQueue<String> received=new LinkedBlockingQueue<>();
        BlockingQueue<String> updates=new LinkedBlockingQueue<>();
        try (JamRoom host=new JamRoom(local,8,null,(kind,data)->{
            if (kind.equals("host")) invites.offer(data);
            if (kind.equals("command")) received.offer(data);
        })) {
            host.publish("Тест");
            host.startHost();
            String code=invites.poll(4,TimeUnit.SECONDS);
            if (code==null) throw new AssertionError("start");
            BlockingQueue<String> found=new LinkedBlockingQueue<>();
            InetAddress guestIp=InetAddress.getByName("127.0.0.2");
            try (JamRoom.Discovery advertiser=new JamRoom.Discovery(local,8,null,code+" Test Phone",(t,v)->{});
                 JamRoom.Discovery scanner=new JamRoom.Discovery(guestIp,8,InetAddress.getByName("127.255.255.255"),null,(t,v)->found.offer(v))) {
                advertiser.start();
                scanner.start();
                if (!(code+" 127.0.0.1 Test Phone").equals(found.poll(5,TimeUnit.SECONDS)))
                    throw new AssertionError("discovery");
            }
            try (JamRoom other=new JamRoom(local,8,null,(t,v)->{})) {
                boolean rejected=false;
                try {other.exchange("pause");} catch(Exception expected){rejected=true;}
                if (!rejected || !received.isEmpty()) throw new AssertionError("wrong invitation accepted");
            }
            try (JamRoom guest=new JamRoom(local,8,code,(kind,data)->{
                if (kind.equals("guest")) updates.offer(data);
            })) {
                guest.startGuest();
                if (!"Тест".equals(updates.poll(4,TimeUnit.SECONDS))) throw new AssertionError("queue");
                for(String cmd:new String[]{"add:123","pause","play","next","prev"}){
                    if (!guest.send(cmd) || !cmd.equals(received.poll(4,TimeUnit.SECONDS))) throw new AssertionError(cmd);
                }
            }
            host.removeGuest("127.0.0.1");
            Thread.sleep(250);
            try(JamRoom removed=new JamRoom(local,8,code,(kind,data)->{})){
                if(!"REMOVED".equals(removed.exchange("play")) || !received.isEmpty())throw new AssertionError("removed guest admitted");
            }
        }
        try(JamRoom host=new JamRoom(local,8,null,(kind,data)->{
            if(kind.equals("host"))invites.offer(data);
            if(kind.equals("command"))received.offer(data);
        })){
            host.access=new JamRoom.Access(identity,trust,(t,v)->{});
            host.publish("safe");host.startHost();
            String code=invites.poll(4,TimeUnit.SECONDS);
            try(JamRoom guest=new JamRoom(local,8,code,(kind,data)->{})){
                guest.access=gate;
                if(!"WAIT".equals(guest.exchange("play"))||!received.isEmpty())throw new AssertionError("pending control");
                host.access.approve(user[0],true,false);
                if(!"safe".equals(guest.exchange("play")) || !(user[0]+" play").equals(received.poll()))throw new AssertionError("signed guest");
                host.access.approve(user[0],false,false);
                if(!"REMOVED".equals(guest.exchange("next")))throw new AssertionError("kick");
            }
        }
        System.out.println("Jam transport tests passed");
    }
}
