import QtQuick
import SeWer

Action {
    id: button
    required property var playlist
    readonly property string key: playlist?.id || ""
    readonly property bool pending: Player.pendingPlaylistLikes.includes(key)
    readonly property bool retry: !!Player.listsStatus && Player.listsStatus !== "loading" &&
                                  Player.listsStatus !== "own_failed"
    objectName: "playlistLike" + key
    visible: Player.online && !!key && !playlist?.own
    enabled: !pending && Player.listsStatus !== "loading"
    selected: Ui.likedPlaylists.has(key)
    symbol: retry ? "lyrics/refresh" : selected ? "heart1" : "heart0"
    label: retry ? Ui.t("Обновить плейлисты", "Refresh playlists") :
           selected ? Ui.t("Убрать лайк с плейлиста", "Unlike playlist") :
                      Ui.t("Лайкнуть плейлист", "Like playlist")
    extent: 28
    iconSize: 15
    onClicked: Player.togglePlaylistLike(key)
}
