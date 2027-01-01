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
                try{removed.exchange("play");throw new AssertionError("removed guest admitted");}
                catch(java.io.IOException expected){}
            }
        }
        System.out.println("Jam transport tests passed");
    }
}
