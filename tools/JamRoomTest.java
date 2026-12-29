package com.ymliberty.app;
import java.net.*;
import java.util.concurrent.*;
public final class JamRoomTest {
    public static void main(String[] args) throws Exception {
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
        }
        System.out.println("Jam transport tests passed");
    }
}
