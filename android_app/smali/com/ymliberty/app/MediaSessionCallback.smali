.class public Lcom/ymliberty/app/MediaSessionCallback;
.super Landroid/media/session/MediaSession$Callback;
.source "MediaSessionCallback.java"

# direct methods
.method public constructor <init>()V
    .registers 1

    invoke-direct {p0}, Landroid/media/session/MediaSession$Callback;-><init>()V

    return-void
.end method

# virtual methods
.method public onCustomAction(Ljava/lang/String;Landroid/os/Bundle;)V
    .locals 1

    sget-object v0, Lcom/ymliberty/app/MediaPlaybackService;->sInstance:Lcom/ymliberty/app/MediaPlaybackService;

    if-eqz v0, :cond_exit

    invoke-virtual {v0, p1}, Lcom/ymliberty/app/MediaPlaybackService;->dispatchLikeAction(Ljava/lang/String;)Z

    :cond_exit
    return-void
.end method

.method public onPause()V
    .registers 2

    invoke-static {}, Lcom/ymliberty/app/MediaPlaybackService;->clearNoisyResume()V
    const-string v0, "pause"

    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V

    return-void
.end method

.method public onPlay()V
    .locals 2
    invoke-static {}, Lcom/ymliberty/app/AutoSession;->context()Landroid/content/Context;
    move-result-object v0
    if-eqz v0, :play
    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->acquire(Landroid/content/Context;)Landroid/webkit/WebView;
    :play

    invoke-static {}, Lcom/ymliberty/app/MediaPlaybackService;->clearNoisyResume()V
    const-string v0, "play"

    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V

    return-void
.end method

.method public onSeekTo(J)V
    .locals 1

    sget-object v0, Lcom/ymliberty/app/MediaPlaybackService;->sInstance:Lcom/ymliberty/app/MediaPlaybackService;

    if-eqz v0, :cond_skip

    invoke-virtual {v0, p1, p2}, Lcom/ymliberty/app/MediaPlaybackService;->onSeek(J)V

    :cond_skip
    invoke-static {p1, p2}, Lcom/ymliberty/app/MainActivity;->onMediaSeek(J)V

    return-void
.end method

.method public onSkipToNext()V
    .registers 2

    invoke-static {}, Lcom/ymliberty/app/MediaPlaybackService;->clearNoisyResume()V
    const-string v0, "next"

    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V

    return-void
.end method

.method public onSkipToPrevious()V
    .registers 2

    invoke-static {}, Lcom/ymliberty/app/MediaPlaybackService;->clearNoisyResume()V
    const-string v0, "prev"

    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V

    return-void
.end method

.method public onStop()V
    .registers 2
    invoke-static {}, Lcom/ymliberty/app/MediaPlaybackService;->clearNoisyResume()V
    const-string v0, "stop"
    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V
    sget-object v0, Lcom/ymliberty/app/MediaPlaybackService;->sInstance:Lcom/ymliberty/app/MediaPlaybackService;
    if-eqz v0, :media_stop_done
    invoke-static {v0}, Lcom/ymliberty/app/MediaPlaybackService;->access$stopIdle(Lcom/ymliberty/app/MediaPlaybackService;)V
    :media_stop_done
    return-void
.end method

.method public onPlayFromMediaId(Ljava/lang/String;Landroid/os/Bundle;)V
    .locals 1
    if-eqz p1, :done
    const-string v0, "jam:"
    invoke-virtual {p1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
    move-result v0
    if-nez v0, :app_action
    const-string v0, "car:"
    invoke-virtual {p1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
    move-result v0
    if-eqz v0, :resume_music
    :app_action
    invoke-static {p1}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V
    return-void
    :resume_music
    const-string v0, "resume"
    invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
    move-result v0
    if-eqz v0, :done
    invoke-virtual {p0}, Lcom/ymliberty/app/MediaSessionCallback;->onPlay()V
    :done
    return-void
.end method

.method public onSkipToQueueItem(J)V
    .locals 2
    const-string v0, "queue:"
    invoke-static {p1, p2}, Ljava/lang/Long;->toString(J)Ljava/lang/String;
    move-result-object v1
    invoke-virtual {v0, v1}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v0
    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V
    return-void
.end method
 
.method public onPlayFromSearch(Ljava/lang/String;Landroid/os/Bundle;)V
    .locals 2
    invoke-static {p1}, Landroid/text/TextUtils;->isEmpty(Ljava/lang/CharSequence;)Z
    move-result v0
    if-eqz v0, :search
    invoke-virtual {p0}, Lcom/ymliberty/app/MediaSessionCallback;->onPlay()V
    return-void
    :search
    invoke-static {}, Lcom/ymliberty/app/AutoSession;->context()Landroid/content/Context;
    move-result-object v0
    if-eqz v0, :done
    invoke-static {v0}, Lcom/ymliberty/app/MainActivity;->acquire(Landroid/content/Context;)Landroid/webkit/WebView;
    const-string v0, "search:"
    invoke-virtual {v0, p1}, Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v1
    invoke-static {v1}, Lcom/ymliberty/app/MainActivity;->onMediaAction(Ljava/lang/String;)V
    :done
    return-void
.end method
