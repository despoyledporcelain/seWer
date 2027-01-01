import QtQuick
import SeWer

// Several visible panels may share the same five audio bands.
QtObject {
    required property bool shown
    readonly property bool active: shown && Ui.visual.audible
    property bool registered: false
    function subscribe(wanted: bool) {
        if (registered === wanted) return
        registered = wanted
        Ui.levelReaders += wanted ? 1 : -1
    }
    onActiveChanged: subscribe(active)
    Component.onCompleted: subscribe(active)
    Component.onDestruction: subscribe(false)
}
