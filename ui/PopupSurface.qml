pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Rectangle {
    id: surface
    radius: Ui.radius
    // Keep text legible over artwork and list rows even at minimum glass tint.
    readonly property color tone: Ui.tint(Ui.neutralGlass ? "#101010" : "#10111a", Ui.base, .28)
    color: Ui.alpha(Ui.tint(tone, Ui.panelTone, Ui.tintedPanels ? .19 : .065),
                    Ui.clearGlass ? .89 + .08 * Ui.prefs.hyperglassTint / 100 : .96)
    border.color: Ui.glassEdge

    GlassSurface {
        anchors.fill: parent
        inset: true
        corner: surface.radius
        bodyOpacity: Ui.panelBodyOpacity
    }
}
