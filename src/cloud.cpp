#include "cloud.h"
#include "hls.h"
#include "media.h"
#include "searchtext.h"
#include <QCoreApplication>
#include <QDebug>
#include <QFileInfo>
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
#include <cstring>
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/channel_layout.h>
#include <libavutil/opt.h>
#include <libswresample/swresample.h>
}
#include <vector>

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
        done(QVariantMap{{"id",id},{"name",name},{"avatar",cloudAsset(info.value("avatar_url").toString())}},{});
    },"GET",{},5000);
}

void Cloud::setSession(QString value,QString id,QString account,QString name,QString avatar) {
    resetStreams();
    ++serial;
    ++followSerial;
    ++credentialVersion;
    afterCheck.clear();
    queuedWrites.clear();
    writing=false;
    const bool notify=!sessionStatus.isEmpty();
    sessionStatus.clear();
    checkedUntil=0;
    limitedUntil.clear();
    token=std::move(value);
    client=std::move(id);
    user=std::move(account);
    displayName=std::move(name);
    avatarPending=false;
    avatarUrl=std::move(avatar);
    emit avatarChanged();
    if (notify) emit sessionStateChanged();
}

void Cloud::requestAccountAvatar() {
    if (!connected() || avatarPending || !avatarUrl.isEmpty() || !sessionStatus.isEmpty()) return;
    avatarPending=true;
    artist(user,[this,generation=serial](QVariant profile,QString error) {
        if (generation!=serial) return;
        avatarPending=false;
        if (!error.isEmpty() || !avatarUrl.isEmpty()) return;
        avatarUrl=profile.toMap().value("avatar").toString();
        if (!avatarUrl.isEmpty()) emit avatarChanged();
    });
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
        const auto avatar=info.toMap().value("avatar").toString();
        if (error.isEmpty() && !avatar.isEmpty() && avatar!=avatarUrl) {
            avatarUrl=avatar;
            emit avatarChanged();
        }
        if (error.isEmpty() && rejected) checkedUntil=QDateTime::currentMSecsSinceEpoch()+10000;
        finishCheck(error);
    });
}

bool Cloud::renewSession(const QString &value,const QString &id,const QString &account,const QString &avatar) {
    // The caller has verified /me for this pair. Keep in-flight operations and
    // rate limits bound to the same account across a credential rotation.
    if (!connected() || account!=user || value.isEmpty() || id.isEmpty()) return false;
    token=value;
    client=id;
    ++credentialVersion;
    checkedUntil=0;
    recent.clear();
    variants.clear();
    if (!avatar.isEmpty() && avatar!=avatarUrl) {
        avatarUrl=avatar;
        emit avatarChanged();
    }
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

int Cloud::searchDelay() const {
    return int(std::clamp<qint64>(limitedUntil.value("search")-QDateTime::currentMSecsSinceEpoch(),0,INT_MAX));
}

void Cloud::fetch(QUrl url, Json done, const QByteArray &method, const QVariantMap &body,int timeout,bool retried) {
    if (!connected()) { done({},"login"); return; }
    // The shared WebView has one reply slot. Recheck credentials and rate
    // limits when the previous operation completes. setSession drops the queue.
    if (method!="GET" && writing) {
        queuedWrites.append([this,url,done,method,body,timeout,retried] {
            fetch(url,done,method,body,timeout,retried);
        });
        return;
    }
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
    const bool playbackRequest=resolving.contains(url);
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
            if (code==403 && bytes=="verification_cancelled")
                done({},"verification_cancelled");
            else if (code==403 && bytes=="verification_required")
                done({},like ? "like_verification" : "verification_required");
            else if (like && code>=400 && code<500 && code!=401 && code!=408 && code!=429 && code!=499)
                done({},QStringLiteral("like_web_%1").arg(code));
            else done({},networkError(code));
            return;
        }
        const auto trimmed=bytes.trimmed();
        if (!like && method!="GET" && (trimmed.isEmpty() || trimmed=="true")) {
            done({},{});
            return;
        }
        if (like) {
            const auto payload=data.object().value("data").toObject().value(likeField).toObject();
            const auto type=payload.value("__typename").toString();
            if (type.isEmpty() || type.endsWith("Error")) { done({},"unverified"); return; }
        }
        if (data.isNull() || data.object().contains("error") ||
            (!errors.isUndefined() && !errors.isNull() && (!errors.isArray() || !errors.toArray().isEmpty()))) {
            done({},method=="GET" ? "network" : "unverified");
            return;
        }
        done(data.toVariant(),{});
    };
    if (method!="GET" && writeTransport) {
        writing=true;
        auto finish=[this,complete,generation=serial](int status,QByteArray retry,QByteArray response) {
            complete(status,retry,std::move(response));
            if (generation!=serial) return;
            writing=false;
            while (!writing && !queuedWrites.isEmpty()) queuedWrites.takeFirst()();
        };
        if (writeTransport(url,method,body,token,user,finish)) return;
        writing=false;
    }

    QNetworkRequest req(url);
    req.setTransferTimeout(timeout);
    if (method=="GET" && (playbackRequest || timeout<15000 || url.path().startsWith("/media/")))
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
    connect(r,&QNetworkReply::finished,this,[r,complete=std::move(complete),like,method,done,generation=serial,this] {
        r->deleteLater();
        if (generation!=serial) return;
        auto code=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        // Never forward the authenticated API request to the file host.
        if (method=="GET" && r->url().path().endsWith("/download") &&
            (code==301 || code==302 || code==303 || code==307 || code==308) &&
            r->error()==QNetworkReply::NoError) {
            const auto location=r->attribute(QNetworkRequest::RedirectionTargetAttribute).toUrl();
            done(QVariantMap{{"redirectUri",r->url().resolved(location)}},{});
            return;
        }
        if (code>=200 && code<300 && r->error()!=QNetworkReply::NoError) code=0;
        if (like && (code<200 || code>=300) && QCoreApplication::applicationName()=="seWer Dev")
            qInfo().noquote()<<"[sc-like] qt"<<method<<code;
        const auto bytes=code>=200 && code<300 ? r->readAll() : QByteArray{};
        complete(code,r->rawHeader("Retry-After"),bytes);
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

QString userId(const QVariantMap &row) {
    static const auto prefix=QStringLiteral("soundcloud:users:");
    auto id=row.value("id").toString();
    if (id.isEmpty()) id=row.value("urn").toString();
    if (id.startsWith(prefix)) id.remove(0,prefix.size());
    return id;
}
}

void Cloud::streamPage(QUrl next,StreamPage done) {
    if (next.isEmpty()) next=QUrl(origin+"/stream?limit=30&linked_partitioning=1");
    if (!validEndpoint(next) || next.path()!="/stream") { done({},{},"unavailable"); return; }
    fetch(next,[next,done=std::move(done)](QVariant response,QString error) {
        if (!error.isEmpty()) { done({},{},error); return; }
        const auto page=response.toMap();
        const auto rows=page.value("collection");
        QUrl continuation;
        if (rows.typeId()!=QMetaType::QVariantList ||
            !nextPage(next,page.value("next_href"),continuation)) {
            done({},{},"feed_format");
            return;
        }
        if (!continuation.isEmpty()) {
            QUrlQuery query(continuation);
            query.removeAllQueryItems("oauth_token");
            query.removeAllQueryItems("access_token");
            continuation.setQuery(query);
            if (continuation==next) { done({},{},"feed_format"); return; }
        }
        done(rows.toList(),continuation,{});
    });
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
        QUrl next;
        if (!preview && !nextPage(url,response.toMap().value("next_href"),next)) { done({},"network"); return; }
        // The restored queue has IDs but no playback endpoints. Make the
        // newest likes useful as soon as page one arrives, without waiting
        // for the whole library or persisting any URLs in the profile.
        if (visited.size()==1 && url.path()=="/users/"+user+"/likes") {
            const auto page=rows.toList();
            const auto limit=std::min(page.size(),variants.maxCost());
            for (qsizetype i=limit; i>0; --i) {
                auto item=page.at(i-1).toMap();
                if (item.contains("playlist") || item.value("kind")=="playlist") continue;
                if (item.contains("track")) item=item.value("track").toMap();
                const auto id=item.value("id").toString();
                if (!validId(id) || item.value("title").toString().trimmed().isEmpty()) continue;
                auto options=streams(item);
                if (!options.isEmpty()) variants.insert(id,new QList<QUrl>(std::move(options)));
            }
        }
        items.append(rows.toList());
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
            if (item.contains("playlist") || item.value("kind")=="playlist" ||
                (item.contains("track") && item.value("track").isNull())) continue;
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

void Cloud::search(const QString &query,int offset,SearchResult done,bool playableOnly) {
    offset=std::max(0,offset);
    auto url=QUrl(origin+"/search/tracks?q="+QString::fromLatin1(QUrl::toPercentEncoding(query))+
                  "&limit=20&offset="+QString::number(offset));
    fetch(url,[done,offset,playableOnly](QVariant data,QString err) {
        const auto response=data.toMap();
        const auto rows=response.value("collection");
        if (!err.isEmpty()) { done({},-1,err); return; }
        if (rows.typeId()!=QMetaType::QVariantList) { done({},-1,"network"); return; }
        auto items=rows.toList();
        if (playableOnly) {
            items.removeIf([](const QVariant &row) {
                const auto item=row.toMap();
                const auto access=item.value("access").toString().toLower();
                const auto policy=item.value("policy").toString().toUpper();
                return (!access.isEmpty() && access!="playable") || policy=="BLOCK" || policy=="SNIP" ||
                       !item.value("streamable",true).toBool() || item.value("snipped").toBool();
            });
        }
        auto tracks=mapTracks(items);
        if (playableOnly) tracks.removeIf([](const Track &t){return t.streamEndpoints.isEmpty();});
        done(std::move(tracks),nextOffset(response,offset),{});
    });
}

void Cloud::searchPlaylists(const QString &query,int offset,PlaylistPage done) {
    const auto url=QUrl(origin+"/search/playlists?q="+QString::fromLatin1(QUrl::toPercentEncoding(query))+
                        "&limit=20&offset="+QString::number(offset));
    fetch(url,[this,done,offset](QVariant data,QString err) {
        const auto response=data.toMap();
        const auto rows=response.value("collection");
        if (!err.isEmpty()) { done({},-1,err); return; }
        if (rows.typeId()!=QMetaType::QVariantList) { done({},-1,"network"); return; }
        QVariantList result;
        for (const auto &row : rows.toList()) {
            const auto p=row.toMap();
            auto id=p.value("id",p.value("urn")).toString();
            if (id.startsWith("soundcloud:playlists:")) id=id.section(':',-1);
            const auto title=p.value("title").toString().simplified();
            if (!validId(id) || title.isEmpty() || p.value("is_album").toBool() ||
                p.value("set_type")=="album") continue;
            auto cover=cloudAsset(p.value("artwork_url").toString());
            if (cover.isEmpty()) {
                for (const auto &track : p.value("tracks").toList()) {
                    cover=cloudAsset(track.toMap().value("artwork_url").toString());
                    if (!cover.isEmpty()) break;
                }
            }
            result.append(QVariantMap{{"id",id},{"title",title},
                {"own",p.value("user_id",userId(p.value("user").toMap())).toString()==user},
                {"owner",p.value("user").toMap().value("username").toString()},
                {"count",p.value("track_count",-1).toInt()},
                {"cover",cover.replace("-large.","-t500x500.")}});
        }
        done(result,nextOffset(response,offset),{});
    });
}

QVariantList Cloud::mapArtists(const QVariantList &items) {
    QVariantList result;
    QSet<QString> seen;
    for (const auto &row : items) {
        const auto data=row.toMap();
        const auto id=userId(data);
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
    searchUsers(query,4,[done](QVariant rows,QString err){done(mapArtists(rows.toList()),err);});
}

void Cloud::searchUsers(const QString &query,int limit,Json done) {
    pages(QUrl(origin+"/search/users?q="+QString::fromLatin1(QUrl::toPercentEncoding(query))+
               "&limit="+QString::number(limit)),1,{},std::move(done));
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
    fetch(next,[next,done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},{},err); return; }
        const auto rows=pageRows(data);
        QUrl url;
        if (rows.typeId()!=QMetaType::QVariantList || !nextPage(next,data.toMap().value("next_href"),url)) {
            done({},{},"network"); return;
        }
        done(mapTracks(rows.toList()),url,{});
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
            const auto account=userId(row.toMap());
            if (!validId(account)) { done({},"network"); return; }
            if (account==id) { done(true,{}); return; }
        }
        QUrl next;
        if (!nextPage(url,map.value("next_href"),next)) { done({},"network"); return; }
        if (next.isEmpty()) done(false,{});
        else followPage(id,request,next,std::move(visited),done);
    });
}
void Cloud::follow(const QString &id,bool enabled,Json done) {
    if (!validId(id) || id==user) { done({},"unavailable"); return; }
    fetch(QUrl(origin+"/me/followings/"+id),done,enabled ? "POST" : "DELETE");
}

namespace {
Cloud::Json verifyLikeIds(QString prefix,QString id,bool liked,QString failure,Cloud::Json done) {
    return [prefix,id,liked,failure,done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},failure); return; }
        bool found=false;
        for (const auto &row : data.toList()) {
            auto key=row.toString();
            if (key.startsWith(prefix)) key.remove(0,prefix.size());
            if (!validId(key)) { done({},failure); return; }
            if (key==id) found=true;
        }
        if (found==liked) done(found,{});
        else done({},failure);
    };
}
}

void Cloud::setPlaylistLike(const QString &id,bool liked,Json done) {
    if (!validId(user) || !validId(id)) { done({},"unavailable"); return; }
    fetch(QUrl(origin+"/users/"+user+"/playlist_likes/"+id),[this,id,liked,done](QVariant,QString err) {
        // The website can return HTTP 200 with a JSON scalar for both verbs.
        // Check the account's IDs, including on an ambiguous transport failure.
        if (!err.isEmpty() && err!="unverified" && err!="network") { done({},err); return; }
        pages(QUrl(origin+"/me/playlist_likes/ids?limit=200"),100,{},
              verifyLikeIds("soundcloud:playlists:",id,liked,"unverified",done));
    },liked ? "PUT" : "DELETE");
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

static bool protectedStreamsOnly(const QVariantMap &info) {
    if (info.value("policy")!="ALLOW" || !info.value("streamable").toBool()) return false;
    bool found=false;
    const auto variants=info.value("media").toMap().value("transcodings").toList();
    for (const auto &entry : variants) {
        const auto item=entry.toMap();
        if (item.value("snipped").toBool() || !Cloud::validEndpoint(item.value("url").toUrl())) continue;
        const auto protocol=item.value("format").toMap().value("protocol").toString();
        if (protocol!="cbc-encrypted-hls" && protocol!="ctr-encrypted-hls") return false;
        found=true;
    }
    return found;
}

void Cloud::fetchStream(const QUrl &url,Json done,int timeout,bool rerouted) {
    // A click can overtake prefetch while SoundCloud is still resolving the
    // track. Share only the pending GET. Each consumer checks its own serial.
    auto &pending=resolving[url];
    if (pending) {
        pending->append(std::move(done));
        return;
    }
    pending=std::make_shared<QList<Json>>();
    pending->append(std::move(done));
    const auto notify=[this,callbacks=pending,generation=serial](QVariant data,QString error) {
        for (const auto &callback : std::as_const(*callbacks)) {
            if (serial!=generation) break;
            callback(data,error);
        }
    };
    fetch(url,[this,url,callbacks=pending,notify,timeout,rerouted](QVariant data,QString error) {
        if (resolving.value(url)!=callbacks) {
            // A proxy reset invalidated this URL. Join the new GET if possible.
            if (rerouted) notify({},"network");
            else fetchStream(url,notify,timeout,true);
            return;
        }
        resolving.remove(url);
        notify(data,error);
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
        if (err.isEmpty()) err=previousFailure.isEmpty() ? QStringLiteral("network") : previousFailure;
        const auto failure=err=="network" || previousFailure.isEmpty() ? err : previousFailure;
        tryStream(urls,done,probe,current,failure);
    },urls.isEmpty() ? 15000 : 2400);
}

void Cloud::waveform(const Track &track,Url done) {
    if (!track.valid() || track.local()) { done({},"no_track"); return; }
    fetchStream(QUrl(origin+"/tracks/"+track.id),[this,id=track.id,done](QVariant data,QString err) {
        if (err.isEmpty()) {
            auto options=streams(data.toMap());
            if (!options.isEmpty()) variants.insert(id,new QList<QUrl>(std::move(options)));
        }
        done(QUrl(cloudAsset(data.toMap().value("waveform_url").toString())),err);
    });
}

void Cloud::trackByLink(const QString &link,Result done) {
    const auto canonical=soundCloudTrackPermalink(link);
    if (canonical.isEmpty()) { done({},"unavailable"); return; }
    QUrl url(origin+"/resolve");
    QUrlQuery query;
    query.addQueryItem("url",canonical);
    url.setQuery(query);
    fetch(url,[done,canonical](QVariant data,QString error) {
        if (!error.isEmpty()) { done({},error); return; }
        auto tracks=mapTracks({data});
        if (data.toMap().value("kind")!="track" || tracks.size()!=1 ||
            tracks.front().permalink!=canonical) { done({},"unavailable"); return; }
        done(std::move(tracks),{});
    });
}

void Cloud::resolve(const Track &track,Url done,Probe probe,std::function<bool()> current) {
    if (!track.valid()) { done({},"no_track"); return; }
    if (track.local()) { done(QUrl::fromLocalFile(track.path),{}); return; }
    // Only reuse a signed URL if the caller can verify decoded audio and retry.
    if (probe && connected()) {
        const auto now=QDateTime::currentMSecsSinceEpoch();
        const auto cached=recent.value(track.id);
        if (cached.expires<=now) recent.remove(track.id);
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
                if (ok) { done(cached.url,{}); return; }
                // A cancelled switch has not proved that the URL is stale.
                // Evict only the exact attempt that actually failed.
                if (recent.value(track.id).url==cached.url) recent.remove(track.id);
                resolve(track,done,probe,current);
            });
            return;
        }
        done=complete;
    }
    // Profile snapshots omit transient API endpoints. Reuse those learned
    // this session, including when a click overtakes a speculative request.
    auto endpoints=track.streamEndpoints;
    if (endpoints.isEmpty()) {
        if (const auto *known=variants.object(track.id)) endpoints=*known;
    } else variants.insert(track.id,new QList<QUrl>(endpoints));
    const auto fresh=[this,id=track.id,previous=endpoints,done,probe,current](QString originalError) {
        variants.remove(id);
        fetchStream(QUrl(origin+"/tracks/"+id),[this,id,previous,done,originalError,probe,current](QVariant value,QString err) {
            if (current && !current()) return;
            if (!err.isEmpty()) { done({},err); return; }
            const auto info=value.toMap();
            if (info.value("media").toMap().value("transcodings").typeId()!=QMetaType::QVariantList) {
                done({},info.value("streamable")==false || info.value("policy")=="BLOCK" ? "unavailable" : "network");
                return;
            }
            auto options=streams(info);
            if (options.isEmpty() && protectedStreamsOnly(info)) { done({},"stream_protected"); return; }
            if (!options.isEmpty()) variants.insert(id,new QList<QUrl>(options));
            options.removeIf([&](const QUrl &url) { return previous.contains(url); });
            if (options.isEmpty() && !originalError.isEmpty()) { done({},originalError); return; }
            tryStream(std::move(options),done,probe,current);
        });
    };
    if (endpoints.isEmpty()) { fresh({}); return; }
    tryStream(std::move(endpoints),[fresh,done](QUrl url,QString error) {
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
    auto reconcile=[this,id=t.id,liked,done=std::move(done)](QVariant result,QString error) {
        if (error!="like_web_403" && error!="like_verification" && error!="unverified") {
            done(result,error);
            return;
        }
        // A stale local snapshot may already disagree with the account.
        // Read back the state before rolling back. Never replay a refused write.
        pages(QUrl(origin+"/me/track_likes/ids?limit=200"),100,{},
              verifyLikeIds("soundcloud:tracks:",id,liked,error,done));
    };
    fetch(QUrl("https://graph.soundcloud.com/graphql"),std::move(reconcile),"POST",
          {{"operationName","ToggleTrackLike"},{"query",query},{"variables",variables}});
}

namespace {
bool completePlaylist(const QVariantMap &data) {
    const auto tracks=data.value("tracks");
    bool ok=false;
    const auto count=data.value("track_count").toString().toLongLong(&ok);
    return tracks.typeId()==QMetaType::QVariantList && ok && count==tracks.toList().size();
}

QString editablePlaylist(const QVariantMap &data,const QString &account,const QString &id) {
    if (!validId(account) || !validId(id) || data.value("id").toString()!=id ||
        data.value("user_id",data.value("user").toMap().value("id")).toString()!=account ||
        data.value("is_album").toBool() || data.value("set_type")=="album") return "denied";
    if (!completePlaylist(data) || data.value("title").toString().trimmed().isEmpty()) return "list_incomplete";
    for (const auto &row : data.value("tracks").toList())
        if (!validId(row.toMap().value("id").toString())) return "list_incomplete";
    return {};
}

QStringList memberKeys(const QVariantMap &data) {
    QStringList keys;
    for (const auto &row : data.value("tracks").toList())
        keys << "sc:"+row.toMap().value("id").toString();
    return keys;
}
}

void Cloud::playlistMembers(const QString &id,Json done) {
    if (!validId(id)) { done({},"unavailable"); return; }
    fetch(QUrl(origin+"/playlists/"+id),[this,id,done](QVariant data,QString err) {
        const auto raw=data.toMap();
        if (err.isEmpty()) err=editablePlaylist(raw,user,id);
        if (!err.isEmpty()) { done({},err); return; }
        done(memberKeys(raw),{});
    });
}

void Cloud::playlists(Json done) {
    auto loadLiked=[this,done](QVariant data,QString err) {
        auto combine=[this,data,err,done](QVariant likes,QString error) {
            if (!err.isEmpty() && !error.isEmpty()) { done({},err); return; }
            QVariantList rows=data.toList();
            rows.append(likes.toList());
            QVariantList result;
            QSet<QString> seen;
            for (const auto &r : std::as_const(rows)) {
                auto p=r.toMap();
                if (p.contains("playlist")) p=p.value("playlist").toMap();
                const bool own=p.value("user_id",userId(p.value("user").toMap())).toString()==user;
                auto id=p.value("id",p.value("urn")).toString();
                if (id.startsWith("soundcloud:playlists:")) id=id.section(':',-1);
                const bool album=p.value("is_album").toBool() || p.value("set_type")=="album";
                if (!validId(id) || p.value("title").toString().trimmed().isEmpty() ||
                    seen.contains(id) || (own && album)) continue;
                seen.insert(id);
                QVariantMap info{{"id",id},{"title",p.value("title")},{"own",own},{"album",album},
                                      {"owner",p.value("user").toMap().value("username")},{"count",p.value("track_count")},
                                      {"cover",cloudAsset(p.value("artwork_url").toString()).replace("-large.","-t500x500.")}};
                if (own && editablePlaylist(p,user,id).isEmpty()) info["members"]=memberKeys(p);
                result << info;
            }
            done(result,!err.isEmpty() ? "own_failed" : !error.isEmpty() ? "liked_failed" : "");
        };
        pages(QUrl(origin+"/users/"+user+"/playlist_likes?limit=50"),100,{},[this,combine](QVariant rows,QString error) {
            if (error!="unavailable" && error!="denied" && error!="network") { combine(rows,error); return; }
            pages(QUrl(origin+"/users/"+user+"/likes?limit=200"),100,{},[combine](QVariant mixed,QString err) {
                QVariantList sets;
                for (const auto &row : mixed.toList()) {
                    const auto item=row.toMap();
                    if (item.contains("playlist") || item.value("kind")=="playlist") sets.append(row);
                }
                combine(sets,err);
            });
        });
    };
    pages(QUrl(origin+"/users/"+user+"/playlists?limit=50"),100,{},[this,loadLiked](QVariant rows,QString error) {
        if (error=="unavailable" || error=="denied")
            pages(QUrl(origin+"/me/playlists?limit=50"),100,{},loadLiked);
        else loadLiked(rows,error);
    });
}

void Cloud::playlistTracks(const QString &id, Result done) {
    if (!validId(id)) { done({},"unavailable"); return; }
    fetch(QUrl(origin+"/playlists/"+id),[this,id,done](QVariant row,QString error) {
        if (!error.isEmpty() && error!="unavailable") { done({},error); return; }
        const auto data=row.toMap();
        if (!data.isEmpty() && data.value("id").toString()!=id) { done({},"list_incomplete"); return; }
        const auto tracks=data.value("tracks").toList();
        if (completePlaylist(data)) { hydrate(tracks,0,done); return; }
        // Some lists omit unavailable tracks. Playback may use a partial list,
        // whereas editList always requires an exact snapshot.
        pages(QUrl(origin+"/playlists/"+id+"/tracks?limit=200"),25,{},[this,tracks,done](QVariant rows,QString err) {
            if (!rows.toList().isEmpty()) { hydrate(rows.toList(),0,done); return; }
            if (!tracks.isEmpty()) { hydrate(tracks,0,done); return; }
            done({},err.isEmpty() ? "list_incomplete" : err);
        });
    });
}

void Cloud::hydrate(QVariantList rows,int start,Result done) {
    QStringList ids;
    int end=start;
    for (;end<rows.size() && ids.size()<25;++end) {
        auto row=rows.at(end).toMap();
        auto id=row.value("id").toString();
        if (validId(id) && row.value("title").toString().isEmpty() && !ids.contains(id)) ids << id;
    }
    if (ids.isEmpty()) {
        // Deleted tracks can be absent from the batch. Keep playable entries
        // in order, including repeats. editList checks every ID before editing.
        auto tracks=mapTracks(rows);
        if (!rows.isEmpty() && tracks.isEmpty()) { done({},"list_incomplete"); return; }
        done(std::move(tracks),{});
        return;
    }
    fetch(QUrl(origin+"/tracks?ids="+ids.join(',')),[this,rows=std::move(rows),start,end,done](QVariant raw,QString err) mutable {
        if (!err.isEmpty()) { done({},err); return; }
        QHash<QString,QVariant> byId;
        const auto items=pageRows(raw);
        if (items.typeId()!=QMetaType::QVariantList) { done({},"network"); return; }
        for (const auto &item : items.toList()) byId.insert(item.toMap().value("id").toString(),item);
        for (int i=start;i<end;++i) {
            const auto row=rows.at(i).toMap();
            if (!row.value("title").toString().isEmpty()) continue;
            const auto id=row.value("id").toString();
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
    const auto error=editablePlaylist(data,account,id);
    if (!error.isEmpty()) return error;
    const auto rows=data.value("tracks").toList();
    if (data.value("title").toString()!=title || rows.size()!=expected.size()) return "list_changed";
    for (int i=0;i<rows.size();++i) {
        const auto key=rows.at(i).toMap().value("id").toString();
        if (expected.at(i).local() || expected.at(i).id!=key) return "list_changed";
    }
    return {};
}

void Cloud::editList(const QString &id,ListResult done) {
    if (!validId(id)) { done({},{},"unavailable"); return; }
    fetch(QUrl(origin+"/playlists/"+id),[this,id,done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},{},err); return; }
        const auto raw=data.toMap();
        const auto error=editablePlaylist(raw,user,id);
        if (!error.isEmpty()) { done({},{},error); return; }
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
        if (err=="network" || err=="unverified") { done({},"list_unverified"); return; }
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

Cloud::~Cloud() {
    if (downloadCancel) downloadCancel->store(true);
    if (downloadReply && !downloadReply->isFinished()) downloadReply->abort();
    if (coverReply && !coverReply->isFinished()) coverReply->abort();
    if (downloadThread.joinable()) downloadThread.join();
}

void Cloud::cancelDownload() {
    if (downloadCancel) downloadCancel->store(true);
    if (downloadReply && !downloadReply->isFinished()) downloadReply->abort();
    if (coverReply && !coverReply->isFinished()) coverReply->abort();
}

namespace {
bool supportedOriginal(const QString &extension) {
    static const QRegularExpression format("^(mp3|wav|flac|ogg|opus|aac|wma|m4a|aiff|aif|alac|aifc|mp4)$");
    return format.match(extension).hasMatch();
}

QString dispositionName(const QByteArray &value) {
    const auto text=QString::fromLatin1(value);
    static const QRegularExpression star(QStringLiteral("filename\\*\\s*=\\s*[^']*''([^;]+)"));
    auto match=star.match(text);
    if (!match.hasMatch()) {
        static const QRegularExpression plain(QStringLiteral("filename\\s*=\\s*\"?([^\";]+)"));
        match=plain.match(text);
    }
    return match.hasMatch() ? QUrl::fromPercentEncoding(match.captured(1).trimmed().toUtf8()) : QString{};
}

QString sniffExtension(const QByteArray &fileType,const QByteArray &disposition,
                       const QByteArray &mime,const QByteArray &head) {
    const auto valid=[](QString extension) {
        extension=extension.trimmed().toLower();
        if (extension.startsWith('.')) extension.remove(0,1);
        return supportedOriginal(extension) ? extension : QString{};
    };
    if (const auto extension=valid(QString::fromLatin1(fileType)); !extension.isEmpty()) return extension;
    const auto name=dispositionName(disposition);
    const auto dot=name.lastIndexOf('.');
    if (dot>=0) if (const auto extension=valid(name.mid(dot+1)); !extension.isEmpty()) return extension;
    // Some hosts answer with a generic application/octet-stream; the bytes decide.
    if (head.startsWith("fLaC")) return "flac";
    if (head.size()>=12 && head.startsWith("RIFF") && head.mid(8,4)=="WAVE") return "wav";
    if (head.startsWith("OggS")) return "ogg";
    if (head.size()>=12 && head.mid(4,4)=="ftyp") return "m4a";
    if (head.size()>=12 && head.startsWith("FORM") && (head.mid(8,4)=="AIFF" || head.mid(8,4)=="AIFC")) return "aiff";
    if (head.size()>=2 && uchar(head.at(0))==0xFF && (uchar(head.at(1))&0xE0)==0xE0) return "mp3";
    if (head.startsWith("ID3")) return "mp3";
    if (head.size()>=4 && uchar(head.at(0))==0x30 && uchar(head.at(1))==0x26 &&
        uchar(head.at(2))==0xB2 && uchar(head.at(3))==0x75) return "wma";
    if (head.startsWith("ADIF")) return "aac";
    static const QHash<QString,QString> types{
        {"audio/mpeg","mp3"},{"audio/mp3","mp3"},{"audio/flac","flac"},{"audio/x-flac","flac"},
        {"audio/wav","wav"},{"audio/x-wav","wav"},{"audio/wave","wav"},{"audio/ogg","ogg"},
        {"audio/opus","opus"},{"audio/aac","aac"},{"audio/mp4","m4a"},{"audio/x-m4a","m4a"},
        {"audio/aiff","aiff"},{"audio/x-aiff","aiff"},{"audio/x-ms-wma","wma"},{"audio/alac","m4a"}};
    const auto kind=QString::fromLatin1(mime).section(';',0,0).trimmed().toLower();
    return types.value(kind);
}

const AVCodec *mp3Encoder() {
    for (const char *name : {"libmp3lame","libshine","mp3_mf"})
        if (const auto *codec=avcodec_find_encoder_by_name(name)) return codec;
    return avcodec_find_encoder(AV_CODEC_ID_MP3);
}

void putId3Frame(QByteArray &tag,const char *id,const QByteArray &payload) {
    tag.append(id,4);
    const quint32 size=quint32(payload.size());
    tag.append(char((size>>24)&0xFF));
    tag.append(char((size>>16)&0xFF));
    tag.append(char((size>>8)&0xFF));
    tag.append(char(size&0xFF));
    tag.append('\0');
    tag.append('\0');
    tag.append(payload);
}

QByteArray id3Text(const QString &value) {
    QByteArray payload;
    payload.append(char(1));
    payload.append(char(0xFF));
    payload.append(char(0xFE));
    payload.append(reinterpret_cast<const char *>(value.utf16()),value.size()*2);
    return payload;
}

QByteArray id3Tag(const QString &title,const QString &artist,const QByteArray &cover,const QString &coverExt) {
    QByteArray frames;
    if (!title.isEmpty()) putId3Frame(frames,"TIT2",id3Text(title));
    if (!artist.isEmpty()) putId3Frame(frames,"TPE1",id3Text(artist));
    if (!cover.isEmpty() && (coverExt=="jpg" || coverExt=="png")) {
        QByteArray payload;
        payload.append(char(0));
        payload.append(coverExt=="png" ? "image/png" : "image/jpeg");
        payload.append('\0');
        payload.append(char(3));
        payload.append('\0');
        payload.append(cover);
        putId3Frame(frames,"APIC",payload);
    }
    if (frames.isEmpty()) return {};
    QByteArray tag("ID3");
    tag.append(char(3));
    tag.append(char(0));
    tag.append(char(0));
    const quint32 size=quint32(frames.size());
    tag.append(char((size>>21)&0x7F));
    tag.append(char((size>>14)&0x7F));
    tag.append(char((size>>7)&0x7F));
    tag.append(char(size&0x7F));
    tag.append(frames);
    return tag;
}

// The MP3 variant always comes from a SoundCloud stream, never from the uploader's file.
QUrl streamTranscoding(const QVariantMap &info,std::initializer_list<const char *> presets) {
    const auto list=info.value("media").toMap().value("transcodings").toList();
    for (const char *preset : presets) {
        for (const auto &entry : list) {
            const auto item=entry.toMap();
            if (item.value("preset").toString()!=QLatin1String(preset)) continue;
            if (item.value("snipped").toBool()) continue;
            if (item.value("format").toMap().value("protocol").toString()!="hls") continue;
            const auto url=item.value("url").toUrl();
            if (url.isValid() && url.scheme()=="https" && url.userInfo().isEmpty() && !url.hasFragment() &&
                url.host()=="api-v2.soundcloud.com" && url.port()==-1) return url;
        }
    }
    return {};
}
}

void Cloud::downloadOptions(const QString &id,Json done) {
    if (!validId(id)) { done({},"no_track"); return; }
    fetch(QUrl(origin+"/tracks/"+id),[this,id,done](QVariant data,QString err) {
        if (!err.isEmpty()) { done({},err); return; }
        const auto info=data.toMap();
        trackTitle=info.value("title").toString();
        trackArtist=info.value("user").toMap().value("username").toString();
        trackCover=cloudAsset(info.value("artwork_url").toString()).replace("-large.","-t500x500.");
        if (trackCover.isEmpty())
            trackCover=cloudAsset(info.value("user").toMap().value("avatar_url").toString());
        const bool original=info.value("downloadable").toBool() && info.value("has_downloads_left",true).toBool();
        bool high=false,low=false;
        for (const auto &entry : info.value("media").toMap().value("transcodings").toList()) {
            const auto item=entry.toMap();
            if (item.value("format").toMap().value("protocol").toString()!="hls" || item.value("snipped").toBool()) continue;
            if (!validEndpoint(item.value("url").toUrl())) continue;
            const auto preset=item.value("preset").toString();
            if (preset=="aac_160k") high=true;
            else if (preset=="aac_96k") low=true;
        }
        const bool mp3=(high || low) && mp3Encoder()!=nullptr;
        auto state=std::make_shared<QVariantMap>(QVariantMap{{"mp3",mp3},{"original",original},{"high",high},{"low",low}});
        const auto finish=[done,state](QString problem={}) {
            if (problem.isEmpty()) { done(*state,{}); return; }
            if (!state->value("original").toBool()) { done({},problem); return; }
            // The original is optional: streams remain usable when it is unavailable.
            (*state)["original"]=false;
            if (state->value("high").toBool() || state->value("low").toBool() || state->value("mp3").toBool()) done(*state,{});
            else done({},problem);
        };
        if (!original) { finish(high || low || mp3 ? QString{} : QStringLiteral("no_download")); return; }
        fetch(QUrl(origin+"/tracks/"+id+"/download"),[this,id,state,finish](QVariant reply,QString err) {
            const auto data=reply.toMap();
            const auto url=data.value("redirectUri",data.value("redirect_uri")).toUrl();
            if (!err.isEmpty() || !Media::validPlaybackUrl(url) || !url.host().endsWith(".sndcdn.com")) {
                finish(err.isEmpty() ? QStringLiteral("no_download") : err); return;
            }
            // api-v2 omits original_format, so read the extension from the file host.
            QNetworkRequest req(url);
            req.setRawHeader("Range","bytes=0-4095");
            req.setTransferTimeout(15000);
            req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::UserVerifiedRedirectPolicy);
            req.setAttribute(QNetworkRequest::CookieLoadControlAttribute,QNetworkRequest::Manual);
            req.setAttribute(QNetworkRequest::CookieSaveControlAttribute,QNetworkRequest::Manual);
            req.setMaximumRedirectsAllowed(3);
            auto *r=net->get(req);
            connect(r,&QNetworkReply::redirected,r,[r](const QUrl &next) {
                const auto target=r->url().resolved(next);
                if (Media::validPlaybackUrl(target) && target.host().endsWith(".sndcdn.com")) r->redirectAllowed();
                else r->abort();
            });
            connect(r,&QNetworkReply::readyRead,r,[r] { if (r->bytesAvailable()>65536) r->abort(); });
            connect(r,&QNetworkReply::finished,this,[this,id,url,state,finish,r,generation=serial] {
                r->deleteLater();
                if (generation!=serial) return;
                const int status=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                const auto error=r->error();
                const bool ok=(status==200 || status==206) &&
                              (error==QNetworkReply::NoError || error==QNetworkReply::OperationCanceledError);
                const auto extension=ok ? sniffExtension(r->rawHeader("x-amz-meta-file-type"),
                    r->rawHeader("Content-Disposition"),r->rawHeader("Content-Type"),r->read(4096)) : QString{};
                if (extension.isEmpty()) { finish(ok ? QStringLiteral("format") : QStringLiteral("network")); return; }
                originalId=id;
                originalExtension=extension;
                originalUrl=url;
                (*state)["originalExtension"]=extension;
                finish({});
            });
        });
    });
}

void Cloud::beginCover() {
    if (coverReply && !coverReply->isFinished()) coverReply->abort();
    coverReply.clear();
    coverStarted=true;
    coverDone=false;
    coverBytes.clear();
    coverExt.clear();
    sidecarTarget.clear();
    coverWaiters.clear();
    const QUrl url(trackCover);
    const auto host=url.host();
    const bool allowed=url.isValid() && url.scheme()=="https" && url.userInfo().isEmpty() && url.port(-1)==-1 &&
        (host=="sndcdn.com" || host.endsWith(".sndcdn.com") || host=="soundcloud.com" || host.endsWith(".soundcloud.com"));
    if (!allowed) { coverDone=true; return; }
    QNetworkRequest req(url);
    req.setTransferTimeout(15000);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::NoLessSafeRedirectPolicy);
    req.setMaximumRedirectsAllowed(3);
    auto *r=net->get(req);
    coverReply=r;
    auto bytes=std::make_shared<QByteArray>();
    connect(r,&QNetworkReply::readyRead,this,[r,bytes] {
        bytes->append(r->readAll());
        if (bytes->size()>8*1024*1024) r->abort();
    });
    connect(r,&QNetworkReply::finished,this,[this,r,bytes,generation=serial] {
        if (coverReply==r) coverReply.clear();
        r->deleteLater();
        if (generation!=serial) return;
        bytes->append(r->readAll());
        QByteArray data;
        QString ext;
        const int status=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (r->error()==QNetworkReply::NoError && status==200 && bytes->size()<=8*1024*1024) {
            if (bytes->startsWith("\xFF\xD8\xFF")) ext="jpg";
            else if (bytes->startsWith("\x89PNG\r\n\x1a\n")) ext="png";
            if (!ext.isEmpty()) data=*bytes;
        }
        coverBytes=data;
        coverExt=ext;
        coverDone=true;
        const auto waiters=std::exchange(coverWaiters,{});
        for (const auto &waiter : waiters) waiter(coverBytes,coverExt);
        if (!sidecarTarget.isEmpty()) writeCoverSidecar(std::exchange(sidecarTarget,{}));
    });
}

void Cloud::whenCoverReady(std::function<void(const QByteArray &,const QString &)> callback) {
    if (coverDone) callback(coverBytes,coverExt);
    else coverWaiters.append(std::move(callback));
}

void Cloud::writeCoverSidecar(const QString &target) {
    if (!coverDone) { sidecarTarget=target; return; }
    if (coverBytes.isEmpty() || coverExt.isEmpty()) return;
    const QFileInfo file(target);
    const auto path=file.dir().filePath(file.completeBaseName()+"."+coverExt);
    if (QFileInfo::exists(path)) return;
    QFile out(path);
    if (out.open(QIODevice::WriteOnly)) out.write(coverBytes);
}

void Cloud::startMp3Download(const QUrl &playlist,const QString &target,const QString &title,
                             const QString &artist,const QByteArray &cover,const QString &coverExt,
                             Json done,std::function<void(qint64,qint64)> progress,
                             std::shared_ptr<std::atomic_bool> cancelled) {
    if (downloadThread.joinable()) downloadThread.join();
    if (cancelled->load()) {
        if (downloadCancel==cancelled) downloadCancel.reset();
        done({},"cancelled");
        return;
    }
    const int generation=serial;
    downloadThread=std::thread([this,playlist,target,title,artist,cover,coverExt,done,progress,cancelled,generation] {
        const auto report=[&](qint64 got,qint64 total) {
            if (!progress) return;
            std::function<void(qint64,qint64)> fn=progress;
            QMetaObject::invokeMethod(this,[fn,got,total]{ fn(got,total); },Qt::QueuedConnection);
        };
        QString error;
        qint64 streamMs=0;
        QTemporaryFile packed(QDir::tempPath()+"/.sewer-stream-XXXXXX");
        packed.setAutoRemove(true);
        {
            HlsNetwork network;
            HlsStream stream(network,*cancelled,nullptr);
            if (stream.open(playlist)!=HlsStream::Result::Ready)
                error=cancelled->load() ? "cancelled" : "network";
            if (error.isEmpty()) streamMs=stream.duration();
            if (error.isEmpty() && !packed.open()) error="folder";
            constexpr qint64 limit=2LL*1024*1024*1024;
            qint64 received=0,reported=0;
            const auto write=[&](const QByteArray &data) {
                if (data.isEmpty()) { error=cancelled->load() ? "cancelled" : "network"; return false; }
                if (received+data.size()>limit) { error="too_big"; return false; }
                if (packed.write(data)!=data.size()) { error="folder"; return false; }
                received+=data.size();
                if (received-reported>=131072) { reported=received; report(received,0); }
                return true;
            };
            if (error.isEmpty()) write(stream.initialization());
            for (int i=0; error.isEmpty() && !cancelled->load() && i<stream.count(); ++i)
                if (!write(stream.rawSegment(i))) break;
            if (error.isEmpty() && cancelled->load()) error="cancelled";
            if (error.isEmpty() && !packed.flush()) error="folder";
        }
        if (error.isEmpty() && cancelled->load()) error="cancelled";
        if (error.isEmpty()) {
            packed.seek(0);
            const auto path=packed.fileName().toUtf8();
            AVFormatContext *input=nullptr;
            AVCodecContext *decoder=nullptr,*encoder=nullptr;
            SwrContext *resample=nullptr;
            AVPacket *packet=av_packet_alloc();
            AVFrame *frame=av_frame_alloc();
            const auto cleanup=[&] {
                if (resample) swr_free(&resample);
                if (decoder) avcodec_free_context(&decoder);
                if (encoder) avcodec_free_context(&encoder);
                if (input) avformat_close_input(&input);
                av_packet_free(&packet);
                av_frame_free(&frame);
            };
            const AVCodec *enc=mp3Encoder();
            if (!enc) error="mp3_unavailable";
            int audioIndex=-1;
            if (error.isEmpty() && avformat_open_input(&input,path.constData(),nullptr,nullptr)<0) error="mp3";
            if (error.isEmpty() && avformat_find_stream_info(input,nullptr)<0) error="mp3";
            if (error.isEmpty()) {
                audioIndex=av_find_best_stream(input,AVMEDIA_TYPE_AUDIO,-1,-1,nullptr,0);
                if (audioIndex<0) error="mp3";
            }
            if (error.isEmpty()) {
                const auto *dec=avcodec_find_decoder(input->streams[audioIndex]->codecpar->codec_id);
                decoder=dec ? avcodec_alloc_context3(dec) : nullptr;
                if (!decoder || avcodec_parameters_to_context(decoder,input->streams[audioIndex]->codecpar)<0 ||
                    avcodec_open2(decoder,dec,nullptr)<0) error="mp3";
            }
            if (error.isEmpty()) {
                encoder=avcodec_alloc_context3(enc);
                if (!encoder) error="mp3";
            }
            if (error.isEmpty()) {
                int rate=decoder->sample_rate>0 ? decoder->sample_rate : 44100;
                if (enc->supported_samplerates) {
                    int best=0;
                    for (const int *p=enc->supported_samplerates; *p; ++p)
                        if (!best || qAbs(*p-rate)<qAbs(best-rate)) best=*p;
                    if (best) rate=best;
                } else if (rate!=44100 && rate!=48000 && rate!=32000 && rate!=22050 && rate!=24000 &&
                           rate!=16000 && rate!=11025) {
                    rate=44100;
                }
                encoder->sample_rate=rate;
                av_channel_layout_default(&encoder->ch_layout,decoder->ch_layout.nb_channels>=2 ? 2 : 1);
                encoder->sample_fmt=enc->sample_fmts ? enc->sample_fmts[0] : AV_SAMPLE_FMT_S16P;
                encoder->bit_rate=320000;
                encoder->time_base={1,rate};
                if (avcodec_open2(encoder,enc,nullptr)<0) error="mp3";
            }
            if (error.isEmpty() &&
                (swr_alloc_set_opts2(&resample,&encoder->ch_layout,encoder->sample_fmt,encoder->sample_rate,
                                     &decoder->ch_layout,decoder->sample_fmt,decoder->sample_rate,0,nullptr)<0 ||
                 swr_init(resample)<0)) error="mp3";
            QTemporaryFile out(QFileInfo(target).dir().filePath(".sewer-XXXXXX"));
            if (error.isEmpty() && !out.open()) error="folder";
            if (error.isEmpty()) {
                const auto tag=id3Tag(title,artist,cover,coverExt);
                if (!tag.isEmpty() && out.write(tag)!=tag.size()) error="folder";
            }
            if (error.isEmpty()) {
                const bool planar=av_sample_fmt_is_planar(encoder->sample_fmt);
                const int bytes=av_get_bytes_per_sample(encoder->sample_fmt);
                const int channels=encoder->ch_layout.nb_channels;
                const int sampleBytes=planar ? bytes : bytes*channels;
                const int frameSize=encoder->frame_size>0 ? encoder->frame_size : 1152;
                const int planes=planar ? channels : 1;
                std::vector<QByteArray> pending;
                pending.resize(static_cast<size_t>(planes));
                qint64 pendingSamples=0,written=0,reported=0;
                const qint64 totalSamples=streamMs>0 ? streamMs*encoder->sample_rate/1000 : 0;
                const auto drain=[&] {
                    while (true) {
                        const int rc=avcodec_receive_packet(encoder,packet);
                        if (rc==AVERROR(EAGAIN) || rc==AVERROR_EOF) return true;
                        if (rc<0) return false;
                        if (out.write(reinterpret_cast<const char *>(packet->data),packet->size)!=packet->size) return false;
                        written+=packet->duration>0 ? packet->duration : frameSize;
                        av_packet_unref(packet);
                        if (written-reported>=encoder->sample_rate/2) {
                            reported=written;
                            report(written,totalSamples);
                        }
                    }
                };
                const auto emitFrame=[&](int samples) {
                    AVFrame *sound=av_frame_alloc();
                    if (!sound) return false;
                    sound->nb_samples=samples;
                    sound->format=encoder->sample_fmt;
                    sound->sample_rate=encoder->sample_rate;
                    if (av_channel_layout_copy(&sound->ch_layout,&encoder->ch_layout)<0 ||
                        av_frame_get_buffer(sound,0)<0) { av_frame_free(&sound); return false; }
                    for (int c=0; c<planes; ++c) {
                        std::memcpy(sound->extended_data[c],pending[size_t(c)].constData(),
                                    size_t(samples)*size_t(sampleBytes));
                        pending[size_t(c)].remove(0,samples*sampleBytes);
                    }
                    pendingSamples-=samples;
                    const int rc=avcodec_send_frame(encoder,sound);
                    av_frame_free(&sound);
                    return rc>=0 && drain();
                };
                const auto resampleFrame=[&](AVFrame *decoded) {
                    int outSamples=swr_get_out_samples(resample,decoded ? decoded->nb_samples : 0);
                    if (outSamples<0) outSamples=0;
                    if (outSamples==0 && decoded) outSamples=frameSize;
                    std::vector<std::vector<uint8_t>> buffers;
                    buffers.resize(static_cast<size_t>(planes));
                    for (auto &plane : buffers) plane.resize(size_t(outSamples)*size_t(sampleBytes));
                    std::vector<uint8_t *> targets;
                    targets.resize(static_cast<size_t>(planes));
                    for (int c=0; c<planes; ++c) targets[size_t(c)]=buffers[size_t(c)].data();
                    const uint8_t *sources[8]={};
                    if (decoded)
                        for (int c=0; c<qMin(decoded->ch_layout.nb_channels,8); ++c)
                            sources[c]=decoded->extended_data[c];
                    const int got=swr_convert(resample,targets.data(),outSamples,
                                              decoded ? sources : nullptr,decoded ? decoded->nb_samples : 0);
                    if (got<0) return false;
                    for (int c=0; c<planes; ++c)
                        pending[size_t(c)].append(reinterpret_cast<const char *>(buffers[size_t(c)].data()),got*sampleBytes);
                    pendingSamples+=got;
                    while (pendingSamples>=frameSize)
                        if (!emitFrame(frameSize)) return false;
                    return true;
                };
                bool ok=packet && frame;
                while (ok && error.isEmpty()) {
                    if (cancelled->load()) { error="cancelled"; break; }
                    const int rc=av_read_frame(input,packet);
                    if (rc==AVERROR_EOF) break;
                    if (rc<0) { error="mp3"; break; }
                    if (packet->stream_index!=audioIndex) { av_packet_unref(packet); continue; }
                    ok=avcodec_send_packet(decoder,packet)>=0;
                    av_packet_unref(packet);
                    while (ok) {
                        const int rr=avcodec_receive_frame(decoder,frame);
                        if (rr==AVERROR(EAGAIN) || rr==AVERROR_EOF) break;
                        if (rr<0) { ok=false; break; }
                        ok=resampleFrame(frame);
                        av_frame_unref(frame);
                        if (cancelled->load()) { error="cancelled"; ok=false; break; }
                    }
                    if (!ok && error.isEmpty()) error="mp3";
                }
                if (error.isEmpty() && !cancelled->load()) {
                    if (avcodec_send_packet(decoder,nullptr)<0) error="mp3";
                    while (error.isEmpty()) {
                        const int rr=avcodec_receive_frame(decoder,frame);
                        if (rr==AVERROR(EAGAIN) || rr==AVERROR_EOF) break;
                        if (rr<0) { error="mp3"; break; }
                        if (!resampleFrame(frame)) error="mp3";
                        av_frame_unref(frame);
                    }
                }
                if (error.isEmpty() && !cancelled->load()) {
                    if (!resampleFrame(nullptr)) error="mp3";
                    while (error.isEmpty() && pendingSamples>0) {
                        const int take=int(qMin<qint64>(pendingSamples,frameSize));
                        if (!emitFrame(take)) error="mp3";
                    }
                    if (error.isEmpty() && avcodec_send_frame(encoder,nullptr)<0) error="mp3";
                    if (error.isEmpty() && !drain()) error="mp3";
                }
                if (error.isEmpty() && cancelled->load()) error="cancelled";
                if (error.isEmpty() && (!out.flush() || !out.seek(0))) error="folder";
                if (error.isEmpty() && (!out.size() || out.peek(64).trimmed().startsWith('{'))) error="not_audio";
                if (error.isEmpty()) {
                    out.close();
                    if (!out.rename(target)) error=QFileInfo::exists(target) ? "file_exists" : "folder";
                    else out.setAutoRemove(false);
                }
            }
            cleanup();
        }
        if (error.isEmpty() && cancelled->load()) error="cancelled";
        QMetaObject::invokeMethod(this,[this,generation,target,error,done,cancelled] {
            if (downloadCancel==cancelled) downloadCancel.reset();
            if (generation!=serial) return;
            if (error.isEmpty()) { writeCoverSidecar(target); done(target,{}); }
            else done({},error);
        },Qt::QueuedConnection);
    });
}

void Cloud::startStreamDownload(const QUrl &playlist,const QString &target,Json done,
                                std::function<void(qint64,qint64)> progress,
                                std::shared_ptr<std::atomic_bool> cancelled) {
    if (downloadThread.joinable()) downloadThread.join();
    if (cancelled->load()) {
        if (downloadCancel==cancelled) downloadCancel.reset();
        done({},"cancelled");
        return;
    }
    const int generation=serial;
    downloadThread=std::thread([this,playlist,target,done,progress,cancelled,generation] {
        HlsNetwork network;
        HlsStream stream(network,*cancelled,nullptr);
        QString error;
        if (stream.open(playlist)!=HlsStream::Result::Ready)
            error=cancelled->load() ? "cancelled" : "network";
        QTemporaryFile out(QFileInfo(target).dir().filePath(".sewer-XXXXXX"));
        if (error.isEmpty() && !out.open()) error="folder";
        constexpr qint64 limit=2LL*1024*1024*1024;
        qint64 received=0;
        const auto write=[&](const QByteArray &data) {
            if (data.isEmpty()) { error=cancelled->load() ? "cancelled" : "network"; return false; }
            if (received+data.size()>limit) { error="too_big"; return false; }
            if (out.write(data)!=data.size()) { error="folder"; return false; }
            received+=data.size();
            return true;
        };
        if (error.isEmpty() && write(stream.initialization()) && progress) {
            std::function<void(qint64,qint64)> report=progress;
            QMetaObject::invokeMethod(this,[report,received]{ report(received,0); },Qt::QueuedConnection);
        }
        for (int i=0; error.isEmpty() && !cancelled->load() && i<stream.count(); ++i) {
            if (!write(stream.rawSegment(i))) break;
            if (progress) {
                std::function<void(qint64,qint64)> report=progress;
                QMetaObject::invokeMethod(this,[report,received]{ report(received,0); },Qt::QueuedConnection);
            }
        }
        if (error.isEmpty() && cancelled->load()) error="cancelled";
        if (error.isEmpty() && (!out.flush() || !out.seek(0))) error="folder";
        if (error.isEmpty()) {
            const auto header=out.peek(256).trimmed();
            if (!out.size() || header.startsWith('{') || header.startsWith('[') || header.startsWith('<'))
                error="not_audio";
        }
        if (error.isEmpty()) {
            out.close();
            if (!out.rename(target)) error=QFileInfo::exists(target) ? "file_exists" : "folder";
            else out.setAutoRemove(false);
        }
        QMetaObject::invokeMethod(this,[this,generation,target,error,done,cancelled] {
            if (downloadCancel==cancelled) downloadCancel.reset();
            if (generation!=serial) return;
            if (error.isEmpty()) { writeCoverSidecar(target); done(target,{}); }
            else done({},error);
        },Qt::QueuedConnection);
    });
}

void Cloud::download(const QString &id,const QString &target,const QString &mode,Json done,
                     std::function<void(qint64,qint64)> progress) {
    const QFileInfo file(target);
    if (!validId(id)) { done({},"no_track"); return; }
    if (!file.isAbsolute() || !file.dir().exists()) { done({},"folder"); return; }
    if (file.exists()) { done({},"file_exists"); return; }
    if (downloadThread.joinable()) downloadThread.join();
    beginCover();
    if (mode=="original") {
        auto cancelled=std::make_shared<std::atomic_bool>(false);
        auto tooBig=std::make_shared<std::atomic_bool>(false);
        downloadCancel=cancelled;
        const auto start=[this,target,done,progress,cancelled,tooBig](const QUrl &url) {
            if (cancelled->load()) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},"cancelled");
                return;
            }
            auto out=std::make_shared<QTemporaryFile>(QFileInfo(target).dir().filePath(".sewer-XXXXXX"));
            if (!out->open()) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},"folder");
                return;
            }
            QNetworkRequest req(url);
            req.setTransferTimeout(30000);
            req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::UserVerifiedRedirectPolicy);
            req.setAttribute(QNetworkRequest::CookieLoadControlAttribute,QNetworkRequest::Manual);
            req.setAttribute(QNetworkRequest::CookieSaveControlAttribute,QNetworkRequest::Manual);
            req.setMaximumRedirectsAllowed(3);
            auto *r=net->get(req);
            downloadReply=r;
            connect(r,&QNetworkReply::redirected,r,[r](const QUrl &next) {
                const auto target=r->url().resolved(next);
                if (Media::validPlaybackUrl(target) && target.host().endsWith(".sndcdn.com")) r->redirectAllowed();
                else r->abort();
            });
            connect(r,&QNetworkReply::downloadProgress,this,[progress,cancelled](qint64 got,qint64 total) {
                if (!cancelled->load() && progress) progress(got,total);
            });
            connect(r,&QNetworkReply::readyRead,r,[r,out,cancelled,tooBig] {
                auto bytes=r->readAll();
                if (cancelled->load()) { r->abort(); return; }
                if (out->size()+bytes.size()>2LL*1024*1024*1024) { tooBig->store(true); r->abort(); return; }
                if (out->write(bytes)!=bytes.size()) r->abort();
            });
            connect(r,&QNetworkReply::finished,this,[this,generation=serial,r,done,out,target,cancelled,tooBig] {
                r->deleteLater();
                if (downloadReply==r) downloadReply.clear();
                if (downloadCancel==cancelled) downloadCancel.reset();
                if (generation!=serial) return;
                if (cancelled->load()) { done({},"cancelled"); return; }
                if (tooBig->load()) { done({},"too_big"); return; }
                if (r->error()!=QNetworkReply::NoError ||
                    r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()!=200) { done({},"network"); return; }
                if (!out->flush() || !out->seek(0)) { done({},"folder"); return; }
                const auto header=out->peek(256).trimmed();
                if (!out->size() || header.startsWith('{') || header.startsWith('[') ||
                    header.startsWith('<') || header.startsWith("#EXTM3U")) { done({},"not_audio"); return; }
                out->close();
                if (!out->rename(target)) { done({},QFileInfo::exists(target) ? "file_exists" : "folder"); return; }
                out->setAutoRemove(false);
                writeCoverSidecar(target);
                done(target,{});
            });
        };
        if (id==originalId && !originalUrl.isEmpty()) { start(originalUrl); return; }
        fetch(QUrl(origin+"/tracks/"+id+"/download"),[this,start,cancelled,done](QVariant reply,QString err) {
            if (cancelled->load()) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},"cancelled");
                return;
            }
            const auto data=reply.toMap();
            const auto url=data.value("redirectUri",data.value("redirect_uri")).toUrl();
            if (!err.isEmpty() || !Media::validPlaybackUrl(url) || !url.host().endsWith(".sndcdn.com")) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},err.isEmpty() ? "no_download" : err); return;
            }
            start(url);
        });
        return;
    }
    if (mode=="mp3") {
        auto cancelled=std::make_shared<std::atomic_bool>(false);
        downloadCancel=cancelled;
        const auto abort=[this,cancelled,done] {
            if (downloadCancel==cancelled) downloadCancel.reset();
            done({},"cancelled");
        };
        const auto title=trackTitle,artist=trackArtist;
        fetch(QUrl(origin+"/tracks/"+id),[this,target,title,artist,done,progress,cancelled,abort](QVariant data,QString err) {
            if (cancelled->load()) { abort(); return; }
            if (!err.isEmpty()) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},err); return;
            }
            const auto option=streamTranscoding(data.toMap(),{"aac_160k","aac_96k"});
            if (option.isEmpty()) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},"no_download"); return;
            }
            fetchStream(option,[this,target,title,artist,done,progress,cancelled,abort](QVariant reply,QString err) {
                if (cancelled->load()) { abort(); return; }
                const auto playlist=reply.toMap().value("url").toUrl();
                if (!err.isEmpty() || !Media::validPlaybackUrl(playlist)) {
                    if (downloadCancel==cancelled) downloadCancel.reset();
                    done({},err.isEmpty() ? QStringLiteral("network") : err); return;
                }
                whenCoverReady([this,playlist,target,title,artist,done,progress,cancelled,abort]
                               (const QByteArray &cover,const QString &ext) {
                    if (cancelled->load()) { abort(); return; }
                    startMp3Download(playlist,target,title,artist,cover,ext,done,progress,cancelled);
                });
            });
        });
        return;
    }
    if (mode!="high" && mode!="low") { done({},"format"); return; }
    auto cancelled=std::make_shared<std::atomic_bool>(false);
    downloadCancel=cancelled;
    const auto abort=[this,cancelled,done] {
        if (downloadCancel==cancelled) downloadCancel.reset();
        done({},"cancelled");
    };
    fetch(QUrl(origin+"/tracks/"+id),[this,mode,target,done,progress,cancelled,abort](QVariant data,QString err) {
        if (cancelled->load()) { abort(); return; }
        if (!err.isEmpty()) {
            if (downloadCancel==cancelled) downloadCancel.reset();
            done({},err); return;
        }
        const auto preset=mode=="high" ? QStringLiteral("aac_160k") : QStringLiteral("aac_96k");
        QUrl option;
        for (const auto &entry : data.toMap().value("media").toMap().value("transcodings").toList()) {
            const auto item=entry.toMap();
            if (item.value("preset").toString()!=preset || item.value("snipped").toBool() ||
                item.value("format").toMap().value("protocol").toString()!="hls") continue;
            const auto url=item.value("url").toUrl();
            if (validEndpoint(url)) { option=url; break; }
        }
        if (option.isEmpty()) {
            if (downloadCancel==cancelled) downloadCancel.reset();
            done({},"no_download"); return;
        }
        fetchStream(option,[this,target,done,progress,cancelled,abort](QVariant reply,QString err) {
            if (cancelled->load()) { abort(); return; }
            const auto playlist=reply.toMap().value("url").toUrl();
            if (!err.isEmpty() || !Media::validPlaybackUrl(playlist)) {
                if (downloadCancel==cancelled) downloadCancel.reset();
                done({},err.isEmpty() ? QStringLiteral("network") : err); return;
            }
            startStreamDownload(playlist,target,done,progress,cancelled);
        });
    });
}
