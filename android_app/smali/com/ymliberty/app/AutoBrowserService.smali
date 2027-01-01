.class public final Lcom/ymliberty/app/AutoBrowserService;
.super Landroid/service/media/MediaBrowserService;
.implements Landroid/content/ServiceConnection;

.implements Ljava/lang/Runnable;

.field private requested:Z
.field private bound:Z

.method public constructor <init>()V
    .locals 0
    invoke-direct {p0}, Landroid/service/media/MediaBrowserService;-><init>()V
    return-void
.end method

.method public onCreate()V
    .locals 2
    invoke-super {p0}, Landroid/service/media/MediaBrowserService;->onCreate()V
    # Publish a usable token before the first browser connection is handled.
    new-instance v0, Lcom/ymliberty/app/MediaSessionCallback;
    invoke-direct {v0}, Lcom/ymliberty/app/MediaSessionCallback;-><init>()V
    invoke-static {p0, v0}, Lcom/ymliberty/app/AutoSession;->acquire(Landroid/content/Context;Landroid/media/session/MediaSession$Callback;)Landroid/media/session/MediaSession;
    move-result-object v0
    invoke-virtual {v0}, Landroid/media/session/MediaSession;->getSessionToken()Landroid/media/session/MediaSession$Token;
    move-result-object v0
    invoke-virtual {p0, v0}, Landroid/service/media/MediaBrowserService;->setSessionToken(Landroid/media/session/MediaSession$Token;)V

    # Keep the private playback service and its session alive while browsing.
    new-instance v0, Landroid/content/Intent;
    const-class v1, Lcom/ymliberty/app/MediaPlaybackService;
    invoke-direct {v0, p0, v1}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V
    const/4 v1, 0x1
    invoke-virtual {p0, v0, p0, v1}, Landroid/content/Context;->bindService(Landroid/content/Intent;Landroid/content/ServiceConnection;I)Z
    move-result v0
    iput-boolean v0, p0, Lcom/ymliberty/app/AutoBrowserService;->bound:Z
    return-void
.end method

.method public onServiceConnected(Landroid/content/ComponentName;Landroid/os/IBinder;)V
    .locals 0
    return-void
.end method

.method public onServiceDisconnected(Landroid/content/ComponentName;)V
    .locals 0
    return-void
.end method

.method public onDestroy()V
    .locals 1
    iget-boolean v0, p0, Lcom/ymliberty/app/AutoBrowserService;->bound:Z
    if-eqz v0, :done
    invoke-virtual {p0, p0}, Landroid/content/Context;->unbindService(Landroid/content/ServiceConnection;)V
    :done
    const/4 v0, 0x0
    iput-boolean v0, p0, Lcom/ymliberty/app/AutoBrowserService;->requested:Z
    invoke-static {v0}, Lcom/ymliberty/app/AutoSession;->attachCar(Z)V
    invoke-static {}, Lcom/ymliberty/app/AutoSession;->release()V
    invoke-static {}, Lcom/ymliberty/app/MainActivity;->releaseIfIdle()V
    invoke-super {p0}, Landroid/service/media/MediaBrowserService;->onDestroy()V
    return-void
.end method

.method public onGetRoot(Ljava/lang/String;ILandroid/os/Bundle;)Landroid/service/media/MediaBrowserService$BrowserRoot;
    .locals 3
    const-string v0, "com.google.android.projection.gearhead"
    invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
    move-result v0
    if-eqz v0, :check_uid
    const/4 v0, 0x1
    invoke-static {v0}, Lcom/ymliberty/app/AutoSession;->attachCar(Z)V
    goto :allow
    :check_uid
    invoke-static {}, Landroid/os/Process;->myUid()I
    move-result v0
    if-eq v0, p2, :allow
    const/4 v0, 0x0
    return-object v0
    :allow
    # Queue WebView initialization only after an authorized browser connects.
    iget-boolean v0, p0, Lcom/ymliberty/app/AutoBrowserService;->requested:Z
    if-nez v0, :root
    const/4 v0, 0x1
    iput-boolean v0, p0, Lcom/ymliberty/app/AutoBrowserService;->requested:Z
    new-instance v0, Landroid/os/Handler;
    invoke-direct {v0}, Landroid/os/Handler;-><init>()V
    const-wide/16 v1, 0x96
    invoke-virtual {v0, p0, v1, v2}, Landroid/os/Handler;->postDelayed(Ljava/lang/Runnable;J)Z
    :root
    new-instance v0, Landroid/service/media/MediaBrowserService$BrowserRoot;
    const-string v1, "root"
    const/4 v2, 0x0
    invoke-direct {v0, v1, v2}, Landroid/service/media/MediaBrowserService$BrowserRoot;-><init>(Ljava/lang/String;Landroid/os/Bundle;)V
    return-object v0
.end method

.method public onLoadChildren(Ljava/lang/String;Landroid/service/media/MediaBrowserService$Result;)V
    .locals 1
    invoke-static {p0, p1}, Lcom/ymliberty/app/AutoSession;->children(Landroid/service/media/MediaBrowserService;Ljava/lang/String;)Ljava/util/List;
    move-result-object v0
    invoke-virtual {p2, v0}, Landroid/service/media/MediaBrowserService$Result;->sendResult(Ljava/lang/Object;)V
    return-void
.end method

.method public run()V
    .locals 1
    iget-boolean v0, p0, Lcom/ymliberty/app/AutoBrowserService;->requested:Z
    if-eqz v0, :done
    invoke-static {p0}, Lcom/ymliberty/app/MainActivity;->acquire(Landroid/content/Context;)Landroid/webkit/WebView;
    :done
    return-void
.end method
