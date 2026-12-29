pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: preview
    required property var entry
    property real motion: 0
    readonly property var v: entry.v
    readonly property var a: entry.appearance
    readonly property var colors: Ui.themes.colors(entry)
    readonly property real corner: Math.min(height * .18, v.radius * .72)
    readonly property string effect: a.windowEffect
    readonly property bool material: effect !== "off"
    readonly property bool full: a.playerCoverMode === "full"
    readonly property color light: Ui.tint(colors.accent, "white", .38)
    readonly property color secondary: Ui.tint(colors.end, "white", .3)
    readonly property real pad: Math.round(height * .075)
    readonly property real edge: Math.min(corner * .65, pad * 1.6)
    readonly property bool libraryLeft: a.playerLibrarySide === "left"
    readonly property bool bottomDock: a.bottomDock
    Accessible.ignored: true

    ThemeBackdrop {
        anchors.fill: parent
        radius: preview.corner
        mode: preview.material ? "gradient" : preview.v.bgMode
        angle: preview.effect === "hyperglass" ? 62 : preview.v.bgAngle
        startColor: preview.effect === "mica" ? "#596580" : preview.effect === "acrylic" ? "#949494" :
                    preview.effect === "hyperglass" ? "#272729" :
                    preview.colors.sleeve ? Ui.coverBase(Ui.coverPalette) :
                    preview.v.bgMode === "default" ? "#111111" : preview.v.bgColor
        endColor: preview.effect === "mica" ? "#25293c" : preview.effect === "acrylic" ? "#363636" :
                  preview.effect === "hyperglass" ? "#87878a" :
                  preview.colors.sleeve ? Ui.coverPalette.edge : preview.v.bgColor2
        accent: Ui.coverPalette.main
        lights: preview.colors.sleeve ? Ui.coverPalette.lights : []
        glowStrength: preview.v.bgGlow / 100
    }
    Rectangle {
        anchors.fill: parent
        radius: preview.corner
        color: preview.material ? Ui.alpha(preview.colors.accent, preview.a.accentMode === "off" ? 0 : .18) :
                                  Ui.alpha("black", preview.v.bgShade / 100)
    }
    Loader {
        anchors.fill: parent
        active: preview.effect === "hyperglass"
        sourceComponent: GlassSurface {
            corner: preview.corner
            inset: true
            compact: true
            previewPreset: true
            frostLevel: preview.a.hyperglassFrost / 100
            darkness: preview.a.hyperglassTint / 100
        }
    }

    Rectangle {
        id: pane
        x: !preview.bottomDock && preview.libraryLeft ? list.width + 2 * preview.pad : preview.pad
        y: preview.pad
        width: preview.width - 2 * preview.pad - (preview.bottomDock ? 0 : list.width + preview.pad)
        height: preview.height - 2 * preview.pad - (preview.bottomDock ? list.height + preview.pad : 0)
        radius: preview.edge
        color: Ui.alpha(preview.light, preview.a.glassPanels ? .09 : .045)
        border.color: preview.a.glassPanels ? Ui.alpha(preview.light, .23) : "transparent"

        Cover {
            id: art
            anchors.horizontalCenter: parent.horizontalCenter
            y: preview.full ? 1 : pane.height * .09
            width: Math.max(0, preview.full ? pane.width - 2 : Math.min(pane.width * .74, pane.height * .52))
            height: preview.full ? Math.max(0, pane.height - 2) : width
            source: preview.visible && !preview.a.visualCover ?
                    (Ui.hasTrack ? Player.track.coverUrl || "" : "qrc:/sewer/assets/icon.png") : ""
            sleeveKey: !preview.a.visualCover && !source.toString() ? Player.currentKey : ""
            pixels: 128
            radius: preview.full ? preview.edge : preview.edge * .64
            tint: preview.a.coverTintMode === "off" ? "transparent" :
                  Ui.alpha(preview.a.coverTintMode === "accent" ? Ui.palette.highlight : preview.a.coverTintColor,
                           preview.a.coverTint)
            opacity: preview.a.visualCover ? 0 : preview.a.coverEffect === "acrylic" ? 1 - preview.a.coverTransparency / 100 : 1
        }
        Rectangle {
            visible: preview.full
            anchors.fill: art
            radius: art.radius
            gradient: Gradient {
                GradientStop { position: 0; color: "#10000000" }
                GradientStop { position: 1; color: "#dd000000" }
            }
        }
        Loader {
            active: preview.a.visualCover
            anchors.fill: art
            sourceComponent: VisualFallback {
                preset: preview.a.visualPreset
                previewTint: preview.a.visualPalette === "color" ? preview.a.visualColor : preview.colors.accent
                previewing: true
                lift: 0
                corner: art.radius
                glass: 0
            }
        }
        Repeater {
            model: preview.a.playerOrnaments && !preview.full && !preview.a.visualCover ? 2 : 0
            delegate: BrandStar {
                required property int index
                x: pane.width * (index ? .84 : .04)
                y: pane.height * (index ? .14 : .39)
                width: pane.width * .105
                height: width
            }
        }
        Rectangle {
            id: bar
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height * .70
            width: parent.width * .78
            height: Math.max(2, pane.height * .03)
            radius: height / 2
            color: "#47ffffff"
            Rectangle {
                height: parent.height
                width: parent.width * (.52 + .23 * preview.motion)
                radius: parent.radius
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: preview.light }
                    GradientStop { position: 1; color: preview.secondary }
                }
            }
            Repeater {
                model: preview.a.progressBarStyle === "waveform" ? 17 : 0
                delegate: Rectangle {
                    required property int index
                    width: Math.max(1, bar.width / 34)
                    height: bar.height * (1.5 + 2 * Math.abs(Math.sin(index * 2.3 + preview.motion)))
                    x: index * bar.width / 17
                    anchors.verticalCenter: parent.verticalCenter
                    radius: width / 2
                    color: index < 9 + preview.motion * 4 ? preview.light : "#60ffffff"
                }
            }
            Repeater {
                model: preview.a.progressBarStyle === "live" ? 19 : 0
                delegate: Rectangle {
                    required property int index
                    width: bar.width / 18 + .4
                    height: Math.max(1, bar.height * .6)
                    x: index * bar.width / 19
                    y: bar.height * (.2 + 1.3 * Math.sin(index * .62 + preview.motion * 3))
                    rotation: 17 * Math.cos(index * .62 + preview.motion * 3)
                    radius: height / 2
                    color: index < 10 + preview.motion * 4 ? preview.light : preview.secondary
                }
            }
        }
        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            y: pane.height * .80
            spacing: preview.pad
            Glyph { name: "player/previous"; ink: preview.light; width: dot.width; height: width }
            Rectangle {
                id: dot
                width: pane.height * .14; height: width; radius: width / 2
                color: preview.light
                Glyph { anchors.centerIn: parent; name: "play"; ink: "#16161a"; width: dot.width * .64; height: width }
            }
            Glyph { name: "player/next"; ink: preview.secondary; width: dot.width; height: width }
        }
    }
    Rectangle {
        id: list
        x: preview.bottomDock || preview.libraryLeft ? preview.pad : preview.width - width - preview.pad
        y: preview.bottomDock ? preview.height - height - preview.pad : preview.pad
        width: preview.bottomDock ? preview.width - 2 * preview.pad : Math.round(preview.width * .30)
        height: preview.bottomDock ? preview.height * .16 : preview.height - 2 * preview.pad
        radius: preview.edge
        color: Ui.alpha(preview.secondary, .12)
        border.color: preview.a.glassPanels ? Ui.alpha(preview.secondary, .19) : "transparent"
        Repeater {
            model: 4
            delegate: Item {
                id: track
                required property int index
                width: preview.bottomDock ? list.width / 4 : list.width
                height: preview.bottomDock ? list.height : list.height / 5
                x: preview.bottomDock ? index * width : 0
                y: preview.bottomDock ? 0 : (index + .5) * height
                opacity: index === 1 ? 1 : .47
                Rectangle {
                    id: thumbnail
                    anchors.verticalCenter: parent.verticalCenter
                    x: track.width * .12
                    width: Math.min(track.width * .22, track.height * .62)
                    height: width; radius: width * .23
                    color: preview.light
                }
                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    x: thumbnail.x + thumbnail.width + track.width * .08
                    width: (track.width - x) * [ .79, .63, .87, .49 ][track.index]
                    height: Math.max(1.6, track.height * .18); radius: 2
                    color: preview.secondary
                }
            }
        }
    }
}
