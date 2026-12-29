.class public final Lcom/ymliberty/app/AutoBrowserService;
.super Landroid/service/media/MediaBrowserService;
.implements Landroid/content/ServiceConnection;

.field private bound:Z

.method public constructor <init>()V
    .locals 0
    invoke-direct {p0}, Landroid/service/media/MediaBrowserService;-><init>()V
    return-void
.end method

.method public onCreate()V
    .locals 2
    invoke-super {p0}, Landroid/service/media/MediaBrowserService;->onCreate()V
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
    .locals 1
    invoke-virtual {p0}, Landroid/service/media/MediaBrowserService;->getSessionToken()Landroid/media/session/MediaSession$Token;
    move-result-object v0
    if-nez v0, :done
    sget-object v0, Lcom/ymliberty/app/MediaPlaybackService;->sInstance:Lcom/ymliberty/app/MediaPlaybackService;
    if-eqz v0, :done
    iget-object v0, v0, Lcom/ymliberty/app/MediaPlaybackService;->mMediaSession:Landroid/media/session/MediaSession;
    if-eqz v0, :done
    invoke-virtual {v0}, Landroid/media/session/MediaSession;->getSessionToken()Landroid/media/session/MediaSession$Token;
    move-result-object v0
    invoke-virtual {p0, v0}, Landroid/service/media/MediaBrowserService;->setSessionToken(Landroid/media/session/MediaSession$Token;)V
    :done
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
    invoke-super {p0}, Landroid/service/media/MediaBrowserService;->onDestroy()V
    return-void
.end method

.method public onGetRoot(Ljava/lang/String;ILandroid/os/Bundle;)Landroid/service/media/MediaBrowserService$BrowserRoot;
    .locals 3
    const-string v0, "com.google.android.projection.gearhead"
    invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
    move-result v0
    if-nez v0, :allow
    invoke-static {}, Landroid/os/Process;->myUid()I
    move-result v0
    if-eq v0, p2, :allow
    const/4 v0, 0x0
    return-object v0
    :allow
    new-instance v0, Landroid/service/media/MediaBrowserService$BrowserRoot;
    const-string v1, "root"
    const/4 v2, 0x0
    invoke-direct {v0, v1, v2}, Landroid/service/media/MediaBrowserService$BrowserRoot;-><init>(Ljava/lang/String;Landroid/os/Bundle;)V
    return-object v0
.end method

.method public onLoadChildren(Ljava/lang/String;Landroid/service/media/MediaBrowserService$Result;)V
    .locals 4
    new-instance v0, Ljava/util/ArrayList;
    invoke-direct {v0}, Ljava/util/ArrayList;-><init>()V
    const-string v1, "root"
    invoke-virtual {v1, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
    move-result v1
    if-eqz v1, :send
    new-instance v1, Landroid/media/MediaDescription$Builder;
    invoke-direct {v1}, Landroid/media/MediaDescription$Builder;-><init>()V
    const-string v2, "resume"
    invoke-virtual {v1, v2}, Landroid/media/MediaDescription$Builder;->setMediaId(Ljava/lang/String;)Landroid/media/MediaDescription$Builder;
    const-string v2, "Продолжить воспроизведение"
    invoke-virtual {v1, v2}, Landroid/media/MediaDescription$Builder;->setTitle(Ljava/lang/CharSequence;)Landroid/media/MediaDescription$Builder;
    const-string v2, "Сначала запустите музыку на телефоне"
    invoke-virtual {v1, v2}, Landroid/media/MediaDescription$Builder;->setSubtitle(Ljava/lang/CharSequence;)Landroid/media/MediaDescription$Builder;
    invoke-virtual {v1}, Landroid/media/MediaDescription$Builder;->build()Landroid/media/MediaDescription;
    move-result-object v1
    new-instance v2, Landroid/media/browse/MediaBrowser$MediaItem;
    const/4 v3, 0x2
    invoke-direct {v2, v1, v3}, Landroid/media/browse/MediaBrowser$MediaItem;-><init>(Landroid/media/MediaDescription;I)V
    invoke-virtual {v0, v2}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z
    :send
    invoke-virtual {p2, v0}, Landroid/service/media/MediaBrowserService$Result;->sendResult(Ljava/lang/Object;)V
    return-void
.end method
