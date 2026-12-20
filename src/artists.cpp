#include "player.h"
#include "searchtext.h"
#include <QJsonArray>

void Player::rememberSearch() {
    const auto term=filter.trimmed().left(200);
    if (view!="search" || term.isEmpty() || searches.value(0)==term) return;
    searches.removeIf([&](const QString &row){return row.compare(term,Qt::CaseInsensitive)==0;});
    searches.prepend(term);
    searches=searches.mid(0,6);
    saveSearches();
}
void Player::forgetSearch(const QString &term) {
    if (term.isEmpty()) searches.clear();
    else searches.removeIf([&](const QString &row){return row.compare(term,Qt::CaseInsensitive)==0;});
    saveSearches();
}
void Player::saveSearches() {
    if (!Profile::write(state.base+"/recent-searches.json",QJsonDocument(QJsonArray::fromStringList(searches))))
        emit notice("profile");
    emit recentSearchesChanged();
}

void Player::openArtist(int index) {
    if (view=="search" && index>=0 && index<matches.size()) showArtist(matches.at(index).toMap());
}

void Player::trackArtist(int index) {
    const auto track=item(index);
    if (!track.valid() || track.local()) return;
    if (!online()) { emit notice("login"); return; }
    const auto name=track.uploader.isEmpty() ? track.artist : track.uploader;
    if (track.artistId.isEmpty()) {
        selectSource("search");
        search(name);
        return;
    }
    showArtist({{"id",track.artistId},{"name",name},{"avatar",track.avatar}});
}

Player::BrowsePage Player::savePage() const {
    return {view,selected,filter,results,nextOffset,sorting,
            (busy && nextOffset<0) || searchDelay.isActive() || artistsPending ||
            (listsPending && playlistOffset<0),pageFailed};
}

void Player::showArtist(QVariantMap profile) {
    if (!online()) { emit notice("login"); return; }
    const auto id=profile.value("id").toString();
    if (id.isEmpty() || (view=="artist" && id==selected)) return;
    if (view!="artist") artistBack=savePage();
    artistPages.clear();
    artistsPending=listsPending=pageFailed=false;
    searchDelay.stop();
    view="artist";
    selected=id;
    filter.clear();
    results.clear();
    sorting=0;
    artistNext.clear();
    artistInfo=std::move(profile);
    artistInfo["name"]=SearchText::artist(artistInfo.value("name").toString());
    artistInfo["popular"]=true;
    artistInfo["followBusy"]=true;
    applyFilter();
    fetchArtistTracks(false);
    fetchArtistDetails();
}

void Player::fetchArtistDetails() {
    const auto request=++artistSerial;
    cloud.artist(selected,[this,request,revision=followRevision](QVariant profile,QString err) {
        if (request!=artistSerial || !err.isEmpty()) return;
        auto details=profile.toMap();
        if (revision!=followRevision && artistInfo.contains("followers")) details.remove("followers");
        artistInfo.insert(details);
        emit libraryChanged();
    });
    checkFollow();
}

void Player::checkFollow() {
    artistInfo["followBusy"]=true;
    if (followWrites.contains(selected)) {
        artistInfo["following"]=!followWrites.value(selected);
        emit libraryChanged();
        return;
    }
    emit libraryChanged();
    cloud.checkFollowing(selected,[this,request=artistSerial](QVariant following,QString err) {
        if (request!=artistSerial) return;
        artistInfo["followBusy"]=false;
        if (err.isEmpty()) artistInfo["following"]=following;
        else if (selected==cloud.accountId()) artistInfo["hideFollow"]=true;
        else emit notice(err);
        emit libraryChanged();
    });
}

void Player::toggleFollow() {
    if (!online() || view!="artist" || artistInfo.value("followBusy").toBool() ||
        artistInfo.value("hideFollow").toBool()) return;
    if (!artistInfo.contains("following")) { checkFollow(); return; }
    const bool target=!artistInfo.value("following").toBool();
    const auto id=selected;
    followWrites.insert(id,target);
    artistInfo["followBusy"]=true;
    emit libraryChanged();
    cloud.follow(id,target,[this,target,id](QVariant,QString err) {
        followWrites.remove(id);
        if (view!="artist" || id!=selected) {
            if (!err.isEmpty()) emit notice(err);
            return;
        }
        artistInfo["followBusy"]=false;
        if (err.isEmpty()) {
            ++followRevision;
            artistInfo["following"]=target;
            if (artistInfo.contains("followers"))
                artistInfo["followers"]=qMax(0LL,artistInfo.value("followers").toLongLong()+(target ? 1 : -1));
            else cloud.artist(id,[this,request=artistSerial,revision=followRevision](QVariant row,QString error) {
                if (request!=artistSerial || revision!=followRevision || !error.isEmpty()) return;
                artistInfo.insert(row.toMap());
                emit libraryChanged();
            });
        } else {
            emit notice(err);
            if (err=="network" || err=="unverified") {
                artistInfo.remove("following");
                checkFollow();
            }
        }
        emit libraryChanged();
    });
}

void Player::artistTab(bool popular) {
    if (view!="artist" || artistInfo.value("popular").toBool()==popular) return;
    ++viewSerial;
    busy=pageFailed=false;
    artistInfo["popular"]=popular;
    filter.clear();
    prefetchedArtist.clear();
    const auto cached=artistPages.constFind(popular);
    if (cached!=artistPages.cend()) {
        results=cached->rows;
        artistNext=cached->next;
        for (auto &row : results) state.applyTitle(row);
        applyFilter();
        return;
    }
    artistNext.clear();
    results.clear();
    applyFilter();
    fetchArtistTracks(false);
}
void Player::fetchArtistTracks(bool append) {
    if (view!="artist" || !online() || (append && (busy || artistNext.isEmpty()))) return;
    const int generation=++viewSerial;
    prefetchedArtist=append ? artistNext : QUrl{};
    pageFailed=false;
    busy=true;
    emit libraryChanged();
    cloud.artistTracks(selected,artistInfo.value("popular").toBool(),append ? artistNext : QUrl{},
        [this,generation,append](Tracks rows,QUrl more,QString error) {
            if (viewSerial!=generation) return;
            busy=false;
            if (!error.isEmpty()) { pageFailed=true; emit libraryChanged(); emit notice(error); return; }
            if (!append) results.clear();
            auto added=unseenTracks(results,rows);
            for (auto &row : added) state.applyTitle(row);
            artistNext=more;
            if (added.isEmpty()) prefetchedArtist=artistNext;
            results.append(added);
            artistPages[artistInfo.value("popular").toBool()]={results,artistNext};
            if (append && !sorting && filter.trimmed().isEmpty()) {
                visible.extend(added);
                emit libraryChanged();
            } else applyFilter();
            if (append) appendPlayingPage(filter.trimmed().isEmpty() && !sorting ? added : visible.tracks());
        });
}
void Player::leaveArtist() {
    ++artistSerial;
    prefetchedArtist.clear();
    artistPages.clear();
    artistInfo.clear();
    artistNext.clear();
    artistBack={};
}
void Player::backFromArtist() {
    if (view!="artist") return;
    auto page=std::move(artistBack);
    leaveArtist();
    restorePage(std::move(page));
}

void Player::restorePage(BrowsePage page) {
    ++viewSerial;
    busy=false;
    pageFailed=page.failed;
    view=page.view;
    selected=page.selected;
    filter=page.filter;
    results=std::move(page.rows);
    sorting=page.sorting;
    nextOffset=page.nextOffset;
    prefetchedOffset=-1;
    if (view=="list" && !state.lists.contains(selected)) { selectSource("local"); return; }
    for (auto &t : results) state.applyTitle(t);
    applyFilter();
    if (page.pending && (view=="search" || view=="cloudList" || view=="sc")) refresh();
}
