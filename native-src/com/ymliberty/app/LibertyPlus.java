package com.ymliberty.app;
import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.database.*;
import java.io.*;
import java.net.*;
import java.security.*;
import java.util.concurrent.*;
import org.json.*;

public final class LibertyPlus {

    private static final String REPO="FessPro2/ym-liberty-android";
    private static final ExecutorService queue=Executors.newSingleThreadExecutor();
    private static final int EXPORT=6310,IMPORT=6311;
    private final WebView view;
    private final Context ctx;
    private String backup;
    private volatile JSONObject candidate;
    private volatile boolean busy;
    LibertyPlus(WebView w){view=w;ctx=w.getContext().getApplicationContext();}
    private boolean local(){return FckNative.instance!=null && FckNative.instance.tools==this &&
        "file:///android_asset/www/index.html".equals(view.getUrl());}
    void action(String op,String arg){
        view.post(()->{
            if(!local())return;
            if(op.equals("lp-check"))check();
            if(op.equals("lp-size"))cache(false);
            if(op.equals("lp-power"))powerStatus();
            if(!view.hasWindowFocus())return;
            if(op.equals("lp-details") || op.equals("lp-battery")){
                Activity a=FckNative.screen.get();
                if(a==null || a.isFinishing() || !a.hasWindowFocus())return;
                try{
                    Intent page=op.equals("lp-details")
                        ? new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+ctx.getPackageName()))
                        : new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    a.startActivity(page);
                }catch(RuntimeException e){emit("power","Откройте настройки батареи приложения вручную.");}
            }
            if(op.equals("lp-clear"))cache(true);
            if(op.equals("lp-backup"))settings(arg);
            if(op.equals("lp-update")){
                Activity a=FckNative.screen.get();
                if(a==null || a.isFinishing())return;
                new android.app.AlertDialog.Builder(a).setTitle("Обновить Liberty?")
                    .setMessage("Скачать подписанный APK из GitHub FessPro2 и открыть установщик Android?")
                    .setNegativeButton("Отмена",null).setPositiveButton("Скачать",(d,i)->{if(local())installUpdate();}).show();
            }
        });
    }
    private void powerStatus(){
        try{
            PowerManager pm=(PowerManager)ctx.getSystemService(Context.POWER_SERVICE);
            android.app.ActivityManager am=(android.app.ActivityManager)ctx.getSystemService(Context.ACTIVITY_SERVICE);
            String msg=Build.VERSION.SDK_INT>=28 && am.isBackgroundRestricted()
                ? "Android ограничивает работу в фоне."
                : pm.isIgnoringBatteryOptimizations(ctx.getPackageName())
                    ? "Liberty исключена из оптимизации батареи Android."
                    : "Для Liberty включена стандартная оптимизация батареи Android.";
            emit("power",msg+(pm.isPowerSaveMode()?" Включено энергосбережение.":""));
        }catch(RuntimeException e){emit("power","Не удалось проверить ограничения Android.");}
    }
    private void emit(String event,String data){
        view.post(()->{if(local())
            view.evaluateJavascript("window.plusEvent && window.plusEvent("+JSONObject.quote(event)+","+JSONObject.quote(data)+")",null);});
    }
    private void status(String msg){emit("status",msg);}
    private static byte[] read(InputStream input,int max)throws IOException{
        try(InputStream in=input;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];int n;
            while((n=in.read(buf))!=-1){if(out.size()+n>max)throw new IOException();out.write(buf,0,n);}
            return out.toByteArray();
        }
    }
    private byte[] get(String url,int max)throws IOException{
        for(int hops=0;hops<6;hops++){
            URL dest=new URL(url);
            String host=dest.getHost();
            if(!"https".equals(dest.getProtocol()) || !("api.github.com".equals(host)||"github.com".equals(host)
              ||"release-assets.githubusercontent.com".equals(host)||"objects.githubusercontent.com".equals(host)))throw new IOException();
            HttpURLConnection c=(HttpURLConnection)dest.openConnection();
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(20000);
            c.setRequestProperty("User-Agent","YM-Liberty-Android");
            try{
                int code=c.getResponseCode();
                if(code>=300 && code<400){url=new URL(dest,c.getHeaderField("Location")).toString();continue;}
                if(code!=200)throw new IOException();
                return read(c.getInputStream(),max);
            }finally{c.disconnect();}
        }
        throw new IOException();
    }
    private PackageInfo installed()throws Exception{
        return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(),PackageManager.GET_SIGNATURES);
    }
    private synchronized void check(){
        if(busy)return;
        busy=true;
        queue.execute(()->{
            try{
                JSONArray releases=new JSONArray(new String(get("https://api.github.com/repos/"+REPO+"/releases?per_page=20",2097152),"UTF-8"));
                JSONArray notes=new JSONArray();candidate=null;
                for(int i=0;i<releases.length();i++){
                    JSONObject r=releases.getJSONObject(i);
                    if(r.optBoolean("draft")||r.optBoolean("prerelease"))continue;
                    String tag=r.getString("tag_name");
                    notes.put(new JSONObject().put("name",r.optString("name",tag)).put("body",r.optString("body")));
                    if(notes.length()!=1 || !tag.matches("auto-[0-9]+"))continue;
                    JSONArray assets=r.getJSONArray("assets");
                    for(int j=0;j<assets.length();j++){
                        JSONObject a=assets.getJSONObject(j);
                        String name="YM-Liberty-Auto-"+tag.substring(5)+".apk";
                        if(name.equals(a.optString("name")) && a.optString("digest").matches("sha256:[a-f0-9]{64}")){
                            candidate=new JSONObject().put("url","https://github.com/"+REPO+"/releases/download/"+tag+"/"+name)
                                .put("digest",a.getString("digest")).put("tag",tag);
                        }
                    }
                }
                emit("history",notes.toString());
                if(candidate==null){status("Нет опубликованного APK с контрольной суммой");return;}
                int number=Integer.parseInt(candidate.getString("tag").substring(5));
                if(number<installed().versionCode/100-10){status("Установлена более новая сборка");return;}
                emit("available",candidate.getString("tag"));
            }catch(Exception e){status("Не удалось проверить GitHub. Повторите позже.");}
            finally{busy=false;}
        });
    }
    private static File apk(Context c){return new File(c.getCacheDir(),"liberty-update.apk");}
    private synchronized void installUpdate(){
        if(busy || candidate==null)return;
        final JSONObject asset=candidate;
        busy=true;
        queue.execute(()->{
            File file=apk(ctx);
            try{
                byte[] bytes=get(asset.getString("url"),24*1024*1024);
                StringBuilder hex=new StringBuilder("sha256:");
                for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))hex.append(String.format(java.util.Locale.US,"%02x",b&255));
                if(!hex.toString().equals(asset.getString("digest")))throw new IOException();
                try(FileOutputStream stream=new FileOutputStream(file)){stream.write(bytes);}
                PackageInfo old=installed(),next=ctx.getPackageManager().getPackageArchiveInfo(file.getPath(),PackageManager.GET_SIGNATURES);
                if(next==null || !old.packageName.equals(next.packageName) || old.signatures==null ||
                   old.signatures.length!=1 || !java.util.Arrays.equals(old.signatures,next.signatures))throw new IOException();
                if(next.versionCode<=old.versionCode){file.delete();status("Новых версий нет");return;}
                view.post(()->{
                    Activity a=FckNative.screen.get();
                    if(!local() || a==null){status("Откройте приложение на телефоне");return;}
                    try{
                        if(!ctx.getPackageManager().canRequestPackageInstalls()){
                            status("Разрешите установку из Liberty и повторите нажатие");
                            a.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+ctx.getPackageName())));return;
                        }
                        Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://com.ymliberty.app.updates/update.apk"),"application/vnd.android.package-archive");
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        a.startActivity(i);status("Подтвердите обновление в Android");
                    }catch(Exception e){status("Не удалось открыть установщик");}
                });
            }catch(Exception e){file.delete();status("Загрузка или проверка APK не удалась");}
            finally{busy=false;}
        });
    }
    public static final class UpdateProvider extends ContentProvider {
        public boolean onCreate(){return true;}
        public String getType(Uri uri){return "application/vnd.android.package-archive";}
        public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
            if(!"r".equals(mode)||!"/update.apk".equals(uri.getPath()))throw new FileNotFoundException();
            return ParcelFileDescriptor.open(apk(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
        }
        public Cursor query(Uri u,String[] p,String w,String[] args,String sort){
            MatrixCursor c=new MatrixCursor(new String[]{"_display_name","_size"});
            c.addRow(new Object[]{"Liberty.apk",apk(getContext()).length()});return c;
        }
        public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
        public int delete(Uri u,String w,String[] a){return 0;}
        public int update(Uri u,ContentValues v,String w,String[] a){return 0;}
    }
    private void settings(String data){
        if(data==null||data.length()>50000)return;
        view.post(()->{
            Activity a=FckNative.screen.get();if(a==null)return;
            try{
                backup=data;
                Intent i=new Intent(data.isEmpty()?Intent.ACTION_OPEN_DOCUMENT:Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE).setType("application/json");
                if(!data.isEmpty())i.putExtra(Intent.EXTRA_TITLE,"Liberty-settings.json");
                a.startActivityForResult(i,data.isEmpty()?IMPORT:EXPORT);
            }catch(Exception e){status("Не удалось открыть проводник");}
        });
    }
    static boolean result(int code,int status,Intent data){
        if(code!=EXPORT && code!=IMPORT)return false;
        LibertyPlus a=FckNative.instance==null?null:FckNative.instance.tools;
        if(a==null||status!=Activity.RESULT_OK||data==null||data.getData()==null)return true;
        queue.execute(()->{
            try{
                ContentResolver cr=a.ctx.getContentResolver();
                if(code==EXPORT){
                    try(OutputStream o=cr.openOutputStream(data.getData(),"wt")){o.write(a.backup.getBytes("UTF-8"));}
                    a.status("Настройки сохранены");
                }else a.emit("restore",new String(read(cr.openInputStream(data.getData()),64000),"UTF-8"));
            }catch(Exception e){a.status("Ошибка файла настроек");}
        });
        return true;
    }
    private long size(File dir){
        File[] files=dir.listFiles();if(files==null)return dir.length();
        long bytes=0;for(File f:files)bytes+=size(f);return bytes;
    }
    private void cache(boolean clear){
        if(clear)view.post(()->{view.clearCache(true);apk(ctx).delete();view.postDelayed(()->cache(false),1100);});
        else queue.execute(()->emit("cache",Long.toString(size(new File(ctx.getCacheDir(),"WebView"))+apk(ctx).length())));
    }
}