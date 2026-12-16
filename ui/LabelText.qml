import QtQuick
import SeWer

Text {
    property real size: 13
    font.family: Ui.family
    font.pixelSize: Math.round(size * Ui.scale)
    color: Ui.ink
    verticalAlignment: Text.AlignVCenter
    elide: Text.ElideRight
    style: Ui.clearGlass ? Text.Raised : Text.Normal
    styleColor: "#b0000000"
    textFormat: Text.PlainText
    renderType: Text.QtRendering
}
