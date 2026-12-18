#include "cloud.h"
#include "media.h"
#include "searchtext.h"
#include <QCoreApplication>
#include <QDebug>
#include <QJsonDocument>
#include <QMetaMethod>
#include <QNetworkReply>
#include <QJsonArray>
#include <QJsonObject>
#include <QUrlQuery>
#include <QDateTime>
#include <QRegularExpression>
#include <QDir>
#include <QTemporaryFile>
#include <QTimer>

namespace {
const auto origin=QStringLiteral("https://api-v2.soundcloud.com");

bool webLike(const QUrl &url,const QByteArray &method) {
    return method=="POST" && Cloud::validLikeEndpoint(url);
}

bool validId(const QString &id) {
    static const QRegularExpression digits("^[1-9][0-9]{0,19}$");
    return digits.match(id).hasMatch();
}
QString networkError(int status) {
    if (status==401) return "expired";
    if (status==403) return "denied";
    if (status==429) return "limited";
    if (status==404) return "unavailable";
    if (status>=400 && status<500 && status!=408 && status!=499) return "denied";
    return "network";
}

QString rateBucket(const QUrl &url,const QByteArray &method) {
    if (method!="GET") return "writes";
    const auto path=url.path();
    if (path.startsWith("/users/")) return "users/"+path.section('/',3,3);
    return path.section('/',1,1);
}

qint64 retryDeadline(const QByteArray &header) {
    const auto now=QDateTime::currentMSecsSinceEpoch();
    bool ok=false;
    const auto seconds=header.trimmed().toLongLong(&ok);
    if (ok && seconds>=0) return now+1000*std::clamp<qint64>(seconds,1,INT_MAX);
    const auto date=QDateTime::fromString(QString::fromLatin1(header),Qt::RFC2822Date);
    return date.isValid() && date.toMSecsSinceEpoch()>now ? date.toMSecsSinceEpoch() : now+60000;
}
}

bool Cloud::validEndpoint(const QUrl &url) {
    return url.isValid() && url.scheme()=="https" && url.userInfo().isEmpty() && !url.hasFragment() &&
           url.host()=="api-v2.soundcloud.com" && url.port()==-1;
}

bool Cloud::validLikeEndpoint(const QUrl &url) {
    return url.isValid() && url.scheme()=="https" && url.userInfo().isEmpty() && !url.hasFragment() &&
           url.port()==-1 && url.host()=="graph.soundcloud.com" && url.path()=="/graphql";
}

void Cloud::verifySession(const QString &token,const QString &client,Json done) {
    static const QRegularExpression allowedToken("\\A[A-Za-z0-9._-]{16,4096}\\z");
    static const QRegularExpression allowedClient("\\A[A-Za-z0-9]{32}\\z");
    if (!allowedToken.match(token).hasMatch() || !allowedClient.match(client).hasMatch()) {
        done({},"expired");
        return;
    }
    request(QUrl(origin+"/me"),token,client,[done](QVariant response,QString error) {
        if (!error.isEmpty()) { done({},error); return; }
        const auto info=response.toMap();
        auto id=info.value("id",info.value("urn")).toString();
        id.remove(QRegularExpression("^soundcloud:users:"));
        const auto name=info.value("username").toString().simplified().left(160);
        if (!validId(id) || name.isEmpty()) { done({},"network"); return; }
        done(QVariantMap{{"id",id},{"name",name}},{});
    },"GET",{},5000);
}

void Cloud::setSession(QString value,QString id,QString account,QString name) {
    resetStreams();
    ++serial;
    ++followSerial;
    ++credentialVersion;
    afterCheck.clear();
    const bool notify=!sessionStatus.isEmpty();
    sessionStatus.clear();
    checkedUntil=0;
    limitedUntil.clear();
    token=std::move(value);
    client=std::move(id);
    user=std::move(account);
    displayName=std::move(name);
    if (notify) emit sessionStateChanged();
}

void Cloud::checkSession() {
    if (!connected() || sessionStatus=="checking") return;
    sessionStatus="checking";
    emit sessionStateChanged();
    verifySession(token,client,[this,generation=serial,version=credentialVersion,rejected=!afterCheck.isEmpty()]
        (QVariant info,QString error) {
        if (generation!=serial || version!=credentialVersion || sessionStatus!="checking") return;
        if (error=="expired") {
            if (isSignalConnected(QMetaMethod::fromSignal(&Cloud::recoveryRequested))) emit recoveryRequested();
            else finishCheck(error);
            return;
        }
        if (error.isEmpty() && info.toMap().value("id").toString()!=user) error="expired";
        if (error.isEmpty() && rejected) checkedUntil=QDateTime::currentMSecsSinceEpoch()+10000;
        finishCheck(error);
    });
}

bool Cloud::renewSession(const QString &value,const QString &id,const QString &account) {
    // The caller has verified /me for this pair. Keep in-flight operations and
    // rate limits bound to the same account across a credential rotation.
    if (!connected() || account!=user || value.isEmpty() || id.isEmpty()) return false;
    token=value;
    client=id;
    ++credentialVersion;
    checkedUntil=0;
    recent.clear();
    finishCheck({});
    return true;
}

void Cloud::recoveryFailed(const QString &error) {
    if (sessionStatus=="checking") finishCheck(error.isEmpty() ? QStringLiteral("expired") : error);
}

void Cloud::finishCheck(const QString &error) {
    const auto generation=serial;
    auto waiting=std::exchange(afterCheck,{});
    sessionStatus=error;
    emit sessionStateChanged();
    for (const auto &resume : std::as_const(waiting)) {
        if (generation!=serial) break;
        resume(error);
    }
}

int Cloud::writeDelay() const {
    return int(std::clamp<qint64>(limitedUntil.value("writes")-QDateTime::currentMSecsSinceEpoch(),0,INT_MAX));
}

void Cloud::fetch(QUrl url, Json done, const QByteArray &method, const QVariantMap &body,int timeout,bool retried) {
    if (!connected()) { done({},"login"); return; }
    if (sessionStatus=="checking") {
        afterCheck.append([this,url,done,method,body,timeout,retried](QString error) {
            if (error.isEmpty()) fetch(url,done,method,body,timeout,retried);
            else done({},error);
        });
        return;
    }
    if (!sessionStatus.isEmpty()) { done({},sessionStatus); return; }
    request(url,token,client,[this,done,generation=serial,version=credentialVersion,url,method,body,timeout,retried]
        (QVariant data,QString error) {
        if (generation!=serial) return;
        if (error!="expired") { done(std::move(data),std::move(error)); return; }
        if (retried) {
            done({},webLike(url,method) ? "like_401" : "denied");
            return;
        }
        const auto resume=[this,url,done,method,body,timeout,version](QString failure) {
            if (!failure.isEmpty()) done({},failure);
            else if (credentialVersion==version) done({},webLike(url,method) ? "like_401" : "denied");
            else fetch(url,done,method,body,timeout,true);
        };
        if (version!=credentialVersion || checkedUntil>QDateTime::currentMSecsSinceEpoch()) {
            resume({});
        } else if (sessionStatus.isEmpty() || sessionStatus=="checking") {
            afterCheck.append(resume);
            checkSession();
        } else {
            done({},sessionStatus);
        }
    },method,body,timeout);
}

void Cloud::request(QUrl url,const QString &token,const QString &client,Json done,
                    const QByteArray &method,const QVariantMap &body,int timeout) {
    const bool like=webLike(url,method);
    if (!validEndpoint(url) && !like) { done({},"unavailable"); return; }
    const auto bucket=rateBucket(url,method);
    if (limitedUntil.value(bucket)>QDateTime::currentMSecsSinceEpoch()) { done({},"limited"); return; }
    QUrlQuery q(url);
    q.removeAllQueryItems("client_id");
    q.addQueryItem("client_id",client);
    url.setQuery(q);
    const auto likeField=body.value("variables").toMap().value("like").toBool()
        ? QStringLiteral("likeTrack") : QStringLiteral("unlikeTrack");
    auto complete=[this,done,method,bucket,generation=serial,like,likeField]
        (int code,const QByteArray &retryAfter,QByteArray bytes) {
        if (generation!=serial) return;
        const auto data=QJsonDocument::fromJson(bytes);
        const auto errors=data.object().value("errors");
        if (like && code>=200 && code<300 && errors.isArray()) {
            for (const auto &error : errors.toArray()) {
                const auto kind=error.toObject().value("extensions").toObject().value("code").toString();
                if (kind=="UNAUTHENTICATED" || kind=="UNAUTHORIZED") { code=401; break; }
                if (kind=="FORBIDDEN") { code=403; break; }
                if (kind=="RATE_LIMITED" || kind=="TOO_MANY_REQUESTS") { code=429; break; }
            }
        }
        if (code==429)
            limitedUntil[bucket]=(std::max)(limitedUntil.value(bucket),retryDeadline(retryAfter));
        if (code<200 || code>=300) {
            if (like && code>=400 && code<500 && code!=401 && code!=408 && code!=429 && code!=499)
                done({},QStringLiteral("like_web_%1").arg(code));
            else done({},networkError(code));
            return;
        }
        bytes=bytes.trimmed();
        const auto trimmed=bytes.trimmed();
        if (!like && method!="GET" && (trimmed.isEmpty() || trimmed=="true")) {
            done({},{});
            return;
        }
        if (data.isNull() || data.object().contains("error") ||
            (!errors.isUndefined() && !errors.isNull() && (!errors.isArray() || !errors.toArray().isEmpty())) ||
            (like && !data.object().value("data").toObject().value(likeField).isObject())) {
            done({},method=="GET" ? "network" : "unverified");
            return;
        }
        done(data.toVariant(),{});
    };
    if (like && likeTransport && likeTransport(url,body,token,user,complete)) return;

    QNetworkRequest req(url);
    req.setTransferTimeout(timeout);
    if (method=="GET" && (timeout<15000 || url.path().startsWith("/media/")))
        req.setPriority(QNetworkRequest::HighPriority);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
    req.setAttribute(QNetworkRequest::CookieLoadControlAttribute,QNetworkRequest::Manual);
    req.setAttribute(QNetworkRequest::CookieSaveControlAttribute,QNetworkRequest::Manual);
    req.setRawHeader("Accept",like ? "application/graphql-response+json, application/json" : "application/json");
    req.setRawHeader("Authorization","OAuth "+token.toUtf8());
    req.setRawHeader("Origin","https://soundcloud.com");
    req.setRawHeader("Referer","https://soundcloud.com/");
    QByteArray payload;
    if (!body.isEmpty()) {
        req.setHeader(QNetworkRequest::ContentTypeHeader,"application/json");
        payload=QJsonDocument::fromVariant(body).toJson(QJsonDocument::Compact);
    } else if (method!="GET") req.setHeader(QNetworkRequest::ContentLengthHeader,0);
    auto *r=method=="GET" ? net->get(req) : net->sendCustomRequest(req,method,payload);
    QTimer::singleShot(timeout,r,[r] { if (!r->isFinished()) r->abort(); });
    connect(r,&QNetworkReply::readyRead,r,[r] {
        if (r->bytesAvailable()>32*1024*1024) r->abort();
    });
    connect(r,&QNetworkReply::finished,this,[r,complete=std::move(complete),like,method] {
        r->deleteLater();
        auto code=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (code>=200 && code<300 && r->error()!=QNetworkReply::NoError) code=0;
        if (like && QCoreApplication::applicationName()=="seWer Dev")
            qInfo().noquote()<<"[sc-like] qt"<<method<<code;
        complete(code,r->rawHeader("Retry-After"),code>=200 && code<300 ? r->readAll() : QByteArray{});
    });
}

namespace {
QVariant pageRows(const QVariant &reply) {
    return reply.typeId()==QMetaType::QVariantList ? reply : reply.toMap().value("collection");
}

bool nextPage(const QUrl &current,const QVariant &href,QUrl &next) {
    if (href.isNull()) return true;
    if (href.typeId()!=QMetaType::QString) return false;
    const auto text=href.toString();
    if (text.isEmpty()) return true;
    const QUrl link(text,QUrl::StrictMode);
    if (!link.isValid()) return false;
    next=current.resolved(link);
    if (!Cloud::validEndpoint(next) || next.path()!=current.path()) return false;
    // The request always adds the current client_id. It must not hide a cycle.
    QUrlQuery query(next);
    query.removeAllQueryItems("client_id");
    next.setQuery(query);
    return next!=current;
}
}

void Cloud::pages(const QUrl &url,int count,QVariantList accumulated,Json done,QSet<QUrl> visited) {
    if (count<=0 || visited.contains(url)) { done({},"network"); return; }
    // Artist previews and stations request only one page. A library snapshot
    // must reach the end before it can replace the last known good copy.
    const bool preview=count==1 && visited.isEmpty();
    visited.insert(url);
    fetch(url,[this,url,count,preview,visited=std::move(visited),items=std::move(accumulated),done]
          (QVariant response,QString error) mutable {
        if (!error.isEmpty()) { done({},error); return; }
        const auto rows=pageRows(response);
        if (rows.typeId()!=QMetaType::QVariantList) { done({},"network"); return; }
        items.append(rows.toList());
        QUrl next;
        if (!preview && !nextPage(url,response.toMap().value("next_href"),next)) { done({},"network"); return; }
        if (next.isEmpty()) { done(items,{}); return; }
        pages(next,count-1,std::move(items),done,std::move(visited));
    });
}

Tracks Cloud::mapTracks(const QVariantList &items) {
    Tracks tracks;
    for (const auto &row : items) {
        auto item=row.toMap();
        if (item.contains("track")) item=item.value("track").toMap();
        auto track=Track::fromCloud(item);
        if (track.valid() && !track.title.isEmpty()) {
            track.streamEndpoints=streams(item);
            tracks.append(std::move(track));
        }
    }
    return tracks;
}

void Cloud::likes(Result done) {
    pages(QUrl(origin+"/users/"+user+"/likes?limit=200"),100,{},[done](QVariant items,QString err) {
        if (!err.isEmpty()) { done({},err); return; }
        QVariantList tracks;
        QSet<QString> seen;
        for (const auto &row : items.toList()) {
            auto item=row.toMap();
            if (!item.value("playlist").isNull() || item.value("kind")=="playlist") continue;
            if (item.contains("track")) item=item.value("track").toMap();
            const auto id=item.value("id").toString();
            if (!validId(id) || item.value("title").toString().trimmed().isEmpty()) { done({},"network"); return; }
            if (seen.contains(id)) continue;
            seen.insert(id);
            tracks.append(item);
        }
        done(mapTracks(tracks),{});
    });
}

int Cloud::nextOffset(const QVariantMap &response,int offset) {
    const int count=response.value("collection").toList().size();
    if (count<=0 || offset<0 || offset>INT_MAX-count) return -1;
    const auto total=response.value("total_results",-1).toInt();
    if (total>=0 && offset+count>=total) return -1;
    if (response.contains("next_href") && response.value("next_href").toString().isEmpty()) return -1;
    if (!response.contains("next_href") && count<20 && total<0) return -1;
    return offset+count;
}

void Cloud::search(const QString &query,int offset,SearchResult done) {
    auto url=QUrl(origin+"/search/tracks?q="+QString::fromLatin1(QUrl::toPercentEncoding(query))+
                  "&limit=20&offset="+QString::number(std::max(0,offset)));
    fetch(url,[done,offset](QVariant data,QString err) {
        const auto response=data.toMap();
        if (err.isEmpty() && !response.contains("collection")) err="network";
        done(mapTracks(response.value("collection").toList()),nextOffset(response,offset),err);
    });
}

QVariantList Cloud::mapArtists(const QVariantList &items) {
    QVariantList result;
    QSet<QString> seen;
    for (const auto &row : items) {
        const auto data=row.toMap();
        const auto id=data.value("id",data.value("urn")).toString().remove(QRegularExpression("^soundcloud:users:"));
        const auto name=data.value("username").toString().simplified().left(160);
        if (!validId(id) || seen.contains(id) || name.isEmpty()) continue;
        result.append(QVariantMap{{"id",id},{"name",SearchText::artist(name)},
            {"avatar",cloudAsset(data.value("avatar_url").toString())},
            {"followers",qMax(0LL,data.value("followers_count").toLongLong())},
            {"verified",data.value("verified").toBool()}});
        seen.insert(id);
        if (result.size()==4) break;
    }
    return result;
}

void Cloud::artists(const QString &query,Json done) {
    pages(QUrl(origin+"/search/users?q="+QString::fromLatin1(QUrl::toPercentEncoding(query))+"&limit=4"),
          1,{},[done](QVariant rows,QString err){done(mapArtists(rows.toList()),err);});
}

void Cloud::artist(const QString &id,Json done) {
    if (!validId(id)) { done({},"unavailable"); return; }
    fetch(QUrl(origin+"/users/"+id),[id,done](QVariant row,QString err) {
        auto profile=mapArtists({row}).value(0).toMap();
        if (profile.value("id")!=id) { done({},err.isEmpty() ? "unavailable" : err); return; }
        done(profile,{});
    });
}

void Cloud::artistTracks(const QString &id,bool popular,QUrl next,ArtistResult done) {
    const QString path="/users/"+id+(popular ? "/toptracks" : "/tracks");
    if (!validId(id) || (!next.isEmpty() && next.path()!=path)) { done({},{},"unavailable"); return; }
    if (next.isEmpty()) next=QUrl(origin+path+"?limit=20");
    fetch(next,[path,next,done](QVariant data,QString err) {
        const auto map=data.toMap();
        if (data.typeId()!=QMetaType::QVariantList && !map.contains("collection") && err.isEmpty()) err="network";
        auto url=map.value("next_href").toUrl();
        if (!url.isEmpty()) url=next.resolved(url);
        if (!validEndpoint(url) || url.path()!=path || url==next) url.clear();
        done(mapTracks(map.value("collection",data).toList()),url,err);
    });
}

void Cloud::checkFollowing(const QString &id,Json done) {
    if (!validId(id) || id==user) { done({},"unavailable"); return; }
    followPage(id,++followSerial,QUrl(origin+"/users/"+user+"/followings?limit=200&linked_partitioning=1"),{},done);
}
void Cloud::followPage(const QString &id,int request,QUrl url,QSet<QUrl> visited,Json done) {
    if (visited.contains(url) || visited.size()>=50 || url.path()!="/users/"+user+"/followings") {
        done({},"network"); return;
    }
    visited.insert(url);
    fetch(url,[this,id,request,url,visited=std::move(visited),done](QVariant data,QString err) mutable {
        if (request!=followSerial) return;
        auto map=data.toMap();
        if (!err.isEmpty() || map.value("collection").typeId()!=QMetaType::QVariantList) {
            done({},err.isEmpty() ? "network" : err); return;
        }
        for (const auto &row : map.value("collection").toList()) {
            const auto account=row.toMap();
            if (account.value("id").toString()==id || account.value("urn").toString()=="soundcloud:users:"+id) {
                done(true,{}); return;
            }
        }
        const auto next=map.value("next_href").toUrl();
        if (next.isEmpty()) done(false,{});
        else followPage(id,request,url.resolved(next),std::move(visited),done);
    });
}
void Cloud::follow(const QString &id,bool enabled,Json done) {
    if (!validId(id) || id==user) { done({},"unavailable"); return; }
    fetch(QUrl(origin+"/me/followings/"+id),done,enabled ? "POST" : "DELETE");
}

void Cloud::related(const Track &track,Result done) {
    if (track.local() || !track.valid()) { done({},"no_track"); return; }
    pages(QUrl(origin+"/stations/soundcloud:track-stations:"+track.id+"/tracks?limit=50"),1,{},
          [done](QVariant rows,QString err){done(mapTracks(rows.toList()),err);});
}

QList<QUrl> Cloud::streams(const QVariantMap &data) {
    QList<QUrl> aac160,aac,progressive,hls;
    auto options=data.value("media").toMap().value("transcodings").toList();
    for (const auto &entry : options) {
        auto item=entry.toMap();
        auto type=item.value("format").toMap().value("protocol").toString();
        auto url=item.value("url").toUrl();
        if (!validEndpoint(url) || item.value("snipped").toBool()) continue;
        if (type=="progressive") progressive.append(url);
        if (type=="hls") {
            const auto preset=item.value("preset").toString();
            if (preset=="aac_160k") aac160.append(url);
            else if (preset.startsWith("aac_")) aac.append(url);
            else hls.append(url);
        }
    }
    auto optionsByPriority=aac160+aac+progressive+hls;
    QSet<QUrl> seen;
    optionsByPriority.removeIf([&seen](const QUrl &url) {
        if (seen.contains(url)) return true;
        seen.insert(url);
        return false;
    });
    return optionsByPriority;
}

void Cloud::fetchStream(const QUrl &url,Json done,int timeout) {
    // A click can overtake prefetch while SoundCloud is still resolving the
    // track. Share only the pending GET. Each consumer checks its own serial.
    auto &pending=resolving[url];
    if (pending) {
        pending->append(std::move(done));
        return;
    }
    pending=std::make_shared<QList<Json>>();
    pending->append(std::move(done));
    fetch(url,[this,url,callbacks=pending,generation=serial](QVariant data,QString error) {
        // A proxy reset may already have started another GET for this URL.
        if (resolving.value(url)==callbacks) resolving.remove(url);
        for (const auto &callback : std::as_const(*callbacks)) {
            if (serial!=generation) break;
            callback(data,error);
        }
    },"GET",{},timeout);
}

void Cloud::tryStream(QList<QUrl> urls,Url done,Probe probe,std::function<bool()> current,
                      QString previousFailure) {
    if (current && !current()) return;
    if (urls.isEmpty()) { done({},previousFailure.isEmpty() ? QStringLiteral("unavailable") : previousFailure); return; }
    auto first=urls.takeFirst();
    fetchStream(first,[this,urls,done,probe,current,previousFailure](QVariant reply,QString err){
        if (current && !current()) return;
        auto url=reply.toMap().value("url").toUrl();
        if (err.isEmpty() && Media::validPlaybackUrl(url)) {
            if (!probe) { done(url,{}); return; }
            // A valid redirect does not guarantee that the CDN serves decodable audio.
            probe(url,!urls.isEmpty(),[this,urls,done,probe,current,url](bool ok) {
                if (current && !current()) return;
                if (ok) done(url,{});
                else tryStream(urls,done,probe,current,"decode");
            });
            return;
        }
        if (err=="expired" || err=="limited" || err=="login") { done({},err); return; }
        // A missing variant does not prove that the entire track is unavailable.
        // In particular, auto-advance must not drop a row after a transient fault.
        const auto failure=err=="network" || previousFailure.isEmpty() ? err : previousFailure;
        tryStream(urls,done,probe,current,failure);
    },urls.isEmpty() ? 15000 : 2400);
}

void Cloud::waveform(const Track &track,Url done) {
    if (!track.valid() || track.local()) { done({},"no_track"); return; }
    fetch(QUrl(origin+"/tracks/"+track.id),[done](QVariant data,QString err) {
        done(QUrl(cloudAsset(data.toMap().value("waveform_url").toString())),err);
    });
}

void Cloud::resolve(const Track &track,Url done,Probe probe,std::function<bool()> current) {
    if (!track.valid()) { done({},"no_track"); return; }
    if (track.local()) { done(QUrl::fromLocalFile(track.path),{}); return; }
    // Only reuse a signed URL if the caller can verify decoded audio and retry.
    if (probe && connected()) {
        const auto now=QDateTime::currentMSecsSinceEpoch();
        const auto cached=recent.take(track.id);
        auto complete=[this,id=track.id,done,generation=serial](QUrl url,QString error) {
            if (generation!=serial) return;
            if (error.isEmpty() && !url.isEmpty()) {
                if (recent.size()>=24) recent.erase(recent.begin());
                recent.insert(id,{url,QDateTime::currentMSecsSinceEpoch()+90000});
            }
            done(url,error);
        };
        if (cached.expires>now && !cached.url.isEmpty()) {
            probe(cached.url,true,[this,track,cached,done,probe,current,generation=serial](bool ok) {
                if (generation!=serial || (current && !current())) return;
                if (ok) { recent.insert(track.id,cached); done(cached.url,{}); }
                else resolve(track,done,probe,current);
            });
            return;
        }
        done=complete;
    }
    const auto fresh=[this,id=track.id,previous=track.streamEndpoints,done,probe,current](QString originalError) {
        fetchStream(QUrl(origin+"/tracks/"+id),[this,previous,done,originalError,probe,current](QVariant value,QString err) {
            if (current && !current()) return;
            if (!err.isEmpty()) { done({},err); return; }
            auto options=streams(value.toMap());
            options.removeIf([&](const QUrl &url) { return previous.contains(url); });
            if (options.isEmpty() && !originalError.isEmpty()) { done({},originalError); return; }
            tryStream(std::move(options),done,probe,current);
        });
    };
    if (track.streamEndpoints.isEmpty()) { fresh({}); return; }
    tryStream(track.streamEndpoints,[fresh,done](QUrl url,QString error) {
        if (error=="unavailable" || error=="denied") fresh(error);
        else done(std::move(url),std::move(error));
    },probe,current);
}

void Cloud::setLike(const Track &t,bool liked,Json done) {
    if (!t.valid() || t.local()) { done({},"no_track"); return; }
    static const auto query=QStringLiteral(R"GQL(
        mutation ToggleTrackLike($trackUrn: ID!, $like: Boolean!) {
            likeTrack(payload: {trackUrn: $trackUrn}) @include(if: $like) { __typename }
            unlikeTrack(payload: {trackUrn: $trackUrn}) @skip(if: $like) { __typename }
        }
    )GQL");
    const QVariantMap variables{{"trackUrn","soundcloud:tracks:"+t.id},{"like",liked}};
    fetch(QUrl("https://graph.soundcloud.com/graphql"),std::move(done),"POST",
          {{"operationName","ToggleTrackLike"},{"query",query},{"variables",variables}});
}

void Cloud::playlists(Json done) {
    pages(QUrl(origin+"/users/"+user+"/playlists?limit=50"),10,{},[this,done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},err); return; }
        pages(QUrl(origin+"/users/"+user+"/playlist_likes?limit=50"),10,{},[this,data,done](QVariant likes,QString) {
            QVariantList rows=data.toList();
            rows.append(likes.toList());
            QVariantList result;
            QSet<QString> seen;
            for (const auto &r : std::as_const(rows)) {
                auto p=r.toMap();
                if (p.contains("playlist")) p=p.value("playlist").toMap();
                const bool own=p.value("user_id",p.value("user").toMap().value("id")).toString()==user;
                const auto id=p.value("id").toString();
                if (seen.contains(id) || !validId(id) || p.value("is_album").toBool() ||
                    p.value("set_type")=="album") continue;
                seen.insert(id);
                result << QVariantMap{{"id",id},{"title",p.value("title")},{"own",own},
                                      {"owner",p.value("user").toMap().value("username")},{"count",p.value("track_count")},
                                      {"cover",cloudAsset(p.value("artwork_url").toString()).replace("-large.","-t500x500.")}};
            }
            done(result,{});
        });
    });
}

void Cloud::playlistTracks(const QString &id, Result done) {
    if (!validId(id)) { done({},"unavailable"); return; }
    pages(QUrl(origin+"/playlists/"+id+"/tracks?limit=200"),10,{},[this,id,done](QVariant rows,QString err) {
        if (!rows.toList().isEmpty()) { hydrate(rows.toList(),0,done); return; }
        if (!err.isEmpty() && err!="unavailable") { done({},err); return; }
        fetch(QUrl(origin+"/playlists/"+id),[this,done](QVariant row,QString error) {
            if (!error.isEmpty()) { done({},error); return; }
            hydrate(row.toMap().value("tracks").toList(),0,done);
        });
    });
}

void Cloud::hydrate(QVariantList rows,int start,Result done) {
    QStringList ids;
    int end=start;
    for (;end<rows.size() && ids.size()<25;++end) {
        auto row=rows.at(end).toMap();
        auto id=row.value("id").toString();
        if (validId(id) && row.value("title").toString().isEmpty()) ids << id;
    }
    if (ids.isEmpty()) { done(mapTracks(rows),{}); return; }
    fetch(QUrl(origin+"/tracks?ids="+ids.join(',')),[this,rows=std::move(rows),start,end,done](QVariant raw,QString err) mutable {
        if (!err.isEmpty()) { done({},err); return; }
        QHash<QString,QVariant> byId;
        auto items=raw.toMap().value("collection",raw).toList();
        for (const auto &item : items) byId.insert(item.toMap().value("id").toString(),item);
        for (int i=start;i<end;++i) {
            auto id=rows.at(i).toMap().value("id").toString();
            if (byId.contains(id)) rows[i]=byId.value(id);
        }
        hydrate(std::move(rows),end,done);
    });
}

QVariantList Cloud::trackIds(const Tracks &tracks) {
    QVariantList ids;
    for (const auto &t : tracks) {
        bool ok=false;
        const auto id=t.id.toLongLong(&ok);
        if (!ok || id<=0 || t.local() || !t.valid()) return {};
        ids.append(id);
    }
    return ids;
}

QString Cloud::validateList(const QVariantMap &data,const QString &account,const QString &id,
                            const QString &title,const Tracks &expected) {
    if (!validId(account) || !validId(id) || data.value("id").toString()!=id ||
        data.value("user_id",data.value("user").toMap().value("id")).toString()!=account ||
        data.value("is_album").toBool() || data.value("set_type")=="album") return "denied";
    const auto raw=data.value("tracks");
    const auto rows=raw.toList();
    if (raw.typeId()!=QMetaType::QVariantList || data.value("track_count",-1).toInt()!=rows.size())
        return "list_incomplete";
    if (data.value("title").toString()!=title || rows.size()!=expected.size()) return "list_changed";
    for (int i=0;i<rows.size();++i) {
        const auto key=rows.at(i).toMap().value("id").toString();
        if (!validId(key)) return "list_incomplete";
        if (expected.at(i).local() || expected.at(i).id!=key) return "list_changed";
    }
    return {};
}

void Cloud::editList(const QString &id,ListResult done) {
    if (!validId(id)) { done({},{},"unavailable"); return; }
    fetch(QUrl(origin+"/playlists/"+id),[this,id,done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},{},err); return; }
        const auto raw=data.toMap();
        const auto rows=raw.value("tracks").toList();
        hydrate(rows,0,[this,id,raw,done](Tracks tracks,QString err) {
            if (err.isEmpty()) err=validateList(raw,user,id,raw.value("title").toString(),tracks);
            if (!err.isEmpty()) { done({},{},err=="list_changed" ? "list_incomplete" : err); return; }
            done(raw,std::move(tracks),{});
        });
    });
}

void Cloud::updateList(const QString &id,const QString &title,const Tracks &tracks,
                       const QString &prior,const Tracks &original,bool remove,Json done) {
    const auto ids=trackIds(tracks);
    if (ids.size()!=tracks.size()) { done({},"cloud_only"); return; }
    if ((remove && id.isEmpty()) || (!remove && title.trimmed().isEmpty()) || (!id.isEmpty() && !validId(id))) {
        done({},"unavailable"); return;
    }
    auto verify=[this,id,title,tracks,done](QVariant response,QString err) {
        if (!err.isEmpty()) { done({},err); return; }
        auto key=id.isEmpty() ? response.toMap().value("id").toString() : id;
        if (!validId(key)) { done({},"list_unverified"); return; }
        fetch(QUrl(origin+"/playlists/"+key),[this,key,title,tracks,done](QVariant check,QString error) {
            if (!error.isEmpty() || !validateList(check.toMap(),user,key,title,tracks).isEmpty()) {
                done(key,"list_unverified"); return;
            }
            done(key,{});
        });
    };
    if (id.isEmpty()) {
        const QVariantMap playlist{{"title",title},{"tracks",ids},{"sharing","private"}};
        fetch(QUrl(origin+"/playlists"),verify,"POST",{{"playlist",playlist}});
        return;
    }
    const QUrl endpoint(origin+"/playlists/"+id);
    fetch(endpoint,[this,endpoint,id,prior,original,title,ids,remove,verify,done](QVariant data,QString err) {
        auto raw=data.toMap();
        if (err.isEmpty()) err=validateList(raw,user,id,prior,original);
        if (!err.isEmpty()) { done({},err); return; }
        if (remove) { fetch(endpoint,done,"DELETE"); return; }
        raw["title"]=title;
        raw["tracks"]=ids;
        raw["track_count"]=int(ids.size());
        fetch(endpoint,verify,"PUT",{{"playlist",raw}});
    });
}

void Cloud::savePlaylist(const QString &id,const QString &name,const Tracks &tracks,Json done) {
    if (!id.isEmpty()) { done({},"denied"); return; }
    updateList({},name.trimmed(),tracks,{},{},false,done);
}

void Cloud::artwork(const QString &id,const QByteArray &image,Json done) {
    if (!validId(id) || image.isEmpty()) { done({},"art_error"); return; }
    fetch(QUrl(origin+"/playlists/soundcloud:playlists:"+id+"/artwork"),done,"PUT",
          {{"image_data",QString::fromLatin1(image.toBase64())}});
}

void Cloud::recommendations(const QString &id,Result done) {
    if (!validId(id)) { done({},"unavailable"); return; }
    pages(QUrl(origin+"/stations/soundcloud:playlist-stations:"+id+"/tracks?limit=50"),1,{},
          [done](QVariant rows,QString err){done(mapTracks(rows.toList()),err);});
}

void Cloud::downloadFormat(const QString &id,Json done) {
    if (!validId(id)) { done({},"no_track"); return; }
    // Only the original file made downloadable by the uploader.
    fetch(QUrl(origin+"/tracks/"+id),[done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},err); return; }
        auto info=data.toMap();
        if (!info.value("downloadable").toBool() || !info.value("has_downloads_left",true).toBool()) {
            done({},"no_download"); return;
        }
        auto extension=info.value("original_format").toString().toLower();
        static const QRegularExpression format("^(mp3|wav|flac|ogg|opus|aac|wma|m4a|aiff)$");
        if (!format.match(extension).hasMatch()) { done({},"format"); return; }
        done(extension,{});
    });
}

void Cloud::download(const QString &id,const QString &target,Json done,
                     std::function<void(qint64,qint64)> progress) {
    const QFileInfo file(target);
    if (!validId(id)) { done({},"no_track"); return; }
    if (!file.isAbsolute() || !file.dir().exists()) { done({},"folder"); return; }
    if (file.exists()) { done({},"file_exists"); return; }
    fetch(QUrl(origin+"/tracks/"+id+"/download"),[this,target,done,progress](QVariant reply,QString err) {
        auto url=reply.toMap().value("redirectUri").toUrl();
        if (!err.isEmpty() || !Media::validPlaybackUrl(url) || !url.host().endsWith(".sndcdn.com")) {
            done({},err.isEmpty() ? "no_download" : err);
            return;
        }
        auto out=std::make_shared<QTemporaryFile>(QFileInfo(target).dir().filePath(".sewer-XXXXXX"));
        if (!out->open()) { done({},"folder"); return; }
        QNetworkRequest req(url);
        req.setTransferTimeout(30000);
        auto *r=net->get(req);
        connect(r,&QNetworkReply::downloadProgress,this,progress);
        connect(r,&QNetworkReply::readyRead,r,[r,out] {
            auto bytes=r->readAll();
            if (out->size()+bytes.size()>512*1024*1024 || out->write(bytes)!=bytes.size()) r->abort();
        });
        connect(r,&QNetworkReply::finished,this,[this,generation=serial,r,done,out,target] {
            r->deleteLater();
            if (generation!=serial) return;
            if (r->error()!=QNetworkReply::NoError) { done({},"network"); return; }
            if (!out->flush() || !out->seek(0)) { done({},"folder"); return; }
            const auto header=out->peek(256).trimmed();
            if (!out->size() || header.startsWith('{') || header.startsWith('[') ||
                header.startsWith('<') || header.startsWith("#EXTM3U")) { done({},"not_audio"); return; }
            out->close();
            if (!out->rename(target)) { done({},QFileInfo::exists(target) ? "file_exists" : "folder"); return; }
            out->setAutoRemove(false);
            done(target,{});
        });
    });
}
