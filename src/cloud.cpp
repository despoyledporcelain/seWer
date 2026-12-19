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

QString chatUserId(QString value) {
    static const auto prefix=QStringLiteral("soundcloud:users:");
    if (value.startsWith(prefix)) value.remove(0,prefix.size());
    return validId(value) ? value : QString{};
}

QString chatHandle(const QString &handle) {
    static const QRegularExpression slug("\\A[A-Za-z0-9_-]{1,120}\\z");
    return slug.match(handle).hasMatch() ? handle : QString{};
}

QVariantMap chatPerson(const QVariantMap &person,const QString &peer) {
    return {{"peer",peer},{"nickname",person.value("username").toString().left(160)},
            {"avatar",cloudAsset(person.value("avatar_url").toString())},
            {"handle",chatHandle(person.value("permalink").toString())}};
}

QVariantMap chatMessage(const QVariantMap &data,const QString &account) {
    auto id=data.value("id",data.value("urn")).toString();
    const auto sender=chatUserId(data.value("sender_urn",data.value("sender").toMap().value("id")).toString());
    const auto sentAt=data.value("sent_at").toString();
    auto stamp=QDateTime::fromString(sentAt,Qt::ISODate);
    if (!stamp.isValid()) stamp=QDateTime::fromString(sentAt,"yyyy/MM/dd HH:mm:ss t");
    if (!stamp.isValid()) return {};
    const auto conversationId=data.value("conversation_id").toString();
    if (id.isEmpty() && !conversationId.isEmpty()) id=conversationId+"_"+sentAt;
    if (id.isEmpty()) return {};
    return {{"messageId",id},{"mine",sender==account},{"stamp",stamp.toMSecsSinceEpoch()},
            {"body",data.value("content",data.value("contents")).toString()}};
}

QVariantMap chatConversation(const QVariantMap &data,const QString &account) {
    const auto conversationId=data.value("id").toString();
    auto peer=chatUserId(conversationId);
    if (peer.isEmpty()) {
        const auto participants=conversationId.split(':');
        if (participants.size()!=2) return {};
        if (participants[0]==account) peer=chatUserId(participants[1]);
        else if (participants[1]==account) peer=chatUserId(participants[0]);
    }
    if (peer.isEmpty() || peer==account) return {};
    QVariantMap person;
    for (const auto &entry : data.value("users").toList()) {
        const auto candidate=entry.toMap();
        if (chatUserId(candidate.value("id",candidate.value("urn")).toString())==peer) {
            person=candidate;
            break;
        }
    }
    auto chat=chatPerson(person,peer);
    chat["unread"]=!data.value("read",true).toBool();
    chat["latest"]=chatMessage(data.value("last_message").toMap(),account);
    return chat;
}

QString chatRejection(int status,const QByteArray &reply) {
    if (reply.contains("confirmed their address")) return "chat_email";
    if (reply.contains("sender must be followed")) return "chat_privacy";
    if (reply.contains("receiver does not exist")) return "chat_recipient";
    if (status==429 || reply.contains("rate limit")) return "limited";
    return status==403 ? QStringLiteral("chat_web") : QString{};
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
                    const QByteArray &method,const QVariantMap &body,int timeout,bool formEncoded) {
    const bool like=webLike(url,method);
    const bool chatSend=method=="POST" && url.path().startsWith("/users/") &&
                        url.path().section('/',3,3)=="conversations";
    if (!validEndpoint(url) && !like) { done({},"unavailable"); return; }
    const auto bucket=rateBucket(url,method);
    if (limitedUntil.value(bucket)>QDateTime::currentMSecsSinceEpoch()) { done({},"limited"); return; }
    QUrlQuery q(url);
    q.removeAllQueryItems("client_id");
    q.addQueryItem("client_id",client);
    url.setQuery(q);
    const auto likeField=body.value("variables").toMap().value("like").toBool()
        ? QStringLiteral("likeTrack") : QStringLiteral("unlikeTrack");
    auto complete=[this,done,method,bucket,generation=serial,like,likeField,chatSend]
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
        const auto chatError=chatSend && code>=400 && code<500 ? chatRejection(code,bytes) : QString{};
        if (code==429 || chatError=="limited")
            limitedUntil[bucket]=(std::max)(limitedUntil.value(bucket),retryDeadline(retryAfter));
        if (code<200 || code>=300) {
            if (!chatError.isEmpty()) done({},chatError);
            else if (like && code==403 && bytes=="verification_required")
                done({},"like_verification");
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
    if (!chatSend && method!="GET" && writeTransport) {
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
    if (method=="GET" && (timeout<15000 || url.path().startsWith("/media/")))
        req.setPriority(QNetworkRequest::HighPriority);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
    req.setAttribute(QNetworkRequest::CookieLoadControlAttribute,QNetworkRequest::Manual);
    req.setAttribute(QNetworkRequest::CookieSaveControlAttribute,QNetworkRequest::Manual);
    req.setRawHeader("Accept",formEncoded ? "text/plain, */*; q=0.01"
        : like ? "application/graphql-response+json, application/json" : "application/json");
    req.setRawHeader("Authorization","OAuth "+token.toUtf8());
    req.setRawHeader("Origin","https://soundcloud.com");
    req.setRawHeader("Referer","https://soundcloud.com/");
    QByteArray payload;
    if (formEncoded) {
        QUrlQuery form;
        for (auto field=body.cbegin();field!=body.cend();++field)
            form.addQueryItem(field.key(),field.value().toString());
        req.setHeader(QNetworkRequest::ContentTypeHeader,"application/x-www-form-urlencoded; charset=UTF-8");
        payload=form.query(QUrl::FullyEncoded).toUtf8();
    } else if (!body.isEmpty()) {
        req.setHeader(QNetworkRequest::ContentTypeHeader,"application/json");
        payload=QJsonDocument::fromVariant(body).toJson(QJsonDocument::Compact);
    } else if (method!="GET") req.setHeader(QNetworkRequest::ContentLengthHeader,0);
    auto *r=method=="GET" ? net->get(req) : net->sendCustomRequest(req,method,payload);
    QTimer::singleShot(timeout,r,[r] { if (!r->isFinished()) r->abort(); });
    connect(r,&QNetworkReply::readyRead,r,[r] {
        if (r->bytesAvailable()>32*1024*1024) r->abort();
    });
    connect(r,&QNetworkReply::finished,this,[r,complete=std::move(complete),like,method,chatSend] {
        r->deleteLater();
        auto code=r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (code>=200 && code<300 && r->error()!=QNetworkReply::NoError) code=0;
        if (like && (code<200 || code>=300) && QCoreApplication::applicationName()=="seWer Dev")
            qInfo().noquote()<<"[sc-like] qt"<<method<<code;
        if (chatSend && QCoreApplication::applicationName()=="seWer Dev")
            qInfo()<<"[sc-chat] POST"<<code;
        const auto bytes=code>=200 && code<300 ? r->readAll()
            : chatSend && code>=400 && code<500 ? r->read(4096) : QByteArray{};
        complete(code,r->rawHeader("Retry-After"),bytes);
    });
}

void Cloud::chatPage(const QString &peer,int offset,ChatPage done) {
    if (!validId(user) || (!peer.isEmpty() && (!validId(peer) || peer==user)) || offset<0) {
        done({},-1,connected() ? "unavailable" : "login");
        return;
    }
    const auto path="/users/"+user+"/conversations"+(peer.isEmpty() ? QString{} : "/"+peer+"/messages");
    QUrl url(origin+path);
    url.setQuery(QUrlQuery(QStringLiteral("limit=20&offset=%1&linked_partitioning=1&app_locale=en").arg(offset)));
    fetch(url,[done=std::move(done),account=user,path,offset,history=!peer.isEmpty()](QVariant response,QString error) {
        if (!error.isEmpty()) { done({},-1,error); return; }
        const auto data=response.toMap();
        const auto collection=response.typeId()==QMetaType::QVariantList ? response : data.value("collection");
        if (collection.typeId()!=QMetaType::QVariantList) { done({},-1,"chat_format"); return; }
        QVariantList rows;
        const auto items=collection.toList();
        for (const auto &item : items) {
            const auto mapped=history ? chatMessage(item.toMap(),account) : chatConversation(item.toMap(),account);
            if (!mapped.isEmpty()) rows.append(mapped);
        }
        if (!items.isEmpty() && rows.isEmpty()) { done({},-1,"chat_format"); return; }
        const auto next=QUrl(origin).resolved(QUrl(data.value("next_href").toString()));
        bool hasOffset=false;
        const auto nextOffset=QUrlQuery(next).queryItemValue("offset").toInt(&hasOffset);
        done(rows,!items.isEmpty() && validEndpoint(next) && next.path()==path &&
                  hasOffset && nextOffset>offset ? nextOffset : -1,{});
    });
}

void Cloud::sendChatMessage(const QString &peer,const QString &text,Json done) {
    const auto contents=text.trimmed();
    if (!validId(user) || !validId(peer) || peer==user || contents.isEmpty() || contents.size()>1000) {
        done({},connected() ? "unavailable" : "login");
        return;
    }
    fetch(QUrl(origin+"/users/"+user+"/conversations/"+peer+"?app_locale=en"),
          [done=std::move(done),account=user](QVariant response,QString error) {
        if (!error.isEmpty()) { done({},error); return; }
        done(chatMessage(response.toMap().value("last_message").toMap(),account),{});
    },"POST",{{"contents",contents}});
}

QUrl Cloud::chatSiteUrl(const QString &peer,const QString &handle,bool newChat) const {
    if (!validId(user) || !validId(peer) || peer==user) return {};
    if (!newChat) return QUrl("https://soundcloud.com/messages/"+user+":"+peer);
    const auto profile=chatHandle(handle);
    return QUrl(profile.isEmpty() ? QStringLiteral("https://soundcloud.com/messages")
                                 : QStringLiteral("https://soundcloud.com/")+profile);
}

void Cloud::markChatRead(const QString &peer,Json done) {
    if (!validId(user) || !validId(peer) || peer==user) {
        done({},connected() ? "unavailable" : "login");
        return;
    }
    request(QUrl(origin+"/users/"+user+"/conversations/"+peer+"?app_locale=en"),token,client,std::move(done),
            "PUT",{{"read",QStringLiteral("true")}},15000,true);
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

void Cloud::search(const QString &query,int offset,SearchResult done) {
    offset=std::max(0,offset);
    auto url=QUrl(origin+"/search/tracks?q="+QString::fromLatin1(QUrl::toPercentEncoding(query))+
                  "&limit=20&offset="+QString::number(offset));
    fetch(url,[done,offset](QVariant data,QString err) {
        const auto response=data.toMap();
        const auto rows=response.value("collection");
        if (!err.isEmpty()) { done({},-1,err); return; }
        if (rows.typeId()!=QMetaType::QVariantList) { done({},-1,"network"); return; }
        done(mapTracks(rows.toList()),nextOffset(response,offset),{});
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

void Cloud::chatPeople(const QString &query,Json done) {
    auto nickname=query.trimmed().left(160);
    if (nickname.startsWith('@')) nickname.remove(0,1);
    if (nickname.isEmpty()) { done(QVariantList{},{}); return; }
    searchUsers(nickname,20,[done=std::move(done),account=user](QVariant result,QString error) {
        QVariantList people;
        QSet<QString> seen;
        for (const auto &row : result.toList()) {
            const auto person=row.toMap();
            const auto peer=userId(person);
            if (!validId(peer) || peer==account || seen.contains(peer) ||
                    person.value("username").toString().trimmed().isEmpty()) continue;
            seen.insert(peer);
            people.append(chatPerson(person,peer));
        }
        done(people,error);
    });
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
            const auto info=value.toMap();
            if (info.value("media").toMap().value("transcodings").typeId()!=QMetaType::QVariantList) {
                done({},info.value("streamable")==false || info.value("policy")=="BLOCK" ? "unavailable" : "network");
                return;
            }
            auto options=streams(info);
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
        connect(r,&QNetworkReply::downloadProgress,this,progress);
        connect(r,&QNetworkReply::readyRead,r,[r,out] {
            auto bytes=r->readAll();
            if (out->size()+bytes.size()>512*1024*1024 || out->write(bytes)!=bytes.size()) r->abort();
        });
        connect(r,&QNetworkReply::finished,this,[this,generation=serial,r,done,out,target] {
            r->deleteLater();
            if (generation!=serial) return;
            if (r->error()!=QNetworkReply::NoError ||
                r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()!=200) { done({},"network"); return; }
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
